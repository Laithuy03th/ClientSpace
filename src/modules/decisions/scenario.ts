import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import { mulDiv, parseMoney } from '@/lib/money';
import { ymd } from '@/lib/time';
import { has, loadProject, need, scopedProjectIds, type MemberCtx } from '@/lib/context';
import type { ScenarioSnapshot } from '@/lib/schema.v2';
import { auditCtx, notify, stamp } from '@/modules/ops/events';
import { assertMember } from '@/modules/projects/service';
import { activeBaseline } from './scope';
import { loadOffer } from './offers';

/**
 * Deterministic calculator, method `range-v1` (docs/SCENARIO_METHOD.md). It reads, computes and stores its own inputs;
 * it never writes to the project. Low/high is the range the studio typed, not a statistical interval. A missing input
 * makes the affected output null with a reason, never zero.
 */
export const METHOD = 'range-v1';
export interface Work { label: string; userId: string | null; low: number | null; high: number | null; afterPrev: boolean }
export interface Case { key: string; name: string; fee: number | null; currency: string; external: number; externalCurrency: string; work: Work[] }
export interface Person { userId: string; name: string; weeklyMinutes: number | null; costMinor: number | null; billMinor: number | null; currency: string | null; bookedMinutes: number; unestimated: number }
export interface Calendar { start: string; workDays: number[]; holidays: string[]; timezone: string }
export interface CaseOut { key: string; name: string; hoursLow: number | null; hoursHigh: number | null; cost: Record<string, { low: number | null; high: number | null }>; fee: number | null; currency: string; marginLow: number | null; marginHigh: number | null; marginPctLow: number | null; finishLow: string | null; finishHigh: string | null; load: { userId: string; name: string; low: number; high: number }[]; missing: string[] }
const ymdAdd = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
/** Walks working days from the start; each consumes one day's share of the person's weekly hours, after what is already booked. */
export function finishDay(minutes: number, p: Person, cal: Calendar, from: string): string | null {
  if (!p.weeklyMinutes || !cal.workDays.length) return null;
  const perDay = p.weeklyMinutes / cal.workDays.length; let left = minutes, d = from;
  for (let n = 0; n < 730; n++, d = ymdAdd(d, 1)) { if (!cal.workDays.includes(new Date(d + 'T00:00:00Z').getUTCDay()) || cal.holidays.includes(d)) continue; left -= perDay; if (left <= 0.5) return d; }
  return null;
}
export function compute(c: Case, people: Person[], cal: Calendar): CaseOut {
  const missing: string[] = [], by = new Map<string, { low: number; high: number }>(), cost: CaseOut['cost'] = {};
  const noEst = c.work.filter((w) => w.low == null || w.high == null), noOne = c.work.filter((w) => !w.userId);
  if (!c.work.length) missing.push('Chưa nhập việc.'); if (noEst.length) missing.push(noEst.length + ' việc chưa có khoảng giờ.'); if (noOne.length) missing.push(noOne.length + ' việc chưa có người làm.');
  const sum = (f: 'low' | 'high') => (!c.work.length || noEst.length ? null : c.work.reduce((n, w) => n + w[f]!, 0));
  for (const w of c.work) if (w.userId && w.low != null && w.high != null) { const x = by.get(w.userId) ?? { low: 0, high: 0 }; by.set(w.userId, { low: x.low + w.low, high: x.high + w.high }); }
  let costKnown = !noEst.length && !noOne.length && c.work.length > 0;
  for (const [u, m] of by) {
    const p = people.find((x) => x.userId === u);
    if (!p || p.costMinor == null || !p.currency) { costKnown = false; missing.push((p?.name ?? 'Một người') + ' chưa có đơn giá chi phí.'); continue; }
    const k = (cost[p.currency] ??= { low: 0, high: 0 }); k.low = (k.low ?? 0) + mulDiv(p.costMinor, m.low, 60); k.high = (k.high ?? 0) + mulDiv(p.costMinor, m.high, 60);
  }
  if (c.external) { const k = (cost[c.externalCurrency] ??= { low: 0, high: 0 }); k.low = (k.low ?? 0) + c.external; k.high = (k.high ?? 0) + c.external; }
  if (!costKnown) for (const k of Object.keys(cost)) cost[k] = { low: null, high: null };
  // Different currencies are listed side by side and never added up.
  const keys = Object.keys(cost), single = keys.length === 0 || (keys.length === 1 && keys[0] === c.currency);
  if (!single) missing.push('Có nhiều loại tiền: chi phí tách riêng, không tính chênh lệch.'); if (c.fee == null) missing.push('Chưa có phí đề xuất.');
  const t = single && costKnown ? cost[c.currency] ?? { low: 0, high: 0 } : null, marginLow = t && c.fee != null && t.high != null ? c.fee - t.high : null, marginHigh = t && c.fee != null && t.low != null ? c.fee - t.low : null;
  // Dates: people work in parallel; a step marked "after the previous one" starts when that step's person is done.
  const finish = (f: 'low' | 'high'): string | null => {
    if (!costlessReady()) return null;
    // Day resolution: one person's steps add up from their own start; a dependent step begins the day after the one it waits for.
    const at = new Map<string, { start: string; minutes: number; end: string }>(); let prevEnd: string | null = null, last = cal.start;
    for (const w of c.work) {
      const p = people.find((x) => x.userId === w.userId)!, cur = at.get(p.userId), gate = w.afterPrev && prevEnd ? ymdAdd(prevEnd, 1) : null;
      const wait = !!gate && gate > (cur?.end ?? cal.start), start = wait ? gate! : cur?.start ?? cal.start, minutes = (wait ? 0 : cur?.minutes ?? 0) + (cur ? 0 : p.bookedMinutes) + w[f]!, end = finishDay(minutes, p, cal, start);
      if (!end) return null;
      at.set(p.userId, { start, minutes, end }); prevEnd = end; if (end > last) last = end;
    }
    return last;
  };
  const costlessReady = () => c.work.length > 0 && c.work.every((w) => w.low != null && w.high != null && w.userId && people.find((p) => p.userId === w.userId)?.weeklyMinutes) && people.filter((p) => by.has(p.userId)).every((p) => !p.unestimated);
  for (const p of people.filter((x) => by.has(x.userId))) { if (!p.weeklyMinutes) missing.push(p.name + ' chưa khai giờ làm mỗi tuần.'); if (p.unestimated) missing.push(p.name + ' có ' + p.unestimated + ' việc đang chạy chưa ước tính.'); }
  return { key: c.key, name: c.name, hoursLow: sum('low'), hoursHigh: sum('high'), cost, fee: c.fee, currency: c.currency, marginLow, marginHigh, marginPctLow: marginLow != null && c.fee ? Math.round((marginLow / c.fee) * 1000) / 10 : null, finishLow: finish('low'), finishHigh: finish('high'), load: [...by].map(([u, m]) => ({ userId: u, name: people.find((p) => p.userId === u)?.name ?? '', ...m })), missing: [...new Set(missing)] };
}
export async function people(ctx: MemberCtx, projectId: ObjectId): Promise<Person[]> {
  const ms = await (await col('memberships')).find({ workspaceId: ctx.ws._id, status: 'active' }).toArray(), us = await (await col('users')).find({ _id: { $in: ms.map((m) => m.userId) } }, { projection: { name: 1 } }).toArray();
  const rates = has(ctx, 'margin.read') ? await (await col('rateCards')).find({ workspaceId: ctx.ws._id, from: { $lte: new Date() } }).sort({ from: -1 }).toArray() : [], ts = await (await col('tasks')).find({ workspaceId: ctx.ws._id, status: { $ne: 'done' }, assigneeId: { $in: ms.map((m) => m.userId) } }, { projection: { assigneeId: 1, estimateMinutes: 1 } }).limit(5000).toArray();
  void projectId;
  return ms.map((m) => { const r = rates.find((x) => eq(x.userId, m.userId)), mine = ts.filter((t) => eq(t.assigneeId, m.userId)); return { userId: String(m.userId), name: us.find((u) => eq(u._id, m.userId))?.name ?? '', weeklyMinutes: m.weeklyHours ? m.weeklyHours * 60 : null, costMinor: r?.costRateMinor ?? null, billMinor: r?.billRateMinor ?? null, currency: r?.currency ?? null, bookedMinutes: mine.reduce((n, t) => n + (t.estimateMinutes ?? 0), 0), unestimated: mine.filter((t) => !t.estimateMinutes).length }; });
}
const work = z.object({ label: V.str(120), userId: V.optId, low: V.hours.default(null), high: V.hours.default(null), afterPrev: V.bool.default(false) });
export const scenarioInput = z.object({ projectId: V.id, offerId: V.optId, title: V.str(120, 3), start: V.dateStr, cases: z.array(z.object({ name: V.str(60), fee: V.optStr(24), currency: z.string().max(3).optional(), external: V.optStr(24), externalCurrency: z.string().max(3).optional(), work: z.array(work).max(30) })).min(1).max(4) });
const needSim = (ctx: MemberCtx) => { need(ctx, 'margin.read'); };
export async function run(ctx: MemberCtx, i: z.output<typeof scenarioInput>): Promise<string> {
  needSim(ctx); const p = await loadProject(ctx, i.projectId), base = await activeBaseline(ctx.ws._id, p._id), ps = await people(ctx, p._id);
  if (i.offerId) { const o = await loadOffer(ctx, i.offerId); if (!eq(o.projectId, p._id)) fail('NOT_FOUND'); }
  const cal: Calendar = { start: i.start, workDays: ctx.ws.policies.workDays, holidays: ctx.ws.policies.holidays, timezone: ctx.ws.timezone };
  const cases: Case[] = i.cases.map((c, n) => { const cur = c.currency || p.currency, ex = c.externalCurrency || cur; for (const w of c.work) if (w.low != null && w.high != null && w.low > w.high) fail('VALIDATION_ERROR', 'Giờ cao phải lớn hơn giờ thấp.'); return { key: String.fromCharCode(65 + n), name: c.name, fee: c.fee ? parseMoney(c.fee, cur) : null, currency: cur, external: c.external ? parseMoney(c.external, ex) : 0, externalCurrency: ex, work: c.work }; });
  const out = cases.map((c) => compute(c, ps, cal)), used = new Set(cases.flatMap((c) => c.work.map((w) => w.userId)));
  const doc: ScenarioSnapshot = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, offerId: i.offerId ? oid(i.offerId) : null, title: i.title, method: METHOD, permissionClass: 'internal', baseRevision: base?.revision ?? null, input: { cases, people: ps.filter((x) => used.has(x.userId)), calendar: cal, projectDue: p.dueAt ?? null }, output: { cases: out }, missing: [...new Set(out.flatMap((o) => o.missing))], createdBy: ctx.user._id, ...stamp() };
  await (await col('scenarioSnapshots')).insertOne(doc); await auditCtx(ctx, 'scenario.run', String(doc._id), { method: METHOD, cases: cases.length });
  return String(doc._id);
}
export async function scenarios(ctx: MemberCtx, projectId: ObjectId) { needSim(ctx); return (await col('scenarioSnapshots')).find({ workspaceId: ctx.ws._id, projectId }).sort({ createdAt: -1 }).limit(20).toArray(); }
export async function loadScenario(ctx: MemberCtx, id: string) { needSim(ctx); const s = (isOid(id) ? await (await col('scenarioSnapshots')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND'); await loadProject(ctx, s.projectId); return s; }
/** Has anything the snapshot stood on moved? Checked live, before any use of the numbers. */
export async function revalidate(ctx: MemberCtx, s: ScenarioSnapshot) {
  const base = await activeBaseline(ctx.ws._id, s.projectId), ps = await people(ctx, s.projectId), old = (s.input as { people: Person[] }).people, why: string[] = [];
  if ((base?.revision ?? null) !== s.baseRevision) why.push('Phạm vi đã đổi sang r' + (base?.revision ?? '—') + '.');
  for (const o of old) { const n = ps.find((x) => x.userId === o.userId); if (!n) { why.push(o.name + ' không còn trong nhóm.'); continue; } if (n.weeklyMinutes !== o.weeklyMinutes) why.push(o.name + ' đổi giờ làm.'); if (n.costMinor !== o.costMinor) why.push(o.name + ' đổi đơn giá.'); if (Math.abs(n.bookedMinutes - o.bookedMinutes) > 60) why.push(o.name + ' đổi khối lượng việc.'); }
  return why;
}
export const applyInput = z.object({ id: V.id, caseKey: z.string().max(2), offerId: V.id, optionKey: z.string().max(2) });
/** SIM-05. "Applying" copies the chosen range and date into a draft offer, which then goes through the normal send and accept. */
export async function applyScenario(ctx: MemberCtx, i: z.output<typeof applyInput>) {
  const s = await loadScenario(ctx, i.id); await loadProject(ctx, s.projectId, 'manage'); need(ctx, 'finance.write');
  const why = await revalidate(ctx, s); if (why.length) fail('CONFLICT', 'Dữ liệu đã đổi từ lúc tính: ' + why.join(' ') + ' Hãy tính lại.');
  const c = (s.output as { cases: CaseOut[] }).cases.find((x) => x.key === i.caseKey) ?? fail('NOT_FOUND'), o = await loadOffer(ctx, i.offerId);
  if (!eq(o.projectId, s.projectId)) fail('NOT_FOUND'); if (!o.options.some((x) => x.key === i.optionKey)) fail('NOT_FOUND');
  const r = await (await col('changeOffers')).updateOne({ _id: o._id, status: 'draft', rev: o.rev, 'options.key': i.optionKey }, { $set: { 'options.$.effortLow': c.hoursLow, 'options.$.effortHigh': c.hoursHigh, ...(c.fee != null && c.currency === o.currency ? { 'options.$.feeMinor': c.fee } : {}), ...(c.finishHigh ? { 'options.$.dueAt': V.deadline(c.finishHigh, ctx.ws.timezone) } : {}), classification: null, updatedAt: new Date() }, $inc: { rev: 1 } });
  if (!r.modifiedCount) fail('CONFLICT', 'Chỉ sửa được bản nháp.');
  await (await col('scenarioSnapshots')).updateOne({ _id: s._id }, { $set: { appliedAt: new Date(), appliedTo: o._id } }); await auditCtx(ctx, 'scenario.applied', i.id, { offer: i.offerId, case: i.caseKey });
}

// ── SIM-06/07 history, without names ────────────────────────────────────────
export const MIN_SAMPLE = 5;
const quant = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
/** Approved time against the estimate, per finished task. Grouped by label; people are never listed or ranked. */
export async function accuracy(ctx: MemberCtx) {
  need(ctx, 'report.read'); const ids = await scopedProjectIds(ctx), ts = await (await col('tasks')).find({ workspaceId: ctx.ws._id, projectId: { $in: ids }, status: 'done', estimateMinutes: { $gt: 0 } }, { projection: { title: 1, estimateMinutes: 1, labels: 1, opKey: 1 } }).limit(3000).toArray();
  const es = await (await col('timeEntries')).aggregate<{ _id: ObjectId; n: number }>([{ $match: { workspaceId: ctx.ws._id, taskId: { $in: ts.map((t) => t._id) }, status: 'approved', deletedAt: null } }, { $group: { _id: '$taskId', n: { $sum: '$minutes' } } }]).toArray();
  const rows = ts.map((t) => ({ label: t.labels[0] ?? 'khác', est: t.estimateMinutes!, act: es.find((e) => eq(e._id, t._id))?.n ?? null, scope: !!t.opKey || t.labels.includes('phat-sinh') }));
  const groups = [...new Set(rows.map((r) => r.label))].map((label) => { const g = rows.filter((r) => r.label === label), ok = g.filter((r) => r.act != null && !r.scope), ratio = ok.map((r) => r.act! / r.est); return { label, sample: ok.length, untracked: g.filter((r) => r.act == null).length, scopeChange: g.filter((r) => r.scope).length, enough: ok.length >= MIN_SAMPLE, low: ok.length >= MIN_SAMPLE ? quant(ratio, 0.25) : null, median: ok.length >= MIN_SAMPLE ? quant(ratio, 0.5) : null, high: ok.length >= MIN_SAMPLE ? quant(ratio, 0.75) : null, outliers: ratio.filter((x) => x > 3 || x < 0.25).length }; });
  return groups.sort((a, b) => b.sample - a.sample);
}

// ── SIM-08 dry run ──────────────────────────────────────────────────────────
export const dryInput = z.object({ projectId: V.id, rows: z.array(z.object({ taskId: V.id, userId: V.optId, due: V.optDate })).min(1).max(60) });
export async function dryRun(ctx: MemberCtx, i: z.output<typeof dryInput>) {
  const p = await loadProject(ctx, i.projectId, 'manage'), ps = await people(ctx, p._id), ts = await (await col('tasks')).find({ workspaceId: ctx.ws._id, projectId: p._id, _id: { $in: i.rows.map((r) => oid(r.taskId)) }, status: { $ne: 'done' } }).toArray(), missing: string[] = [], load = new Map<string, number>(), clash: string[] = [];
  for (const r of i.rows) { const t = ts.find((x) => eq(x._id, r.taskId)); if (!t) { missing.push('Có việc không còn mở.'); continue; } if (!t.estimateMinutes) { missing.push(t.title + ': chưa ước tính.'); continue; } if (!r.userId || !r.due) { missing.push(t.title + ': chưa có người hoặc hạn.'); continue; } const wk = r.due.slice(0, 10), k = r.userId + '|' + ymdAdd(wk, -((new Date(wk + 'T00:00:00Z').getUTCDay() + 6) % 7)); load.set(k, (load.get(k) ?? 0) + t.estimateMinutes); for (const b of t.blockedBy) { const dep = i.rows.find((x) => eq(b, x.taskId)); if (dep?.due && dep.due > r.due) clash.push(t.title + ' xong trước việc nó phụ thuộc.'); } }
  // Work already promised in the same week counts too, except the rows being tried.
  const other = await (await col('tasks')).find({ workspaceId: ctx.ws._id, status: { $ne: 'done' }, dueAt: { $ne: null }, estimateMinutes: { $gt: 0 }, assigneeId: { $in: ps.map((x) => oid(x.userId)) }, _id: { $nin: i.rows.map((r) => oid(r.taskId)) } }, { projection: { assigneeId: 1, dueAt: 1, estimateMinutes: 1 } }).limit(5000).toArray(), held = new Map<string, number>();
  for (const t of other) { const wk = ymd(t.dueAt!, ctx.ws.timezone), k = t.assigneeId + '|' + ymdAdd(wk, -((new Date(wk + 'T00:00:00Z').getUTCDay() + 6) % 7)); held.set(k, (held.get(k) ?? 0) + t.estimateMinutes!); }
  const rows = [...load].map(([k, m]) => { const [u, week] = k.split('|'), person = ps.find((x) => x.userId === u), booked = held.get(k) ?? 0; return { name: person?.name ?? '', week, minutes: m, booked, capacity: person?.weeklyMinutes ?? null, over: person?.weeklyMinutes != null ? m + booked > person.weeklyMinutes : null }; }).sort((a, b) => a.week.localeCompare(b.week));
  return { rows, bottlenecks: rows.filter((r) => r.over).map((r) => r.name + ' tuần ' + r.week), clash: [...new Set(clash)], missing: [...new Set(missing)] };
}
/** Applies only the rows the person ticked. Each row goes to a current member of this studio, under the task's own revision; one notice per person. */
export async function applyDry(ctx: MemberCtx, i: z.output<typeof dryInput>) {
  const p = await loadProject(ctx, i.projectId, 'manage'), got = new Map<string, number>(); let n = 0;
  for (const r of i.rows) if (r.userId) await assertMember(ctx, r.userId, 'userId');
  for (const r of i.rows) { const t = await (await col('tasks')).findOne({ _id: oid(r.taskId), workspaceId: ctx.ws._id, projectId: p._id, status: { $ne: 'done' } }); if (!t) continue; const u = await (await col('tasks')).updateOne({ _id: t._id, revision: t.revision }, { $set: { ...(r.userId ? { assigneeId: oid(r.userId) } : {}), ...(r.due ? { dueAt: V.deadline(r.due, ctx.ws.timezone) } : {}), updatedAt: new Date() }, $inc: { revision: 1 } }); n += u.modifiedCount; if (u.modifiedCount && r.userId && !eq(t.assigneeId, r.userId)) got.set(r.userId, (got.get(r.userId) ?? 0) + 1); }
  for (const [u, k] of got) if (!eq(ctx.user._id, u)) await notify(ctx.ws, [oid(u)], { type: 'task', title: 'Bạn được giao ' + k + ' việc: ' + p.name, body: '', href: '/w/' + ctx.ws.slug + '/projects/' + p._id + '/tasks', audience: 'internal', projectId: p._id, key: 'dry:' + p._id + ':' + u + ':' + Date.now() });
  await auditCtx(ctx, 'schedule.applied', i.projectId, { tasks: n }); return n;
}
