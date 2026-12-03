import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, type Tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import * as V from '@/lib/validate';
import { authorOf, clientRole, loadProject, type Ctx, type MemberCtx } from '@/lib/context';
import type { DependencyEdge, EdgeRel, NodeType } from '@/lib/schema.v2';
import { auditCtx, stamp } from '@/modules/ops/events';

/**
 * Typed links inside one project. Reading a link means being allowed to read both ends: every node goes through
 * resolve(), so a hidden node leaves no name, count or gap. `affects` is information; only `blocks` blocks, and it may
 * not form a cycle.
 */
export const RELS: EdgeRel[] = ['derived_from', 'included_in', 'decides', 'implements', 'verified_by', 'delivered_in', 'affects', 'blocks', 'supersedes', 'feedback_on', 'depends_on'];
export const REL_LABEL: Record<EdgeRel, string> = { derived_from: 'bắt nguồn từ', included_in: 'nằm trong', decides: 'chốt cho', implements: 'thực hiện', verified_by: 'được kiểm ở', delivered_in: 'bàn giao trong', affects: 'ảnh hưởng tới', blocks: 'chặn', supersedes: 'thay thế', feedback_on: 'góp ý về', depends_on: 'phụ thuộc' };
export const NODE_LABEL: Record<NodeType, string> = { requirement: 'Yêu cầu', baseline: 'Phạm vi đã chốt', decision: 'Quyết định', offer: 'Phương án', issue: 'Vấn đề', thread: 'Góp ý', deliverable: 'Sản phẩm', version: 'Phiên bản', release: 'Bàn giao', task: 'Việc', rule: 'Quy tắc', cell: 'Ô chiến dịch', component: 'Thành phần chung' };
export const LIMITS = { depth: 8, nodes: 250 };
export interface Node { type: NodeType; id: string; title: string; href: string; state: string; internal: boolean }

