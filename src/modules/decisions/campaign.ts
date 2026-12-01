import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { AppError, fail, isDup } from '@/lib/errors';
import * as V from '@/lib/validate';
import { authorOf, loadProject, type Ctx, type MemberCtx } from '@/lib/context';
import type { Campaign, CampaignCell, CampaignComponent } from '@/lib/schema.v2';
import { reopen, requestReview } from '@/modules/proofing/review';
import { auditCtx, stamp } from '@/modules/ops/events';
import { emit } from './journal';
import { link } from './graph';

/** Every cell is its own deliverable with its own version and approval. A campaign is never approved as a whole. */
export const MAX_CELLS = 120;
const axis = (max: number) => z.preprocess((v) => (typeof v === 'string' ? v.split(/[\n,]/).map((x) => x.trim()).filter(Boolean) : v), z.array(z.string().max(40)).min(1, 'Cần ít nhất một giá trị.').max(max)).transform((a) => [...new Set(a)]);
export const campaignInput = z.object({ id: V.optId, projectId: V.id, rev: V.optInt().optional(), name: V.str(120, 3), goal: V.optStr(600), channels: axis(12), formats: axis(12), locales: axis(8), freezeReleased: V.bool.default(true), branches: V.lines(4, 160) });
const load = async (ctx: Ctx, id: string) => { const c = (isOid(id) ? await (await col('campaigns')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND'); await loadProject(ctx, c.projectId); return c; };
export async function saveCampaign(ctx: MemberCtx, i: z.output<typeof campaignInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'manage'), branches = i.branches.map((b, n) => { const [name, ...h] = b.split(':'); return { key: 'b' + (n + 1), name: name.trim(), hypothesis: h.join(':').trim(), status: 'open' as const }; }), nb = Math.max(1, branches.length), n = i.channels.length * i.formats.length * i.locales.length * nb;
  if (n > MAX_CELLS) fail('VALIDATION_ERROR', 'Ma trận có ' + n + ' ô, tối đa ' + MAX_CELLS + '. Bớt kênh, khổ hoặc ngôn ngữ.');
  return tx(async (s) => {
    const K = await col('campaigns'), set = { name: i.name, goal: i.goal, channels: i.channels, formats: i.formats, locales: i.locales, freezeReleased: i.freezeReleased, updatedAt: new Date() }; let id: ObjectId, keys = branches.map((b) => b.key);
    if (i.id) { const cur = await load(ctx, i.id); const r = await K.updateOne({ _id: cur._id, ...(i.rev != null ? { rev: i.rev } : {}) }, { $set: set, $inc: { rev: 1 } }, { session: s }); if (!r.modifiedCount) fail('CONFLICT'); id = cur._id; keys = cur.branches.map((b) => b.key); }
    else { const doc: Campaign = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, createdBy: ctx.user._id, rev: 0, branches, createdAt: new Date(), ...set }; await K.insertOne(doc, { session: s }); id = doc._id; }
    // Cells are rows to fill in, not files: nothing is generated. Existing cells are kept when an axis shrinks.
    for (const channel of i.channels) for (const format of i.formats) for (const locale of i.locales) for (const branch of keys.length ? keys : ['']) await (await col('campaignCells')).updateOne({ campaignId: id, channel, format, locale, branch }, { $setOnInsert: { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, deliverableId: null, ownerId: null, required: [], provided: [], frozen: false, rendition: null, note: '', ...stamp() } }, { upsert: true, session: s });
    await auditCtx(ctx, 'campaign.saved', String(id), { cells: n }, s); return String(id);
  });
}
export const cellInput = z.object({ id: V.id, deliverableId: V.optId, ownerId: V.optId, required: V.csv(), provided: V.csv(), note: V.optStr(300), rendition: V.optStr(40), renditionReviewed: V.bool.default(false) });
const PRESETS = ['thumb-480', 'preview-2000', 'video-720p'];
export async function saveCell(ctx: MemberCtx, i: z.output<typeof cellInput>) {
  const C = await col('campaignCells'), c = (isOid(i.id) ? await C.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND'); await loadProject(ctx, c.projectId, 'contribute');
  if (i.deliverableId && !(await (await col('deliverables')).findOne({ _id: oid(i.deliverableId), workspaceId: ctx.ws._id, projectId: c.projectId, deletedAt: null }))) fail('NOT_FOUND');
  if (i.deliverableId && (await C.findOne({ campaignId: c.campaignId, deliverableId: oid(i.deliverableId), _id: { $ne: c._id } }))) fail('CONFLICT', 'Sản phẩm này đã nằm ở ô khác. Mỗi ô cần bản riêng để duyệt riêng.');
  if (i.rendition && !PRESETS.includes(i.rendition)) fail('VALIDATION_ERROR', undefined, { rendition: 'Chỉ dùng biến thể có trong danh sách.' });
  await C.updateOne({ _id: c._id }, { $set: { deliverableId: i.deliverableId ? oid(i.deliverableId) : null, ownerId: i.ownerId ? oid(i.ownerId) : null, required: i.required, provided: i.provided, note: i.note, rendition: i.rendition ? { provider: 'app', preset: i.rendition, reviewed: i.renditionReviewed } : null, updatedAt: new Date() } });
  if (i.deliverableId) await link(ctx, { projectId: c.projectId, from: { type: 'cell', id: c._id }, rel: 'implements', to: { type: 'deliverable', id: oid(i.deliverableId) } });
}
export type CellState = 'empty' | 'missing' | 'working' | 'review' | 'changes' | 'approved' | 'blocked' | 'frozen';
export interface CellView { id: string; channel: string; format: string; locale: string; branch: string; state: CellState; version: number | null; reason: string; deliverableId: string | null; title: string; frozen: boolean; missing: string[]; owner: string; required: string[]; provided: string[]; note: string; rendition: CampaignCell['rendition'] }
/** CAM-06. State plus the reason in words. A client only gets cells whose deliverable has something published for them. */
export async function cells(ctx: Ctx, campaignId: string): Promise<{ campaign: Campaign; rows: CellView[]; total: number }> {
  const campaign = await load(ctx, campaignId), raw = await (await col('campaignCells')).find({ workspaceId: ctx.ws._id, campaignId: campaign._id }).sort({ channel: 1, format: 1, locale: 1 }).limit(MAX_CELLS * 2).toArray();
  const ds = await (await col('deliverables')).find({ workspaceId: ctx.ws._id, _id: { $in: raw.map((c) => c.deliverableId!).filter(Boolean) }, deletedAt: null }).toArray(), now = new Date(), rs = await (await col('rightsDeclarations')).find({ workspaceId: ctx.ws._id, projectId: campaign.projectId, revokedAt: null }).toArray(), us = await (await col('users')).find({ _id: { $in: raw.map((c) => c.ownerId!).filter(Boolean) } }, { projection: { name: 1 } }).toArray(), es = await (await col('dependencyEdges')).find({ workspaceId: ctx.ws._id, rel: 'blocks', 'to.id': { $in: raw.map((c) => c._id) } }).toArray();
  const rows = raw.filter((c) => ctx.kind === 'member' || (!!c.deliverableId && !!ds.find((d) => eq(d._id, c.deliverableId))?.publishedVersionNumber)).map((c): CellView => {
    const d = ds.find((x) => eq(x._id, c.deliverableId)), missing = c.required.filter((r) => !c.provided.includes(r)), my = rs.filter((r) => d && eq(r.deliverableId, d._id)), expired = my.some((r) => r.expiresAt && r.expiresAt <= now), unknown = my.some((r) => r.status === 'unknown'), blocked = es.filter((e) => eq(e.to.id, c._id)).length;
    let state: CellState = !d ? 'empty' : c.frozen ? 'frozen' : d.status === 'approved' ? 'approved' : d.status === 'in_review' ? 'review' : d.status === 'changes_requested' ? 'changes' : 'working', reason = !d ? 'Chưa gắn sản phẩm.' : '';
    if (d && !c.frozen) { if (missing.length) { state = 'missing'; reason = 'Thiếu: ' + missing.join(', '); } else if (expired || unknown) { state = 'blocked'; reason = expired ? 'Quyền sử dụng đã hết hạn.' : 'Quyền sử dụng chưa rõ.'; } else if (blocked && ctx.kind === 'member') { state = 'blocked'; reason = blocked + ' điều kiện đang chặn.'; } else if (c.rendition && !c.rendition.reviewed && d.status !== 'approved') reason = 'Biến thể tự co khổ, chưa được duyệt như một bản riêng.'; }
    return { id: String(c._id), channel: c.channel, format: c.format, locale: c.locale, branch: c.branch, state, version: d?.publishedVersionNumber ?? null, reason, deliverableId: d ? String(d._id) : null, title: d?.title ?? '', frozen: c.frozen, missing: ctx.kind === 'member' ? missing : [], owner: ctx.kind === 'member' ? us.find((u) => eq(u._id, c.ownerId))?.name ?? '' : '', required: c.required, provided: c.provided, note: ctx.kind === 'member' ? c.note : '', rendition: c.rendition ?? null };
  });
  return { campaign, rows, total: rows.length };
}
export async function campaigns(ctx: Ctx, projectId: ObjectId) { return (await col('campaigns')).find({ workspaceId: ctx.ws._id, projectId }).sort({ createdAt: -1 }).limit(20).toArray(); }

// ── Shared components and impact ────────────────────────────────────────────
export const componentInput = z.object({ id: V.optId, campaignId: V.id, name: V.str(80), kind: z.enum(['logo', 'copy', 'image', 'audio', 'other']), value: V.str(600), usedBy: V.ids, reason: V.optStr(300) });
/** Changing a shared part records a new version and lists the cells to look at again. It edits no file and cancels no approval. */
export async function saveComponent(ctx: MemberCtx, i: z.output<typeof componentInput>): Promise<string> {
  const k = await load(ctx, i.campaignId); await loadProject(ctx, k.projectId, 'manage');
  const P = await col('campaignComponents'), used = (await (await col('campaignCells')).find({ campaignId: k._id, _id: { $in: i.usedBy.map((x) => oid(x)) } }).toArray());
  if (!i.id) {
    const doc: CampaignComponent = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: k.projectId, campaignId: k._id, name: i.name, kind: i.kind, version: 1, value: i.value, history: [{ version: 1, value: i.value, by: authorOf(ctx), at: new Date(), reason: i.reason }], usedBy: used.map((c) => c._id), pendingImpact: null, ...stamp() }; await P.insertOne(doc);
    for (const c of used) await link(ctx, { projectId: k.projectId, from: { type: 'component', id: doc._id, version: 1 }, rel: 'affects', to: { type: 'cell', id: c._id }, visibility: 'internal' });
    return String(doc._id);
  }
  const cur = (await P.findOne({ _id: oid(i.id), campaignId: k._id })) ?? fail('NOT_FOUND'), changed = cur.value !== i.value; if (changed && i.reason.length < 3) fail('VALIDATION_ERROR', undefined, { reason: 'Ghi lý do đổi.' });
  const version = changed ? cur.version + 1 : cur.version, ds = await (await col('deliverables')).find({ _id: { $in: used.map((c) => c.deliverableId!).filter(Boolean) } }).toArray(), rel = await (await col('releaseBundles')).find({ workspaceId: ctx.ws._id, projectId: k.projectId, status: { $in: ['published', 'superseded'] }, 'lines.deliverableId': { $in: ds.map((d) => d._id) } }, { projection: { 'lines.deliverableId': 1 } }).toArray();
  const released = (id: ObjectId | null) => !!id && rel.some((b) => b.lines.some((l) => eq(l.deliverableId, id)));
  const pendingImpact = changed ? { version, by: authorOf(ctx), at: new Date(), cells: used.map((c) => { const frozen = c.frozen || (k.freezeReleased && released(c.deliverableId)); return { cellId: c._id, state: frozen ? ('frozen' as const) : ('review' as const), include: !frozen }; }) } : cur.pendingImpact ?? null;
  const r = await P.updateOne({ _id: cur._id, version: cur.version }, { $set: { name: i.name, kind: i.kind, value: i.value, version, usedBy: used.map((c) => c._id), pendingImpact, updatedAt: new Date() }, ...(changed ? { $push: { history: { version, value: i.value, by: authorOf(ctx), at: new Date(), reason: i.reason } } } : {}) }); if (!r.modifiedCount) fail('CONFLICT');
  if (changed) { await tx((s) => emit(ctx, { type: 'campaign.impact', projectId: k.projectId, aggregate: { type: 'component', id: cur._id, revision: version }, payload: { component: String(cur._id), cells: used.length } }, s)); await auditCtx(ctx, 'campaign.component_changed', i.id, { version, cells: used.length }); }
  for (const c of used) await link(ctx, { projectId: k.projectId, from: { type: 'component', id: cur._id, version }, rel: 'affects', to: { type: 'cell', id: c._id }, visibility: 'internal' });
  return i.id;
}
export const impactInput = z.object({ id: V.id, cellIds: V.ids, reason: V.str(300, 5), dismiss: V.bool.optional() });
/** The person in charge chooses which approved cells to open again. Frozen (released) ones are refused, whatever the request says. */
export async function applyImpact(ctx: MemberCtx, i: z.output<typeof impactInput>): Promise<{ reopened: number; kept: number }> {
  const P = await col('campaignComponents'), c = (isOid(i.id) ? await P.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND'); await loadProject(ctx, c.projectId, 'manage'); if (!c.pendingImpact) fail('CONFLICT');
  const ok = c.pendingImpact!.cells.filter((x) => x.state === 'review' && i.cellIds.includes(String(x.cellId))), cs = await (await col('campaignCells')).find({ _id: { $in: ok.map((x) => x.cellId) } }).toArray(); let reopened = 0;
  if (!i.dismiss) for (const x of cs) { if (!x.deliverableId) continue; const d = await (await col('deliverables')).findOne({ _id: x.deliverableId }); if (d?.status === 'approved') { try { await reopen(ctx, { deliverableId: String(d._id), reason: c.name + ' v' + c.version + ': ' + i.reason }); reopened++; } catch (e) { if (!(e instanceof AppError)) throw e; } } }
  await P.updateOne({ _id: c._id }, { $set: { pendingImpact: null, updatedAt: new Date() } }); await auditCtx(ctx, 'campaign.impact_applied', i.id, { reopened, chosen: ok.length, dismissed: !!i.dismiss });
  return { reopened, kept: c.pendingImpact!.cells.length - reopened };
}
export async function components(ctx: MemberCtx, campaignId: ObjectId) { return (await col('campaignComponents')).find({ workspaceId: ctx.ws._id, campaignId }).sort({ createdAt: 1 }).limit(60).toArray(); }
export const batchInput = z.object({ campaignId: V.id, cellIds: V.ids, reviewers: V.ids, message: V.optStr(500) });
/** CAM-04. One request per cell, one answer per cell. A refused cell changes nothing for the others. */
export async function batchReview(ctx: MemberCtx, i: z.output<typeof batchInput>): Promise<{ cell: string; ok: boolean; reason: string }[]> {
  const { campaign, rows } = await cells(ctx, i.campaignId); await loadProject(ctx, campaign.projectId, 'manage'); const out: { cell: string; ok: boolean; reason: string }[] = [];
  for (const id of i.cellIds) {
    const c = rows.find((r) => r.id === id); if (!c) { out.push({ cell: id, ok: false, reason: 'Không tìm thấy nội dung, hoặc bạn không có quyền xem.' }); continue; }
    const name = [c.channel, c.format, c.locale].join(' · '); if (!c.deliverableId || !c.version) { out.push({ cell: name, ok: false, reason: 'Chưa có bản gửi khách.' }); continue; } if (['missing', 'blocked', 'frozen', 'approved'].includes(c.state)) { out.push({ cell: name, ok: false, reason: c.reason || 'Không cần duyệt lại.' }); continue; }
    try { await requestReview(ctx, { deliverableId: c.deliverableId, versionNumber: c.version, reviewers: i.reviewers, policy: 'any', namedId: null, dueAt: null, message: i.message } as never); out.push({ cell: name, ok: true, reason: '' }); } catch (e) { if (!(e instanceof AppError)) throw e; out.push({ cell: name, ok: false, reason: e.message }); }
  }
  await auditCtx(ctx, 'campaign.batch_review', i.campaignId, { asked: i.cellIds.length, ok: out.filter((x) => x.ok).length }); return out;
}
export const branchInput = z.object({ campaignId: V.id, key: z.string().max(4), rationale: V.str(600, 5) });
export async function chooseBranch(ctx: MemberCtx, i: z.output<typeof branchInput>) {
  const k = await load(ctx, i.campaignId); await loadProject(ctx, k.projectId, 'manage'); if (!k.branches.some((b) => b.key === i.key)) fail('NOT_FOUND'); if (k.branches.some((b) => b.status === 'chosen')) fail('CONFLICT', 'Đã chọn một phương án. Nhánh cũ được giữ nguyên.');
  await (await col('campaigns')).updateOne({ _id: k._id, rev: k.rev }, { $set: { branches: k.branches.map((b) => ({ ...b, status: b.key === i.key ? ('chosen' as const) : ('dropped' as const), ...(b.key === i.key ? { by: authorOf(ctx), at: new Date(), rationale: i.rationale } : {}) })), updatedAt: new Date() }, $inc: { rev: 1 } }); await auditCtx(ctx, 'campaign.branch_chosen', i.campaignId, { key: i.key });
}
/** CAM-08. Can this deliverable be reused elsewhere, as far as declared rights say? Unknown is not a yes. */
export async function reuseCheck(ctx: MemberCtx, deliverableId: string, o: { channel: string; region: string }) {
  const d = (await (await col('deliverables')).findOne({ _id: oid(deliverableId), workspaceId: ctx.ws._id, deletedAt: null })) ?? fail('NOT_FOUND'); await loadProject(ctx, d.projectId); const rs = await (await col('rightsDeclarations')).find({ workspaceId: ctx.ws._id, projectId: d.projectId, revokedAt: null, $or: [{ deliverableId: null }, { deliverableId: d._id }] }).toArray(), now = new Date();
  const why: string[] = []; if (!rs.length) why.push('Chưa khai quyền.'); for (const r of rs) { if (r.status === 'unknown') why.push(r.label + ': chưa rõ.'); if (r.expiresAt && r.expiresAt <= now) why.push(r.label + ': đã hết hạn.'); if (r.channels.length && o.channel && !r.channels.includes(o.channel)) why.push(r.label + ': không ghi kênh ' + o.channel + '.'); if (r.regions.length && o.region && !r.regions.includes(o.region)) why.push(r.label + ': không ghi vùng ' + o.region + '.'); }
  return { state: why.length ? (rs.some((r) => r.expiresAt && r.expiresAt <= now) ? ('no' as const) : ('unknown' as const)) : ('declared_ok' as const), why };
}
export { isDup };
