import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import * as V from '@/lib/validate';
import { authorOf, clientRole, loadProject, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { EvidenceItem } from '@/lib/schema.v2';
import type { AssetVersion, Deliverable } from '@/lib/schema';
import { anchorSchema } from '@/modules/proofing/review';
import { canSeeVersion, loadDeliverable, loadVersion } from '@/modules/proofing/versions';
import { activity, auditCtx, notify, projectStaff, stamp } from '@/modules/ops/events';
import { activeBaseline } from './scope';
import { emit } from './journal';
import { link } from './graph';

/**
 * Response matrix. The maker's claim, an automatic hint and the reviewer's result are three separate fields. Only the
 * reviewer's result counts, it belongs to exactly one version, and it changes neither approval nor payment.
 */
export const CLAIM_LABEL = { done: 'Đã sửa', not_done: 'Chưa sửa', alternative: 'Làm cách khác' } as const;
export const RESULT_LABEL = { pass: 'Đạt', fail: 'Chưa đạt', not_checked: 'Chưa kiểm' } as const;
const blank = (d: Deliverable, v: AssetVersion, x: Pick<EvidenceItem, 'key' | 'kind' | 'sourceId' | 'sourceRevision' | 'label' | 'visibility'>): EvidenceItem => ({ _id: new ObjectId(), workspaceId: d.workspaceId, projectId: d.projectId, deliverableId: d._id, versionId: v._id, versionNumber: v.number, claim: null, claimNote: '', regions: [], keepOut: [], result: 'not_checked', method: '', coverage: '', confirmNote: '', needsReconfirm: false, reconfirmReason: '', rev: 0, ...x, ...stamp() });
/**
 * Rows for one version: what was committed or asked for on the version before it, plus every agreed requirement (so an
 * old promise is checked again). A pass from an earlier version is shown as history and never carried over.
 */
export async function matrix(ctx: Ctx, deliverableId: string, number: number) {
  const { d, p } = await loadDeliverable(ctx, deliverableId), v = (await loadVersion(ctx, d, number)) ?? fail('NOT_FOUND'), E = await col('evidenceItems');
  const prev = await (await col('assetVersions')).findOne({ deliverableId: d._id, number: { $lt: v.number }, status: 'ready' }, { sort: { number: -1 } });
  if (ctx.kind === 'member' && p.right !== 'view') await ensure(ctx, d, v, prev);
  const rows = await E.find({ workspaceId: ctx.ws._id, versionId: v._id, ...(ctx.kind === 'member' ? {} : { visibility: 'client' }) }).sort({ kind: 1, createdAt: 1 }).toArray();
  const old = prev ? await E.find({ workspaceId: ctx.ws._id, deliverableId: d._id, versionNumber: { $lt: v.number }, key: { $in: rows.map((r) => r.key) } }).sort({ versionNumber: -1 }).toArray() : [];
  return { d, p, v, prev, rows: rows.map((r) => { const h = old.find((o) => o.key === r.key); return { ...r, before: h ? { version: h.versionNumber, result: h.result } : null }; }), canConfirm: ctx.kind === 'client' ? clientRole(ctx, d.projectId, 'approve') && !!v.publishedAt : ctx.kind === 'member' && p.right === 'manage' };
}
async function ensure(ctx: MemberCtx, d: Deliverable, v: AssetVersion, prev: AssetVersion | null) {
  const E = await col('evidenceItems'), want: EvidenceItem[] = [], w = { workspaceId: ctx.ws._id, deliverableId: d._id };
  if (prev) {
    const cs = await (await col('feedbackCommits')).find({ ...w, versionNumber: prev.number }).toArray(), issueIds = cs.flatMap((c) => c.issueIds), tids = cs.flatMap((c) => c.threadIds);
    const xs = await (await col('feedbackIssues')).find({ _id: { $in: issueIds } }).toArray(), ds = await (await col('decisionRecords')).find({ _id: { $in: xs.map((x) => x.decisionId!).filter(Boolean) } }).toArray();
    for (const x of xs) { const dec = ds.find((y) => eq(y._id, x.decisionId)), opt = dec && x.options.find((o) => o.key === dec.selected); want.push(blank(d, v, { key: 'issue:' + x._id, kind: 'issue', sourceId: x._id, sourceRevision: x.rev, label: x.title + (opt ? ': ' + opt.label : ''), visibility: 'client' })); }
    // Without a committed list, each change request of the previous version is a row of its own.
    const ts = await (await col('threads')).find({ ...w, versionId: prev._id, deletedAt: null, ...(cs.length ? { _id: { $in: tids } } : { issueId: { $in: [null, undefined] as any }, intent: { $nin: ['question', 'preference', 'approval_note'] as any } }) }).sort({ number: 1 }).limit(200).toArray(), co = await (await col('comments')).find({ threadId: { $in: ts.map((t) => t._id) }, deletedAt: null }).sort({ createdAt: 1 }).toArray();
    for (const t of ts) want.push(blank(d, v, { key: 'thread:' + t._id, kind: 'thread', sourceId: t._id, sourceRevision: null, label: (co.find((c) => eq(c.threadId, t._id))?.body ?? 'Góp ý #' + t.number).slice(0, 240), visibility: t.visibility }));
  }
  const base = await activeBaseline(ctx.ws._id, d.projectId);
  for (const q of base?.requirements ?? []) want.push(blank(d, v, { key: 'req:' + q.id, kind: 'requirement', sourceId: q.id, sourceRevision: q.revision, label: 'YC-' + q.number + ' · ' + q.text.slice(0, 200), visibility: 'client' }));
  const have = await E.find({ versionId: v._id }, { projection: { key: 1, sourceRevision: 1, result: 1 } }).toArray();
  const passed = prev ? await E.find({ ...w, versionNumber: { $lt: v.number }, result: 'pass', key: { $in: want.map((x) => x.key) } }, { projection: { key: 1, versionNumber: 1 } }).toArray() : [];
  for (const x of want) {
    if (!have.some((h) => h.key === x.key)) { const was = passed.find((o) => o.key === x.key); if (was) { x.needsReconfirm = true; x.reconfirmReason = 'Đạt ở v' + was.versionNumber + ', bản này là tệp mới nên cần kiểm lại.'; } try { await E.insertOne(x); if (x.kind === 'requirement') await link(ctx, { projectId: d.projectId, from: { type: 'requirement', id: x.sourceId, version: x.sourceRevision }, rel: 'verified_by', to: { type: 'version', id: v._id, version: v.number } }); } catch (e) { if (!isDup(e)) throw e; } }
    else if (x.kind === 'requirement') {
      // The requirement itself moved on: an earlier pass on this very version no longer answers it.
      const r = await E.updateOne({ versionId: v._id, key: x.key, sourceRevision: { $ne: x.sourceRevision } }, { $set: { sourceRevision: x.sourceRevision, label: x.label, result: 'not_checked', needsReconfirm: true, reconfirmReason: 'Yêu cầu đã đổi sang bản mới.', confirmedBy: null, confirmedAt: null, updatedAt: new Date() }, $inc: { rev: 1 } });
      if (r.modifiedCount) { const it = (await E.findOne({ versionId: v._id, key: x.key }))!; await tx((s) => emit(ctx, { type: 'evidence.reopened', projectId: d.projectId, aggregate: { type: 'evidence', id: it._id, revision: it.rev }, payload: { reason: 'requirement' } }, s)); }
    }
  }
}
export const loadItem = async (ctx: Ctx, id: string) => { const x = (isOid(id) ? await (await col('evidenceItems')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND'); const { d, p } = await loadDeliverable(ctx, String(x.deliverableId)); const v = (await (await col('assetVersions')).findOne({ _id: x.versionId })) ?? fail('NOT_FOUND'); if (!canSeeVersion(ctx, v) || (ctx.kind !== 'member' && x.visibility === 'internal')) fail('NOT_FOUND'); return { x, d, p, v }; };
const region = z.object({ anchor: anchorSchema, note: z.string().trim().max(200).default('') });
export const claimInput = z.object({ id: V.id, rev: V.int(0), claim: z.enum(['done', 'not_done', 'alternative']), note: V.optStr(600), regions: z.array(region).max(12).default([]), keepOut: z.array(region).max(12).default([]) });
/** The maker says what they did and where. This never resolves the feedback. */
export async function claim(ctx: MemberCtx, i: z.output<typeof claimInput>) {
  const { x, p } = await loadItem(ctx, i.id); if (p.right === 'view') fail('FORBIDDEN');
  if (i.claim === 'alternative' && i.note.length < 5) fail('VALIDATION_ERROR', undefined, { note: 'Nói rõ đã làm cách khác thế nào.' });
  const r = await (await col('evidenceItems')).updateOne({ _id: x._id, rev: i.rev }, { $set: { claim: i.claim, claimNote: i.note, claimedBy: authorOf(ctx), claimedAt: new Date(), regions: i.regions, keepOut: i.keepOut, updatedAt: new Date() }, $inc: { rev: 1 } });
  if (!r.modifiedCount) fail('CONFLICT'); await auditCtx(ctx, 'evidence.claimed', i.id, { claim: i.claim, version: x.versionNumber });
}
export const confirmInput = z.object({ id: V.id, rev: V.int(0), result: z.enum(['pass', 'fail', 'not_checked']), method: z.enum(['manual_view', 'side_by_side', 'pixel_overlay', 'text_compare', 'sampled_frames']).default('manual_view'), coverage: V.optStr(200), note: V.optStr(600) });
export const METHOD_LABEL = { manual_view: 'Xem trực tiếp', side_by_side: 'So cạnh nhau', pixel_overlay: 'Xem lớp khác biệt', text_compare: 'Đối chiếu chữ', sampled_frames: 'Xem vài mốc video' } as const;
export async function confirm(ctx: MemberCtx | ClientCtx, i: z.output<typeof confirmInput>) {
  const { x, d, p, v } = await loadItem(ctx, i.id);
  if (ctx.kind === 'client' ? !clientRole(ctx, d.projectId, 'approve') || !v.publishedAt : p.right !== 'manage') fail('FORBIDDEN', 'Người duyệt hoặc người phụ trách dự án mới xác nhận được.');
  if (ctx.kind === 'member' && eq(x.claimedBy?.userId, ctx.user._id) && i.result === 'pass') fail('FORBIDDEN', 'Người khai đã sửa không tự xác nhận phần của mình.');
  if (i.result === 'fail' && i.note.length < 3) fail('VALIDATION_ERROR', undefined, { note: 'Ghi rõ còn thiếu gì.' });
  const coverage = i.method === 'sampled_frames' ? i.coverage || fail('VALIDATION_ERROR', undefined, { coverage: 'Ghi các mốc đã xem. Phần còn lại tính là chưa kiểm.' }) : i.coverage;
  await tx(async (s) => {
    const r = await (await col('evidenceItems')).updateOne({ _id: x._id, rev: i.rev }, { $set: { result: i.result, method: i.method, coverage, confirmNote: i.note, confirmedBy: authorOf(ctx), confirmedAt: new Date(), needsReconfirm: false, reconfirmReason: '', updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await emit(ctx, { type: 'evidence.confirmed', projectId: d.projectId, aggregate: { type: 'evidence', id: x._id, revision: x.rev + 1 }, payload: { result: i.result, method: i.method } }, s);
    if (i.result === 'fail') await notify(ctx.ws, await projectStaff(ctx.ws._id, d.projectId, s), { type: 'comment', title: 'Chưa đạt: ' + x.label.slice(0, 100), body: i.note, href: '/w/' + ctx.ws.slug + '/projects/' + d.projectId + '/verify/' + d._id + '?v=' + x.versionNumber, audience: 'internal', projectId: d.projectId, key: 'ev:' + x._id + ':' + (x.rev + 1) }, { session: s });
    await activity(ctx, { projectId: d.projectId, type: 'evidence.confirmed', audience: x.visibility, text: 'Kiểm ' + d.title + ' v' + x.versionNumber + ': ' + RESULT_LABEL[i.result].toLowerCase(), ref: { type: 'deliverable', id: String(d._id) } }, s);
    await auditCtx(ctx, 'evidence.confirmed', i.id, { result: i.result, method: i.method, version: x.versionNumber }, s);
  });
}
export const suggestInput = z.object({ id: V.id, changedRatio: z.coerce.number().min(0).max(1), outsideRatio: z.coerce.number().min(0).max(1), aligned: V.bool, note: V.optStr(300) });
/** DIF-03/05. Numbers measured in the browser become a hint. Different pixels do not mean the right fix, so nothing is confirmed. */
export async function suggest(ctx: MemberCtx | ClientCtx, i: z.output<typeof suggestInput>) {
  const { x, p } = await loadItem(ctx, i.id); if (ctx.kind === 'member' && p.right === 'view') fail('FORBIDDEN');
  const pct = (n: number) => (n * 100).toFixed(1) + '%', note = !i.aligned ? 'Hai bản khác khổ nên chưa so được theo điểm ảnh.' : 'Vùng đánh dấu khác ' + pct(i.changedRatio) + ', ngoài vùng khác ' + pct(i.outsideRatio) + (i.outsideRatio > 0.02 ? '. Có thay đổi ngoài vùng đã thống nhất, hãy xem lại.' : '.') + ' Khác điểm ảnh chưa nói lên sửa đúng ý.';
  await (await col('evidenceItems')).updateOne({ _id: x._id }, { $set: { suggested: { result: i.aligned && i.changedRatio > 0.005 ? 'pass' : 'fail', method: i.aligned ? 'pixel_overlay' : 'not_comparable', note, at: new Date() }, updatedAt: new Date() } });
  return { note };
}
export const textInput = z.object({ id: V.id, expected: V.str(2000), found: V.str(6000) });
const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
/** DIF-04 without any provider: text someone typed or pasted from the artwork is compared with the agreed wording. */
export async function textCheck(ctx: MemberCtx | ClientCtx, i: z.output<typeof textInput>) {
  const { x } = await loadItem(ctx, i.id), need = i.expected.split('\n').map((l) => l.trim()).filter(Boolean), hay = norm(i.found), miss = need.filter((l) => !hay.includes(norm(l)));
  const note = miss.length ? 'Không thấy: ' + miss.join(' · ').slice(0, 260) : 'Thấy đủ ' + need.length + ' cụm chữ trong phần chữ được nhập tay. Không chứng nhận nội dung pháp lý.';
  await (await col('evidenceItems')).updateOne({ _id: x._id }, { $set: { suggested: { result: miss.length ? 'fail' : 'pass', method: 'text_compare', note, at: new Date() }, updatedAt: new Date() } });
  return { missing: miss, note };
}
/** Counts for gates and cockpit. `not_checked` is its own number and never folded into pass. */
export async function summary(workspaceId: ObjectId, versionId: ObjectId) {
  const rows = await (await col('evidenceItems')).find({ workspaceId, versionId }, { projection: { result: 1, needsReconfirm: 1, kind: 1 } }).toArray(), n = (r: string) => rows.filter((x) => x.result === r).length;
  return { total: rows.length, pass: n('pass'), fail: n('fail'), notChecked: n('not_checked'), reconfirm: rows.filter((x) => x.needsReconfirm).length };
}
export { loadProject };