/** null = does not exist, belongs elsewhere, or this viewer may not see it. Callers cannot tell which. */
export async function resolve(ctx: Ctx, projectId: ObjectId, type: NodeType, id: ObjectId, s?: Tx): Promise<Node | null> {
  const w = { _id: id, workspaceId: ctx.ws._id, projectId }, member = ctx.kind === 'member', base = (member ? '/w/' : '/p/') + ctx.ws.slug + '/projects/' + projectId;
  const n = (title: string, href: string, state = '', internal = false): Node | null => (internal && !member ? null : { type, id: String(id), title, href, state, internal });
  const o = { session: s };
  switch (type) {
    case 'requirement': { const r = await (await col('requirements')).findOne(w, o); return r && n('YC-' + r.number + ' · ' + r.text.slice(0, 90), base + '/scope#yc-' + r.number, r.status, r.visibility === 'internal'); }
    case 'baseline': { const b = await (await col('scopeBaselines')).findOne(w, o); return b && n('Phạm vi r' + b.revision, base + '/scope', b.status, ['draft', 'canceled'].includes(b.status)); }
    case 'decision': { const d = await (await col('decisionRecords')).findOne(w, o); return d && n('QĐ-' + d.number + ' · ' + d.question.slice(0, 90), base + '/decisions#qd-' + d.number, d.status, d.visibility === 'internal'); }
    case 'offer': { const f = await (await col('changeOffers')).findOne(w, o); return f && n('PA-' + f.number + ' · ' + f.title, base + '/offers/' + id, f.status, ['draft', 'canceled'].includes(f.status)); }
    case 'issue': { const x = await (await col('feedbackIssues')).findOne(w, o); return x && n('VĐ-' + x.number + ' · ' + x.title, member ? base + '/decisions#vd-' + x.number : base + '/issues/' + id, x.status, ['open', 'dropped'].includes(x.status)); }
    case 'thread': { const t = await (await col('threads')).findOne({ ...w, deletedAt: null }, o); return t && n('Góp ý #' + t.number, t.deliverableId ? base + '/d/' + t.deliverableId + '?v=' + t.versionNumber + '&thread=' + id : base + '/discussion', t.status, t.visibility === 'internal'); }
    case 'deliverable': { const d = await (await col('deliverables')).findOne({ ...w, deletedAt: null }, o); return d && n(d.title, base + '/d/' + id, d.status, !d.publishedVersionNumber); }
    case 'version': { const v = await (await col('assetVersions')).findOne(w, o), d = v && (await (await col('deliverables')).findOne({ _id: v.deliverableId, deletedAt: null }, o)); return v && d ? n(d.title + ' v' + v.number, base + '/d/' + d._id + '?v=' + v.number, v.status, !v.publishedAt) : null; }
    case 'release': { const r = await (await col('releaseBundles')).findOne(w, o); return r && n('BG-' + r.number + ' · ' + r.title, base + '/release/' + id, r.status, ['draft', 'canceled'].includes(r.status)); }
    case 'task': { const t = await (await col('tasks')).findOne(w, o); return t && n(t.title, base + '/tasks', t.status, true); }
    case 'cell': { const c = await (await col('campaignCells')).findOne(w, o); const d = c?.deliverableId ? await (await col('deliverables')).findOne({ _id: c.deliverableId, deletedAt: null }, o) : null; return c && n([c.channel, c.format, c.locale].join(' · '), base + '/campaign', '', !d?.publishedVersionNumber); }
    case 'component': { const c = await (await col('campaignComponents')).findOne(w, o); return c && n(c.name + ' v' + c.version, base + '/campaign', '', true); }
    case 'rule': { const r = await (await col('brandRules')).findOne({ _id: id, workspaceId: ctx.ws._id }, o), p = r && (await (await col('projects')).findOne({ _id: projectId, orgId: r.orgId }, o)); return r && p ? n(r.text.slice(0, 90), member ? '/w/' + ctx.ws.slug + '/clients/' + r.orgId + '/rules' : '/p/' + ctx.ws.slug + '/rules', r.status, r.status === 'draft' && !member) : null; }
  }
}
export const edgeInput = z.object({ projectId: V.id, fromType: z.string().max(20), fromId: V.id, rel: z.enum(RELS as [EdgeRel, ...EdgeRel[]]), toType: z.string().max(20), toId: V.id, visibility: z.enum(['internal', 'client']).default('client'), note: V.optStr(200) });
const isType = (t: string): t is NodeType => t in NODE_LABEL;
/** True when `to` already reaches `from` through blocks. A search that hits its limit is not a "no". */
async function closesCycle(workspaceId: ObjectId, from: ObjectId, to: ObjectId, s?: Tx): Promise<'no' | 'yes' | 'unknown'> {
  const E = await col('dependencyEdges'), seen = new Set([String(to)]); let front = [to];
  for (let d = 0; d < 24 && front.length; d++) {
    if (front.some((x) => eq(x, from))) return 'yes';
    const next = await E.find({ workspaceId, rel: 'blocks', 'from.id': { $in: front } }, { session: s, projection: { 'to.id': 1 } }).limit(500).toArray();
    front = next.map((e) => e.to.id).filter((x) => !seen.has(String(x)) && seen.add(String(x)));
    if (seen.size > 500) return 'unknown';
  }
  return front.length ? 'unknown' : 'no';
}
export async function link(ctx: Ctx, e: { projectId: ObjectId; from: { type: NodeType; id: ObjectId; version?: number | null }; rel: EdgeRel; to: { type: NodeType; id: ObjectId; version?: number | null }; visibility?: 'internal' | 'client'; note?: string }, s?: Tx) {
  const doc: DependencyEdge = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: e.projectId, from: e.from, rel: e.rel, to: e.to, visibility: e.visibility ?? 'client', by: authorOf(ctx), note: e.note ?? '', ...stamp() };
  // Upsert, so a repeated command inside a transaction is harmless.
  await (await col('dependencyEdges')).updateOne({ workspaceId: ctx.ws._id, 'from.type': e.from.type, 'from.id': e.from.id, rel: e.rel, 'to.type': e.to.type, 'to.id': e.to.id }, { $setOnInsert: doc }, { upsert: true, session: s });
}
export async function addEdge(ctx: MemberCtx, i: z.output<typeof edgeInput>) {
  const p = await loadProject(ctx, i.projectId, 'contribute');
  if (!isType(i.fromType) || !isType(i.toType) || i.fromId === i.toId) fail('VALIDATION_ERROR', 'Liên kết không hợp lệ.');
  const [a, b] = await Promise.all([resolve(ctx, p._id, i.fromType as NodeType, oid(i.fromId)), resolve(ctx, p._id, i.toType as NodeType, oid(i.toId))]);
  if (!a || !b) fail('NOT_FOUND');
  if (i.rel === 'blocks') { const c = await closesCycle(ctx.ws._id, oid(i.fromId), oid(i.toId)); if (c === 'yes') fail('CONFLICT', 'Quan hệ chặn này tạo thành vòng lặp.'); if (c === 'unknown') fail('CONFLICT', 'Chuỗi phụ thuộc quá dài để kiểm tra, nên chưa tạo quan hệ chặn.'); }
  try { await link(ctx, { projectId: p._id, from: { type: i.fromType as NodeType, id: oid(i.fromId) }, rel: i.rel, to: { type: i.toType as NodeType, id: oid(i.toId) }, visibility: a!.internal || b!.internal ? 'internal' : i.visibility, note: i.note }); } catch (e) { if (!isDup(e)) throw e; }
  await auditCtx(ctx, 'graph.linked', i.projectId, { rel: i.rel, from: i.fromType, to: i.toType });
}
export async function removeEdge(ctx: MemberCtx, i: { id: string }) {
  const E = await col('dependencyEdges'), e = (isOid(i.id) ? await E.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  await loadProject(ctx, e.projectId, 'contribute'); await E.deleteOne({ _id: e._id }); await auditCtx(ctx, 'graph.unlinked', String(e.projectId), { rel: e.rel });
}
export interface Hop { id: string; rel: EdgeRel; dir: 'out' | 'in'; node: Node; depth: number; note: string }
/** Breadth-first from one node, both directions, at most LIMITS. `partial` means the walk stopped early and says nothing about the rest. */
export async function trail(ctx: Ctx, projectId: string, type: string, id: string, o: { depth?: number; rels?: EdgeRel[]; dir?: 'out' | 'in' | 'both' } = {}): Promise<{ root: Node; hops: Hop[]; partial: boolean }> {
  const p = await loadProject(ctx, projectId);
  if (!isType(type) || !isOid(id)) fail('NOT_FOUND');
  const root = (await resolve(ctx, p._id, type as NodeType, oid(id))) ?? fail('NOT_FOUND'), E = await col('dependencyEdges'), seen = new Set([id]), hops: Hop[] = [];
  let front = [id], partial = false; const max = Math.min(o.depth ?? 3, LIMITS.depth), dir = o.dir ?? 'both';
  for (let d = 1; d <= max && front.length; d++) {
    const f = front.map((x) => oid(x));
    const es = await E.find({ workspaceId: ctx.ws._id, projectId: p._id, ...(ctx.kind === 'member' ? {} : { visibility: 'client' }), ...(o.rels ? { rel: { $in: o.rels } } : {}), $or: [...(dir !== 'in' ? [{ 'from.id': { $in: f } }] : []), ...(dir !== 'out' ? [{ 'to.id': { $in: f } }] : [])] }).limit(LIMITS.nodes + 1).toArray();
    const next: string[] = [];
    for (const e of es) {
      const out = front.includes(String(e.from.id)) && dir !== 'in', far = out ? e.to : e.from;
      if (seen.has(String(far.id))) continue;
      if (hops.length >= LIMITS.nodes) { partial = true; break; }
      seen.add(String(far.id));
      const node = await resolve(ctx, p._id, far.type, far.id);
      if (!node) continue; // hidden: not shown, not counted, not walked through
      hops.push({ id: String(e._id), rel: e.rel, dir: out ? 'out' : 'in', node, depth: d, note: ctx.kind === 'member' ? e.note : '' }); next.push(node.id);
    }
    front = next; if (d === max && front.length) { const more = await E.findOne({ workspaceId: ctx.ws._id, projectId: p._id, 'from.id': { $in: front.map((x) => oid(x)) } }, { projection: { _id: 1 } }); if (more) partial = true; }
  }
  return { root, hops, partial };
}
/** What a new decision may touch. It only lists things to look at again: nothing is cancelled, reopened or approved. */
export async function impact(ctx: MemberCtx, i: { projectId: string; type: string; id: string }) {
  const t = await trail(ctx, i.projectId, i.type, i.id, { depth: LIMITS.depth, dir: 'out', rels: ['affects', 'blocks', 'supersedes', 'decides', 'implements', 'included_in', 'delivered_in'] });
  const g = (r: EdgeRel[]) => t.hops.filter((h) => r.includes(h.rel));
  return { partial: t.partial, affects: g(['affects', 'decides', 'implements', 'included_in', 'delivered_in']), blocks: g(['blocks']), supersedes: g(['supersedes']) };
}
export const readable = (ctx: Ctx, projectId: ObjectId) => ctx.kind === 'member' || clientRole(ctx, projectId, 'view');
