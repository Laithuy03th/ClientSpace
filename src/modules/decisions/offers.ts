import 'server-only';
import { z } from 'zod';
import { sha256 } from '@/lib/crypto';
import { col, eq, isOid, ObjectId, oid, tx, type Tx } from '@/lib/db';
import { AppError, fail } from '@/lib/errors';
import { once } from '@/lib/guard';
import * as V from '@/lib/validate';
import { assertMinor, formatMoney, parseMoney } from '@/lib/money';
import { authorOf, has, loadProject, need, scopedProjectIds, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { ChangeRequest } from '@/lib/schema';
import type { ChangeOffer, OfferOption, ScopeBaseline, ScopeItem } from '@/lib/schema.v2';
import { requireFeature } from '@/modules/billing/entitlements';
import { materializeCr } from '@/modules/quotes/service';
import { nextNumber } from '@/modules/workspaces/service';
import { activity, auditCtx, billingContacts, notify, projectClients, projectStaff, stamp } from '@/modules/ops/events';
import { activeBaseline, applyBaseline, delta, itemsField, nextRevision, withKeys } from './scope';
import { clientAuthority, requireAuthority } from './authority';
import { emit } from './journal';
import { link } from './graph';
import { record } from './records';

// ── Writing an offer ────────────────────────────────────────────────────────
const option = z.object({
  name: V.str(60), intent: z.enum(['keep_date', 'keep_budget', 'expand', 'other']).default('other'), outputs: V.str(1000, 3), items: itemsField, fee: V.optStr(24), dueAt: V.optDate, extraRevisions: V.int(0, 20).default(0), conditions: V.optStr(1000), tradeoff: V.optStr(600), work: V.lines(10, 160),
  effortLow: V.hours.default(null), effortHigh: V.hours.default(null), external: V.optStr(24), waived: V.optStr(24), waiveReason: V.optStr(300), goodwill: V.hours.default(null), capacityPolicy: z.enum(['must_fit', 'studio_confirms']).default('must_fit'), capacityNote: V.optStr(300),
});
export const offerInput = z.object({ id: V.optId, projectId: V.id, rev: V.optInt().optional(), title: V.str(160, 3), ask: V.str(3000, 5), threadId: V.optId, assumptions: V.optStr(2000), expiresAt: V.optDate, options: z.array(option).min(1, 'Cần ít nhất một phương án.').max(4, 'Tối đa 4 phương án.') });
/** Free minutes of the project's people until a date: weekly hours × weeks left − remaining estimates due by then. Missing data is unknown, not zero. */
export async function capacity(workspaceId: ObjectId, projectId: ObjectId, until: Date | null, s?: Tx): Promise<{ freeMinutes: number | null; missing: string[] }> {
  const o = { session: s }, missing: string[] = [];
  if (!until) return { freeMinutes: null, missing: ['Chưa có hạn.'] };
  const p = await (await col('projects')).findOne({ _id: projectId, workspaceId }, o), pm = await (await col('projectMembers')).find({ workspaceId, projectId, role: { $ne: 'viewer' } }, o).toArray();
  const ids = [...new Map([...pm.map((m) => m.userId), ...(p?.managerId ? [p.managerId] : [])].map((x) => [String(x), x])).values()];
  if (!ids.length) return { freeMinutes: null, missing: ['Dự án chưa có người làm.'] };
  const ms = await (await col('memberships')).find({ workspaceId, userId: { $in: ids }, status: 'active' }, o).toArray(), noHours = ms.filter((m) => !m.weeklyHours);
  if (noHours.length) missing.push(noHours.length + ' người chưa khai giờ làm mỗi tuần.');
  const known = ms.filter((m) => m.weeklyHours), weeks = Math.max(0, (+until - Date.now()) / (7 * 86_400_000));
  const ts = await (await col('tasks')).find({ workspaceId, assigneeId: { $in: known.map((m) => m.userId) }, status: { $ne: 'done' }, dueAt: { $ne: null, $lte: until } }, o).limit(3000).toArray(), noEst = ts.filter((t) => !t.estimateMinutes).length;
  if (noEst) missing.push(noEst + ' việc chưa có ước tính.');
  if (!known.length) return { freeMinutes: null, missing };
  return { freeMinutes: Math.round(known.reduce((n, m) => n + m.weeklyHours! * 60, 0) * weeks - ts.reduce((n, t) => n + (t.estimateMinutes ?? 0), 0)), missing };
}
const fits = (free: number | null, high: number | null): OfferOption['capacity']['state'] => (free == null || high == null ? 'unknown' : free >= high * 1.15 ? 'fits' : free >= high ? 'tight' : 'unknown');
export async function saveOffer(ctx: MemberCtx, i: z.output<typeof offerInput>): Promise<string> {
  requireFeature(ctx, 'change_requests'); need(ctx, 'finance.write');
  const p = await loadProject(ctx, i.projectId, 'manage'), O = await col('changeOffers'), base = await activeBaseline(ctx.ws._id, p._id);
  if (!base || base.unconfirmed) fail('CONFLICT', 'Cần một phạm vi được khách chốt trước khi gửi phương án.');
  const money = (v: string) => (v ? assertMinor(parseMoney(v, p.currency)) : 0);
  const options: OfferOption[] = [];
  for (const [n, o] of i.options.entries()) {
    if (o.effortLow != null && o.effortHigh != null && o.effortLow > o.effortHigh) fail('VALIDATION_ERROR', undefined, { ['options.' + n + '.effortHigh']: 'Giờ cao phải lớn hơn giờ thấp.' });
    const waivedMinor = money(o.waived), feeMinor = money(o.fee);
    if ((waivedMinor || o.goodwill) && o.waiveReason.length < 5) fail('VALIDATION_ERROR', undefined, { ['options.' + n + '.waiveReason']: 'Ghi lý do khi giảm hoặc tặng giờ.' });
    const dueAt = V.deadline(o.dueAt, ctx.ws.timezone), cap = await capacity(ctx.ws._id, p._id, dueAt ?? p.dueAt ?? null);
    options.push({ key: String.fromCharCode(65 + n), name: o.name, intent: o.intent, outputs: o.outputs, items: withKeys(o.items, base!.items.map((x) => x.key)), feeMinor, dueAt, extraRevisions: o.extraRevisions, conditions: o.conditions, tradeoff: o.tradeoff, work: o.work, effortLow: o.effortLow, effortHigh: o.effortHigh, externalMinor: money(o.external), waivedMinor, waiveReason: o.waiveReason, goodwillMinutes: o.goodwill ?? 0, capacity: { policy: o.capacityPolicy, state: fits(cap.freeMinutes, o.effortHigh), freeMinutes: cap.freeMinutes, at: new Date(), note: o.capacityNote } });
  }
  const proposed = options[options.length - 1].items, set = { title: i.title, ask: i.ask, assumptions: i.assumptions, options, proposed, delta: delta(base!.items, proposed), currency: p.currency, expiresAt: V.deadline(i.expiresAt, ctx.ws.timezone), baseBaselineId: base!._id, baseRevision: base!.revision, updatedAt: new Date() };
  if (i.id) { const r = await O.updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id, status: { $in: ['draft', 'stale'] }, ...(i.rev != null ? { rev: i.rev } : {}) }, { $set: { ...set, status: 'draft', classification: null }, $unset: { staleReason: 1 }, $inc: { rev: 1 } }); if (!r.matchedCount) fail('CONFLICT', 'Chỉ sửa được bản nháp.'); return i.id; }
  const t = i.threadId ? await (await col('threads')).findOne({ _id: oid(i.threadId), workspaceId: ctx.ws._id, projectId: p._id, deletedAt: null }) : null;
  const doc: ChangeOffer = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, number: await nextNumber(ctx.ws._id, 'offer'), source: { kind: t ? 'thread' : 'manual', id: t?._id ?? null, excerpt: i.ask.slice(0, 400), version: t?.versionNumber ?? null, level: 'imported' }, classification: null, status: 'draft', createdBy: ctx.user._id, rev: 0, acceptance: null, declined: null, createdAt: new Date(), ...set };
  await O.insertOne(doc);
  if (t) await link(ctx, { projectId: p._id, from: { type: 'offer', id: doc._id }, rel: 'derived_from', to: { type: 'thread', id: t._id }, visibility: t.visibility });
  await auditCtx(ctx, 'offer.drafted', String(doc._id), { options: options.length });
  return String(doc._id);
}
export const classifyInput = z.object({ id: V.id, value: z.enum(['in_scope', 'out_of_scope', 'unclear']), reason: V.str(600, 5) });
export async function classify(ctx: MemberCtx, i: z.output<typeof classifyInput>) {
  const o = await loadOffer(ctx, i.id); await loadProject(ctx, o.projectId, 'manage');
  const r = await (await col('changeOffers')).updateOne({ _id: o._id, status: 'draft' }, { $set: { classification: { value: i.value, by: authorOf(ctx), at: new Date(), reason: i.reason }, updatedAt: new Date() }, $inc: { rev: 1 } });
  if (!r.modifiedCount) fail('CONFLICT'); await auditCtx(ctx, 'offer.classified', i.id, { value: i.value });
}
export async function loadOffer(ctx: Ctx, id: string, s?: Tx): Promise<ChangeOffer> {
  const o = (isOid(id) ? await (await col('changeOffers')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }, { session: s }) : null) ?? fail('NOT_FOUND');
  await loadProject(ctx, o.projectId, 'view', s);
  if (ctx.kind === 'guest' || (ctx.kind === 'client' && ['draft', 'canceled'].includes(o.status))) fail('NOT_FOUND');
  return o;
}
export async function sendOffer(ctx: MemberCtx, i: { id: string; cancel?: boolean }) {
  const o = await loadOffer(ctx, i.id), p = await loadProject(ctx, o.projectId, 'manage');
  if (!i.cancel) {
    need(ctx, 'finance.write');
    if (!o.classification) fail('CONFLICT', 'Xác nhận thay đổi này trong hay ngoài phạm vi trước khi gửi.');
    if (o.classification!.value === 'unclear') fail('CONFLICT', 'Thay đổi còn chưa rõ. Làm rõ với khách trước khi gửi phương án.');
    if (!o.delta.length && o.options.every((x) => !x.feeMinor && !x.dueAt)) fail('VALIDATION_ERROR', 'Phương án chưa khác phạm vi hiện tại ở điểm nào.');
    if (o.expiresAt && o.expiresAt <= new Date()) fail('VALIDATION_ERROR', undefined, { expiresAt: 'Hạn hiệu lực đã qua.' });
    const bad = o.options.find((x) => x.dueAt && x.capacity.policy === 'must_fit' && x.capacity.state === 'unknown');
    if (bad) fail('CONFLICT', 'Phương án ' + bad.key + ' hứa hạn nhưng chưa kiểm được sức chứa. Bổ sung giờ làm và ước tính, hoặc tự xác nhận lịch.');
    const base = await activeBaseline(ctx.ws._id, p._id);
    if (!base || !eq(base._id, o.baseBaselineId)) { await markStale(ctx, o, 'Phạm vi đã đổi.'); fail('CONFLICT', 'Phạm vi đã đổi. Mở bản nháp để tính lại.'); }
  }
  await tx(async (s) => {
    const r = await (await col('changeOffers')).updateOne({ _id: o._id, status: i.cancel ? { $in: ['draft', 'sent', 'stale'] } : 'draft', rev: o.rev }, { $set: { status: i.cancel ? 'canceled' : 'sent', ...(i.cancel ? {} : { sentAt: new Date() }), updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    if (!i.cancel) {
      await emit(ctx, { type: 'scope.offer.sent', projectId: p._id, aggregate: { type: 'offer', id: o._id, revision: o.rev + 1 }, payload: { baseRevision: o.baseRevision, options: o.options.length } }, s);
      const paid = o.options.some((x) => x.feeMinor > 0), to = [...(await projectClients(ctx.ws._id, p._id, 'approve', s)), ...(paid && p.orgId ? await billingContacts(ctx.ws._id, p.orgId, s) : [])];
      await notify(ctx.ws, to, { type: 'quote', title: 'Cần bạn chọn phương án: ' + o.title, body: p.name, href: '/p/' + ctx.ws.slug + '/projects/' + p._id + '/offers/' + o._id, audience: 'client', projectId: p._id, key: 'offer:' + o._id + ':' + (o.rev + 1) }, { session: s });
      await activity(ctx, { projectId: p._id, type: 'offer.sent', audience: 'client', text: 'Gửi phương án thay đổi: ' + o.title }, s);
    }
    await auditCtx(ctx, i.cancel ? 'offer.canceled' : 'offer.sent', i.id, { baseRevision: o.baseRevision }, s);
  });
}
async function markStale(ctx: Ctx, o: ChangeOffer, reason: string) {
  await tx(async (s) => {
    const r = await (await col('changeOffers')).updateOne({ _id: o._id, status: { $in: ['draft', 'sent'] } }, { $set: { status: 'stale', staleReason: reason, updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    if (!r.modifiedCount) return;
    await emit(ctx, { type: 'scope.offer.stale', projectId: o.projectId, aggregate: { type: 'offer', id: o._id, revision: o.rev + 1 }, payload: { reason: reason.slice(0, 60) } }, s);
    await notify(ctx.ws, await projectStaff(ctx.ws._id, o.projectId, s), { type: 'quote', title: 'Phương án cần rà lại: ' + o.title, body: reason, href: '/w/' + ctx.ws.slug + '/projects/' + o.projectId + '/offers/' + o._id, audience: 'internal', projectId: o.projectId, key: 'offer-stale:' + o._id + ':' + (o.rev + 1) }, { session: s });
  });
}

// ── Reading ─────────────────────────────────────────────────────────────────
export interface OfferForClient { id: string; number: number; title: string; ask: string; status: ChangeOffer['status'] | 'expired'; rev: number; currency: string; baseRevision: number; expiresAt: Date | null; classification: string | null; delta: ChangeOffer['delta']; options: { key: string; name: string; intent: string; outputs: string; items: ScopeItem[]; feeMinor: number; dueAt: Date | null; extraRevisions: number; conditions: string; tradeoff: string }[]; acceptance: { optionKey: string; by: string; at: Date; note: string } | null; declined: { by: string; at: Date; note: string } | null }
/** The only shape of an offer that leaves the studio. Built field by field, so effort, cost, waivers and capacity cannot slip through. */
export function offerForClient(o: ChangeOffer, now = new Date()): OfferForClient {
  return {
    id: String(o._id), number: o.number, title: o.title, ask: o.ask, status: o.status === 'sent' && o.expiresAt && o.expiresAt <= now ? 'expired' : o.status, rev: o.rev, currency: o.currency, baseRevision: o.baseRevision, expiresAt: o.expiresAt, classification: o.classification?.value ?? null, delta: o.delta,
    options: o.options.map((x) => ({ key: x.key, name: x.name, intent: x.intent, outputs: x.outputs, items: x.items, feeMinor: x.feeMinor, dueAt: x.dueAt, extraRevisions: x.extraRevisions, conditions: x.conditions, tradeoff: x.tradeoff })),
    acceptance: o.acceptance ? { optionKey: o.acceptance.optionKey, by: o.acceptance.by.name, at: o.acceptance.at, note: o.acceptance.note } : null, declined: o.declined ? { by: o.declined.by.name, at: o.declined.at, note: o.declined.note } : null,
  };
}
/** Internal cost range from entered hours and current rates. Unknown stays unknown. */
export async function offerInternals(ctx: MemberCtx, o: ChangeOffer) {
  const canCost = has(ctx, 'margin.read'), p = await (await col('projects')).findOne({ _id: o.projectId }), ids = (await (await col('projectMembers')).find({ workspaceId: ctx.ws._id, projectId: o.projectId, role: { $ne: 'viewer' } }).toArray()).map((m) => m.userId);
  const rates = canCost ? await (await col('rateCards')).find({ workspaceId: ctx.ws._id, userId: { $in: ids }, currency: o.currency }).sort({ from: -1 }).toArray() : [], costs = [...new Map(rates.map((r) => [String(r.userId), r])).values()].map((r) => r.costRateMinor).filter((x): x is number => x != null), avg = costs.length ? Math.round(costs.reduce((a, b) => a + b, 0) / costs.length) : null;
  return { canCost, rateBasis: costs.length, rows: o.options.map((x) => { const c = (m: number | null) => (avg == null || m == null ? null : Math.round((avg * m) / 60) + x.externalMinor); const lo = c(x.effortLow), hi = c(x.effortHigh); return { key: x.key, effortLow: x.effortLow, effortHigh: x.effortHigh, waivedMinor: x.waivedMinor, waiveReason: x.waiveReason, goodwillMinutes: x.goodwillMinutes, capacity: x.capacity, costLow: lo, costHigh: hi, marginLow: hi == null ? null : x.feeMinor - hi, marginHigh: lo == null ? null : x.feeMinor - lo }; }), project: p?.name ?? '' };
}
export async function listOffers(ctx: Ctx, projectId: ObjectId) {
  return (await col('changeOffers')).find({ workspaceId: ctx.ws._id, projectId, ...(ctx.kind === 'member' ? {} : { status: { $nin: ['draft', 'canceled'] } }) }).sort({ createdAt: -1 }).limit(100).toArray();
}
/** SCP-07: past accepted offers in projects this member may read, matched by which kinds of change they contained. A reference, not a price list. */
export async function similar(ctx: MemberCtx, o: ChangeOffer) {
  const kinds = new Set(o.delta.map((d) => d.field)), rows = await (await col('changeOffers')).find({ workspaceId: ctx.ws._id, projectId: { $in: await scopedProjectIds(ctx) }, status: 'accepted', currency: o.currency, _id: { $ne: o._id } }).sort({ updatedAt: -1 }).limit(200).toArray();
  const hit = rows.map((r) => ({ r, same: new Set(r.delta.map((d) => d.field).filter((f) => kinds.has(f))).size, other: new Set(r.delta.map((d) => d.field).filter((f) => !kinds.has(f))).size })).filter((x) => x.same > 0).sort((a, b) => b.same - a.same || a.other - b.other).slice(0, 8);
  const ps = await (await col('projects')).find({ _id: { $in: hit.map((x) => x.r.projectId) } }, { projection: { name: 1 } }).toArray();
  return { sample: hit.length, rows: hit.map(({ r, same, other }) => { const x = r.options.find((y) => y.key === r.acceptance?.optionKey)!; return { id: String(r._id), projectId: String(r.projectId), title: r.title, project: ps.find((p) => eq(p._id, r.projectId))?.name ?? '', feeMinor: has(ctx, 'finance.read') ? x.feeMinor : null, effortLow: x.effortLow, effortHigh: x.effortHigh, same, other }; }) };
}
export async function offerAuthority(ctx: Ctx, o: ChangeOffer) { return ctx.kind === 'client' ? { free: await clientAuthority(ctx, o.projectId, 'scope'), paid: await clientAuthority(ctx, o.projectId, 'scope', { feeMinor: 1 }) } : null; }

// ── AcceptChangeOption ──────────────────────────────────────────────────────
export const acceptInput = z.object({ id: V.id, rev: V.int(0), optionKey: z.string().max(2), confirm: V.bool, note: V.optStr(1000), opKey: V.opKey });
class Stale extends AppError { constructor(public why: string) { super('CONFLICT', why + ' Studio sẽ rà lại và gửi phương án mới.'); } }
/**
 * One transaction: authority now, offer revision, expiry, base revision and capacity now; then acceptance, new baseline,
 * decision record, change request with its milestone and invoice draft, tasks, journal and notices. Either all of it
 * exists or none of it does. The same operation key with another payload is refused; two people choosing at once means
 * one acceptance and one conflict.
 */
export async function acceptOption(ctx: ClientCtx, i: z.output<typeof acceptInput>): Promise<{ baselineRevision: number }> {
  if (!i.confirm) fail('VALIDATION_ERROR', undefined, { confirm: 'Hãy xác nhận bạn đồng ý với giá, lịch và đầu ra.' });
  const o0 = await loadOffer(ctx, i.id);
  try {
    return await tx((s) => once('offer:' + i.id + ':' + String(ctx.user._id), i.opKey, { rev: i.rev, option: i.optionKey, note: i.note }, s, async () => {
      const x = { session: s }, O = await col('changeOffers'), B = await col('scopeBaselines'), o = (await O.findOne({ _id: o0._id }, x))!;
      const opt = o.options.find((y) => y.key === i.optionKey) ?? fail('VALIDATION_ERROR', undefined, { optionKey: 'Chọn một phương án.' });
      if (o.status !== 'sent') fail('CONFLICT', o.status === 'accepted' ? 'Đã có phương án được chốt cho thay đổi này.' : 'Phương án này không còn hiệu lực.');
      if (o.rev !== i.rev) fail('CONFLICT', 'Phương án vừa được studio cập nhật. Xem lại trước khi chốt.');
      if (o.expiresAt && o.expiresAt <= new Date()) throw new Stale('Phương án đã hết hạn.');
      const a = await requireAuthority(ctx, o.projectId, 'scope', { feeMinor: opt.feeMinor }, s);
      const base = await activeBaseline(ctx.ws._id, o.projectId, s);
      if (!base || !eq(base._id, o.baseBaselineId) || base.revision !== o.baseRevision) throw new Stale('Phạm vi đã đổi sau khi phương án được gửi.');
      if (opt.dueAt && opt.capacity.policy === 'must_fit') { const c = await capacity(ctx.ws._id, o.projectId, opt.dueAt, s); if (c.freeMinutes == null || (opt.effortHigh != null && c.freeMinutes < opt.effortHigh)) throw new Stale('Lịch của studio đã thay đổi.'); }
      const now = new Date(), p = (await (await col('projects')).findOne({ _id: o.projectId, workspaceId: ctx.ws._id }, x)) ?? fail('NOT_FOUND');
      const baselineId = new ObjectId(), crId = new ObjectId(), revision = await nextRevision(ctx.ws._id, o.projectId, s);
      const snapshot = { offer: o.number, title: o.title, ask: o.ask, option: { key: opt.key, name: opt.name, outputs: opt.outputs, items: opt.items, conditions: opt.conditions, tradeoff: opt.tradeoff }, feeMinor: opt.feeMinor, currency: o.currency, dueAt: opt.dueAt, timezone: ctx.ws.timezone, extraRevisions: opt.extraRevisions, baseRevision: base.revision, newRevision: revision, delta: delta(base.items, opt.items), email: ctx.user.email, at: now };
      const r = await O.updateOne({ _id: o._id, status: 'sent', rev: o.rev }, { $set: { status: 'accepted', acceptance: { optionKey: opt.key, by: authorOf(ctx), contactId: a.contactId, capability: a.capability, at: now, note: i.note, snapshot, baselineId, changeRequestId: crId }, updatedAt: now }, $inc: { rev: 1 } }, x);
      if (!r.modifiedCount) fail('CONFLICT');
      const old = await B.updateOne({ _id: base._id, status: 'active' }, { $set: { status: 'superseded', updatedAt: now } }, x);
      if (!old.modifiedCount) fail('CONFLICT');
      const nb: ScopeBaseline = { _id: baselineId, workspaceId: ctx.ws._id, projectId: o.projectId, revision, status: 'active', items: opt.items, requirements: base.requirements, revisionCap: base.revisionCap + opt.extraRevisions, deadline: opt.dueAt ?? base.deadline, currency: o.currency, feeMinor: opt.feeMinor, notes: opt.conditions, origin: 'offer', offerId: o._id, unconfirmed: false, acceptance: { by: authorOf(ctx), contactId: a.contactId, at: now, terms: opt.outputs, capability: a.capability }, createdBy: o.createdBy, rev: 0, ...stamp() };
      await B.insertOne(nb, x); await applyBaseline(ctx, o.projectId, nb, s);
      if (opt.dueAt) await (await col('projects')).updateOne({ _id: p._id }, { $set: { dueAt: opt.dueAt, updatedAt: now } }, x);
      // The same change request, milestone and invoice path as a plain change: one ledger, one set of rules.
      const cr: ChangeRequest = { _id: crId, workspaceId: ctx.ws._id, number: await nextNumber(ctx.ws._id, 'change', s), projectId: o.projectId, orgId: p.orgId, status: 'accepted', title: o.title + ' · ' + opt.name, description: opt.outputs, amountMinor: opt.feeMinor, currency: o.currency, deadlineDays: 0, extraRevisions: opt.extraRevisions, startPolicy: 'on_accept', deliverableId: null, decision: { by: authorOf(ctx), at: now, note: i.note, snapshot }, invoiceId: null, milestoneId: null, createdBy: o.createdBy, revision: 0, unlockedAt: null, ...stamp() };
      await (await col('changeRequests')).insertOne(cr, x); await materializeCr(ctx, cr, s);
      const T = await col('tasks'), order = Date.now();
      for (const [n, title] of opt.work.entries()) await T.insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: o.projectId, title, description: 'Từ phương án ' + opt.key + ' của PA-' + o.number, status: 'todo', assigneeId: null, priority: 'normal', startAt: null, dueAt: opt.dueAt, labels: ['phat-sinh'], checklist: [], attachments: [], order: order + n, milestoneId: null, estimateMinutes: null, blockedBy: [], custom: {}, source: null, createdBy: o.createdBy, revision: 0, opKey: 'offer:' + o._id + ':' + n, ...stamp() }, x);
      const d = await record(ctx, { projectId: o.projectId, topic: 'scope', question: o.title, options: o.options.map((y) => ({ key: y.key, label: y.name })), selected: opt.key, rationale: i.note || opt.tradeoff || opt.outputs.slice(0, 400), authority: { kind: 'client', contactId: a.contactId, capability: a.capability }, sources: [{ type: 'offer', id: o._id, label: 'PA-' + o.number }], scope: 'project', visibility: 'client', supersedes: null, opKey: 'offer:' + o._id }, s);
      await link(ctx, { projectId: o.projectId, from: { type: 'decision', id: d._id }, rel: 'decides', to: { type: 'offer', id: o._id } }, s);
      await link(ctx, { projectId: o.projectId, from: { type: 'baseline', id: baselineId, version: revision }, rel: 'derived_from', to: { type: 'decision', id: d._id } }, s);
      await link(ctx, { projectId: o.projectId, from: { type: 'baseline', id: baselineId, version: revision }, rel: 'supersedes', to: { type: 'baseline', id: base._id, version: base.revision } }, s);
      await emit(ctx, { type: 'scope.option.accepted', projectId: o.projectId, aggregate: { type: 'offer', id: o._id, revision: o.rev + 1 }, payload: { optionKey: opt.key, baseRevision: base.revision, newRevision: revision, acceptanceDigest: sha256(JSON.stringify(snapshot)).slice(0, 32) } }, s);
      await emit(ctx, { type: 'baseline.accepted', projectId: o.projectId, aggregate: { type: 'baseline', id: baselineId, revision: 1 }, payload: { revision, origin: 'offer' } }, s);
      await notify(ctx.ws, await projectStaff(ctx.ws._id, o.projectId, s), { type: 'quote', title: 'Khách chốt phương án ' + opt.key + ': ' + o.title, body: opt.feeMinor ? formatMoney(opt.feeMinor, o.currency) : '', href: '/w/' + ctx.ws.slug + '/projects/' + o.projectId + '/offers/' + o._id, audience: 'internal', projectId: o.projectId, key: 'offer-acc:' + o._id }, { session: s });
      await activity(ctx, { projectId: o.projectId, type: 'offer.accepted', audience: 'client', text: 'Chốt phương án ' + opt.key + ': ' + o.title }, s);
      await auditCtx(ctx, 'offer.accepted', i.id, { option: opt.key, feeMinor: opt.feeMinor, revision, capability: a.capability }, s);
      return { baselineRevision: revision };
    }));
  } catch (e) { if (e instanceof Stale) await markStale(ctx, o0, e.why); throw e; }
}
export const declineOfferInput = z.object({ id: V.id, rev: V.int(0), note: V.str(1000, 3) });
export async function declineOffer(ctx: ClientCtx, i: z.output<typeof declineOfferInput>) {
  const o = await loadOffer(ctx, i.id);
  await tx(async (s) => {
    await requireAuthority(ctx, o.projectId, 'scope', {}, s);
    const r = await (await col('changeOffers')).updateOne({ _id: o._id, status: 'sent', rev: i.rev }, { $set: { status: 'declined', declined: { by: authorOf(ctx), at: new Date(), note: i.note }, updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await emit(ctx, { type: 'scope.offer.declined', projectId: o.projectId, aggregate: { type: 'offer', id: o._id, revision: o.rev + 1 } }, s);
    await notify(ctx.ws, await projectStaff(ctx.ws._id, o.projectId, s), { type: 'quote', title: 'Khách chưa chọn phương án: ' + o.title, body: i.note, href: '/w/' + ctx.ws.slug + '/projects/' + o.projectId + '/offers/' + o._id, audience: 'internal', projectId: o.projectId, key: 'offer-dec:' + o._id }, { session: s });
    await activity(ctx, { projectId: o.projectId, type: 'offer.declined', audience: 'client', text: 'Chưa chọn phương án: ' + o.title }, s);
    await auditCtx(ctx, 'offer.declined', i.id, {}, s);
  });
}
