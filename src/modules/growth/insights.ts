import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import { has, loadProject, scopedProjectIds, type MemberCtx } from '@/lib/context';
import { balance, invState } from '@/modules/invoices/service';
import { formatMoney } from '@/lib/money';
import { serverT } from '@/lib/i18n.server';
import { activity, notify } from '@/modules/ops/events';

export interface Insight { key: string; title: string; why: string; href: string; action: string; nudge?: string; level: 'mark' | 'warn' | 'info'; score: number }
const DAY = 86_400_000;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Plain rules over the viewer's own scope. Every suggestion says which numbers it came from; nothing is predicted. */
export async function insights(ctx: MemberCtx, now = new Date()): Promise<Insight[]> {
  const l = ctx.user.locale, t = serverT(l), days = (n: number) => (n < 1 ? t('{n} giờ', { n: Math.max(1, Math.round(n * 24)) }) : t('{n} ngày', { n: (Math.round(n * 10) / 10).toString().replace('.', l === 'en' ? '.' : ',') }));
  const ids = await scopedProjectIds(ctx), w = { workspaceId: ctx.ws._id, projectId: { $in: ids } }, b = '/w/' + ctx.ws.slug, out: Insight[] = [];
  const [cycles, past, ds, ps, pubs] = await Promise.all([
    (await col('reviewCycles')).find({ ...w, active: true }).limit(50).toArray(),
    (await col('reviewCycles')).find({ ...w, decidedAt: { $gt: new Date(+now - 180 * DAY) }, status: { $in: ['approved', 'changes_requested'] } }).limit(500).toArray(),
    (await col('deliverables')).find({ ...w, deletedAt: null, status: { $ne: 'approved' } }).limit(300).toArray(),
    (await col('projects')).find({ workspaceId: ctx.ws._id, _id: { $in: ids }, status: { $in: ['active', 'waiting_client', 'planned'] } }, { projection: { name: 1, orgId: 1, dueAt: 1, status: 1 } }).limit(500).toArray(),
    (await col('assetVersions')).find({ workspaceId: ctx.ws._id, projectId: { $in: ids }, publishedAt: { $lt: new Date(+now - 2 * DAY), $ne: null } }, { projection: { deliverableId: 1, number: 1, publishedAt: 1 } }).limit(500).toArray(),
  ]);
  const P = (id: ObjectId) => ps.find((p) => eq(p._id, id)), orgOf = (id: ObjectId) => String(P(id)?.orgId ?? ''), room = (d: { _id: ObjectId; projectId: ObjectId }) => b + '/projects/' + d.projectId + '/d/' + d._id;
  for (const c of cycles) {
    const d = ds.find((x) => eq(x._id, c.deliverableId)); if (!d || !P(c.projectId)) continue;
    const mine = past.filter((x) => orgOf(x.projectId) === orgOf(c.projectId)).map((x) => (+x.decidedAt! - +x.createdAt) / DAY), age = (+now - +c.createdAt) / DAY;
    if (mine.length >= 2 && age > Math.max(1, median(mine) * 1.5)) out.push({ key: 'slow:' + c._id, title: t('{x}: khách duyệt chậm hơn thường lệ', { x: d.title }), why: t('Đã chờ {a}, {n} vòng trước của khách này thường mất {b}.', { a: days(age), n: mine.length, b: days(median(mine)) }), href: room(d) + '?v=' + c.versionNumber, action: t('Xem vòng duyệt'), nudge: String(c._id), level: 'warn', score: 80 + age });
    else if (c.dueAt && c.dueAt < now) out.push({ key: 'due:' + c._id, title: t('{x}: quá hạn duyệt', { x: d.title }), why: t('Hạn duyệt đã qua {a}. Im lặng không được tính là duyệt.', { a: days((+now - +c.dueAt) / DAY) }), href: room(d) + '?v=' + c.versionNumber, action: t('Xem vòng duyệt'), nudge: String(c._id), level: 'warn', score: 78 });
  }
  for (const d of ds) {
    if (d.status === 'changes_requested' && d.revisionsUsed > d.revisionCap) out.push({ key: 'cap:' + d._id, title: t('{x}: vượt số vòng sửa', { x: d.title }), why: t('Đã dùng {a}/{b} vòng trong thoả thuận.', { a: d.revisionsUsed, b: d.revisionCap }), href: b + '/projects/' + d.projectId + '/changes', action: t('Gửi đề nghị phát sinh'), level: 'mark', score: 90 });
    const v = pubs.filter((x) => eq(x.deliverableId, d._id) && x.number === d.publishedVersionNumber)[0];
    if (d.status === 'draft' && v && !d.activeCycleId && P(d.projectId)) out.push({ key: 'ask:' + d._id, title: t('{x}: đã gửi nhưng chưa xin duyệt', { x: d.title + ' v' + v.number }), why: t('Khách nhận bản này {a} trước mà chưa có vòng duyệt nào.', { a: days((+now - +v.publishedAt!) / DAY) }), href: room(d) + '?v=' + v.number, action: t('Yêu cầu duyệt'), level: 'info', score: 55 });
  }
  for (const p of ps) if (p.dueAt && +p.dueAt - +now < 3 * DAY && +p.dueAt > +now) {
    const left = ds.filter((d) => eq(d.projectId, p._id)).length;
    if (left) out.push({ key: 'risk:' + p._id, title: t('{x}: sắp tới hạn', { x: p.name }), why: t('Còn {a} và {n} sản phẩm chưa duyệt.', { a: days((+p.dueAt - +now) / DAY), n: left }), href: b + '/projects/' + p._id, action: t('Mở dự án'), level: 'warn', score: 70 });
  }
  if (has(ctx, 'finance.read')) {
    const inv = (await (await col('studioInvoices')).find({ workspaceId: ctx.ws._id, status: 'issued' }).limit(300).toArray()).filter((v) => balance(v) > 0 && invState(v, now) === 'overdue');
    for (const v of inv.slice(0, 3)) out.push({ key: 'inv:' + v._id, title: t('{x}: quá hạn thanh toán', { x: v.title }), why: t('Còn {m}, quá hạn {a}.', { m: formatMoney(balance(v), v.currency, l), a: days((+now - +v.dueAt!) / DAY) }), href: b + '/invoices/' + v._id, action: t('Mở yêu cầu'), level: 'mark', score: 85 });
    const hrs = (await (await col('timeEntries')).aggregate<{ n: number }>([{ $match: { workspaceId: ctx.ws._id, billable: true, invoiceId: null, retainerId: null, deletedAt: null, startedAt: { $lt: new Date(+now - 14 * DAY) } } }, { $group: { _id: null, n: { $sum: '$minutes' } } }]).toArray())[0]?.n ?? 0;
    if (hrs >= 120) out.push({ key: 'hours', title: t('Có giờ tính phí chưa xuất'), why: t('{n} giờ đã ghi hơn hai tuần mà chưa nằm trong yêu cầu thanh toán nào.', { n: Math.round(hrs / 60) }), href: b + '/time?tab=approve', action: t('Xem giờ'), level: 'info', score: 50 });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, 5);
}
export const nudgeInput = z.object({ cycleId: V.id });
/** One polite reminder per round per day, to people who have not decided yet. */
export async function nudge(ctx: MemberCtx, i: z.output<typeof nudgeInput>) {
  const C = await col('reviewCycles'), c = (isOid(i.cycleId) ? await C.findOne({ _id: oid(i.cycleId), workspaceId: ctx.ws._id, active: true }) : null) ?? fail('NOT_FOUND');
  await loadProject(ctx, c.projectId, 'contribute');
  const u = await C.updateOne({ _id: c._id, active: true, $or: [{ nudgedAt: { $exists: false } }, { nudgedAt: { $lt: new Date(Date.now() - DAY) } }] }, { $set: { nudgedAt: new Date() } });
  if (!u.modifiedCount) fail('CONFLICT', 'Đã nhắc trong 24 giờ qua.');
  const done = (await (await col('reviewDecisions')).find({ cycleId: c._id }).toArray()).map((x) => String(x.contactId)), d = (await (await col('deliverables')).findOne({ _id: c.deliverableId }))!;
  await notify(ctx.ws, c.reviewers.filter((r) => !done.includes(String(r.contactId))).map((r) => r.userId), { type: 'reminder', title: ctx.ws.branding.portalName + ' nhờ bạn xem ' + d.title + ' v' + c.versionNumber, body: c.message.slice(0, 160), href: '/p/' + ctx.ws.slug + '/projects/' + c.projectId + '/d/' + c.deliverableId + '?v=' + c.versionNumber, audience: 'client', projectId: c.projectId, key: 'nudge:' + c._id + ':' + new Date().toISOString().slice(0, 10) });
  await activity(ctx, { projectId: c.projectId, type: 'review.nudged', audience: 'internal', text: 'Nhắc khách duyệt ' + d.title + ' v' + c.versionNumber });
}
