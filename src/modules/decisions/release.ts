import 'server-only';
import { z } from 'zod';
import { hmac, safeEqual, sha256 } from '@/lib/crypto';
import { col, eq, isOid, ObjectId, oid, tx, type Tx } from '@/lib/db';
import { fail } from '@/lib/errors';
import { once } from '@/lib/guard';
import * as V from '@/lib/validate';
import { authorOf, clientRole, loadProject, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { ReleaseBundle, ReleaseGate, ReleaseLine, ReleaseReceipt, RightsDeclaration } from '@/lib/schema.v2';
import type { Deliverable, MediaAsset } from '@/lib/schema';
import { nextNumber } from '@/modules/workspaces/service';
import { activity, auditCtx, notify, projectClients, projectStaff, stamp } from '@/modules/ops/events';
import { activeBaseline } from './scope';
import { summary } from './evidence';
import { emit } from './journal';
import { link } from './graph';

export const GATE_LABEL: Record<ReleaseGate['key'], string> = { approval: 'Đúng bản đã duyệt', feedback: 'Vấn đề đã chốt', evidence: 'Yêu cầu sửa đã kiểm', scope: 'Phạm vi đã chốt', payment: 'Khoản liên quan đã thu', rights: 'Quyền sử dụng đã khai' };
const ALL: ReleaseGate['key'][] = ['approval', 'feedback', 'evidence', 'scope', 'payment', 'rights'];
export const ALWAYS: ReleaseGate['key'][] = ['approval', 'payment'];
export const RECEIPT_LABEL: Record<ReleaseReceipt['kind'], string> = { url_issued: 'Đã cấp quyền tải', download_started: 'Đã bắt đầu tải', acknowledged: 'Khách xác nhận đã nhận' };
export const LIMITS_TEXT: Record<ReleaseReceipt['kind'], string> = { url_issued: 'Chỉ nói hệ thống đã cấp quyền tải, không nói tệp đã được tải.', download_started: 'Chỉ nói việc tải đã bắt đầu. Mất mạng giữa chừng thì tệp có thể chưa đủ.', acknowledged: 'Lời xác nhận của người nhận. Không thay chữ ký số.' };
export const loadBundle = async (ctx: Ctx, id: string, s?: Tx): Promise<ReleaseBundle> => { const b = (isOid(id) ? await (await col('releaseBundles')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }, { session: s }) : null) ?? fail('NOT_FOUND'); await loadProject(ctx, b.projectId, 'view', s); if (ctx.kind === 'guest' || (ctx.kind === 'client' && ['draft', 'canceled'].includes(b.status))) fail('NOT_FOUND'); return b; };

