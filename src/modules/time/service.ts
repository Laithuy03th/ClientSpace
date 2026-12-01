import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import * as V from '@/lib/validate';
import { mulDiv, parseMoney, price } from '@/lib/money';
import { addMonths, endOfDay, weekOf, ymd, zonedToUtc } from '@/lib/time';
import { has, loadProject, need, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { Retainer, TimeEntry } from '@/lib/schema';
import { activity, auditCtx, membersWith, notify, projectStaff, stamp } from '@/modules/ops/events';
import { requireFeature } from '@/modules/billing/entitlements';
import { draftInvoice } from '@/modules/invoices/service';

// ── Rates ───────────────────────────────────────────────────────────────────
export const rateInput = z.object({ userId: V.id, bill: V.optStr(20), cost: V.optStr(20) });
/** Append-only rate cards: changing a rate affects future entries only. */
export async function setRate(ctx: MemberCtx, i: z.output<typeof rateInput>) {
  need(ctx, 'rate.read');
  if (!(await (await col('memberships')).findOne({ workspaceId: ctx.ws._id, userId: oid(i.userId) }))) fail('NOT_FOUND');
  await (await col('rateCards')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, userId: oid(i.userId), billRateMinor: i.bill ? parseMoney(i.bill, ctx.ws.currency) : null, costRateMinor: i.cost ? parseMoney(i.cost, ctx.ws.currency) : null, currency: ctx.ws.currency, from: new Date(), by: ctx.user._id, ...stamp() });
  await auditCtx(ctx, 'rate.set', i.userId);
}
export async function rateAt(workspaceId: ObjectId, userId: ObjectId, at: Date) {
  return (await col('rateCards')).find({ workspaceId, userId, from: { $lte: at } }).sort({ from: -1 }).limit(1).next();
}
// ── Timer ───────────────────────────────────────────────────────────────────
export const startInput = z.object({ projectId: V.id, taskId: V.optId, note: V.optStr(200), billable: V.bool });
/** _id is the user id, so a second tab, device or workspace cannot start a parallel timer. */
export async function startTimer(ctx: MemberCtx, i: z.output<typeof startInput>) {
  requireFeature(ctx, 'time_tracking');
  const p = await loadProject(ctx, i.projectId, 'contribute');
  const taskId = i.taskId ? (await (await col('tasks')).findOne({ _id: oid(i.taskId), projectId: p._id }))?._id ?? null : null;
  try { await (await col('runningTimers')).insertOne({ _id: String(ctx.user._id), workspaceId: ctx.ws._id, userId: ctx.user._id, projectId: p._id, taskId, note: i.note, startedAt: new Date(), billable: i.billable }); }
  catch (e) { if (isDup(e)) fail('CONFLICT', 'Bạn đang có một đồng hồ chạy. Dừng đồng hồ đó trước.'); throw e; }
}
export async function runningTimer(userId: ObjectId) { return (await col('runningTimers')).findOne({ _id: String(userId) }); }
export async function stopTimer(ctx: MemberCtx, i: { discard: boolean }) {
  return tx(async (s) => {
    const t = await (await col('runningTimers')).findOneAndDelete({ _id: String(ctx.user._id), workspaceId: ctx.ws._id }, { session: s });
    if (!t) fail('CONFLICT', 'Không có đồng hồ nào đang chạy.');
    if (i.discard) return 0;
    const end = new Date(), minutes = Math.max(1, Math.round((+end - +t!.startedAt) / 60_000));
    if (minutes > 24 * 60) fail('VALIDATION_ERROR', 'Đồng hồ chạy hơn 24 giờ. Hãy bỏ và nhập giờ thủ công.');
    await insertEntry(ctx, { projectId: t!.projectId, taskId: t!.taskId ?? null, startedAt: t!.startedAt, endedAt: end, minutes, note: t!.note, billable: t!.billable, opKey: 'timer:' + t!._id + ':' + +t!.startedAt }, s);
    return minutes;
  });
}
async function insertEntry(ctx: MemberCtx, e: Pick<TimeEntry, 'projectId' | 'taskId' | 'startedAt' | 'endedAt' | 'minutes' | 'note' | 'billable' | 'opKey'>, s?: any) {
  const r = await rateAt(ctx.ws._id, ctx.user._id, e.startedAt);
  const doc: TimeEntry = { _id: new ObjectId(), workspaceId: ctx.ws._id, userId: ctx.user._id, ...e, billRateMinor: r?.billRateMinor ?? null, costRateMinor: r?.costRateMinor ?? null, currency: ctx.ws.currency, status: 'open', invoiceId: null, week: weekOf(e.startedAt, ctx.ws.timezone), history: [], retainerId: null, deletedAt: null, ...stamp() };
  await (await col('timeEntries')).insertOne(doc, { session: s });
  await checkBudget(ctx, e.projectId, s);
  return doc;
}
async function locked(ctx: MemberCtx, week: string, userId: ObjectId, s?: any) {
  const t = await (await col('timesheets')).findOne({ workspaceId: ctx.ws._id, userId, week }, { session: s });
  if (t && t.status !== 'rejected') fail('CONFLICT', t.status === 'approved' ? 'Tuần này đã được duyệt nên không sửa được.' : 'Tuần này đang chờ duyệt. Rút lại trước khi sửa.');
}
export const entryInput = z.object({ id: V.optId, projectId: V.id, taskId: V.optId, date: V.dateStr, start: z.string().regex(/^\d{2}:\d{2}$/, 'Giờ chưa đúng.'), end: z.string().regex(/^\d{2}:\d{2}$/, 'Giờ chưa đúng.'), note: V.optStr(300), billable: V.bool, reason: V.optStr(200) });
export async function saveEntry(ctx: MemberCtx, i: z.output<typeof entryInput>) {
  requireFeature(ctx, 'time_tracking');
  const p = await loadProject(ctx, i.projectId, 'contribute');
  const a = zonedToUtc(i.date, i.start, ctx.ws.timezone);
  let b = zonedToUtc(i.date, i.end, ctx.ws.timezone);
  if (b <= a) b = new Date(+b + 86_400_000); // crosses midnight
  const minutes = Math.round((+b - +a) / 60_000);
  if (minutes < 1 || minutes > 16 * 60) fail('VALIDATION_ERROR', undefined, { end: 'Một lần ghi từ 1 phút đến 16 giờ.' });
  if (b > new Date(Date.now() + 5 * 60_000)) fail('VALIDATION_ERROR', undefined, { end: 'Chưa thể ghi giờ ở tương lai.' });
  const week = weekOf(a, ctx.ws.timezone), E = await col('timeEntries');
  const taskId = i.taskId ? (await (await col('tasks')).findOne({ _id: oid(i.taskId), projectId: p._id }))?._id ?? null : null;
  await tx(async (s) => {
    const x = { session: s };
    await locked(ctx, week, ctx.user._id, s);
    // Touching the user row serialises concurrent saves so two overlapping entries cannot both pass the check.
    await (await col('memberships')).updateOne({ _id: ctx.membership._id }, { $inc: { permVersion: 0 }, $set: { updatedAt: new Date() } }, x);
    if (!ctx.ws.policies.allowTimeOverlap) {
      const hit = await E.findOne({ workspaceId: ctx.ws._id, userId: ctx.user._id, deletedAt: null, startedAt: { $lt: b }, endedAt: { $gt: a }, ...(i.id ? { _id: { $ne: oid(i.id) } } : {}) }, x);
      if (hit) fail('CONFLICT', 'Trùng với một lần ghi giờ khác trong cùng khoảng thời gian.');
    }
    if (!i.id) { await insertEntry(ctx, { projectId: p._id, taskId, startedAt: a, endedAt: b, minutes, note: i.note, billable: i.billable, opKey: undefined }, s); return; }
    const e = (await E.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, userId: ctx.user._id, deletedAt: null }, x)) ?? fail('NOT_FOUND');
    if (e.invoiceId || e.status === 'approved') fail('CONFLICT', 'Giờ đã duyệt hoặc đã đưa vào yêu cầu thanh toán nên không sửa được.');
    await locked(ctx, e.week, ctx.user._id, s);
    if (i.reason.length < 3) fail('VALIDATION_ERROR', undefined, { reason: 'Ghi lý do sửa.' });
    const r = await rateAt(ctx.ws._id, ctx.user._id, a);
    await E.updateOne({ _id: e._id }, { $set: { projectId: p._id, taskId, startedAt: a, endedAt: b, minutes, note: i.note, billable: i.billable, week, billRateMinor: r?.billRateMinor ?? null, costRateMinor: r?.costRateMinor ?? null, updatedAt: new Date() }, $push: { history: { $each: [{ at: new Date(), by: ctx.user._id, reason: i.reason, from: { startedAt: e.startedAt, endedAt: e.endedAt, minutes: e.minutes, billable: e.billable } }], $slice: -20 } } }, x);
  });
}
export async function deleteEntry(ctx: MemberCtx, i: { id: string }) {
  const e = (await (await col('timeEntries')).findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, userId: ctx.user._id, deletedAt: null })) ?? fail('NOT_FOUND');
  if (e.invoiceId || e.status === 'approved' || e.retainerId) fail('CONFLICT', 'Giờ này đã được dùng nên không xoá được.');
  await locked(ctx, e.week, ctx.user._id);
  await (await col('timeEntries')).updateOne({ _id: e._id, invoiceId: null }, { $set: { deletedAt: new Date() } });
}
// ── Timesheets ──────────────────────────────────────────────────────────────
export async function submitWeek(ctx: MemberCtx, i: { week: string; withdraw?: boolean }) {
  const T = await col('timesheets'), E = await col('timeEntries'), k = { workspaceId: ctx.ws._id, userId: ctx.user._id, week: i.week };
  await tx(async (s) => {
    const x = { session: s };
    if (i.withdraw) { const r = await T.deleteOne({ ...k, status: 'submitted' }, x); if (!r.deletedCount) fail('CONFLICT'); await E.updateMany({ ...k, status: 'submitted' }, { $set: { status: 'open' } }, x); return; }
    const es = await E.find({ ...k, deletedAt: null }, x).toArray();
    if (!es.length) fail('VALIDATION_ERROR', 'Tuần này chưa có giờ nào.');
    const cur = await T.findOne(k, x);
    if (cur && cur.status !== 'rejected') fail('CONFLICT', 'Tuần này đã gửi.');
    await T.updateOne(k, { $set: { status: 'submitted', minutes: es.reduce((a, e) => a + e.minutes, 0), note: '', updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { ...x, upsert: true });
    await E.updateMany({ ...k, deletedAt: null, status: { $in: ['open', 'rejected'] } }, { $set: { status: 'submitted' } }, x);
    await notify(ctx.ws, await membersWith(ctx.ws._id, 'time.approve', s), { type: 'system', title: ctx.user.name + ' gửi bảng giờ tuần ' + i.week, href: '/w/' + ctx.ws.slug + '/time?tab=approve', audience: 'internal', key: 'ts:' + ctx.user._id + i.week + ':' + Date.now(), email: false }, { session: s, except: ctx.user._id });
  });
}
export const decideWeekInput = z.object({ userId: V.id, week: V.dateStr, approve: V.bool, note: V.optStr(300) });
export async function decideWeek(ctx: MemberCtx, i: z.output<typeof decideWeekInput>) {
  need(ctx, 'time.approve');
  if (i.userId === String(ctx.user._id) && ctx.role !== 'owner') fail('FORBIDDEN', 'Bạn không tự duyệt giờ của mình.');
  if (!i.approve && i.note.length < 3) fail('VALIDATION_ERROR', undefined, { note: 'Ghi lý do trả lại.' });
  const k = { workspaceId: ctx.ws._id, userId: oid(i.userId), week: i.week };
  await tx(async (s) => {
    const r = await (await col('timesheets')).updateOne({ ...k, status: 'submitted' }, { $set: { status: i.approve ? 'approved' : 'rejected', decidedBy: ctx.user._id, note: i.note, updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await (await col('timeEntries')).updateMany({ ...k, status: 'submitted', deletedAt: null }, { $set: { status: i.approve ? 'approved' : 'rejected' } }, { session: s });
    await notify(ctx.ws, [oid(i.userId)], { type: 'system', title: 'Bảng giờ tuần ' + i.week + (i.approve ? ' đã được duyệt' : ' cần sửa'), body: i.note, href: '/w/' + ctx.ws.slug + '/time', audience: 'internal', key: 'tsd:' + i.userId + i.week + ':' + Date.now(), email: false }, { session: s });
    await auditCtx(ctx, i.approve ? 'timesheet.approved' : 'timesheet.rejected', i.userId, { week: i.week }, s);
  });
}
// ── Budget ──────────────────────────────────────────────────────────────────
/** Warns once per threshold; never pauses the project on its own. */
async function checkBudget(ctx: MemberCtx, projectId: ObjectId, s?: any) {
  const p = await (await col('projects')).findOne({ _id: projectId }, { session: s });
  if (!p?.budgetMinutes) return;
  const n = (await (await col('timeEntries')).aggregate<{ n: number }>([{ $match: { workspaceId: ctx.ws._id, projectId, deletedAt: null } }, { $group: { _id: null, n: { $sum: '$minutes' } } }], { session: s }).toArray())[0]?.n ?? 0;
  for (const t of p.budgetThresholds) if (n * 100 >= p.budgetMinutes * t) await notify(ctx.ws, await projectStaff(ctx.ws._id, projectId, s), { type: 'budget', title: p.name + ' đã dùng ' + Math.round((n * 100) / p.budgetMinutes) + '% ngân sách giờ', href: '/w/' + ctx.ws.slug + '/projects/' + projectId + '/budget', audience: 'internal', projectId, key: 'budget:' + projectId + ':' + t + ':' + p.budgetMinutes, email: false }, { session: s });
}
/** null means "no data", which is not the same as zero. */
export async function projectEconomics(ctx: MemberCtx, projectId: ObjectId) {
  const p = await loadProject(ctx, projectId), w = { workspaceId: ctx.ws._id, projectId };
  const es = await (await col('timeEntries')).find({ ...w, deletedAt: null }).limit(5000).toArray();
  const ts = await (await col('tasks')).find(w).limit(1000).toArray();
  const minutes = es.length ? es.reduce((a, e) => a + e.minutes, 0) : null;
  const canMargin = has(ctx, 'margin.read'), canFin = has(ctx, 'finance.read');
  const costed = es.filter((e) => e.costRateMinor != null);
  const cost = costed.length ? costed.reduce((a, e) => a + mulDiv(e.costRateMinor!, e.minutes, 60), 0) : null;
  const inv = canFin || canMargin ? await (await col('studioInvoices')).find({ ...w, status: 'issued' }).toArray() : [];
  const accrual = inv.length ? inv.reduce((a, v) => a + v.totals.totalMinor - v.creditedMinor, 0) : null, cash = inv.length ? inv.reduce((a, v) => a + v.paidMinor, 0) : null;
  return {
    currency: p.currency, minutes, billable: es.length ? es.filter((e) => e.billable).reduce((a, e) => a + e.minutes, 0) : null, budgetMinutes: p.budgetMinutes ?? null,
    estimate: ts.some((t) => t.estimateMinutes) ? ts.reduce((a, t) => a + (t.estimateMinutes ?? 0), 0) : null, tasksNoEstimate: ts.filter((t) => !t.estimateMinutes).length,
    perTask: ts.filter((t) => t.estimateMinutes || es.some((e) => eq(e.taskId, t._id))).map((t) => { const m = es.filter((e) => eq(e.taskId, t._id)); return { id: String(t._id), title: t.title, estimate: t.estimateMinutes ?? null, actual: m.length ? m.reduce((a, e) => a + e.minutes, 0) : null }; }),
    accrual: canFin ? accrual : null, cash: canFin ? cash : null, cost: canMargin ? cost : null, uncosted: canMargin ? es.filter((e) => e.costRateMinor == null).reduce((a, e) => a + e.minutes, 0) : 0,
    marginAccrual: canMargin && accrual != null && cost != null ? accrual - cost : null, marginCash: canMargin && cash != null && cost != null ? cash - cost : null, canMargin, canFin,
  };
}
// ── Invoice from approved hours ────────────────────────────────────────────
export const billTimeInput = z.object({ projectId: V.id, entryIds: V.ids });
export async function billTime(ctx: MemberCtx, i: z.output<typeof billTimeInput>): Promise<string> {
  need(ctx, 'finance.write'); need(ctx, 'rate.read');
  const p = await loadProject(ctx, i.projectId);
  if (!p.orgId) fail('VALIDATION_ERROR', 'Dự án chưa gắn khách hàng.');
  const E = await col('timeEntries');
  return tx(async (s) => {
    const ids = i.entryIds.map((x) => oid(x));
    const es = await E.find({ _id: { $in: ids }, workspaceId: ctx.ws._id, projectId: p._id, status: 'approved', billable: true, invoiceId: null, deletedAt: null, billRateMinor: { $gt: 0 } }, { session: s }).toArray();
    if (es.length !== ids.length || !es.length) fail('CONFLICT', 'Có giờ chưa duyệt, đã tính tiền, hoặc chưa có đơn giá.');
    const pricing = price({ lines: es.map((e) => ({ description: (e.note || 'Giờ làm') + ' · ' + ymd(e.startedAt, ctx.ws.timezone) + ' (' + e.minutes + ' phút)', qtyMilli: 1000, unitMinor: mulDiv(e.billRateMinor!, e.minutes, 60) })), discount: { type: 'none', value: 0 }, taxBp: 0, currency: es[0].currency });
    const id = await draftInvoice(ctx, { orgId: p.orgId!, projectId: p._id, title: p.name + ' · giờ làm', pricing, dueDays: 14, kind: 'time', notes: '' }, s);
    // The conditional claim stops the same hour landing on two payment requests.
    const u = await E.updateMany({ _id: { $in: ids }, invoiceId: null }, { $set: { invoiceId: id } }, { session: s });
    if (u.modifiedCount !== ids.length) fail('CONFLICT');
    await auditCtx(ctx, 'time.billed', String(id), { entries: ids.length }, s);
    return String(id);
  });
}
// ── Retainers ───────────────────────────────────────────────────────────────
export const retainerInput = z.object({ orgId: V.id, projectId: V.optId, name: V.str(80), unit: z.enum(['minute', 'credit']), quota: z.string().max(10), rolloverCap: z.string().max(10).default('0'), allowNegative: V.bool, start: V.dateStr, opKey: V.opKey });
const units = (unit: string, v: string) => { const n = unit === 'minute' ? Math.round(Number(v.replace(',', '.')) * 60) : Number(v); if (!Number.isInteger(n) || n < 0 || n > 1e6) fail('VALIDATION_ERROR', undefined, { quota: 'Số lượng chưa đúng.' }); return n; };
export async function createRetainer(ctx: MemberCtx, i: z.output<typeof retainerInput>) {
  need(ctx, 'finance.write'); requireFeature(ctx, 'retainers');
  const org = (await (await col('clientOrgs')).findOne({ _id: oid(i.orgId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  const quota = units(i.unit, i.quota), start = zonedToUtc(i.start, '00:00', ctx.ws.timezone);
  if (!quota) fail('VALIDATION_ERROR', undefined, { quota: 'Cần lớn hơn 0.' });
  const doc: Retainer = { _id: new ObjectId(), workspaceId: ctx.ws._id, orgId: org._id, projectId: i.projectId ? (await loadProject(ctx, i.projectId))._id : null, name: i.name, unit: i.unit, quota, balance: quota, rolloverCap: units(i.unit, i.rolloverCap), allowNegative: i.allowNegative, periodStart: start, periodEnd: addMonths(start, 1), status: 'active', revision: 0, currency: ctx.ws.currency, ...stamp() };
  await tx(async (s) => {
    await (await col('retainers')).insertOne(doc, { session: s });
    await (await col('studioRetainerLedger')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, retainerId: doc._id, type: 'grant', amount: quota, balanceAfter: quota, note: 'Kỳ đầu', by: ctx.user._id, opKey: 'grant:' + i.opKey, ...stamp() }, { session: s });
    await auditCtx(ctx, 'retainer.created', i.name, { quota }, s);
  });
}
/** One conditional decrement plus one ledger row; the unique (retainer, opKey) makes a retry free. */
export async function spendRetainer(ctx: MemberCtx, i: { retainerId: string; amount: number; note: string; opKey: string; timeEntryId?: ObjectId }) {
  const R = await col('retainers'), L = await col('studioRetainerLedger');
  const r0 = (await R.findOne({ _id: oid(i.retainerId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  if (!Number.isInteger(i.amount) || i.amount <= 0) fail('VALIDATION_ERROR', undefined, { amount: 'Số lượng chưa đúng.' });
  if (await L.findOne({ retainerId: r0._id, opKey: 'use:' + i.opKey })) return;
  // The hourly sweep may be late on a sleeping host; a due period is rolled before it is spent from.
  for (let n = 0; n < 24 && r0.status === 'active' && (await R.findOne({ _id: r0._id, periodEnd: { $lte: new Date() } })); n++) await rollRetainers();
  try {
    await tx(async (s) => {
      const now = new Date();
      const r = await R.findOneAndUpdate({ _id: r0._id, status: 'active', periodStart: { $lte: now }, periodEnd: { $gt: now }, ...(r0.allowNegative ? {} : { balance: { $gte: i.amount } }) }, { $inc: { balance: -i.amount, revision: 1 } }, { session: s, returnDocument: 'after' });
      if (!r) fail('QUOTA_EXCEEDED', 'Không đủ số dư trong kỳ, hoặc kỳ đã hết.');
      await L.insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, retainerId: r0._id, type: 'use', amount: -i.amount, balanceAfter: r!.balance, note: i.note, ref: i.timeEntryId ? String(i.timeEntryId) : undefined, by: ctx.user._id, opKey: 'use:' + i.opKey, ...stamp() }, { session: s });
      if (i.timeEntryId) { const u = await (await col('timeEntries')).updateOne({ _id: i.timeEntryId, retainerId: null, invoiceId: null }, { $set: { retainerId: r0._id } }, { session: s }); if (!u.modifiedCount) fail('CONFLICT'); }
    });
  } catch (e) { if (isDup(e)) return; throw e; }
}
export const spendInput = z.object({ retainerId: V.id, amount: z.string().max(10), note: V.str(200), opKey: V.opKey });
export async function spend(ctx: MemberCtx, i: z.output<typeof spendInput>) {
  need(ctx, 'finance.write');
  const r = (await (await col('retainers')).findOne({ _id: oid(i.retainerId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  await spendRetainer(ctx, { retainerId: i.retainerId, amount: units(r.unit, i.amount), note: i.note, opKey: i.opKey });
}
/** Period roll: expire what does not carry over, then grant the new quota. Guarded by revision so it happens once. */
export async function rollRetainers(now = new Date()) {
  const R = await col('retainers'), L = await col('studioRetainerLedger');
  for (const r of await R.find({ status: 'active', periodEnd: { $lte: now } }).limit(200).toArray()) await tx(async (s) => {
    const keep = Math.max(0, Math.min(r.balance, r.rolloverCap)), lost = Math.max(0, r.balance - keep), debt = Math.min(0, r.balance), next = keep + debt + r.quota, x = { session: s }, k = r.periodEnd.toISOString().slice(0, 10);
    const u = await R.updateOne({ _id: r._id, revision: r.revision }, { $set: { balance: next, periodStart: r.periodEnd, periodEnd: addMonths(r.periodEnd, 1), updatedAt: now }, $inc: { revision: 1 } }, x);
    if (!u.modifiedCount) return;
    const base = { workspaceId: r.workspaceId, retainerId: r._id, by: null, ...stamp() };
    if (lost) await L.insertOne({ _id: new ObjectId(), ...base, type: 'expire', amount: -lost, balanceAfter: keep, note: 'Hết kỳ', opKey: 'exp:' + k }, x);
    if (keep) await L.insertOne({ _id: new ObjectId(), ...base, type: 'rollover', amount: 0, balanceAfter: keep, note: 'Chuyển kỳ ' + keep, opKey: 'roll:' + k }, x);
    await L.insertOne({ _id: new ObjectId(), ...base, type: 'grant', amount: r.quota, balanceAfter: next, note: 'Kỳ mới', opKey: 'grant:' + k }, x);
  });
}
export async function listRetainers(ctx: Ctx) {
  const f: any = { workspaceId: ctx.ws._id };
  if (ctx.kind === 'client') f.orgId = { $in: ctx.billingOrgIds }; else need(ctx, 'finance.read');
  return (await col('retainers')).find(f).sort({ createdAt: -1 }).limit(100).toArray();
}
// ── Service credits (productised packages) ─────────────────────────────────
export const creditInput = z.object({ orgId: V.id, type: z.enum(['purchase', 'refund', 'adjust']), amount: z.coerce.number().int().min(-10000).max(10000), note: V.str(200, 3), expiresAt: V.optDate, opKey: V.opKey });
export async function addCredits(ctx: MemberCtx, i: z.output<typeof creditInput>) {
  need(ctx, 'finance.verify'); requireFeature(ctx, 'retainers');
  if (i.type !== 'adjust' && i.amount <= 0) fail('VALIDATION_ERROR', undefined, { amount: 'Cần lớn hơn 0.' });
  await moveCredits(ctx.ws._id, oid(i.orgId), i.amount, i.type, i.note, 'm:' + i.opKey, ctx.user._id, i.expiresAt ? endOfDay(i.expiresAt, ctx.ws.timezone) : null);
}
export async function moveCredits(workspaceId: ObjectId, orgId: ObjectId, amount: number, type: 'purchase' | 'use' | 'refund' | 'expire' | 'adjust', note: string, opKey: string, by: ObjectId | null, expiresAt: Date | null = null, session?: any) {
  const L = await col('serviceCreditLedger');
  if (await L.findOne({ workspaceId, opKey }, { session })) return;
  const go = async (s: any) => {
    const o = await (await col('clientOrgs')).findOneAndUpdate({ _id: orgId, workspaceId, ...(amount < 0 ? { $expr: { $gte: [{ $ifNull: ['$creditBalance', 0] }, -amount] } } : {}) }, { $inc: { creditBalance: amount } }, { session: s, returnDocument: 'after' });
    if (!o) fail('QUOTA_EXCEEDED', 'Không đủ credit.');
    await L.insertOne({ _id: new ObjectId(), workspaceId, orgId, type, amount, balanceAfter: o!.creditBalance ?? 0, note, opKey, by, expiresAt, remaining: amount > 0 ? amount : undefined, ...stamp() }, { session: s });
    // First-expiring first-out, so expiry later only removes what was never used.
    if (amount < 0 && type !== 'expire') { let left = -amount; for (const g of await L.find({ workspaceId, orgId, remaining: { $gt: 0 } }, { session: s }).sort({ expiresAt: 1, createdAt: 1 }).toArray()) { const t = Math.min(left, g.remaining!); await L.updateOne({ _id: g._id }, { $inc: { remaining: -t } }, { session: s }); left -= t; if (!left) break; } }
  };
  try { if (session) await go(session); else await tx(go); } catch (e) { if (isDup(e)) return; throw e; }
}
export async function expireCredits(now = new Date()) {
  const L = await col('serviceCreditLedger');
  for (const g of await L.find({ remaining: { $gt: 0 }, expiresAt: { $lte: now, $ne: null } }).limit(200).toArray()) await tx(async (s) => {
    const u = await L.updateOne({ _id: g._id, remaining: g.remaining }, { $set: { remaining: 0 } }, { session: s });
    if (u.modifiedCount) await moveCredits(g.workspaceId, g.orgId, -g.remaining!, 'expire', 'Hết hạn', 'exp:' + g._id, null, null, s);
  });
}
export async function week(ctx: MemberCtx, userId: ObjectId, w: string) {
  return (await col('timeEntries')).find({ workspaceId: ctx.ws._id, userId, week: w, deletedAt: null }).sort({ startedAt: 1 }).toArray();
}
export type { ClientCtx };
export { activity, isOid };
