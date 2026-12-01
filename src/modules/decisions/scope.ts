import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx, type Tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import { once } from '@/lib/guard';
import * as V from '@/lib/validate';
import { authorOf, loadProject, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { DeltaRow, Requirement, ScopeBaseline, ScopeItem, Source } from '@/lib/schema.v2';
import { nextNumber } from '@/modules/workspaces/service';
import { activity, auditCtx, notify, projectClients, projectStaff, stamp } from '@/modules/ops/events';
import { emit } from './journal';
import { link } from './graph';
import { clientAuthority, requireAuthority } from './authority';

// ── Requirements ────────────────────────────────────────────────────────────
/** Words nobody can check. Having one is not an error; it only means the requirement still needs a measurable criterion. */
const VAGUE = ['đẹp', 'nổi bật', 'hiện đại', 'sang trọng', 'chuyên nghiệp', 'ấn tượng', 'bắt mắt', 'tinh tế', 'trẻ trung', 'nhanh', 'sớm', 'hợp lý', 'phù hợp', 'vừa phải', 'to hơn', 'nhỏ hơn', 'đậm hơn', 'nhạt hơn', 'nice', 'modern', 'premium', 'clean', 'asap'];
export function unclearReasons(text: string, criteria: string[]): string[] {
  const out: string[] = [], has = (s: string) => VAGUE.filter((w) => new RegExp('(^|[^\\p{L}])' + w + '($|[^\\p{L}])', 'iu').test(s));
  if (!criteria.length) out.push('Chưa có tiêu chí kiểm tra.');
  const weak = criteria.filter((c) => has(c).length && !/\d/.test(c));
  if (weak.length) out.push('Tiêu chí còn cảm tính: ' + [...new Set(weak.flatMap(has))].join(', ') + '.');
  const w = has(text); if (w.length && !criteria.some((c) => /\d/.test(c) || !has(c).length)) out.push('Mô tả dùng từ chưa đo được: ' + w.join(', ') + '.');
  return out;
}
export const requirementInput = z.object({ id: V.optId, projectId: V.id, revision: V.optInt().optional(), text: V.str(600, 5), criteria: V.lines(12, 240), topic: z.string().trim().max(40).default('chung'), ownerId: V.optId, visibility: z.enum(['internal', 'client']).default('client'), sourceKind: z.enum(['manual', 'thread', 'request']).default('manual'), sourceId: V.optId, excerpt: V.optStr(400), reason: V.optStr(300) });
async function source(ctx: MemberCtx, projectId: ObjectId, i: z.output<typeof requirementInput>): Promise<Source> {
  if (i.sourceKind === 'thread' && i.sourceId) {
    const t = await (await col('threads')).findOne({ _id: oid(i.sourceId), workspaceId: ctx.ws._id, projectId, deletedAt: null }), c = t && (await (await col('comments')).findOne({ threadId: t._id }, { sort: { createdAt: 1 } }));
    if (!t || !c) fail('NOT_FOUND');
    if (t!.visibility === 'internal' && i.visibility === 'client') fail('VALIDATION_ERROR', undefined, { visibility: 'Nguồn là góp ý nội bộ nên yêu cầu phải để nội bộ.' });
    return { kind: 'thread', id: t!._id, excerpt: c!.body.slice(0, 400), version: t!.versionNumber ?? null, level: 'author_confirmed' };
  }
  if (i.sourceKind === 'request' && i.sourceId) { const r = await (await col('requests')).findOne({ _id: oid(i.sourceId), workspaceId: ctx.ws._id }); if (!r || !r.snapshot) fail('NOT_FOUND'); return { kind: 'request', id: r!._id, excerpt: i.excerpt || r!.title, version: null, level: 'author_confirmed' }; }
  return { kind: 'manual', id: null, excerpt: i.excerpt, version: null, level: 'imported' };
}
export async function saveRequirement(ctx: MemberCtx, i: z.output<typeof requirementInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'contribute'), R = await col('requirements'), unclear = unclearReasons(i.text, i.criteria);
  if (i.ownerId && !(await (await col('memberships')).findOne({ workspaceId: ctx.ws._id, userId: oid(i.ownerId), status: 'active' }))) fail('VALIDATION_ERROR', undefined, { ownerId: 'Người này không còn trong workspace.' });
  const set = { text: i.text, criteria: i.criteria, topic: i.topic || 'chung', ownerId: i.ownerId ? oid(i.ownerId) : null, visibility: i.visibility, unclear, status: (unclear.length ? 'needs_clarity' : 'active') as Requirement['status'], updatedAt: new Date() };
  return tx(async (s) => {
    const rev = async (id: ObjectId, revision: number, reason: string) => (await col('requirementRevisions')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, requirementId: id, revision, text: i.text, criteria: i.criteria, visibility: i.visibility, by: authorOf(ctx), reason, ...stamp() }, { session: s });
    if (i.id) {
      const cur = (await R.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id }, { session: s })) ?? fail('NOT_FOUND');
      if (['superseded', 'withdrawn'].includes(cur.status)) fail('CONFLICT', 'Yêu cầu này không còn hiệu lực.');
      const r = await R.updateOne({ _id: cur._id, revision: i.revision ?? cur.revision }, { $set: set, $inc: { revision: 1 } }, { session: s });
      if (!r.modifiedCount) fail('CONFLICT');
      await rev(cur._id, cur.revision + 1, i.reason); await emit(ctx, { type: 'requirement.saved', projectId: p._id, aggregate: { type: 'requirement', id: cur._id, revision: cur.revision + 1 }, payload: { number: cur.number, status: set.status } }, s);
      await auditCtx(ctx, 'requirement.revised', String(cur._id), { revision: cur.revision + 1 }, s);
      return i.id;
    }
    const doc: Requirement = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, number: await nextNumber(ctx.ws._id, 'requirement:' + p._id, s), source: await source(ctx, p._id, i), revision: 1, createdBy: ctx.user._id, agreedRevision: null, createdAt: new Date(), ...set };
    await R.insertOne(doc, { session: s }); await rev(doc._id, 1, '');
    if (doc.source.kind === 'thread') await link(ctx, { projectId: p._id, from: { type: 'requirement', id: doc._id }, rel: 'derived_from', to: { type: 'thread', id: doc.source.id! }, visibility: doc.visibility }, s);
    await emit(ctx, { type: 'requirement.saved', projectId: p._id, aggregate: { type: 'requirement', id: doc._id, revision: 1 }, payload: { number: doc.number, status: doc.status } }, s);
    await auditCtx(ctx, 'requirement.created', String(doc._id), { number: doc.number }, s);
    return String(doc._id);
  });
}
export async function withdrawRequirement(ctx: MemberCtx, i: { id: string; reason: string }) {
  const R = await col('requirements'), r = (isOid(i.id) ? await R.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  await loadProject(ctx, r.projectId, 'manage');
  if (r.agreedRevision) fail('CONFLICT', 'Yêu cầu đã nằm trong phạm vi hai bên chốt. Gửi phương án thay đổi thay vì gỡ.');
  await R.updateOne({ _id: r._id }, { $set: { status: 'withdrawn', updatedAt: new Date() }, $inc: { revision: 1 } }); await auditCtx(ctx, 'requirement.withdrawn', i.id, { reason: i.reason });
}
export async function requirements(ctx: Ctx, projectId: ObjectId) {
  return (await col('requirements')).find({ workspaceId: ctx.ws._id, projectId, status: { $nin: ['withdrawn', 'superseded'] }, ...(ctx.kind === 'member' ? {} : { visibility: 'client' }) }).sort({ number: 1 }).limit(300).toArray();
}
export async function requirementHistory(ctx: Ctx, id: string) {
  const r = (isOid(id) ? await (await col('requirements')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  await loadProject(ctx, r.projectId); if (ctx.kind !== 'member' && r.visibility === 'internal') fail('NOT_FOUND');
  return (await col('requirementRevisions')).find({ requirementId: r._id, ...(ctx.kind === 'member' ? {} : { visibility: 'client' }) }).sort({ revision: -1 }).limit(50).toArray();
}

// ── Baseline ────────────────────────────────────────────────────────────────
const item = z.object({ key: z.string().max(24).default(''), name: V.str(120), format: z.string().trim().max(60).default(''), quantity: V.int(1, 10_000), durationSec: V.optInt(0, 86_400).default(null), languages: z.preprocess((v) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : v ?? []), z.array(z.string().max(20)).max(20)), license: z.string().trim().max(120).default('') });
export const itemsField = z.array(item).min(1, 'Cần ít nhất một đầu ra.').max(60);
/** A new output never borrows the key of an agreed one, or adding something would read as renaming something else. */
export const withKeys = (xs: z.output<typeof itemsField>, taken: string[] = []): ScopeItem[] => { const used = new Set([...taken, ...xs.map((x) => x.key).filter(Boolean)]), seen = new Set<string>(); let n = 0; return xs.map((x) => { let k = x.key && !seen.has(x.key) ? x.key : ''; while (!k) { const c = 'i' + ++n; if (!used.has(c)) k = c; } used.add(k); seen.add(k); return { ...x, key: k }; }); };
export const baselineInput = z.object({ id: V.optId, projectId: V.id, rev: V.optInt().optional(), items: itemsField, requirementIds: V.ids, revisionCap: V.int(0, 50), deadline: V.optDate, notes: V.optStr(3000) });
export const loadBaseline = async (ctx: Ctx, id: string, s?: Tx) => { const b = (isOid(id) ? await (await col('scopeBaselines')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }, { session: s }) : null) ?? fail('NOT_FOUND'); await loadProject(ctx, b.projectId); if (ctx.kind !== 'member' && ['draft', 'canceled'].includes(b.status)) fail('NOT_FOUND'); return b; };
export const activeBaseline = async (workspaceId: ObjectId, projectId: ObjectId, s?: Tx) => (await col('scopeBaselines')).findOne({ workspaceId, projectId, status: 'active' }, { session: s });
async function nextRevision(workspaceId: ObjectId, projectId: ObjectId, s: Tx) { const b = await (await col('scopeBaselines')).findOne({ workspaceId, projectId }, { sort: { revision: -1 }, projection: { revision: 1 }, session: s }); return (b?.revision ?? 0) + 1; }
export { nextRevision };
export async function saveBaseline(ctx: MemberCtx, i: z.output<typeof baselineInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'manage'), B = await col('scopeBaselines'), items = withKeys(i.items);
  const rs = await (await col('requirements')).find({ workspaceId: ctx.ws._id, projectId: p._id, _id: { $in: i.requirementIds.map((x) => oid(x)) }, visibility: 'client', status: { $in: ['active', 'needs_clarity'] } }).sort({ number: 1 }).toArray();
  const set = { items, requirements: rs.map((r) => ({ id: r._id, number: r.number, text: r.text, criteria: r.criteria, revision: r.revision })), revisionCap: i.revisionCap, deadline: V.deadline(i.deadline, ctx.ws.timezone), notes: i.notes, updatedAt: new Date() };
  if (i.id) { const r = await B.updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id, status: 'draft', ...(i.rev != null ? { rev: i.rev } : {}) }, { $set: set, $inc: { rev: 1 } }); if (!r.matchedCount) fail('CONFLICT', 'Chỉ sửa được bản nháp.'); return i.id; }
  return tx(async (s) => {
    if (await B.findOne({ workspaceId: ctx.ws._id, projectId: p._id, status: { $in: ['draft', 'sent'] } }, { session: s })) fail('CONFLICT', 'Đang có một bản phạm vi chưa chốt.');
    if (await B.findOne({ workspaceId: ctx.ws._id, projectId: p._id, status: 'active', unconfirmed: false }, { session: s })) fail('CONFLICT', 'Phạm vi đã chốt. Muốn đổi, gửi khách một phương án thay đổi.');
    const doc: ScopeBaseline = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, revision: await nextRevision(ctx.ws._id, p._id, s), status: 'draft', currency: p.currency, feeMinor: null, origin: 'manual', unconfirmed: false, createdBy: ctx.user._id, rev: 0, createdAt: new Date(), ...set };
    await B.insertOne(doc, { session: s }); await auditCtx(ctx, 'baseline.drafted', String(doc._id), { revision: doc.revision }, s);
    return String(doc._id);
  });
}
/** Existing projects start from what is already known, plainly marked as nobody's agreement. */
export async function importBaseline(ctx: MemberCtx, i: { projectId: string }): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'manage'), B = await col('scopeBaselines');
  const ds = await (await col('deliverables')).find({ workspaceId: ctx.ws._id, projectId: p._id, deletedAt: null }).sort({ order: 1 }).limit(60).toArray();
  if (!ds.length) fail('VALIDATION_ERROR', 'Dự án chưa có sản phẩm nào để lập phạm vi.');
  return tx(async (s) => {
    if (await B.findOne({ workspaceId: ctx.ws._id, projectId: p._id, status: { $in: ['draft', 'sent', 'active'] } }, { session: s })) fail('CONFLICT', 'Dự án đã có bản phạm vi.');
    const doc: ScopeBaseline = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, revision: await nextRevision(ctx.ws._id, p._id, s), status: 'draft', items: ds.map((d, n) => ({ key: 'i' + (n + 1), name: d.title, format: d.kind === 'video' ? 'Video' : d.kind === 'raw' ? 'PDF' : 'Ảnh', quantity: 1, durationSec: null, languages: [], license: '' })), requirements: [], revisionCap: p.revisionCap, deadline: p.dueAt ?? null, currency: p.currency, feeMinor: null, notes: '', origin: 'legacy', unconfirmed: true, createdBy: ctx.user._id, rev: 0, ...stamp() };
    await B.insertOne(doc, { session: s }); await emit(ctx, { type: 'baseline.imported', projectId: p._id, aggregate: { type: 'baseline', id: doc._id, revision: 0 }, payload: { revision: doc.revision }, imported: true }, s);
    await auditCtx(ctx, 'baseline.imported', String(doc._id), { items: doc.items.length }, s);
    return String(doc._id);
  });
}
export async function sendBaseline(ctx: MemberCtx, i: { id: string; cancel?: boolean }) {
  const b = await loadBaseline(ctx, i.id), p = await loadProject(ctx, b.projectId, 'manage');
  await tx(async (s) => {
    const r = await (await col('scopeBaselines')).updateOne({ _id: b._id, status: i.cancel ? { $in: ['draft', 'sent'] } : 'draft' }, { $set: { status: i.cancel ? 'canceled' : 'sent', ...(i.cancel ? {} : { sentAt: new Date() }), updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    if (!i.cancel) {
      await emit(ctx, { type: 'baseline.sent', projectId: p._id, aggregate: { type: 'baseline', id: b._id, revision: b.rev + 1 }, payload: { revision: b.revision } }, s);
      await notify(ctx.ws, await projectClients(ctx.ws._id, p._id, 'approve', s), { type: 'review_requested', title: 'Cần bạn chốt phạm vi: ' + p.name, body: '', href: '/p/' + ctx.ws.slug + '/projects/' + p._id + '/scope', audience: 'client', projectId: p._id, key: 'bl:' + b._id + ':' + (b.rev + 1) }, { session: s });
      await activity(ctx, { projectId: p._id, type: 'baseline.sent', audience: 'client', text: 'Gửi phạm vi r' + b.revision }, s);
    }
    await auditCtx(ctx, i.cancel ? 'baseline.canceled' : 'baseline.sent', i.id, { revision: b.revision }, s);
  });
}
export const BASELINE_TERMS = 'Tôi xác nhận phạm vi này là căn cứ làm việc. Thay đổi sau này cần một phương án được hai bên chấp thuận. Đây là xác nhận công việc, không thay chữ ký số.';
export const decideBaselineInput = z.object({ id: V.id, rev: V.int(0), accept: V.bool, confirm: V.bool, note: V.optStr(1000), opKey: V.opKey });
export async function decideBaseline(ctx: ClientCtx, i: z.output<typeof decideBaselineInput>) {
  if (i.accept && !i.confirm) fail('VALIDATION_ERROR', undefined, { confirm: 'Hãy xác nhận bạn đã xem phạm vi.' });
  const b0 = await loadBaseline(ctx, i.id), p = await loadProject(ctx, b0.projectId);
  await tx((s) => once('baseline:' + i.id, i.opKey, { rev: i.rev, accept: i.accept, by: String(ctx.user._id) }, s, async () => {
    const x = { session: s }, B = await col('scopeBaselines'), b = (await B.findOne({ _id: b0._id }, x))!;
    if (b.status !== 'sent' || b.rev !== i.rev) fail('CONFLICT', 'Bản phạm vi vừa thay đổi. Xem lại trước khi chốt.');
    const a = await requireAuthority(ctx, p._id, 'scope', {}, s);
    if (!i.accept) { await B.updateOne({ _id: b._id, rev: b.rev }, { $set: { status: 'declined', declined: { by: authorOf(ctx), at: new Date(), note: i.note }, updatedAt: new Date() }, $inc: { rev: 1 } }, x); await emit(ctx, { type: 'baseline.declined', projectId: p._id, aggregate: { type: 'baseline', id: b._id, revision: b.rev + 1 }, payload: { revision: b.revision } }, s); }
    else {
      await B.updateMany({ workspaceId: ctx.ws._id, projectId: p._id, status: 'active' }, { $set: { status: 'superseded', updatedAt: new Date() } }, x);
      const r = await B.updateOne({ _id: b._id, rev: b.rev, status: 'sent' }, { $set: { status: 'active', unconfirmed: false, acceptance: { by: authorOf(ctx), contactId: a.contactId, at: new Date(), terms: BASELINE_TERMS, capability: a.capability }, updatedAt: new Date() }, $inc: { rev: 1 } }, x);
      if (!r.modifiedCount) fail('CONFLICT');
      await applyBaseline(ctx, p._id, b, s);
      await emit(ctx, { type: 'baseline.accepted', projectId: p._id, aggregate: { type: 'baseline', id: b._id, revision: b.rev + 1 }, payload: { revision: b.revision, origin: b.origin } }, s);
    }
    await notify(ctx.ws, await projectStaff(ctx.ws._id, p._id, s), { type: 'decision', title: (i.accept ? 'Khách đã chốt phạm vi: ' : 'Khách chưa đồng ý phạm vi: ') + p.name, body: i.note, href: '/w/' + ctx.ws.slug + '/projects/' + p._id + '/scope', audience: 'internal', projectId: p._id, key: 'bld:' + b._id + ':' + b.rev }, { session: s });
    await activity(ctx, { projectId: p._id, type: i.accept ? 'baseline.accepted' : 'baseline.declined', audience: 'client', text: (i.accept ? 'Chốt phạm vi r' : 'Chưa đồng ý phạm vi r') + b.revision }, s);
    await auditCtx(ctx, i.accept ? 'baseline.accepted' : 'baseline.declined', i.id, { revision: b.revision, capability: a.capability }, s);
  }));
}
/** Pointer, agreed revisions and links for a baseline that just became active. */
export async function applyBaseline(ctx: Ctx, projectId: ObjectId, b: Pick<ScopeBaseline, '_id' | 'revision' | 'requirements'>, s: Tx) {
  const r = await (await col('projects')).updateOne({ _id: projectId, $or: [{ baselineRevision: { $exists: false } }, { baselineRevision: { $lt: b.revision } }] }, { $set: { baselineRevision: b.revision, updatedAt: new Date() } }, { session: s });
  if (!r.modifiedCount) fail('CONFLICT');
  for (const q of b.requirements) { await (await col('requirements')).updateOne({ _id: q.id, workspaceId: ctx.ws._id }, { $set: { agreedRevision: q.revision, 'source.level': 'agreed' } }, { session: s }); await link(ctx, { projectId, from: { type: 'requirement', id: q.id, version: q.revision }, rel: 'included_in', to: { type: 'baseline', id: b._id, version: b.revision } }, s); }
}
/** Client view: agreed or proposed scope only. */
export async function scopeView(ctx: Ctx, projectId: ObjectId) {
  const bs = await (await col('scopeBaselines')).find({ workspaceId: ctx.ws._id, projectId, ...(ctx.kind === 'member' ? {} : { status: { $in: ['sent', 'active', 'superseded', 'declined'] } }) }).sort({ revision: -1 }).limit(40).toArray();
  const pending = bs.find((b) => b.status === 'sent') ?? null, rs = await requirements(ctx, projectId);
  return { active: bs.find((b) => b.status === 'active') ?? null, pending, draft: ctx.kind === 'member' ? bs.find((b) => b.status === 'draft') ?? null : null, history: bs.filter((b) => ['superseded', 'declined'].includes(b.status)), requirements: rs, authority: ctx.kind === 'client' && pending ? await clientAuthority(ctx, projectId, 'scope') : null };
}

// ── Delta ───────────────────────────────────────────────────────────────────
const show = (v: unknown) => (v == null || v === '' ? '—' : Array.isArray(v) ? (v.length ? [...v].sort().join(', ') : '—') : String(v));
/** Structured difference only. It says what changed, never whether that is in scope: a person does that. */
export function delta(from: ScopeItem[], to: ScopeItem[]): DeltaRow[] {
  const out: DeltaRow[] = [];
  for (const b of to) {
    const a = from.find((x) => x.key === b.key);
    if (!a) { out.push({ key: b.key, name: b.name, field: 'added', from: '—', to: [b.quantity + '×', b.name, b.format].filter(Boolean).join(' ') }); continue; }
    for (const f of ['name', 'format', 'quantity', 'durationSec', 'languages', 'license'] as const) if (show(a[f]) !== show(b[f])) out.push({ key: b.key, name: b.name, field: f, from: show(a[f]), to: show(b[f]) });
  }
  for (const a of from) if (!to.some((b) => b.key === a.key)) out.push({ key: a.key, name: a.name, field: 'removed', from: [a.quantity + '×', a.name, a.format].filter(Boolean).join(' '), to: '—' });
  return out;
}
export { eq, isDup };
