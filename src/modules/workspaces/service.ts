import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import { randomToken, sha256 } from '@/lib/crypto';
import { rateLimit } from '@/lib/guard';
import { env } from '@/lib/env';
import * as V from '@/lib/validate';
import { CURRENCIES } from '@/lib/money';
import { DEFAULT_TZ, fmtDate } from '@/lib/time';
import { GRANTABLE, grantsWithin, ROLE_LABEL, ROLE_RANK } from '@/lib/permissions';
import { assertFresh } from '@/lib/session';
import { has, need, type MemberCtx } from '@/lib/context';
import type { Invitation, User, Workspace } from '@/lib/schema';
import { activity, audit, auditCtx, notify, stamp, track } from '@/modules/ops/events';
import { consume, release } from '@/modules/billing/entitlements';
import { deliver } from '@/modules/notifications/email';
import { enqueue } from '@/modules/ops/jobs';

export const INDUSTRIES = { design: 'Thiết kế', video: 'Dựng video', marketing: 'Marketing', web: 'Website', other: 'Khác' } as const;
const RESERVED = new Set(['api', 'admin', 'app', 'www', 'demo', 'login', 'signup', 'help', 'blog', 'pricing', 'portal', 'guest', 'account', 'new', 'onboarding', 'support', 'static', 'assets', 'clientspace']);
export const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
export const slugField = z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/, 'Dùng 3–32 ký tự: chữ thường, số, dấu gạch ngang.').refine((s) => !RESERVED.has(s), 'Tên này đã được giữ.');

export const defaultPolicies = (): Workspace['policies'] => ({ revisionCap: 2, workStart: '09:00', workEnd: '18:00', workDays: [1, 2, 3, 4, 5], holidays: [], linkTtlDays: 14, retentionDays: 30, membersSeeAll: false, clientCanInvite: false, clientCanReorder: false, gateDefault: false, requireOnboarding: false, maxActiveRequests: 5, allowTimeOverlap: false, silentApproval: false });

export const createWorkspaceInput = z.object({ name: V.str(80, 2), slug: slugField, industry: z.enum(Object.keys(INDUSTRIES) as [keyof typeof INDUSTRIES]), timezone: V.tz.default(DEFAULT_TZ), currency: z.enum(Object.keys(CURRENCIES) as [string]).default('VND') });
export async function createWorkspace(user: User, i: z.output<typeof createWorkspaceInput>, o: { isDemo?: boolean; demoExpiresAt?: Date } = {}): Promise<Workspace> {
  if (!o.isDemo) {
    await rateLimit('ws_create', String(user._id), 5, 86_400_000);
    if ((await (await col('workspaces')).countDocuments({ ownerId: user._id, status: { $ne: 'closed' } })) >= 10) fail('QUOTA_EXCEEDED', 'Mỗi tài khoản sở hữu tối đa 10 workspace.');
  }
  const ws: Workspace = { _id: new ObjectId(), slug: i.slug, name: i.name, industry: i.industry, timezone: i.timezone, currency: i.currency, ownerId: user._id, status: 'active', branding: { portalName: i.name, logoAssetId: null, accent: '#0b7a45', hideBranding: false, welcome: '' }, policies: defaultPolicies(), onboarding: { step: 'client', done: { workspace: true } }, bank: null, seq: {}, isDemo: !!o.isDemo, demoExpiresAt: o.demoExpiresAt ?? null, ownerTransfer: null, ...stamp() };
  try {
    await tx(async (s) => {
      await (await col('workspaces')).insertOne(ws, { session: s });
      await (await col('memberships')).insertOne({ _id: new ObjectId(), workspaceId: ws._id, userId: user._id, role: 'owner', status: 'active', grants: [], permVersion: 1, ...stamp() }, { session: s });
      await (await col('saasSubscriptions')).insertOne({ _id: new ObjectId(), workspaceId: ws._id, planCode: 'free', planVersion: 1, status: 'free', periodStart: new Date(), periodEnd: null, graceUntil: null, cancelAtPeriodEnd: false, revision: 0, ...stamp() }, { session: s });
      await (await col('usageCounters')).insertMany((['seats', 'projects', 'storage', 'activeRequests', 'clients'] as const).map((key) => ({ _id: String(ws._id) + ':' + key, workspaceId: ws._id, key, used: key === 'seats' ? 1 : 0, reserved: 0, updatedAt: new Date() })), { session: s });
      await (await col('users')).updateOne({ _id: user._id }, { $set: { lastWorkspaceId: ws._id } }, { session: s });
      await audit({ scope: 'workspace', workspaceId: ws._id, actorId: user._id, actorName: user.name, action: 'workspace.created', target: ws.slug }, s);
    });
  } catch (e) { if (isDup(e)) fail('CONFLICT', undefined, { slug: 'Địa chỉ này đã có người dùng.' }); throw e; }
  if (!o.isDemo) await track('workspace_created', { workspaceId: ws._id, userId: user._id, once: true });
  return ws;
}