// ── Building a bundle ───────────────────────────────────────────────────────
const safeName = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80) || 'tep';
export function fileName(pattern: string, x: { project: string; title: string; version: number; format: string; number: number }) { return safeName(pattern.replace(/\{project\}/g, x.project).replace(/\{title\}/g, x.title).replace(/\{v\}/g, 'v' + x.version).replace(/\{n\}/g, String(x.number))) + '.' + x.format; }
/** REL-08. Names are display names only; the stored asset keeps its identity. Collisions are reported, not silently changed. */
export function collisions(names: string[]) { const seen = new Map<string, number>(); for (const n of names) seen.set(n.toLowerCase(), (seen.get(n.toLowerCase()) ?? 0) + 1); return [...seen].filter(([, n]) => n > 1).map(([k]) => k); }
export const bundleInput = z.object({ id: V.optId, projectId: V.id, rev: V.optInt().optional(), title: V.str(120, 3), notes: V.optStr(2000), deliverableIds: V.ids, invoiceIds: V.ids, required: z.preprocess((v) => (v == null ? [] : Array.isArray(v) ? v : [v]), z.array(z.enum(ALL as [ReleaseGate['key'], ...ReleaseGate['key'][]]))), pattern: z.string().trim().max(80).default('{project}-{title}-{v}'), supersedes: V.optId });
async function lines(ctx: MemberCtx, projectId: ObjectId, ids: string[], pattern: string, number: number): Promise<ReleaseLine[]> {
  const p = (await (await col('projects')).findOne({ _id: projectId }))!, ds = await (await col('deliverables')).find({ workspaceId: ctx.ws._id, projectId, _id: { $in: ids.map((x) => oid(x)) }, deletedAt: null }).sort({ order: 1 }).toArray();
  if (ds.length !== new Set(ids).size) fail('NOT_FOUND');
  const out: ReleaseLine[] = [];
  for (const d of ds) {
    const v = d.approvedVersionId ? await (await col('assetVersions')).findOne({ _id: d.approvedVersionId }) : await (await col('assetVersions')).findOne({ deliverableId: d._id, number: d.publishedVersionNumber ?? -1 });
    if (!v) fail('VALIDATION_ERROR', d.title + ': chưa có bản nào gửi khách.');
    const a = (await (await col('mediaAssets')).findOne({ _id: v!.assetId })) as MediaAsset, dec = await (await col('reviewDecisions')).find({ versionId: v!._id, decision: 'approve' }).toArray(), rq = await (await col('evidenceItems')).find({ versionId: v!._id, kind: 'requirement' }, { projection: { sourceId: 1 } }).toArray();
    out.push({ key: 'l' + (out.length + 1), deliverableId: d._id, versionId: v!._id, versionNumber: v!.number, assetId: a._id, title: d.title, displayName: fileName(pattern, { project: p.name, title: d.title, version: v!.number, format: a.format, number }), bytes: a.bytes, format: a.format, checksum: a.checksum ? { method: a.provider === 'cloudinary' ? 'provider_etag' : 'sha256', value: a.checksum } : { method: 'not_computed', value: '' }, approval: { cycleId: dec[0]?.cycleId ?? null, decisionIds: dec.map((x) => x._id), at: dec[0]?.createdAt ?? null }, requirementIds: rq.map((r) => r.sourceId) });
  }
  const c = collisions(out.map((l) => l.displayName)); if (c.length) fail('VALIDATION_ERROR', undefined, { pattern: 'Trùng tên tệp: ' + c.join(', ') });
  return out;
}
export async function saveBundle(ctx: MemberCtx, i: z.output<typeof bundleInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'manage'), R = await col('releaseBundles'); if (!i.deliverableIds.length) fail('VALIDATION_ERROR', undefined, { deliverableIds: 'Chọn ít nhất một sản phẩm.' });
  const inv = await (await col('studioInvoices')).find({ workspaceId: ctx.ws._id, projectId: p._id, _id: { $in: i.invoiceIds.map((x) => oid(x)) } }, { projection: { _id: 1 } }).toArray(); if (inv.length !== i.invoiceIds.length) fail('NOT_FOUND');
  const required = [...new Set([...ALWAYS, ...i.required])], number = i.id ? (await loadBundle(ctx, i.id)).number : await nextNumber(ctx.ws._id, 'release:' + p._id), base = await activeBaseline(ctx.ws._id, p._id);
  const old = i.supersedes ? await loadBundle(ctx, i.supersedes) : null; if (old && (!eq(old.projectId, p._id) || old.status !== 'published')) fail('VALIDATION_ERROR', undefined, { supersedes: 'Chỉ thay được gói đang phát hành.' });
  const set = { title: i.title, notes: i.notes, lines: await lines(ctx, p._id, i.deliverableIds, i.pattern, number), policy: { version: 1, required }, invoiceIds: inv.map((x) => x._id), baselineRevision: base && !base.unconfirmed ? base.revision : null, supersedes: old?._id ?? null, updatedAt: new Date() };
  if (i.id) { const r = await R.updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id, status: 'draft', ...(i.rev != null ? { rev: i.rev } : {}) }, { $set: set, $inc: { rev: 1 } }); if (!r.matchedCount) fail('CONFLICT', 'Chỉ sửa được bản nháp.'); return i.id; }
  const doc: ReleaseBundle = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, number, status: 'draft', gatesAtPublish: [], manifest: null, createdBy: ctx.user._id, rev: 0, createdAt: new Date(), ...set };
  await R.insertOne(doc); await auditCtx(ctx, 'release.drafted', String(doc._id), { lines: doc.lines.length }); return String(doc._id);
}
/** Every condition, read now. Not knowing is `unknown`, and a required unknown keeps the door shut. */
export async function gates(b: Pick<ReleaseBundle, 'workspaceId' | 'projectId' | 'lines' | 'policy' | 'invoiceIds' | 'baselineRevision'>, s?: Tx): Promise<ReleaseGate[]> {
  const w = { workspaceId: b.workspaceId }, o = { session: s }, out: ReleaseGate[] = [], put = (key: ReleaseGate['key'], state: ReleaseGate['state'], reason: string, who: ReleaseGate['who']) => out.push({ key, label: GATE_LABEL[key], required: b.policy.required.includes(key), state, reason, who });
  const ds = await (await col('deliverables')).find({ ...w, _id: { $in: b.lines.map((l) => l.deliverableId) } }, o).toArray(), bad = b.lines.filter((l) => { const d = ds.find((x) => eq(x._id, l.deliverableId)); return !d || d.deletedAt || d.status !== 'approved' || !eq(d.approvedVersionId, l.versionId); });
  put('approval', bad.length ? 'fail' : 'pass', bad.length ? 'Chưa duyệt đúng bản này: ' + bad.map((l) => l.title + ' v' + l.versionNumber).join(', ') : '', 'client');
  const xs = await (await col('feedbackIssues')).find({ ...w, deliverableId: { $in: b.lines.map((l) => l.deliverableId) }, status: { $in: ['open', 'packet'] } }, o).toArray(); put('feedback', xs.length ? 'fail' : 'pass', xs.length ? xs.length + ' vấn đề chưa chốt.' : '', xs.some((x) => x.status === 'packet') ? 'client' : 'studio');
  const sm = await Promise.all(b.lines.map((l) => summary(b.workspaceId, l.versionId))), t = sm.reduce((n, x) => n + x.total, 0), f = sm.reduce((n, x) => n + x.fail, 0), u = sm.reduce((n, x) => n + x.notChecked, 0); put('evidence', f ? 'fail' : !t || u ? 'unknown' : 'pass', f ? f + ' mục chưa đạt.' : !t ? 'Chưa có mục nào để kiểm.' : u ? u + ' mục chưa kiểm.' : '', 'client');
  const base = await (await col('scopeBaselines')).findOne({ ...w, projectId: b.projectId, status: 'active' }, o), same = base && !base.unconfirmed && base.revision === b.baselineRevision; put('scope', same ? 'pass' : base && !base.unconfirmed ? 'fail' : 'unknown', same ? '' : base && !base.unconfirmed ? 'Phạm vi đã đổi sang r' + base.revision + ' sau khi lập gói.' : 'Chưa có phạm vi được khách chốt.', 'studio');
  const gated = ds.some((d) => d.gate), inv = await (await col('studioInvoices')).find({ ...w, projectId: b.projectId, ...(b.invoiceIds.length ? { _id: { $in: b.invoiceIds } } : { status: 'issued' }) }, o).toArray(), due = inv.filter((v) => v.status !== 'void' && (v.status !== 'issued' || v.totals.totalMinor - v.paidMinor - v.creditedMinor > 0));
  put('payment', !gated && !b.invoiceIds.length ? 'pass' : !inv.length ? 'unknown' : due.length ? 'fail' : 'pass', !gated && !b.invoiceIds.length ? '' : !inv.length ? 'Chưa có yêu cầu thanh toán nào gắn với gói.' : due.length ? due.length + ' khoản chưa được đối soát đủ.' : '', 'client');
  const now = new Date(), rs = await (await col('rightsDeclarations')).find({ ...w, projectId: b.projectId, revokedAt: null }, o).toArray(), need = b.lines.map((l) => ({ l, r: rs.filter((r) => !r.deliverableId || eq(r.deliverableId, l.deliverableId)) })), none = need.filter((n) => !n.r.length || n.r.some((r) => r.status === 'unknown')), exp = need.filter((n) => n.r.some((r) => r.expiresAt && r.expiresAt <= now)); put('rights', exp.length ? 'fail' : none.length ? 'unknown' : 'pass', exp.length ? 'Quyền đã khai hết hạn: ' + exp.map((n) => n.l.title).join(', ') : none.length ? 'Chưa khai quyền: ' + none.map((n) => n.l.title).join(', ') : '', 'studio');
  return out;
}
export const ready = (gs: ReleaseGate[]) => gs.filter((g) => g.required).every((g) => g.state === 'pass');
const canonical = (b: ReleaseBundle, at: Date) => JSON.stringify({ schema: 1, workspace: String(b.workspaceId), project: String(b.projectId), number: b.number, title: b.title, baseline: b.baselineRevision, policy: b.policy, at: at.toISOString(), lines: b.lines.map((l) => ({ deliverable: String(l.deliverableId), version: String(l.versionId), n: l.versionNumber, asset: String(l.assetId), name: l.displayName, bytes: l.bytes, checksum: l.checksum, approvals: l.approval.decisionIds.map(String), requirements: l.requirementIds.map(String) })) });
export const publishInput = z.object({ id: V.id, rev: V.int(0), opKey: V.opKey });
/** PublishRelease. Gates are evaluated inside the transaction under the policy stored on the bundle; the request cannot loosen it. */
export async function publish(ctx: MemberCtx, i: z.output<typeof publishInput>): Promise<{ number: number }> {
  const b0 = await loadBundle(ctx, i.id), p = await loadProject(ctx, b0.projectId, 'manage');
  return tx((s) => once('release:' + i.id, i.opKey, { rev: i.rev }, s, async () => {
    const R = await col('releaseBundles'), b = (await R.findOne({ _id: b0._id }, { session: s }))!;
    if (b.status !== 'draft' || b.rev !== i.rev) fail('CONFLICT');
    const gs = await gates(b, s), no = gs.filter((g) => g.required && g.state !== 'pass');
    if (no.length) fail('CONFLICT', 'Chưa đủ điều kiện: ' + no.map((g) => g.label + ' (' + (g.reason || (g.state === 'unknown' ? 'chưa rõ' : 'chưa đạt')) + ')').join('; '));
    const at = new Date(), digest = sha256(canonical(b, at));
    const r = await R.updateOne({ _id: b._id, status: 'draft', rev: b.rev }, { $set: { status: 'published', publishedAt: at, publishedBy: authorOf(ctx), gatesAtPublish: gs, manifest: { schema: 1, digest, signedAt: at }, updatedAt: at }, $inc: { rev: 1 } }, { session: s }); if (!r.modifiedCount) fail('CONFLICT');
    for (const l of b.lines) { await link(ctx, { projectId: p._id, from: { type: 'version', id: l.versionId, version: l.versionNumber }, rel: 'delivered_in', to: { type: 'release', id: b._id } }, s); for (const q of l.requirementIds) await link(ctx, { projectId: p._id, from: { type: 'requirement', id: q }, rel: 'delivered_in', to: { type: 'release', id: b._id } }, s); }
    if (b.supersedes) {
      const u = await R.updateOne({ _id: b.supersedes, status: 'published' }, { $set: { status: 'superseded', supersededBy: b._id, updatedAt: at } }, { session: s }); if (!u.modifiedCount) fail('CONFLICT', 'Gói cũ vừa được thay bằng gói khác.');
      await emit(ctx, { type: 'release.superseded', projectId: p._id, aggregate: { type: 'release', id: b.supersedes, revision: 3000 }, payload: { by: String(b._id) } }, s); await link(ctx, { projectId: p._id, from: { type: 'release', id: b._id }, rel: 'supersedes', to: { type: 'release', id: b.supersedes } }, s);
    }
    await emit(ctx, { type: 'release.published', projectId: p._id, aggregate: { type: 'release', id: b._id, revision: b.rev + 1 }, payload: { number: b.number, digest: digest.slice(0, 32) } }, s);
    await notify(ctx.ws, await projectClients(ctx.ws._id, p._id, undefined, s), { type: 'version', title: (b.supersedes ? 'Bản bàn giao mới, dùng bản này: ' : 'Gói bàn giao đã sẵn sàng: ') + b.title, body: p.name, href: '/p/' + ctx.ws.slug + '/projects/' + p._id + '/release/' + b._id, audience: 'client', projectId: p._id, key: 'release:' + b._id }, { session: s });
    await activity(ctx, { projectId: p._id, type: 'release.published', audience: 'client', text: 'Bàn giao gói BG-' + b.number + ': ' + b.title }, s);
    await auditCtx(ctx, 'release.published', i.id, { digest, lines: b.lines.length, required: b.policy.required }, s);
    return { number: b.number };
  }));
}
export async function cancelBundle(ctx: MemberCtx, i: { id: string }) { const b = await loadBundle(ctx, i.id); await loadProject(ctx, b.projectId, 'manage'); const r = await (await col('releaseBundles')).updateOne({ _id: b._id, status: 'draft' }, { $set: { status: 'canceled', updatedAt: new Date() }, $inc: { rev: 1 } }); if (!r.modifiedCount) fail('CONFLICT'); }
export async function bundles(ctx: Ctx, projectId: ObjectId) { return (await col('releaseBundles')).find({ workspaceId: ctx.ws._id, projectId, ...(ctx.kind === 'member' ? { status: { $ne: 'canceled' } } : { status: { $in: ['published', 'superseded'] } }) }).sort({ number: -1 }).limit(60).toArray(); }

