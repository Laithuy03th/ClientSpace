import 'server-only';
import { z } from 'zod';
import { col, isOid, ObjectId, oid } from '@/lib/db';
import { capabilities, env } from '@/lib/env';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import * as V from '@/lib/validate';
import { addDays } from '@/lib/time';
import type { MemberCtx } from '@/lib/context';
import { need } from '@/lib/context';
import type { User, Workspace } from '@/lib/schema';
import { audit, auditCtx, notify, stamp, track } from '@/modules/ops/events';
import { needPlatform, type PlatformCtx } from '@/modules/billing/service';
import { replayJob } from '@/modules/ops/jobs';

const log = (pc: PlatformCtx, action: string, target: string, data: Record<string, unknown> = {}, workspaceId: ObjectId | null = null) => audit({ scope: 'platform', workspaceId, actorId: pc.user._id, actorName: pc.user.name, action, target, data, requestId: pc.requestId });

// ── Workspaces (metadata only: no project, file or comment content) ─────────
export async function listWorkspaces(pc: PlatformCtx, q: { q?: string; status?: string }) {
  needPlatform(pc.user, 'finance', 'support');
  const f: any = { isDemo: { $ne: true } };
  if (q.q) f.$or = [{ name: V.rx(q.q) }, { slug: V.rx(q.q) }];
  if (q.status && ['active', 'suspended', 'archived', 'closing', 'closed'].includes(q.status)) f.status = q.status;
  const ws = await (await col('workspaces')).find(f, { projection: { name: 1, slug: 1, status: 1, createdAt: 1, ownerId: 1, statusReason: 1, uploadsBlocked: 1 } }).sort({ createdAt: -1 }).limit(100).toArray();
  const ids = ws.map((w) => w._id);
  const [subs, use, owners] = await Promise.all([(await col('saasSubscriptions')).find({ workspaceId: { $in: ids } }).toArray(), (await col('usageCounters')).find({ workspaceId: { $in: ids } }).toArray(), (await col('users')).find({ _id: { $in: ws.map((w) => w.ownerId) } }, { projection: { email: 1 } }).toArray()]);
  return ws.map((w) => ({ id: String(w._id), name: w.name, slug: w.slug, status: w.status, reason: w.statusReason ?? '', uploadsBlocked: !!w.uploadsBlocked, createdAt: w.createdAt, owner: owners.find((o) => o._id.equals(w.ownerId))?.email ?? '', plan: subs.find((s) => s.workspaceId.equals(w._id)), seats: use.find((u) => u.workspaceId?.equals(w._id) && u.key === 'seats')?.used ?? 0, storage: use.find((u) => u.workspaceId?.equals(w._id) && u.key === 'storage')?.used ?? 0 }));
}
export const suspendInput = z.object({ id: V.id, op: z.enum(['suspend', 'restore', 'block_uploads', 'allow_uploads']), reason: V.str(300, 5) });
export async function setWorkspace(pc: PlatformCtx, i: z.output<typeof suspendInput>) {
  needPlatform(pc.user);
  const W = await col('workspaces'), f = { _id: oid(i.id) };
  const r = i.op === 'suspend' ? await W.updateOne({ ...f, status: { $in: ['active', 'archived', 'closing'] } }, { $set: { status: 'suspended', statusReason: i.reason } }) : i.op === 'restore' ? await W.updateOne({ ...f, status: 'suspended' }, { $set: { status: 'active', statusReason: '' } }) : await W.updateOne(f, { $set: { uploadsBlocked: i.op === 'block_uploads' } });
  if (!r.modifiedCount) fail('CONFLICT');
  await log(pc, 'workspace.' + i.op, i.id, { reason: i.reason }, oid(i.id));
}
export async function listUsers(pc: PlatformCtx, q: string) {
  needPlatform(pc.user, 'support');
  const f: any = { isDemo: { $ne: true }, ...(q ? { $or: [{ email: V.rx(q) }, { name: V.rx(q) }] } : {}) };
  return (await (await col('users')).find(f, { projection: { name: 1, email: 1, emailVerifiedAt: 1, status: 1, createdAt: 1, 'mfa.enabledAt': 1, platformRoles: 1 } }).sort({ createdAt: -1 }).limit(80).toArray()).map((u) => ({ id: String(u._id), name: u.name, email: u.email, verified: !!u.emailVerifiedAt, status: u.status, createdAt: u.createdAt, mfa: !!u.mfa?.enabledAt, roles: u.platformRoles ?? [] }));
}
// ── Jobs, providers, security ──────────────────────────────────────────────
export async function replay(pc: PlatformCtx, i: { id: string }) {
  needPlatform(pc.user);
  if (!isOid(i.id) || !(await replayJob(oid(i.id)))) fail('CONFLICT', 'Job không ở trạng thái chạy lại được.');
  await log(pc, 'job.replayed', i.id);
}
export async function providerHealth(pc: PlatformCtx) {
  needPlatform(pc.user, 'support', 'finance');
  const c = capabilities(), e = env();
  const [storage, mail, jobs, uploads] = await Promise.all([
    (await col('usageCounters')).findOne({ _id: 'platform:storage' }),
    (await col('emailDeliveries')).aggregate<{ _id: string; n: number }>([{ $match: { createdAt: { $gte: addDays(new Date(), -1) } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]).toArray(),
    (await col('jobs')).aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]).toArray(),
    (await col('uploadIntents')).aggregate<{ _id: string; n: number }>([{ $match: { createdAt: { $gte: addDays(new Date(), -1) } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]).toArray(),
  ]);
  const acct = await (await import('@/modules/media/account')).readAccountUsage();
  const rows = [
    { name: 'Đăng nhập Google', ok: c.google, note: c.google ? '' : 'Thiếu GOOGLE_CLIENT_ID/SECRET' },
    { name: 'OIDC tuỳ chọn', ok: c.oidc, note: c.oidc ? '' : 'Chưa cấu hình (tuỳ chọn)' },
    { name: 'Media', ok: c.media, note: c.mediaProvider === 'local' ? 'Đang dùng kho local cho phát triển' : c.media ? 'Cloudinary' : 'Thiếu CLOUDINARY_*' },
    { name: 'Email', ok: c.email, note: c.emailProvider === 'dev_outbox' ? 'Ghi ra .data/outbox, không gửi thật' : c.email ? (c.emailProvider === 'smtp' ? 'SMTP' : 'Resend') : 'Đang tắt: dùng thông báo trong app và link mời' },
    { name: 'Khoá mã hoá', ok: c.encryption, note: c.encryption ? '' : 'Thiếu ENCRYPTION_KEYS: MFA và webhook bị tắt' },
    { name: 'Chuyển khoản gói', ok: c.saasBank, note: c.saasBank ? '' : 'Thiếu SAAS_BANK_*: chưa mở đặt gói' },
    { name: 'Cổng thanh toán', ok: false, note: 'Chưa có merchant account (blocked_external)' },
    { name: 'AI', ok: c.ai, note: c.ai ? '' : 'Đang tắt' },
    { name: 'Job endpoint', ok: c.jobsEndpoint, note: c.jobsEndpoint ? '' : 'Chỉ chạy bằng CLI/nút quản trị' },
  ];
  return { rows, storage: { used: storage?.used ?? 0, reserved: storage?.reserved ?? 0, budget: e.MEDIA_PROVIDER_BUDGET_BYTES, account: acct, stop: e.MEDIA_ACCOUNT_STOP_PERCENT }, mail, jobs, uploads, at: new Date() };
}
// ── Flags, announcements, maintenance ──────────────────────────────────────
export const flagInput = z.object({ id: z.string().trim().regex(/^[a-z][a-z0-9_]{2,40}$/, 'Chữ thường, số, gạch dưới.'), enabled: V.bool, description: V.optStr(200) });
export async function setFlag(pc: PlatformCtx, i: z.output<typeof flagInput>) {
  needPlatform(pc.user);
  const F = await col('featureFlags'), cur = await F.findOne({ _id: i.id });
  await F.updateOne({ _id: i.id }, { $set: { enabled: i.enabled, description: i.description || cur?.description || '', previous: cur?.enabled ?? false, updatedAt: new Date(), updatedBy: pc.user.name }, $setOnInsert: { workspaceIds: [] } }, { upsert: true });
  await log(pc, 'flag.set', i.id, { enabled: i.enabled, previous: cur?.enabled ?? null });
}
/** Server-side only. Flags gate rollout; they are never the security boundary (permissions and entitlements are). */
export async function flag(id: string, workspaceId?: ObjectId): Promise<boolean> {
  const f = await (await col('featureFlags')).findOne({ _id: id });
  return !!f && (f.enabled || (!!workspaceId && f.workspaceIds.some((w) => w.equals(workspaceId))));
}
export const announceInput = z.object({ kind: z.enum(['ops', 'marketing']), title: V.str(120), body: V.optStr(500), hours: V.int(1, 720) });
export async function announce(pc: PlatformCtx, i: z.output<typeof announceInput>) {
  needPlatform(pc.user);
  await (await col('announcements')).insertOne({ _id: new ObjectId(), kind: i.kind, title: i.title, body: i.body, from: new Date(), to: new Date(Date.now() + i.hours * 3_600_000), active: true, by: pc.user._id, ...stamp() });
  await log(pc, 'announcement.created', i.title);
}
export async function endAnnouncement(pc: PlatformCtx, i: { id: string }) { needPlatform(pc.user); await (await col('announcements')).updateOne({ _id: oid(i.id) }, { $set: { active: false } }); }
export async function liveAnnouncements() { const now = new Date(); return (await col('announcements')).find({ active: true, kind: 'ops', from: { $lte: now }, to: { $gt: now } }).limit(3).toArray(); }
export const maintenanceInput = z.object({ on: V.bool, message: V.optStr(300) });
export async function setMaintenance(pc: PlatformCtx, i: z.output<typeof maintenanceInput>) {
  needPlatform(pc.user);
  await (await col('systemState')).updateOne({ _id: 'maintenance' }, { $set: { maintenance: i.on, message: i.message, updatedAt: new Date() } }, { upsert: true });
  await log(pc, 'maintenance.' + (i.on ? 'on' : 'off'), 'system', { message: i.message });
}
export async function maintenance() { const s = await (await col('systemState')).findOne({ _id: 'maintenance' }); return s?.maintenance ? { message: String(s.message ?? '') } : null; }
export const suppressInput = z.object({ email: V.email, op: z.enum(['add', 'remove']), reason: V.optStr(100) });
export async function suppress(pc: PlatformCtx, i: z.output<typeof suppressInput>) {
  needPlatform(pc.user, 'support');
  const S = await col('emailSuppressions');
  if (i.op === 'add') await S.updateOne({ _id: i.email }, { $set: { reason: i.reason || 'manual', createdAt: new Date() } }, { upsert: true }); else await S.deleteOne({ _id: i.email });
  await log(pc, 'email.suppress_' + i.op, i.email.replace(/^(.{2}).*@/, '$1…@'));
}
// ── Support ─────────────────────────────────────────────────────────────────
export const ticketInput = z.object({ subject: V.str(140), body: V.str(4000, 5), workspaceSlug: V.optStr(40) });
export async function openTicket(u: User, i: z.output<typeof ticketInput>) {
  await rateLimit('ticket', String(u._id), 5, 86_400_000);
  let workspaceId: ObjectId | null = null;
  if (i.workspaceSlug) { const ws = await (await col('workspaces')).findOne({ slug: i.workspaceSlug }); if (ws && ((await (await col('memberships')).findOne({ workspaceId: ws._id, userId: u._id, status: 'active' })) || (await (await col('clientContacts')).findOne({ workspaceId: ws._id, userId: u._id, status: 'active' })))) workspaceId = ws._id; }
  await (await col('supportTickets')).insertOne({ _id: new ObjectId(), workspaceId, userId: u._id, subject: i.subject, status: 'open', messages: [{ by: u.name, staff: false, body: i.body, at: new Date() }], ...stamp() });
}
export const ticketReplyInput = z.object({ id: V.id, body: V.str(4000), close: V.bool });
export async function replyTicket(u: User, i: z.output<typeof ticketReplyInput>, staff: boolean) {
  if (staff) needPlatform(u, 'support');
  const r = await (await col('supportTickets')).updateOne({ _id: oid(i.id), ...(staff ? {} : { userId: u._id }) }, { $push: { messages: { $each: [{ by: u.name, staff, body: i.body, at: new Date() }], $slice: -200 } }, $set: { status: i.close ? 'closed' : staff ? 'waiting' : 'open', updatedAt: new Date() } });
  if (!r.matchedCount) fail('NOT_FOUND');
}
export const grantInput = z.object({ hours: V.int(1, 72), scope: z.enum(['metadata', 'projects_read']), reason: V.str(300, 5) });
/** Consent comes from the workspace owner, is scoped, expires by itself, and every use is audited on both sides. */
export async function grantSupport(ctx: MemberCtx, i: z.output<typeof grantInput>) {
  need(ctx, 'workspace.close');
  await (await col('supportGrants')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, scope: i.scope, grantedBy: ctx.user._id, expiresAt: new Date(Date.now() + i.hours * 3_600_000), revokedAt: null, used: 0, reason: i.reason, ...stamp() });
  await auditCtx(ctx, 'support.granted', i.scope, { hours: i.hours, reason: i.reason });
}
export async function revokeSupport(ctx: MemberCtx, i: { id: string }) { need(ctx, 'workspace.close'); await (await col('supportGrants')).updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, { $set: { revokedAt: new Date() } }); await auditCtx(ctx, 'support.revoked', i.id); }
export async function supportView(pc: PlatformCtx, workspaceId: string) {
  needPlatform(pc.user, 'support');
  const g = isOid(workspaceId) ? await (await col('supportGrants')).findOneAndUpdate({ workspaceId: oid(workspaceId), revokedAt: null, expiresAt: { $gt: new Date() } }, { $inc: { used: 1 }, $set: { staffId: pc.user._id } }, { sort: { expiresAt: -1 } }) : null;
  if (!g) fail('FORBIDDEN', 'Chủ workspace chưa cho phép hỗ trợ truy cập, hoặc quyền đã hết hạn.');
  await log(pc, 'support.viewed', workspaceId, { scope: g!.scope }, oid(workspaceId));
  await audit({ scope: 'workspace', workspaceId: oid(workspaceId), actorId: pc.user._id, actorName: 'Hỗ trợ ClientSpace: ' + pc.user.name, action: 'support.viewed', target: g!.scope });
  const w = { workspaceId: oid(workspaceId) };
  const projects = g!.scope === 'projects_read' ? (await (await col('projects')).find(w, { projection: { name: 1, status: 1, number: 1 } }).limit(100).toArray()).map((p) => ({ name: p.name, status: p.status, number: p.number })) : [];
  return { scope: g!.scope, expiresAt: g!.expiresAt, reason: g!.reason, projects, counts: { projects: await (await col('projects')).countDocuments(w), members: await (await col('memberships')).countDocuments({ ...w, status: 'active' }), deliverables: await (await col('deliverables')).countDocuments(w), failedUploads: await (await col('uploadIntents')).countDocuments({ ...w, status: 'failed' }), deadJobs: await (await col('jobs')).countDocuments({ ...w, status: 'dead_letter' }) } };
}
// ── Abuse, marketing leads ─────────────────────────────────────────────────
export const abuseInput = z.object({ target: V.str(300), reason: V.str(2000, 10), email: z.union([V.email, z.literal('')]).default('') });
export async function reportAbuse(i: z.output<typeof abuseInput>, ip: string, u?: User | null) {
  await rateLimit('abuse', ip, 5, 86_400_000);
  await (await col('abuseReports')).insertOne({ _id: new ObjectId(), workspaceId: null, reporterId: u?._id ?? null, email: i.email, target: i.target, reason: i.reason, status: 'new', ...stamp() });
}
export const abuseResolveInput = z.object({ id: V.id, status: z.enum(['reviewing', 'actioned', 'dismissed', 'appealed']), resolution: V.optStr(1000) });
export async function resolveAbuse(pc: PlatformCtx, i: z.output<typeof abuseResolveInput>) { needPlatform(pc.user, 'support'); await (await col('abuseReports')).updateOne({ _id: oid(i.id) }, { $set: { status: i.status, ...(i.status === 'appealed' ? { appeal: i.resolution } : { resolution: i.resolution }), updatedAt: new Date() } }); await log(pc, 'abuse.' + i.status, i.id, { resolution: i.resolution }); }
export const CONSENT_VERSION = 'contact-2026-11';
export const contactInput = z.object({ name: V.str(80), email: V.email, company: V.optStr(100), message: V.str(2000, 10), consent: V.bool.refine((v) => v, 'Cần đồng ý để chúng tôi liên hệ lại.'), website: V.optStr(100), started: z.coerce.number().optional(), utm: V.optStr(400) });
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
export const cleanUtm = (s: string | undefined) => Object.fromEntries([...new URLSearchParams(s ?? '')].filter(([k, v]) => UTM.includes(k) && /^[\w .+-]{1,60}$/.test(v)));
export async function submitContact(i: z.output<typeof contactInput>, ip: string) {
  await rateLimit('contact', ip, 5, 3_600_000);
  // Honeypot field and an impossibly fast submit are recorded as spam, answered like a success.
  const spam = !!i.website || (i.started ? Date.now() - i.started < 2500 : false);
  await (await col('marketingLeads')).insertOne({ _id: new ObjectId(), name: i.name, email: i.email, company: i.company, message: i.message, consentAt: new Date(), consentVersion: CONSENT_VERSION, status: spam ? 'spam' : 'new', utm: cleanUtm(i.utm), ...stamp() });
  if (!spam) await track('lead_submitted', { props: cleanUtm(i.utm) });
}
export async function setLead(pc: PlatformCtx, i: { id: string; status: string; note: string }) { needPlatform(pc.user, 'support'); if (!['new', 'contacted', 'qualified', 'closed', 'spam'].includes(i.status)) fail('VALIDATION_ERROR'); await (await col('marketingLeads')).updateOne({ _id: oid(i.id) }, { $set: { status: i.status as any, note: i.note.slice(0, 500), updatedAt: new Date() } }); }
// ── Activation funnel (no customer content) ────────────────────────────────
export async function funnel(pc: PlatformCtx, days = 90) {
  needPlatform(pc.user, 'finance', 'support');
  const since = addDays(new Date(), -days), steps = ['signup', 'workspace_created', 'project_created', 'upload_ready', 'feedback_received', 'approval_received', 'order_created', 'paid'] as const;
  const E = await col('productEvents');
  const rows = await E.aggregate<{ _id: string; n: number }>([{ $match: { at: { $gte: since } } }, { $group: { _id: '$type', n: { $sum: 1 } } }]).toArray();
  const paid = await (await col('saasLedger')).distinct('workspaceId', { type: 'payment', createdAt: { $gte: since } });
  const money = await (await col('saasLedger')).aggregate<{ _id: string; n: number }>([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$currency', n: { $sum: '$amountMinor' } } }]).toArray();
  return { steps: steps.map((s) => ({ step: s, n: s === 'paid' ? paid.length : rows.find((r) => r._id === s)?.n ?? 0 })), money, trials: rows.find((r) => r._id === 'trial_started')?.n ?? 0, demos: rows.find((r) => r._id === 'demo_started')?.n ?? 0 };
}
// ── Surveys ─────────────────────────────────────────────────────────────────
export const surveyInput = z.object({ projectId: V.id, score: V.int(1, 5), comment: V.optStr(2000), testimonialConsent: V.bool, testimonialText: V.optStr(600) });
export async function submitSurvey(ctx: { kind: 'client'; ws: Workspace; user: User; access: Map<string, { contactId: ObjectId }> }, i: z.output<typeof surveyInput>) {
  const a = ctx.access.get(i.projectId) ?? fail('NOT_FOUND');
  const p = (await (await col('projects')).findOne({ _id: oid(i.projectId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  if (p.status !== 'completed') fail('CONFLICT', 'Đánh giá mở khi dự án hoàn thành.');
  // Publishing needs its own consent; a rating alone never becomes a testimonial.
  await (await col('surveys')).updateOne({ projectId: p._id, contactId: a.contactId }, { $set: { score: i.score, comment: i.comment, testimonialConsent: i.testimonialConsent, testimonialText: i.testimonialConsent ? i.testimonialText : '', published: false, name: ctx.user.name, updatedAt: new Date() }, $setOnInsert: { workspaceId: ctx.ws._id, userId: ctx.user._id, createdAt: new Date() } }, { upsert: true });
  await notify(ctx.ws, [p.managerId], { type: 'system', title: 'Khách đánh giá dự án ' + p.name, body: i.score + '/5', href: '/w/' + ctx.ws.slug + '/projects/' + p._id, audience: 'internal', key: 'survey:' + p._id + ':' + a.contactId, email: false });
}