/** Everything the signed-in person can open: studios they work in and portals they are a client of. */
export async function myPlaces(userId: ObjectId) {
  const [mem, con] = await Promise.all([
    (await col('memberships')).find({ userId, status: 'active' }).toArray(),
    (await col('clientContacts')).find({ userId, status: 'active' }).toArray(),
  ]);
  const ws = await (await col('workspaces')).find({ _id: { $in: [...mem, ...con].map((x) => x.workspaceId) }, status: { $nin: ['closed'] } }, { projection: { slug: 1, name: 1, branding: 1, status: 1, isDemo: 1 } }).toArray();
  const by = new Map(ws.map((w) => [String(w._id), w]));
  const seen = new Set<string>();
  return {
    studios: mem.map((m) => ({ ws: by.get(String(m.workspaceId))!, role: m.role })).filter((x) => x.ws),
    portals: con.map((c) => by.get(String(c.workspaceId))!).filter((w) => w && !seen.has(String(w._id)) && seen.add(String(w._id))),
  };
}
export async function markOnboarding(ws: ObjectId, key: string, session?: any) {
  await (await col('workspaces')).updateOne({ _id: ws }, { $set: { ['onboarding.done.' + key]: true } }, { session });
}
/** Atomic per-workspace sequence for human-readable numbers. */
export async function nextNumber(workspaceId: ObjectId, key: string, session?: any): Promise<number> {
  const w = await (await col('workspaces')).findOneAndUpdate({ _id: workspaceId }, { $inc: { ['seq.' + key]: 1 } }, { returnDocument: 'after', session, projection: { seq: 1 } });
  return w?.seq?.[key] ?? fail('NOT_FOUND');
}