// ── Access and receipts ─────────────────────────────────────────────────────
/** The project can require every original to go through a published bundle. Then a direct asset link is not enough. */
export async function releaseLock(d: Pick<Deliverable, '_id' | 'projectId' | 'workspaceId'>, versionId: ObjectId): Promise<string | null> {
  const p = await (await col('projects')).findOne({ _id: d.projectId }, { projection: { releaseOnly: 1 } });
  if (!p?.releaseOnly) return null;
  const b = await (await col('releaseBundles')).findOne({ workspaceId: d.workspaceId, projectId: d.projectId, status: 'published', lines: { $elemMatch: { deliverableId: d._id, versionId } } });
  if (!b) return 'Tệp gốc chỉ giao trong gói bàn giao đã phát hành.';
  // Payment and rights are policies of access, so they are checked again at each download.
  const bad = (await gates(b)).filter((g) => g.required && (g.key === 'payment' || g.key === 'rights' || g.key === 'approval') && g.state !== 'pass');
  return bad.length ? bad[0].label + ': ' + (bad[0].reason || 'chưa rõ') : null;
}
export async function setReleaseOnly(ctx: MemberCtx, i: { projectId: string; on: boolean }) { const p = await loadProject(ctx, i.projectId, 'manage'); await (await col('projects')).updateOne({ _id: p._id }, { $set: { releaseOnly: i.on } }); await auditCtx(ctx, 'release.policy', i.projectId, { releaseOnly: i.on }); }
/** Server decides from the manifest: the bundle id and line key in the request only select, they grant nothing. */
export async function grantLine(ctx: ClientCtx | MemberCtx, i: { bundleId: string; lineKey: string }): Promise<{ assetId: string; name: string }> {
  const b = await loadBundle(ctx, i.bundleId), l = b.lines.find((x) => x.key === i.lineKey) ?? fail('NOT_FOUND');
  if (ctx.kind === 'client') {
    if (b.status === 'superseded') fail('CONFLICT', 'Gói này đã được thay bằng bản mới. Dùng bản mới nhé.'); if (b.status !== 'published') fail('NOT_FOUND');
    const bad = (await gates(b)).filter((g) => g.required && ['payment', 'rights', 'approval'].includes(g.key) && g.state !== 'pass'); if (bad.length) fail('PAYMENT_PENDING', bad[0].label + ': ' + (bad[0].reason || 'chưa rõ'));
    await receipt(ctx, b, l.key, 'url_issued', 'server_grant');
  }
  return { assetId: String(l.assetId), name: l.displayName };
}
async function receipt(ctx: Ctx, b: ReleaseBundle, lineKey: string | null, kind: ReleaseReceipt['kind'], method: string) { await (await col('releaseReceipts')).insertOne({ _id: new ObjectId(), workspaceId: b.workspaceId, projectId: b.projectId, bundleId: b._id, lineKey, kind, actor: authorOf(ctx), at: new Date(), method, limits: LIMITS_TEXT[kind], ...stamp() }); }
export async function markStarted(ctx: ClientCtx, i: { bundleId: string; lineKey: string }) { const b = await loadBundle(ctx, i.bundleId); if (!b.lines.some((l) => l.key === i.lineKey)) fail('NOT_FOUND'); await receipt(ctx, b, i.lineKey, 'download_started', 'browser_click'); }
export const ackInput = z.object({ id: V.id, confirm: V.bool, opKey: V.opKey });
export async function acknowledge(ctx: ClientCtx, i: z.output<typeof ackInput>) {
  const b = await loadBundle(ctx, i.id); if (!i.confirm) fail('VALIDATION_ERROR', undefined, { confirm: 'Hãy xác nhận bạn đã nhận đủ tệp trong gói.' }); if (!clientRole(ctx, b.projectId, 'approve')) fail('FORBIDDEN', 'Cần người có quyền duyệt xác nhận.'); if (b.status !== 'published') fail('CONFLICT', 'Gói này đã được thay bằng bản mới.');
  await tx((s) => once('ack:' + i.id + ':' + String(ctx.user._id), i.opKey, {}, s, async () => {
    const C = await col('releaseReceipts'); if (await C.findOne({ bundleId: b._id, kind: 'acknowledged', 'actor.userId': ctx.user._id }, { session: s })) return;
    await C.insertOne({ _id: new ObjectId(), workspaceId: b.workspaceId, projectId: b.projectId, bundleId: b._id, lineKey: null, kind: 'acknowledged', actor: authorOf(ctx), at: new Date(), method: 'signed_in_confirmation', limits: LIMITS_TEXT.acknowledged, ...stamp() }, { session: s });
    await emit(ctx, { type: 'release.acknowledged', projectId: b.projectId, aggregate: { type: 'release', id: b._id, revision: 2000 + (await C.countDocuments({ bundleId: b._id, kind: 'acknowledged' }, { session: s })) } }, s);
    await notify(ctx.ws, await projectStaff(ctx.ws._id, b.projectId, s), { type: 'decision', title: 'Khách đã nhận gói: ' + b.title, body: '', href: '/w/' + ctx.ws.slug + '/projects/' + b.projectId + '/release/' + b._id, audience: 'internal', projectId: b.projectId, key: 'ack:' + b._id + ':' + ctx.user._id }, { session: s });
    await activity(ctx, { projectId: b.projectId, type: 'release.acknowledged', audience: 'client', text: 'Xác nhận đã nhận gói BG-' + b.number }, s); await auditCtx(ctx, 'release.acknowledged', i.id, {}, s);
  }));
}
export async function receipts(ctx: Ctx, bundleId: ObjectId) { return (await col('releaseReceipts')).find({ workspaceId: ctx.ws._id, bundleId }).sort({ at: -1 }).limit(100).toArray(); }

