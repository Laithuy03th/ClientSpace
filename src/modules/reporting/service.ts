import 'server-only';
import { formatMoney } from '@/lib/money';
import { serverT } from '@/lib/i18n.server';
import { z } from 'zod';
import { col, eq, ObjectId, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import { mulDiv } from '@/lib/money';
import { addDays, addMonths, fmtDate, ymd } from '@/lib/time';
import { has, need, scopedProjectIds, type ClientCtx, type MemberCtx } from '@/lib/context';
import { requireFeature } from '@/modules/billing/entitlements';
import { ACTIVE } from '@/modules/requests/service';
import { balance, invState } from '@/modules/invoices/service';
import { auditCtx, stamp } from '@/modules/ops/events';

// ── Dashboards ──────────────────────────────────────────────────────────────
export async function studioDashboard(ctx: MemberCtx) {
  const ids = await scopedProjectIds(ctx), w = { workspaceId: ctx.ws._id }, inP = { ...w, projectId: { $in: ids } }, now = new Date();
  const [cycles, changes, feedback, requests, tasks, mentions, due, inv, pend] = await Promise.all([
    (await col('reviewCycles')).find({ ...inP, active: true }).sort({ dueAt: 1 }).limit(20).toArray(),
    (await col('deliverables')).find({ ...inP, deletedAt: null, status: 'changes_requested' }).sort({ updatedAt: -1 }).limit(10).toArray(),
    (await col('threads')).aggregate<{ _id: { d: ObjectId; p: ObjectId }; n: number; last: Date }>([{ $match: { ...inP, scope: 'version', status: 'open', deletedAt: null, 'author.kind': { $ne: 'member' } } }, { $group: { _id: { d: '$deliverableId', p: '$projectId' }, n: { $sum: 1 }, last: { $max: '$lastAt' } } }, { $sort: { last: -1 } }, { $limit: 8 }]).toArray(),
    has(ctx, 'request.manage') ? (await col('requests')).find({ ...w, status: 'submitted' }).sort({ createdAt: 1 }).limit(8).toArray() : [],
    (await col('tasks')).find({ ...w, assigneeId: ctx.user._id, status: { $ne: 'done' } }).sort({ dueAt: 1 }).limit(12).toArray(),
    (await col('notifications')).find({ userId: ctx.user._id, workspaceId: ctx.ws._id, type: 'mention', readAt: null, audience: 'internal' }).sort({ createdAt: -1 }).limit(6).toArray(),
    (await col('projects')).find({ ...w, _id: { $in: ids }, status: { $in: ['active', 'waiting_client', 'planned'] }, dueAt: { $lt: addDays(now, 7), $ne: null } }).sort({ dueAt: 1 }).limit(8).toArray(),
    has(ctx, 'finance.read') ? (await col('studioInvoices')).find({ ...w, status: 'issued', $expr: { $gt: ['$totals.totalMinor', { $add: ['$paidMinor', '$creditedMinor'] }] } } as any).sort({ dueAt: 1 }).limit(50).toArray() : [],
    has(ctx, 'finance.verify') ? (await col('studioPayments')).countDocuments({ ...w, status: 'pending_verification' }) : 0,
  ]);
  const dids = [...cycles.map((c) => c.deliverableId), ...feedback.map((f) => f._id.d)];
  const ds = await (await col('deliverables')).find({ _id: { $in: dids } }, { projection: { title: 1, kind: 1 } }).toArray();
  const ps = await (await col('projects')).find({ _id: { $in: [...ids] } }, { projection: { name: 1, status: 1 } }).limit(2000).toArray();
  const D = (id: ObjectId) => ds.find((d) => eq(d._id, id)), P = (id: ObjectId) => ps.find((p) => eq(p._id, id))?.name ?? '';
  const byCur: Record<string, { due: number; overdue: number }> = {};
  for (const v of inv) { const o = (byCur[v.currency] ??= { due: 0, overdue: 0 }); o.due += balance(v); if (invState(v) === 'overdue') o.overdue += balance(v); }
  return {
    waitingClient: cycles.map((c) => ({ id: String(c._id), title: D(c.deliverableId)?.title ?? '', project: P(c.projectId), projectId: String(c.projectId), deliverableId: String(c.deliverableId), v: c.versionNumber, dueAt: c.dueAt ?? null, overdue: !!c.dueAt && c.dueAt < now, since: c.createdAt })),
    changes: changes.map((d) => ({ id: String(d._id), title: d.title, project: P(d.projectId), projectId: String(d.projectId), used: d.revisionsUsed, cap: d.revisionCap, at: d.updatedAt })),
    feedback: feedback.map((f) => ({ id: String(f._id.d), title: D(f._id.d)?.title ?? '', project: P(f._id.p), projectId: String(f._id.p), n: f.n, at: f.last })),
    requests: requests.map((r) => ({ id: String(r._id), title: r.title, number: r.number, at: r.submittedAt ?? r.createdAt })),
    tasks: tasks.map((t) => ({ id: String(t._id), title: t.title, project: P(t.projectId), projectId: String(t.projectId), dueAt: t.dueAt ?? null, overdue: !!t.dueAt && t.dueAt < now, status: t.status, priority: t.priority })),
    mentions: mentions.map((m) => ({ id: String(m._id), title: m.title, body: m.body, href: m.href, at: m.createdAt })),
    deadlines: due.map((p) => ({ id: String(p._id), name: p.name, dueAt: p.dueAt!, overdue: p.dueAt! < now })),
    money: has(ctx, 'finance.read') ? byCur : null, pendingPayments: pend, activeProjects: ps.filter((p) => ['active', 'waiting_client'].includes(p.status)).length,
  };
}
export interface Todo { kind: 'review' | 'quote' | 'change' | 'invoice' | 'info' | 'onboarding' | 'feedback'; title: string; sub: string; href: string; at: Date; dueAt: Date | null; overdue: boolean; assetId?: string | null; amount?: string }
/** "What do I need to do next?" for a client, ordered by urgency. */
export async function clientTodos(ctx: ClientCtx): Promise<Todo[]> {
  const t = serverT(ctx.user.locale), money = (n: number, c: string) => formatMoney(n, c, ctx.user.locale), base = '/p/' + ctx.ws.slug, now = new Date(), ids = await scopedProjectIds(ctx), w = { workspaceId: ctx.ws._id };
  const [cyc, quotes, crs, inv, reqs, projects] = await Promise.all([
    (await col('reviewCycles')).find({ ...w, projectId: { $in: ids }, active: true, 'reviewers.userId': ctx.user._id }).limit(30).toArray(),
    (await col('quotes')).find({ ...w, orgId: { $in: ctx.billingOrgIds }, status: 'sent' }).limit(20).toArray(),
    (await col('changeRequests')).find({ ...w, projectId: { $in: ids }, status: 'sent' }).limit(20).toArray(),
    (await col('studioInvoices')).find({ ...w, orgId: { $in: ctx.billingOrgIds }, status: 'issued' }).limit(50).toArray(),
    (await col('requests')).find({ ...w, createdBy: ctx.user._id, status: 'needs_info' }).limit(10).toArray(),
    (await col('projects')).find({ ...w, _id: { $in: ids } }, { projection: { name: 1, checklist: 1, status: 1 } }).toArray(),
  ]);
  const done = await (await col('reviewDecisions')).find({ cycleId: { $in: cyc.map((c) => c._id) }, userId: ctx.user._id }).toArray();
  const open = cyc.filter((c) => !done.some((d) => eq(d.cycleId, c._id)) && ctx.access.get(String(c.projectId))?.roles.has('approve'));
  const ds = await (await col('deliverables')).find({ _id: { $in: open.map((c) => c.deliverableId) } }).toArray(), vs = await (await col('assetVersions')).find({ _id: { $in: open.map((c) => c.versionId) } }).toArray();
  const P = (id: ObjectId) => projects.find((p) => eq(p._id, id))?.name ?? '';
  const out: Todo[] = [
    ...open.map((c) => ({ kind: 'review' as const, title: (ds.find((d) => eq(d._id, c.deliverableId))?.title ?? '') + ' · v' + c.versionNumber, sub: P(c.projectId), href: base + '/projects/' + c.projectId + '/d/' + c.deliverableId + '?v=' + c.versionNumber, at: c.createdAt, dueAt: c.dueAt ?? null, overdue: !!c.dueAt && c.dueAt < now, assetId: String(vs.find((v) => eq(v._id, c.versionId))?.assetId ?? '') || null })),
    ...quotes.filter((q) => !q.validUntil || q.validUntil > now).map((q) => ({ kind: 'quote' as const, title: q.title, sub: t('Báo giá') + ' #' + q.number, amount: money(q.totals.totalMinor, q.currency), href: base + '/quotes/' + q._id, at: q.sentAt ?? q.createdAt, dueAt: q.validUntil ?? null, overdue: false })),
    ...crs.filter((c) => (c.amountMinor > 0 ? ctx.billingOrgIds.some((o) => eq(o, c.orgId)) : ctx.access.get(String(c.projectId))?.roles.has('approve'))).map((c) => ({ kind: 'change' as const, title: c.title, sub: P(c.projectId), amount: c.amountMinor > 0 ? money(c.amountMinor, c.currency) : undefined, href: base + '/projects/' + c.projectId + '/changes', at: c.updatedAt, dueAt: null, overdue: false })),
    ...inv.filter((v) => balance(v) > 0).map((v) => ({ kind: 'invoice' as const, title: v.title, sub: v.number, amount: money(balance(v), v.currency), href: base + '/invoices/' + v._id, at: v.issuedAt ?? v.createdAt, dueAt: v.dueAt ?? null, overdue: invState(v) === 'overdue' })),
    ...reqs.map((r) => ({ kind: 'info' as const, title: r.title, sub: r.decisionReason ?? '', href: base + '/requests/' + r._id, at: r.updatedAt, dueAt: null, overdue: false })),
    ...projects.filter((p) => p.status === 'planned' && p.checklist.some((c) => c.client && !c.done)).map((p) => ({ kind: 'onboarding' as const, title: p.name, sub: t('Còn {n} mục chuẩn bị', { n: p.checklist.filter((c) => c.client && !c.done).length }), href: base + '/projects/' + p._id, at: new Date(0), dueAt: null, overdue: false })),
  ];
  return out.sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.dueAt ? +a.dueAt : 9e15) - (b.dueAt ? +b.dueAt : 9e15) || +b.at - +a.at);
}
// ── Reports ─────────────────────────────────────────────────────────────────
const median = (a: number[]) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Turnaround = request sent → cycle decided. Canceled/open cycles are excluded and counted separately. */
export async function approvalReport(ctx: MemberCtx, from: Date, to: Date) {
  need(ctx, 'report.read'); requireFeature(ctx, 'reports');
  const ids = await scopedProjectIds(ctx);
  const cs = await (await col('reviewCycles')).find({ workspaceId: ctx.ws._id, projectId: { $in: ids }, createdAt: { $gte: from, $lt: to } }).limit(5000).toArray();
  const decided = cs.filter((c) => c.decidedAt && ['approved', 'changes_requested'].includes(c.status));
  const hrs = decided.map((c) => (+c.decidedAt! - +c.createdAt) / 3_600_000);
  const ds = await (await col('deliverables')).find({ workspaceId: ctx.ws._id, projectId: { $in: ids }, deletedAt: null }).limit(3000).toArray();
  const appr = ds.filter((d) => d.status === 'approved');
  const weeks: Record<string, number[]> = {};
  for (const c of decided) (weeks[ymd(new Date(+c.decidedAt! - ((c.decidedAt!.getUTCDay() + 6) % 7) * 86_400_000), ctx.ws.timezone)] ??= []).push((+c.decidedAt! - +c.createdAt) / 3_600_000);
  return { sample: decided.length, medianHours: median(hrs), avgHours: hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : null, approvedFirst: decided.filter((c) => c.status === 'approved').length, changes: decided.filter((c) => c.status === 'changes_requested').length, open: cs.filter((c) => c.active).length, canceled: cs.filter((c) => c.status === 'canceled').length, avgRounds: appr.length ? appr.reduce((a, d) => a + d.revisionsUsed, 0) / appr.length : null, approvedDeliverables: appr.length, overCap: ds.filter((d) => d.revisionsUsed > d.revisionCap).length, series: Object.entries(weeks).sort().map(([k, v]) => ({ label: k, value: median(v)!, n: v.length })) };
}
export async function deliveryReport(ctx: MemberCtx, from: Date, to: Date) {
  need(ctx, 'report.read'); requireFeature(ctx, 'reports');
  const ids = await scopedProjectIds(ctx);
  const ps = await (await col('projects')).find({ workspaceId: ctx.ws._id, _id: { $in: ids }, completedAt: { $gte: from, $lt: to } }).limit(1000).toArray();
  const ms = await (await col('milestones')).find({ workspaceId: ctx.ws._id, projectId: { $in: ids }, status: 'done', completedAt: { $gte: from, $lt: to } }).limit(3000).toArray();
  // On-time is judged against the deadline snapshot taken when the project was created.
  const judge = (done: Date, due?: Date | null) => (due ? (done <= due ? 'onTime' : 'late') : 'noDeadline');
  const tally = (a: ('onTime' | 'late' | 'noDeadline')[]) => ({ onTime: a.filter((x) => x === 'onTime').length, late: a.filter((x) => x === 'late').length, noDeadline: a.filter((x) => x === 'noDeadline').length });
  return { projects: tally(ps.map((p) => judge(p.completedAt!, p.dueSnapshot))), milestones: tally(ms.map((m) => judge(m.completedAt!, m.dueAt))) };
}
export async function revenueReport(ctx: MemberCtx, months = 6) {
  need(ctx, 'finance.read');
  const start = addMonths(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)), -(months - 1));
  // Cash basis, from the studio ledger only. Currencies are never added together.
  const pays = await (await col('studioPayments')).find({ workspaceId: ctx.ws._id, status: 'confirmed', receivedAt: { $gte: start } }).limit(5000).toArray();
  const ref = await (await col('studioAdjustments')).find({ workspaceId: ctx.ws._id, type: 'refund', status: 'confirmed', confirmedAt: { $gte: start } }).toArray();
  const inv = await (await col('studioInvoices')).find({ workspaceId: ctx.ws._id, status: 'issued', issuedAt: { $gte: start } }).limit(5000).toArray();
  const out: Record<string, { month: string; received: number; refunded: number; invoiced: number }[]> = {};
  const slot = (cur: string, d: Date) => { const m = ymd(d, ctx.ws.timezone).slice(0, 7); out[cur] ??= Array.from({ length: months }, (_, k) => ({ month: addMonths(start, k).toISOString().slice(0, 7), received: 0, refunded: 0, invoiced: 0 })); return out[cur].find((x) => x.month === m); };
  for (const p of pays) { const x = slot(p.currency, p.receivedAt!); if (x) x.received += p.amountMinor; }
  for (const r of ref) { const x = slot(r.currency, r.confirmedAt!); if (x) x.refunded += r.amountMinor; }
  for (const v of inv) { const x = slot(v.currency, v.issuedAt!); if (x) x.invoiced += v.totals.totalMinor; }
  return out;
}
export async function profitabilityReport(ctx: MemberCtx) {
  need(ctx, 'margin.read'); requireFeature(ctx, 'reports');
  const ids = await scopedProjectIds(ctx), w = { workspaceId: ctx.ws._id, projectId: { $in: ids } };
  const [ps, es, inv, orgs] = await Promise.all([(await col('projects')).find({ _id: { $in: ids } }).limit(1000).toArray(), (await col('timeEntries')).find({ ...w, deletedAt: null }).limit(20000).toArray(), (await col('studioInvoices')).find({ ...w, status: 'issued' }).limit(5000).toArray(), (await col('clientOrgs')).find({ workspaceId: ctx.ws._id }, { projection: { name: 1 } }).toArray()]);
  return ps.map((p) => {
    const t = es.filter((e) => eq(e.projectId, p._id)), v = inv.filter((x) => eq(x.projectId, p._id)), priced = t.filter((e) => e.costRateMinor != null);
    const revenue = v.length ? v.reduce((a, x) => a + x.totals.totalMinor - x.creditedMinor, 0) : null, cost = priced.length ? priced.reduce((a, e) => a + mulDiv(e.costRateMinor!, e.minutes, 60), 0) : null;
    return { id: String(p._id), name: p.name, client: orgs.find((o) => eq(o._id, p.orgId))?.name ?? '', currency: p.currency, minutes: t.reduce((a, e) => a + e.minutes, 0), uncosted: t.filter((e) => e.costRateMinor == null).reduce((a, e) => a + e.minutes, 0), revenue, cost, margin: revenue != null && cost != null ? revenue - cost : null };
  }).filter((r) => r.revenue != null || r.minutes > 0);
}
export async function healthReport(ctx: MemberCtx) {
  need(ctx, 'report.read');
  const w = { workspaceId: ctx.ws._id }, since = addDays(new Date(), -30);
  const g = async (name: 'jobs' | 'emailDeliveries' | 'uploadIntents') => Object.fromEntries((await (await col(name)).aggregate<{ _id: string; n: number }>([{ $match: { ...w, createdAt: { $gte: since } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]).toArray()).map((r) => [r._id, r.n]));
  return { jobs: await g('jobs'), emails: await g('emailDeliveries'), uploads: await g('uploadIntents') };
}
// ── Export ──────────────────────────────────────────────────────────────────
export const EXPORTS = { projects: 'Dự án', tasks: 'Công việc', clients: 'Khách hàng', requests: 'Yêu cầu', feedback: 'Góp ý', time: 'Giờ làm', invoices: 'Yêu cầu thanh toán', payments: 'Tiền về' } as const;
export type ExportKind = keyof typeof EXPORTS;
/** One page of rows for CSV/JSON. Scope is applied in the query; this is a data export, not a backup. */
export async function exportRows(ctx: MemberCtx, kind: ExportKind, page = 0): Promise<{ head: string[]; rows: unknown[][]; more: boolean }> {
  need(ctx, 'export.run');
  const ids = await scopedProjectIds(ctx), w = { workspaceId: ctx.ws._id }, inP = { ...w, projectId: { $in: ids } }, L = 1000, tz = ctx.ws.timezone;
  const opt = { skip: page * L, limit: L + 1, sort: { _id: 1 } as const };
  const pn = new Map((await (await col('projects')).find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray()).map((p) => [String(p._id), p.name]));
  const pack = (head: string[], rows: unknown[][]) => ({ head, rows: rows.slice(0, L), more: rows.length > L });
  switch (kind) {
    case 'projects': return pack(['Số', 'Tên', 'Trạng thái', 'Hạn', 'Vòng sửa'], (await (await col('projects')).find({ _id: { $in: ids } }, opt).toArray()).map((p) => ['DA-' + p.number, p.name, p.status, p.dueAt ? ymd(p.dueAt, tz) : '', p.revisionCap]));
    case 'tasks': return pack(['Dự án', 'Việc', 'Trạng thái', 'Ưu tiên', 'Hạn', 'Ước tính (phút)'], (await (await col('tasks')).find(inP, opt).toArray()).map((t) => [pn.get(String(t.projectId)), t.title, t.status, t.priority, t.dueAt ? ymd(t.dueAt, tz) : '', t.estimateMinutes ?? '']));
    case 'clients': need(ctx, 'client.manage'); return pack(['Tên', 'Pháp nhân', 'Mã số thuế', 'Địa chỉ', 'Email thanh toán'], (await (await col('clientOrgs')).find(w, opt).toArray()).map((c) => [c.name, c.legalName, c.taxCode, c.address, c.billingEmail]));
    case 'requests': need(ctx, 'request.manage'); return pack(['Số', 'Tiêu đề', 'Trạng thái', 'Ưu tiên', 'Gửi lúc'], (await (await col('requests')).find({ ...w, status: { $ne: 'draft' } }, opt).toArray()).map((r) => [r.number, r.title, r.status, r.priority, r.submittedAt ? fmtDate(r.submittedAt, tz) : '']));
    case 'feedback': { const ts = await (await col('threads')).find({ ...inP, scope: 'version', deletedAt: null }, opt).toArray(); const cs = await (await col('comments')).find({ threadId: { $in: ts.map((t) => t._id) }, deletedAt: null }).sort({ createdAt: 1 }).toArray(); return pack(['Dự án', '#', 'Bản', 'Phạm vi', 'Trạng thái', 'Người viết', 'Nội dung'], ts.map((t) => [pn.get(String(t.projectId)), t.number, 'v' + t.versionNumber, t.visibility, t.status, t.author.name, cs.find((c) => eq(c.threadId, t._id))?.body])); }
    case 'time': { const all = has(ctx, 'time.approve'); return pack(['Dự án', 'Ngày', 'Phút', 'Tính tiền', 'Trạng thái', 'Ghi chú'], (await (await col('timeEntries')).find({ ...inP, deletedAt: null, ...(all ? {} : { userId: ctx.user._id }) }, opt).toArray()).map((e) => [pn.get(String(e.projectId)), ymd(e.startedAt, tz), e.minutes, e.billable ? 'có' : 'không', e.status, e.note])); }
    case 'invoices': need(ctx, 'finance.read'); return pack(['Số', 'Tiêu đề', 'Trạng thái', 'Tiền tệ', 'Tổng', 'Đã trả', 'Đã giảm', 'Còn lại', 'Hạn'], (await (await col('studioInvoices')).find(w, opt).toArray()).map((v) => [v.number, v.title, invState(v), v.currency, v.totals.totalMinor, v.paidMinor, v.creditedMinor, balance(v), v.dueAt ? ymd(v.dueAt, tz) : '']));
    case 'payments': need(ctx, 'finance.read'); return pack(['Mã tham chiếu', 'Trạng thái', 'Tiền tệ', 'Số tiền', 'Đã phân bổ', 'Đã hoàn', 'Ngày nhận'], (await (await col('studioPayments')).find(w, opt).toArray()).map((p) => [p.reference, p.status, p.currency, p.amountMinor, p.allocatedMinor, p.refundedMinor, p.receivedAt ? ymd(p.receivedAt, tz) : '']));
  }
  return fail('VALIDATION_ERROR');
}
export async function logExport(ctx: MemberCtx, kind: string, rows: number) { await auditCtx(ctx, 'export.run', kind, { rows }); }
export const scheduleInput = z.object({ report: z.enum(['approvals', 'workweek']), every: z.enum(['week', 'month']) });
export async function scheduleReport(ctx: MemberCtx, i: z.output<typeof scheduleInput>) {
  need(ctx, 'report.read'); requireFeature(ctx, 'reports');
  if ((await (await col('scheduledReports')).countDocuments({ workspaceId: ctx.ws._id, userId: ctx.user._id, active: true })) >= 5) fail('QUOTA_EXCEEDED', 'Tối đa 5 báo cáo định kỳ.');
  await (await col('scheduledReports')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, report: i.report, every: i.every, nextAt: addDays(new Date(), i.every === 'week' ? 7 : 30), userId: ctx.user._id, active: true, ...stamp() });
}
export async function stopReport(ctx: MemberCtx, i: { id: string }) { await (await col('scheduledReports')).updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, userId: ctx.user._id }, { $set: { active: false } }); }
export { ACTIVE, V };