// ── Settings ────────────────────────────────────────────────────────────────
export const generalInput = z.object({ name: V.str(80, 2), industry: z.enum(Object.keys(INDUSTRIES) as [string]), timezone: V.tz });
export async function updateGeneral(ctx: MemberCtx, i: z.output<typeof generalInput>) {
  need(ctx, 'workspace.manage');
  await (await col('workspaces')).updateOne({ _id: ctx.ws._id }, { $set: { ...i, updatedAt: new Date() } });
  await auditCtx(ctx, 'workspace.updated', ctx.ws.slug, { name: i.name, timezone: i.timezone });
}
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ chưa đúng.');
export const policyInput = z.object({ revisionCap: V.int(0, 50), workStart: time, workEnd: time, workDays: z.preprocess((v) => (v == null ? [] : Array.isArray(v) ? v : [v]), z.array(z.coerce.number().int().min(0).max(6)).max(7)), holidays: V.csv(60, 10).pipe(z.array(V.dateStr)), linkTtlDays: V.int(1, 90), retentionDays: V.int(7, 365), maxActiveRequests: V.int(1, 100), membersSeeAll: V.bool, clientCanInvite: V.bool, clientCanReorder: V.bool, gateDefault: V.bool, requireOnboarding: V.bool, allowTimeOverlap: V.bool });
export async function updatePolicies(ctx: MemberCtx, i: z.output<typeof policyInput>) {
  need(ctx, 'workspace.manage');
  if (i.workStart >= i.workEnd) fail('VALIDATION_ERROR', undefined, { workEnd: 'Giờ kết thúc phải sau giờ bắt đầu.' });
  await (await col('workspaces')).updateOne({ _id: ctx.ws._id }, { $set: { policies: { ...ctx.ws.policies, ...i }, updatedAt: new Date() } });
  await auditCtx(ctx, 'workspace.policies_updated', ctx.ws.slug, i as any);
}
export const bankInput = z.object({ name: V.optStr(80), account: z.string().trim().regex(/^[0-9A-Za-z .-]{0,40}$/, 'Số tài khoản chưa đúng.').default(''), holder: V.optStr(80), note: V.optStr(300) });
export async function updateBank(ctx: MemberCtx, i: z.output<typeof bankInput>) {
  need(ctx, 'finance.verify');
  assertFresh({ user: ctx.user, session: ctx.session! });
  await (await col('workspaces')).updateOne({ _id: ctx.ws._id }, { $set: { bank: i.account ? i : null } });
  await auditCtx(ctx, 'workspace.bank_updated', ctx.ws.slug, { accountTail: i.account.slice(-4) });
}
/** WCAG contrast against white text: the accent is used for buttons with white labels. */
export function contrastOnWhite(hex: string) {
  const l = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] + 0.05);
}
export const brandingInput = z.object({ portalName: V.str(60), accent: V.color, welcome: V.optStr(400), hideBranding: V.bool, logoAssetId: V.optId });
export async function updateBranding(ctx: MemberCtx, i: z.output<typeof brandingInput>) {
  need(ctx, 'branding.manage');
  if (!ctx.ent.features.has('branding')) fail('FEATURE_UNAVAILABLE');
  if (i.hideBranding && !ctx.ent.features.has('white_label')) fail('FEATURE_UNAVAILABLE', 'Ẩn thương hiệu ClientSpace cần gói Studio trở lên.');
  if (contrastOnWhite(i.accent) < 4.5) fail('VALIDATION_ERROR', undefined, { accent: 'Màu quá nhạt: chữ trắng trên nền này khó đọc. Chọn màu đậm hơn.' });
  let logoAssetId: ObjectId | null = null;
  if (i.logoAssetId) {
    const a = await (await col('mediaAssets')).findOne({ _id: oid(i.logoAssetId), workspaceId: ctx.ws._id, purpose: 'logo', status: 'ready', kind: 'image' });
    logoAssetId = a?._id ?? fail('VALIDATION_ERROR', undefined, { logoAssetId: 'Logo chưa sẵn sàng.' });
  }
  await (await col('workspaces')).updateOne({ _id: ctx.ws._id }, { $set: { branding: { portalName: i.portalName, accent: i.accent.toLowerCase(), welcome: i.welcome, hideBranding: i.hideBranding, logoAssetId } } });
  await auditCtx(ctx, 'workspace.branding_updated', ctx.ws.slug);
}