// ── Rights ──────────────────────────────────────────────────────────────────
export const rightsInput = z.object({ id: V.optId, projectId: V.id, deliverableId: V.optId, label: V.str(160, 3), claimant: V.str(120), source: V.optStr(200), license: V.optStr(200), channels: V.csv(), regions: V.csv(), startsAt: V.optDate, expiresAt: V.optDate, unknown: V.bool, note: V.optStr(600) });
/** What someone says about where a thing came from and how it may be used. Recorded, attributed, never certified. */
export async function declareRights(ctx: MemberCtx | ClientCtx, i: z.output<typeof rightsInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, ctx.kind === 'member' ? 'contribute' : 'view'); if (ctx.kind === 'client' && !clientRole(ctx, p._id, 'approve')) fail('FORBIDDEN');
  if (i.deliverableId && !(await (await col('deliverables')).findOne({ _id: oid(i.deliverableId), workspaceId: ctx.ws._id, projectId: p._id }))) fail('NOT_FOUND');
  const set = { deliverableId: i.deliverableId ? oid(i.deliverableId) : null, label: i.label, claimant: i.claimant, source: i.source, license: i.license, channels: i.channels, regions: i.regions, startsAt: V.deadline(i.startsAt, ctx.ws.timezone), expiresAt: V.deadline(i.expiresAt, ctx.ws.timezone), status: (i.unknown || !i.license ? 'unknown' : 'declared') as RightsDeclaration['status'], note: i.note, by: authorOf(ctx), remindedAt: null, updatedAt: new Date() }, R = await col('rightsDeclarations');
  if (i.id) { const r = await R.updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id, revokedAt: null, ...(ctx.kind === 'client' ? { 'by.userId': ctx.user._id } : {}) }, { $set: set }); if (!r.matchedCount) fail('NOT_FOUND'); return i.id; }
  const doc: RightsDeclaration = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, revokedAt: null, createdAt: new Date(), ...set }; await R.insertOne(doc); await auditCtx(ctx, 'rights.declared', String(doc._id), { status: doc.status }); return String(doc._id);
}
export async function revokeRights(ctx: MemberCtx, i: { id: string }) { const R = await col('rightsDeclarations'), r = (await R.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND'); await loadProject(ctx, r.projectId, 'manage'); await R.updateOne({ _id: r._id }, { $set: { revokedAt: new Date() } }); await auditCtx(ctx, 'rights.revoked', i.id); }
export async function rights(ctx: Ctx, projectId: ObjectId) { return (await col('rightsDeclarations')).find({ workspaceId: ctx.ws._id, projectId, revokedAt: null }).sort({ createdAt: -1 }).limit(200).toArray(); }
/** REL-06. Reminds from the entered date, once per declaration, 30 days ahead. It draws no legal conclusion. */
export async function remindRights(now = new Date()) {
  const R = await col('rightsDeclarations');
  for (const r of await R.find({ revokedAt: null, remindedAt: null, expiresAt: { $ne: null, $lte: new Date(+now + 30 * 86_400_000), $gt: now } }).limit(200).toArray()) {
    const ws = await (await col('workspaces')).findOne({ _id: r.workspaceId, status: 'active', isDemo: { $ne: true } }); if (!ws) continue;
    const u = await R.updateOne({ _id: r._id, remindedAt: null }, { $set: { remindedAt: now } }); if (!u.modifiedCount) continue;
    await notify(ws, await projectStaff(ws._id, r.projectId), { type: 'reminder', title: 'Quyền sử dụng sắp hết hạn: ' + r.label, body: '', href: '/w/' + ws.slug + '/projects/' + r.projectId + '/release', audience: 'internal', projectId: r.projectId, key: 'rights:' + r._id + ':' + (+r.expiresAt!) });
  }
}

// ── Evidence export (REL-07) ────────────────────────────────────────────────
export const TRUST = 'Digest là SHA-256 của manifest chuẩn hoá. Chữ ký là HMAC bằng khoá của máy chủ ClientSpace này: nó cho biết manifest còn khớp với bản máy chủ đã phát hành, không phải chữ ký số cá nhân, không phải blockchain, và người quản trị máy chủ vẫn có thể thay đổi hệ thống.';
export async function manifestExport(ctx: Ctx, id: string) {
  const b = await loadBundle(ctx, id); if (!b.manifest || !b.publishedAt) fail('CONFLICT', 'Gói chưa phát hành.');
  const body = canonical(b, b.publishedAt!), digest = sha256(body);
  return { schemaVersion: 1, digest, matchesPublished: digest === b.manifest!.digest, signature: hmac('release', digest), trust: TRUST, manifest: JSON.parse(body) as Record<string, unknown>, gatesAtPublish: b.gatesAtPublish.map((g) => ({ key: g.key, label: g.label, required: g.required, state: g.state })), supersededBy: b.supersededBy ? String(b.supersededBy) : null, receipts: (await receipts(ctx, b._id)).filter((r) => ctx.kind === 'member' || r.kind === 'acknowledged' || eq(r.actor.userId, ctx.kind === 'client' ? ctx.user._id : null)).map((r) => ({ kind: r.kind, by: r.actor.name, at: r.at, method: r.method, limits: r.limits })) };
}
export const verifyManifest = (digest: string, signature: string) => safeEqual(hmac('release', digest), signature);
