import 'server-only';
import { col, eq, ObjectId, oid, tx } from '@/lib/db';
import { addDays, addMonths, tzOffset } from '@/lib/time';
import { TENANT_COLLECTIONS, type Job } from '@/lib/schema';
import { anonymize } from '@/modules/auth/service';
import { expireInvite } from '@/modules/workspaces/service';
import { destroyAsset, destroyOrphan, expireIntent, purgeAsset } from '@/modules/media/service';
import { overdueCycle, remindCycle } from '@/modules/proofing/review';
import { remindInvoices, runRecurring } from '@/modules/invoices/service';
import { reconcile, sweepBilling } from '@/modules/billing/service';
import { recount } from '@/modules/billing/entitlements';
import { capabilities, env } from '@/lib/env';
import { sendPush } from '@/modules/notifications/push';
import { expireCredits, rollRetainers } from '@/modules/time/service';
import { brandFor, absolute, deliver } from '@/modules/notifications/email';
import { deliverWebhook, runAutomation } from './integrations';
import { enqueue, runJobs, type JobHandler } from './jobs';
import { log } from '@/lib/log';
import { sayEvent } from '@/lib/say';

const s = (v: unknown) => String(v ?? '');
/** Can this person still read what the message talks about? Checked again at send time, not only when queued. */
async function stillAllowed(userId: ObjectId, workspaceId: ObjectId | null, projectId: string | null, audience: string) {
  if (!workspaceId) return true;
  if (audience === 'internal') {
    const m = await (await col('memberships')).findOne({ workspaceId, userId, status: 'active' });
    if (!m) return false;
    if (!projectId || m.role === 'owner' || m.role === 'admin') return true;
    const p = await (await col('projects')).findOne({ _id: oid(projectId), workspaceId });
    return !!p && (eq(p.managerId, userId) || p.visibility === 'workspace' || !!(await (await col('projectMembers')).findOne({ workspaceId, projectId: p._id, userId })));
  }
  const cs = await (await col('clientContacts')).find({ workspaceId, userId, status: 'active' }).toArray();
  if (!cs.length) return false;
  return !projectId || !!(await (await col('clientAccess')).findOne({ workspaceId, projectId: oid(projectId), contactId: { $in: cs.map((c) => c._id) } }));
}
/** Minutes until the user's quiet hours end (0 = may send now). */
export function quietDelay(prefs: { quietFrom?: number | null; quietTo?: number | null } | undefined, tz: string, now = new Date()) {
  const a = prefs?.quietFrom, b = prefs?.quietTo;
  if (a == null || b == null || a === b) return 0;
  const local = new Date(now.getTime() + tzOffset(now, tz)), m = local.getUTCHours() * 60 + local.getUTCMinutes(), A = a * 60, B = b * 60;
  const inside = A < B ? m >= A && m < B : m >= A || m < B;
  return inside ? (B - m + 1440) % 1440 || 1440 : 0;
}
async function emailNotify(j: Job) {
  const p = j.payload, u = await (await col('users')).findOne({ _id: oid(s(p.userId)), status: 'active' });
  if (!u || u.isDemo || !(await stillAllowed(u._id, j.workspaceId, p.projectId as string | null, s(p.audience)))) return;
  if (u.prefs?.digest && u.prefs.digest !== 'off' && !['security', 'billing', 'invite'].includes(s(p.type))) return; // the digest job will gather it
  const wait = ['security', 'billing'].includes(s(p.type)) ? 0 : quietDelay(u.prefs, u.timezone);
  if (wait) { await enqueue('email.notify', p, { workspaceId: j.workspaceId, runAt: new Date(Date.now() + wait * 60_000), dedupeKey: 'q:' + j._id }); return; }
  const ws = j.workspaceId ? await (await col('workspaces')).findOne({ _id: j.workspaceId }) : null;
  if (ws?.isDemo) return;
  const client = p.audience === 'client' && ws;
  await deliver({ to: u.email, template: 'notify', locale: u.locale, workspaceId: j.workspaceId, dedupeKey: 'n:' + s(p.key) + ':' + u._id, data: { title: sayEvent(u.locale, s(p.title)), body: s(p.body), url: absolute(s(p.href)), portal: client ? ws.branding.portalName : '' }, brand: client ? await brandFor(ws) : null });
}
async function pushNotify(j: Job) {
  const p = j.payload, u = await (await col('users')).findOne({ _id: oid(s(p.userId)), status: 'active' });
  if (!u?.push?.length || u.isDemo || !capabilities().push || !(await stillAllowed(u._id, j.workspaceId, p.projectId as string | null, s(p.audience)))) return;
  const wait = ['security', 'billing'].includes(s(p.type)) ? 0 : quietDelay(u.prefs, u.timezone);
  if (wait) { await enqueue('push.notify', p, { workspaceId: j.workspaceId, runAt: new Date(Date.now() + wait * 60_000), dedupeKey: 'pq:' + j._id }); return; }
  const r = await sendPush(u);
  if (r.failed && !r.sent) throw new Error('PUSH_FAILED');
}
async function digests(now: Date) {
  const U = await col('users');
  for (const u of await U.find({ status: 'active', 'prefs.digest': { $in: ['daily', 'weekly'] } }).limit(500).toArray()) {
    const local = new Date(+now + tzOffset(now, u.timezone));
    if (local.getUTCHours() !== 8 || (u.prefs!.digest === 'weekly' && local.getUTCDay() !== 1)) continue;
    const day = local.toISOString().slice(0, 10);
    const ns = await (await col('notifications')).find({ userId: u._id, readAt: null, createdAt: { $gte: addDays(now, u.prefs!.digest === 'weekly' ? -7 : -1) } }).sort({ createdAt: -1 }).limit(60).toArray();
    const ok = [];
    for (const n of ns) if (await stillAllowed(u._id, n.workspaceId, n.projectId ? String(n.projectId) : null, n.audience)) ok.push(n);
    if (ok.length) await deliver({ to: u.email, template: 'digest', locale: u.locale, dedupeKey: 'digest:' + u._id + ':' + day, data: { count: String(ok.length), items: ok.slice(0, 15).map((n) => sayEvent(u.locale, n.title)).join('\n'), url: absolute('/account/notifications') } });
  }
}
async function scheduledReports(now: Date) {
  const R = await col('scheduledReports');
  for (const r of await R.find({ active: true, nextAt: { $lte: now } }).limit(100).toArray()) {
    const u = await R.updateOne({ _id: r._id, nextAt: r.nextAt }, { $set: { nextAt: r.every === 'week' ? addDays(r.nextAt, 7) : addMonths(r.nextAt, 1), lastRunAt: now } });
    if (!u.modifiedCount) continue;
    const ws = await (await col('workspaces')).findOne({ _id: r.workspaceId, status: 'active' }), user = await (await col('users')).findOne({ _id: r.userId, status: 'active' });
    if (!ws || !user) continue;
    const { buildMemberCtx } = await import('@/lib/context'), rep = await import('@/modules/reporting/service');
    const ctx = await buildMemberCtx(user, ws, null);
    // Permission and plan are re-evaluated now; a revoked or downgraded user gets nothing.
    if (!ctx || !ctx.perms.has('report.read') || !ctx.ent.features.has('reports')) { await R.updateOne({ _id: r._id }, { $set: { active: false, lastStatus: 'PERMISSION_LOST' } }); continue; }
    const a = await rep.approvalReport(ctx, addDays(now, r.every === 'week' ? -7 : -30), now);
    const st = await deliver({ to: user.email, template: 'report', locale: user.locale, workspaceId: ws._id, dedupeKey: 'rep:' + r._id + ':' + r.nextAt.getTime(), data: { title: sayEvent(user.locale, 'Báo cáo duyệt ' + ws.name), body: 'Vòng duyệt đã có kết quả: ' + a.sample + '\nThời gian duyệt trung vị: ' + (a.medianHours == null ? 'chưa đủ dữ liệu' : a.medianHours.toFixed(1) + ' giờ') + '\nĐang chờ khách: ' + a.open, url: absolute('/w/' + ws.slug + '/reports') } });
    await R.updateOne({ _id: r._id }, { $set: { lastStatus: st } });
  }
}
/** Close = final. Rows with money or approvals stay (retention decision belongs to the owner); access ends. */
async function closeWorkspace(id: string) {
  const W = await col('workspaces');
  const ws = await W.findOne({ _id: oid(id), status: 'closing', closeAt: { $lte: new Date() } });
  if (!ws) return;
  await tx(async (t) => {
    const x = { session: t };
    await W.updateOne({ _id: ws._id, status: 'closing' }, { $set: { status: 'closed', slug: 'closed-' + String(ws._id), updatedAt: new Date() } }, x);
    await (await col('memberships')).updateMany({ workspaceId: ws._id }, { $set: { status: 'left' } }, x);
    await (await col('clientContacts')).updateMany({ workspaceId: ws._id }, { $set: { status: 'revoked' } }, x);
    await (await col('invitations')).updateMany({ workspaceId: ws._id, status: 'pending' }, { $set: { status: 'revoked' } }, x);
    await (await col('guestLinks')).updateMany({ workspaceId: ws._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, x);
    await (await col('apiKeys')).updateMany({ workspaceId: ws._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, x);
    await (await col('webhookEndpoints')).updateMany({ workspaceId: ws._id }, { $set: { active: false } }, x);
    await (await col('saasSubscriptions')).updateOne({ workspaceId: ws._id }, { $set: { status: 'expired', cancelAtPeriodEnd: true } }, x);
  });
}
/** Removes every row of one tenant. Used for expired demo workspaces only; real data goes through retention. */
export async function purgeDemo(workspaceId: ObjectId) {
  const ws = await (await col('workspaces')).findOne({ _id: workspaceId, isDemo: true });
  if (!ws) return false;
  const users = (await (await col('memberships')).find({ workspaceId }).toArray()).map((m) => m.userId).concat((await (await col('clientContacts')).find({ workspaceId }).toArray()).map((c) => c.userId!).filter(Boolean));
  for (const c of TENANT_COLLECTIONS) await (await col(c)).deleteMany({ workspaceId } as any);
  await (await col('usageCounters')).deleteMany({ workspaceId }); await (await col('jobs')).deleteMany({ workspaceId }); await (await col('auditEvents')).deleteMany({ workspaceId }); await (await col('workspaces')).deleteOne({ _id: workspaceId, isDemo: true });
  await (await col('sessions')).deleteMany({ userId: { $in: users } }); await (await col('users')).deleteMany({ _id: { $in: users }, isDemo: true });
  return true;
}
/**
 * SEC-10. Off until the owner sets a period. Removes the files of studios closed longer than that, except evidence:
 * a version someone decided on, and payment proofs. Approval, money and audit rows are never touched.
 */
export async function purgeClosedMedia(now: Date) {
  const days = env().RETENTION_CLOSED_MEDIA_DAYS;
  if (!days) return 0;
  const A = await col('mediaAssets'); let n = 0;
  for (const w of await (await col('workspaces')).find({ status: 'closed', closeAt: { $lte: addDays(now, -days) } }).toArray()) {
    for (const a of await A.find({ workspaceId: w._id, status: { $in: ['ready', 'deletion_pending'] }, provider: { $ne: 'bundled' } }).toArray()) if (await purgeAsset(a)) n++;
  }
  return n;
}
async function retention(now: Date) {
  // Operational rows only. Money, approvals and audit are never purged here.
  const old = (d: number) => ({ $lt: addDays(now, -d) });
  await (await col('jobs')).deleteMany({ status: 'succeeded', updatedAt: old(14) });
  await (await col('notifications')).deleteMany({ createdAt: old(180) });
  await (await col('webhookDeliveries')).deleteMany({ createdAt: old(30) });
  await (await col('emailDeliveries')).deleteMany({ createdAt: old(90) });
  await (await col('uploadIntents')).deleteMany({ status: { $in: ['failed', 'expired'] }, updatedAt: old(30) });
  await purgeClosedMedia(now);
  for (const w of await (await col('workspaces')).find({ isDemo: true, demoExpiresAt: { $lte: now } }).limit(50).toArray()) await purgeDemo(w._id);
}
async function sweep() {
  const now = new Date();
  for (const [name, fn] of [['billing', () => sweepBilling(now)], ['invoices', () => remindInvoices(now)], ['recurring', () => runRecurring(now)], ['retainers', () => rollRetainers(now)], ['credits', () => expireCredits(now)], ['digests', () => digests(now)], ['reports', () => scheduledReports(now)], ['rights', async () => (await import('@/modules/decisions/release')).remindRights(now)], ['media_account', async () => (await import('@/modules/media/account')).pollAccountUsage()], ['retention', () => retention(now)]] as const) {
    try { await fn(); } catch (e) { log.error('sweep_failed', { part: name, error: e as Error }); }
  }
}
export const HANDLERS: Record<string, JobHandler> = {
  'email.notify': emailNotify,
  'push.notify': pushNotify,
  'invite.expire': (j) => expireInvite(s(j.payload.id)),
  'intent.expire': (j) => expireIntent(s(j.payload.id)),
  'media.destroy': (j) => destroyAsset(s(j.payload.id)),
  'media.destroy_orphan': (j) => destroyOrphan(j.payload as any),
  'review.remind': (j) => remindCycle(s(j.payload.cycleId)),
  'review.overdue': (j) => overdueCycle(s(j.payload.cycleId)),
  'automation.event': (j) => runAutomation(String(j._id), j.workspaceId!, { type: s(j.payload.type), text: s(j.payload.text), actor: s(j.payload.actor), projectId: (j.payload.projectId as string) ?? null, audience: s(j.payload.audience) }),
  'webhook.deliver': (j) => deliverWebhook(s(j.payload.id)),
  'user.anonymize': async (j) => { await anonymize(oid(s(j.payload.userId))); },
  'workspace.close': (j) => closeWorkspace(s(j.payload.id)),
  'event.project': async (j) => { await (await import('@/modules/decisions/journal')).project(s(j.payload.eventId)); },
  'usage.recount': async (j) => { await recount(j.workspaceId!); },
  'billing.reconcile': async () => { await reconcile(true); },
  sweep,
};
/** One sweep per clock hour no matter how many runners call in. */
export async function tick(o: { max?: number; budgetMs?: number } = {}) {
  const slot = new Date().toISOString().slice(0, 13);
  await enqueue('sweep', {}, { dedupeKey: 'sweep:' + slot, maxAttempts: 3 });
  await enqueue('billing.reconcile', {}, { dedupeKey: 'reconcile:' + slot.slice(0, 10), maxAttempts: 3 });
  return runJobs(HANDLERS, o);
}