// ── Members & invitations ──────────────────────────────────────────────────
const internalRole = z.enum(['admin', 'manager', 'member']);
export const inviteInput = z.object({ email: V.email, role: internalRole, projectIds: V.ids });
const inviteUrl = (t: string) => env().APP_URL.replace(/\/$/, '') + '/invite/' + t;
async function mailInvite(ctx: { ws: Workspace; user: User }, inv: { _id: ObjectId; email: string; kind: string; expiresAt: Date; sentCount: number }, url: string) {
  try { return await deliver({ to: inv.email, template: 'invite', workspaceId: ctx.ws._id, dedupeKey: 'invite:' + String(inv._id) + ':' + inv.sentCount, data: { inviter: ctx.user.name, workspace: ctx.ws.branding.portalName, kind: inv.kind, email: inv.email, expires: fmtDate(inv.expiresAt, ctx.ws.timezone), url } }); }
  catch { return 'failed' as const; }
}
export async function inviteMember(ctx: MemberCtx, i: z.output<typeof inviteInput>) {
  need(ctx, 'member.invite');
  if (ROLE_RANK[i.role] >= ROLE_RANK[ctx.role] && ctx.role !== 'owner') fail('FORBIDDEN', 'Bạn chỉ mời được vai trò thấp hơn vai trò của mình.');
  await rateLimit('invite', String(ctx.ws._id), 40, 3_600_000);
  const u = await (await col('users')).findOne({ email: i.email });
  if (u && (await (await col('memberships')).findOne({ workspaceId: ctx.ws._id, userId: u._id, status: { $in: ['active', 'suspended'] } }))) fail('CONFLICT', undefined, { email: 'Người này đã ở trong workspace.' });
  if (await (await col('invitations')).findOne({ workspaceId: ctx.ws._id, kind: 'member', email: i.email, status: 'pending', expiresAt: { $gt: new Date() } })) fail('CONFLICT', undefined, { email: 'Đã có lời mời đang chờ. Hãy gửi lại lời mời đó.' });
  const projectIds = (await (await col('projects')).find({ workspaceId: ctx.ws._id, _id: { $in: i.projectIds.map((x) => oid(x)) } }, { projection: { _id: 1 } }).toArray()).map((p) => p._id);
  const token = randomToken(32);
  const inv: Invitation = { _id: new ObjectId(), workspaceId: ctx.ws._id, tokenHash: sha256(token), kind: 'member', email: i.email, role: i.role, projectIds, expiresAt: new Date(Date.now() + ctx.ws.policies.linkTtlDays * 86_400_000), status: 'pending', invitedBy: ctx.user._id, sentCount: 1, ...stamp() };
  await tx(async (s) => {
    // A pending internal invite reserves a seat so accepting can never overshoot the plan.
    await consume(ctx.ws._id, 'seats', 1, s, 'reserved');
    await (await col('invitations')).insertOne(inv, { session: s });
    await auditCtx(ctx, 'member.invited', i.email, { role: i.role }, s);
    await enqueue('invite.expire', { id: String(inv._id) }, { workspaceId: ctx.ws._id, runAt: inv.expiresAt, dedupeKey: 'invite.expire:' + String(inv._id) + ':1', session: s });
  });
  return { url: inviteUrl(token), mail: await mailInvite(ctx, inv, inviteUrl(token)) };
}
export async function resendInvite(ctx: MemberCtx, i: { id: string }) {
  const c = await col('invitations');
  const inv = (await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  need(ctx, inv.kind === 'member' ? 'member.invite' : 'client.manage');
  await rateLimit('invite', String(ctx.ws._id), 40, 3_600_000);
  const token = randomToken(32), expiresAt = new Date(Date.now() + ctx.ws.policies.linkTtlDays * 86_400_000);
  // Rotating the hash kills the previous link.
  const r = await c.findOneAndUpdate({ _id: inv._id, status: 'pending', expiresAt: { $gt: new Date() } }, { $set: { tokenHash: sha256(token), expiresAt, updatedAt: new Date() }, $inc: { sentCount: 1 } }, { returnDocument: 'after' });
  if (!r) fail('CONFLICT', 'Lời mời này không còn hiệu lực. Hãy tạo lời mời mới.');
  if (inv.kind === 'member') await enqueue('invite.expire', { id: String(inv._id) }, { workspaceId: ctx.ws._id, runAt: expiresAt, dedupeKey: 'invite.expire:' + String(inv._id) + ':' + r!.sentCount });
  return { url: inviteUrl(token), mail: await mailInvite(ctx, r!, inviteUrl(token)) };
}
export async function revokeInvite(ctx: MemberCtx, i: { id: string }) {
  const c = await col('invitations');
  const inv = (await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  need(ctx, inv.kind === 'member' ? 'member.invite' : 'client.manage');
  await tx(async (s) => {
    const r = await c.updateOne({ _id: inv._id, status: 'pending' }, { $set: { status: 'revoked', updatedAt: new Date() } }, { session: s });
    if (r.modifiedCount && inv.kind === 'member' && inv.expiresAt > new Date()) await release(ctx.ws._id, 'seats', 1, 'reserved', s);
    await auditCtx(ctx, 'invite.revoked', inv.email, {}, s);
  });
}
/** Seat reservation clean-up when an invitation lapses (job). */
export async function expireInvite(id: string) {
  const c = await col('invitations'), now = new Date();
  await tx(async (s) => {
    const r = await c.findOneAndUpdate({ _id: oid(id), status: 'pending', kind: 'member', expiresAt: { $lte: now } }, { $set: { status: 'revoked', updatedAt: now } }, { session: s });
    if (r) await release(r.workspaceId, 'seats', 1, 'reserved', s);
  });
}
export async function peekInvite(token: string) {
  const inv = await (await col('invitations')).findOne({ tokenHash: sha256(token) });
  if (!inv) return null;
  const ws = await (await col('workspaces')).findOne({ _id: inv.workspaceId });
  if (!ws || ['closed', 'suspended'].includes(ws.status)) return null;
  const inviter = await (await col('users')).findOne({ _id: inv.invitedBy });
  const state = inv.status === 'accepted' ? 'accepted' : inv.status === 'revoked' ? 'revoked' : inv.expiresAt <= new Date() ? 'expired' : 'pending';
  return { inv, ws, inviterName: inviter?.name ?? '', state: state as 'accepted' | 'revoked' | 'expired' | 'pending' };
}
/**
 * Accept: the session must own the invited address and that address must be verified. Holding the link is not enough.
 * Accepting twice with the same account is a no-op.
 */
export async function acceptInvite(user: User, token: string): Promise<{ href: string }> {
  await rateLimit('accept', String(user._id), 20, 900_000);
  const inv = (await (await col('invitations')).findOne({ tokenHash: sha256(token) })) ?? fail('NOT_FOUND', 'Lời mời không tồn tại hoặc đã được thay bằng link mới.');
  const ws = (await (await col('workspaces')).findOne({ _id: inv.workspaceId, status: 'active' })) ?? fail('NOT_FOUND');
  const href = inv.kind === 'client' ? '/p/' + ws.slug : '/w/' + ws.slug;
  if (inv.status === 'accepted') return eq(inv.acceptedBy, user._id) ? { href } : fail('CONFLICT', 'Lời mời này đã được dùng.');
  if (inv.status !== 'pending' || inv.expiresAt <= new Date()) fail('NOT_FOUND', 'Lời mời đã hết hạn hoặc bị thu hồi. Hãy nhờ người mời gửi link mới.');
  if (user.email !== inv.email || !user.emailVerifiedAt) fail('FORBIDDEN', 'Lời mời dành cho ' + maskEmail(inv.email) + '. Hãy đăng nhập bằng đúng email đó (đã xác minh).');
  await tx(async (s) => {
    const o = { session: s };
    const claimed = await (await col('invitations')).updateOne({ _id: inv._id, status: 'pending', tokenHash: sha256(token), expiresAt: { $gt: new Date() } }, { $set: { status: 'accepted', acceptedBy: user._id, updatedAt: new Date() } }, o);
    if (!claimed.modifiedCount) fail('CONFLICT');
    if (inv.kind === 'member') {
      await release(ws._id, 'seats', 1, 'reserved', s);
      const before = await (await col('memberships')).findOne({ workspaceId: ws._id, userId: user._id }, o);
      if (before?.status !== 'active') await consume(ws._id, 'seats', 1, s);
      await (await col('memberships')).updateOne({ workspaceId: ws._id, userId: user._id }, { $set: { role: inv.role!, status: 'active', updatedAt: new Date() }, $setOnInsert: { grants: [], createdAt: new Date() }, $inc: { permVersion: 1 } }, { ...o, upsert: true });
      for (const projectId of inv.projectIds) await (await col('projectMembers')).updateOne({ workspaceId: ws._id, projectId, userId: user._id }, { $setOnInsert: { role: inv.role === 'manager' ? 'manager' : 'contributor', ...stamp() } }, { ...o, upsert: true });
    } else {
      const contact = (await (await col('clientContacts')).findOne({ _id: inv.contactId, workspaceId: ws._id }, o)) ?? fail('NOT_FOUND');
      // A client never becomes staff through a portal invitation, and vice versa.
      await (await col('clientContacts')).updateOne({ _id: contact._id }, { $set: { userId: user._id, status: 'active', updatedAt: new Date() } }, o);
      for (const projectId of inv.projectIds) await (await col('clientAccess')).updateOne({ workspaceId: ws._id, projectId, contactId: contact._id }, { $set: { roles: inv.roles ?? ['view', 'comment'], orgId: contact.orgId, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { ...o, upsert: true });
      await markOnboarding(ws._id, 'clientJoined', s);
    }
    await activity({ ws, system: true }, { type: 'invite.accepted', audience: 'internal', text: user.name + ' đã nhận lời mời' }, s);
    await notify(ws, [inv.invitedBy], { type: 'invite', title: user.name + ' đã nhận lời mời', href: inv.kind === 'client' ? '/w/' + ws.slug + '/clients' : '/w/' + ws.slug + '/settings/team', audience: 'internal', key: 'invite:' + String(inv._id) }, { session: s });
    await audit({ scope: 'workspace', workspaceId: ws._id, actorId: user._id, actorName: user.name, action: 'invite.accepted', target: inv.email, data: { kind: inv.kind } }, s);
  });
  return { href };
}
export const maskEmail = (e: string) => { const [a, b] = e.split('@'); return a.slice(0, 2) + '•••@' + b; };

async function target(ctx: MemberCtx, userId: string) {
  if (!isOid(userId)) fail('NOT_FOUND');
  return (await (await col('memberships')).findOne({ workspaceId: ctx.ws._id, userId: oid(userId) })) ?? fail('NOT_FOUND');
}
export const memberInput = z.object({ userId: V.id, role: internalRole, grants: V.list(40).optional(), customRoleId: V.optId, title: V.optStr(80), weeklyHours: V.optInt(0, 168) });
export async function updateMember(ctx: MemberCtx, i: z.output<typeof memberInput>) {
  need(ctx, 'member.role');
  const m = await target(ctx, i.userId);
  if (m.role === 'owner') fail('FORBIDDEN', 'Chủ sở hữu chỉ đổi qua luồng chuyển quyền.');
  if (ctx.role !== 'owner' && (ROLE_RANK[m.role] >= ROLE_RANK[ctx.role] || ROLE_RANK[i.role] >= ROLE_RANK[ctx.role])) fail('FORBIDDEN', 'Bạn không thể sửa người ngang hoặc cao hơn mình.');
  const grants = (i.grants ?? []).filter((g) => (GRANTABLE as string[]).includes(g));
  // Only newly added grants need to be within what the actor holds; existing ones may stay.
  if (!grantsWithin(ctx.perms, grants.filter((g) => !m.grants.includes(g)))) fail('FORBIDDEN', 'Bạn không thể cấp quyền mà chính bạn không có.');
  let customRoleId: ObjectId | null = null;
  if (i.customRoleId) {
    const r = (await (await col('customRoles')).findOne({ _id: oid(i.customRoleId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
    if (!ctx.ent.features.has('custom_roles')) fail('FEATURE_UNAVAILABLE');
    if (r.base !== i.role) fail('VALIDATION_ERROR', undefined, { customRoleId: 'Vai trò này dành cho ' + ROLE_LABEL[r.base] + '.' });
    if (!grantsWithin(ctx.perms, r.grants)) fail('FORBIDDEN', 'Vai trò này có quyền bạn không có.');
    customRoleId = r._id;
  }
  await (await col('memberships')).updateOne({ _id: m._id }, { $set: { role: i.role, grants, customRoleId, title: i.title, weeklyHours: i.weeklyHours ?? undefined, updatedAt: new Date() }, $inc: { permVersion: 1 } });
  await auditCtx(ctx, 'member.updated', i.userId, { from: m.role, to: i.role, grants });
}
export const memberStatusInput = z.object({ userId: V.id, op: z.enum(['suspend', 'activate', 'remove']), transferTo: V.optId });
export async function setMemberStatus(ctx: MemberCtx, i: z.output<typeof memberStatusInput>) {
  const self = i.userId === String(ctx.user._id);
  if (!(self && i.op === 'remove')) need(ctx, 'member.role');
  const m = await target(ctx, i.userId);
  if (m.role === 'owner') fail('FORBIDDEN', 'Hãy chuyển quyền sở hữu trước.');
  if (!self && ctx.role !== 'owner' && ROLE_RANK[m.role] >= ROLE_RANK[ctx.role]) fail('FORBIDDEN');
  const to = i.op === 'suspend' ? 'suspended' : i.op === 'activate' ? 'active' : 'left';
  const heir = i.transferTo ? (await target(ctx, i.transferTo)).userId : null;
  if (heir && eq(heir, m.userId)) fail('VALIDATION_ERROR', undefined, { transferTo: 'Chọn người khác.' });
  await tx(async (s) => {
    const o = { session: s };
    const r = await (await col('memberships')).updateOne({ _id: m._id, status: m.status }, { $set: { status: to, updatedAt: new Date() }, $inc: { permVersion: 1 } }, o);
    if (!r.modifiedCount) fail('CONFLICT');
    if (m.status === 'active' && to !== 'active') await release(ctx.ws._id, 'seats', 1, 'used', s);
    if (m.status !== 'active' && to === 'active') await consume(ctx.ws._id, 'seats', 1, s);
    if (to !== 'active') {
      await (await col('runningTimers')).deleteMany({ workspaceId: ctx.ws._id, userId: m.userId }, o);
      if (heir) {
        const w = { workspaceId: ctx.ws._id };
        await (await col('tasks')).updateMany({ ...w, assigneeId: m.userId, status: { $ne: 'done' } }, { $set: { assigneeId: heir } }, o);
        await (await col('requests')).updateMany({ ...w, assigneeId: m.userId, status: { $nin: ['closed', 'rejected'] } }, { $set: { assigneeId: heir } }, o);
        await (await col('projects')).updateMany({ ...w, managerId: m.userId }, { $set: { managerId: heir } }, o);
        await (await col('milestones')).updateMany({ ...w, ownerId: m.userId, status: 'open' }, { $set: { ownerId: heir } }, o);
      }
      if (to === 'left') await (await col('projectMembers')).deleteMany({ workspaceId: ctx.ws._id, userId: m.userId }, o);
    }
    await auditCtx(ctx, 'member.' + i.op, i.userId, { transferTo: i.transferTo }, s);
  });
}
/** Step 1: owner nominates. Step 2: the nominee accepts. There is always exactly one owner. */
export async function nominateOwner(ctx: MemberCtx, i: { userId: string }) {
  need(ctx, 'workspace.transfer');
  const m = await target(ctx, i.userId);
  if (m.status !== 'active' || eq(m.userId, ctx.user._id)) fail('VALIDATION_ERROR', 'Người nhận phải là thành viên đang hoạt động.');
  await (await col('workspaces')).updateOne({ _id: ctx.ws._id }, { $set: { ownerTransfer: { toUserId: m.userId, at: new Date() } } });
  await notify(ctx.ws, [m.userId], { type: 'security', title: 'Bạn được đề nghị nhận quyền sở hữu ' + ctx.ws.name, href: '/w/' + ctx.ws.slug + '/settings/team', audience: 'internal', key: 'owner:' + Date.now() });
  await auditCtx(ctx, 'owner.nominated', i.userId);
}
export async function respondOwner(ctx: MemberCtx, i: { accept: boolean }) {
  const t = ctx.ws.ownerTransfer;
  if (!t || !eq(t.toUserId, ctx.user._id)) fail('FORBIDDEN');
  if (Date.now() - t!.at.getTime() > 7 * 86_400_000) fail('CONFLICT', 'Đề nghị đã quá 7 ngày. Hãy yêu cầu lại.');
  await tx(async (s) => {
    const o = { session: s };
    const r = await (await col('workspaces')).updateOne({ _id: ctx.ws._id, ownerId: ctx.ws.ownerId, 'ownerTransfer.toUserId': ctx.user._id }, { $set: { ownerTransfer: null, ...(i.accept ? { ownerId: ctx.user._id } : {}) } }, o);
    if (!r.modifiedCount) fail('CONFLICT');
    if (i.accept) {
      await (await col('memberships')).updateOne({ workspaceId: ctx.ws._id, userId: ctx.ws.ownerId }, { $set: { role: 'admin', grants: [] }, $inc: { permVersion: 1 } }, o);
      await (await col('memberships')).updateOne({ workspaceId: ctx.ws._id, userId: ctx.user._id }, { $set: { role: 'owner', grants: [], customRoleId: null }, $inc: { permVersion: 1 } }, o);
    }
    await auditCtx(ctx, i.accept ? 'owner.transferred' : 'owner.declined', String(ctx.user._id), { from: String(ctx.ws.ownerId) }, s);
  });
}
export async function setWorkspaceState(ctx: MemberCtx, i: { op: 'archive' | 'restore' | 'close' | 'cancel_close'; confirm?: string }) {
  need(ctx, 'workspace.close');
  const c = await col('workspaces');
  if (i.op === 'close') {
    if (i.confirm !== ctx.ws.name) fail('VALIDATION_ERROR', undefined, { confirm: 'Nhập đúng tên workspace để xác nhận.' });
    const closeAt = new Date(Date.now() + Math.max(14, ctx.ws.policies.retentionDays) * 86_400_000);
    await tx(async (s) => {
      await c.updateOne({ _id: ctx.ws._id }, { $set: { status: 'closing', closeAt } }, { session: s });
      await (await col('saasSubscriptions')).updateOne({ workspaceId: ctx.ws._id }, { $set: { cancelAtPeriodEnd: true } }, { session: s });
      await enqueue('workspace.close', { id: String(ctx.ws._id) }, { workspaceId: ctx.ws._id, runAt: closeAt, dedupeKey: 'ws.close:' + String(ctx.ws._id) + ':' + closeAt.getTime(), session: s });
    });
  } else await c.updateOne({ _id: ctx.ws._id, status: { $in: ['active', 'archived', 'closing'] } }, { $set: { status: i.op === 'archive' ? 'archived' : 'active', closeAt: null } });
  await auditCtx(ctx, 'workspace.' + i.op, ctx.ws.slug);
}

// ── Groups & custom roles ──────────────────────────────────────────────────
export const groupInput = z.object({ id: V.optId, name: V.str(60), leadUserId: V.optId, memberIds: V.ids, visibility: z.enum(['all', 'members']) });
export async function saveGroup(ctx: MemberCtx, i: z.output<typeof groupInput>) {
  need(ctx, 'member.role');
  const ok = (await (await col('memberships')).find({ workspaceId: ctx.ws._id, status: 'active', userId: { $in: [...i.memberIds, ...(i.leadUserId ? [i.leadUserId] : [])].map((x) => oid(x)) } }).toArray()).map((m) => String(m.userId));
  const doc = { name: i.name, leadUserId: i.leadUserId && ok.includes(i.leadUserId) ? oid(i.leadUserId) : null, memberIds: i.memberIds.filter((x) => ok.includes(x)).map((x) => oid(x)), visibility: i.visibility, updatedAt: new Date() };
  try {
    if (i.id) await (await col('groups')).updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, { $set: doc });
    else await (await col('groups')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, createdAt: new Date(), ...doc });
  } catch (e) { if (isDup(e)) fail('CONFLICT', undefined, { name: 'Tên nhóm đã có.' }); throw e; }
}
export async function deleteGroup(ctx: MemberCtx, i: { id: string }) { need(ctx, 'member.role'); await (await col('groups')).deleteOne({ _id: oid(i.id), workspaceId: ctx.ws._id }); }
export const customRoleInput = z.object({ id: V.optId, name: V.str(40), base: internalRole, grants: V.list(40) });
export async function saveCustomRole(ctx: MemberCtx, i: z.output<typeof customRoleInput>) {
  need(ctx, 'member.role');
  if (!ctx.ent.features.has('custom_roles')) fail('FEATURE_UNAVAILABLE', 'Vai trò tuỳ chỉnh thuộc gói Agency.');
  if (!grantsWithin(ctx.perms, i.grants)) fail('FORBIDDEN', 'Vai trò không được chứa quyền mà bạn không có.');
  if (ctx.role !== 'owner' && ROLE_RANK[i.base] >= ROLE_RANK[ctx.role]) fail('FORBIDDEN');
  const doc = { name: i.name, base: i.base, grants: i.grants, updatedAt: new Date() };
  try {
    if (i.id) await (await col('customRoles')).updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, { $set: doc });
    else await (await col('customRoles')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, createdAt: new Date(), ...doc });
  } catch (e) { if (isDup(e)) fail('CONFLICT', undefined, { name: 'Tên vai trò đã có.' }); throw e; }
  await auditCtx(ctx, 'role.saved', i.name, { base: i.base, grants: i.grants });
}
export async function deleteCustomRole(ctx: MemberCtx, i: { id: string }) {
  need(ctx, 'member.role');
  await tx(async (s) => {
    await (await col('customRoles')).deleteOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, { session: s });
    await (await col('memberships')).updateMany({ workspaceId: ctx.ws._id, customRoleId: oid(i.id) }, { $set: { customRoleId: null } }, { session: s });
  });
}
export async function listMembers(ctx: MemberCtx) {
  const ms = await (await col('memberships')).find({ workspaceId: ctx.ws._id, status: { $ne: 'left' } }).sort({ createdAt: 1 }).limit(300).toArray();
  const us = await (await col('users')).find({ _id: { $in: ms.map((m) => m.userId) } }, { projection: { name: 1, email: 1, avatarAssetId: 1 } }).toArray();
  const by = new Map(us.map((u) => [String(u._id), u]));
  return ms.map((m) => ({ id: String(m.userId), name: by.get(String(m.userId))?.name ?? '—', email: by.get(String(m.userId))?.email ?? '', avatar: by.get(String(m.userId))?.avatarAssetId ?? null, role: m.role, status: m.status, grants: m.grants, customRoleId: m.customRoleId ? String(m.customRoleId) : '', title: m.title ?? '', weeklyHours: m.weeklyHours ?? null }));
}
export const activeMembers = async (ctx: MemberCtx) => (await listMembers(ctx)).filter((m) => m.status === 'active');
export { has };
