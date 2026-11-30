import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { col, eq, isOid, ObjectId, oid } from './db';
import { fail } from './errors';
import { sha256, randomToken } from './crypto';
import { getAuth, type Auth } from './session';
import { effectivePerms, type Perm } from './permissions';
import { getEntitlements, type Entitlements } from '@/modules/billing/entitlements';
import type { AccessRole, Author, ClientContact, GuestLink, GuestSession, Membership, Project, Role, Session, User, Workspace } from './schema';

interface BaseCtx { ws: Workspace; ent: Entitlements; requestId: string }
export interface MemberCtx extends BaseCtx { kind: 'member'; user: User; session: Session | null; membership: Membership; role: Role; perms: Set<Perm>; projectRoles: Map<string, 'manager' | 'contributor' | 'viewer'> }
export interface ClientCtx extends BaseCtx { kind: 'client'; user: User; session: Session | null; contacts: ClientContact[]; access: Map<string, { roles: Set<AccessRole>; contactId: ObjectId; orgId: ObjectId }>; orgIds: ObjectId[]; billingOrgIds: ObjectId[] }
export interface GuestCtx extends BaseCtx { kind: 'guest'; guest: GuestSession; link: GuestLink }
export type Ctx = MemberCtx | ClientCtx | GuestCtx;
export type UserCtx = MemberCtx | ClientCtx;

const rid = () => randomToken(9);
export const GUEST_COOKIE = 'cs_guest';

export async function buildMemberCtx(user: User, ws: Workspace, session: Session | null, requestId = rid()): Promise<MemberCtx | null> {
  const membership = await (await col('memberships')).findOne({ workspaceId: ws._id, userId: user._id, status: 'active' });
  if (!membership) return null;
  const [custom, pm, ent] = await Promise.all([
    membership.customRoleId ? (await col('customRoles')).findOne({ _id: membership.customRoleId, workspaceId: ws._id }) : null,
    (await col('projectMembers')).find({ workspaceId: ws._id, userId: user._id }).toArray(),
    getEntitlements(ws._id),
  ]);
  // A custom role only applies while the plan includes it, and only on top of the same base role.
  const customOk = custom && ent.features.has('custom_roles') && custom.base === membership.role ? custom : null;
  return { kind: 'member', user, session, ws, membership, role: membership.role, perms: effectivePerms(membership.role, membership.grants, customOk), projectRoles: new Map(pm.map((p) => [String(p.projectId), p.role])), ent, requestId };
}
export async function buildClientCtx(user: User, ws: Workspace, session: Session | null, requestId = rid()): Promise<ClientCtx | null> {
  const contacts = await (await col('clientContacts')).find({ workspaceId: ws._id, userId: user._id, status: 'active' }).toArray();
  if (!contacts.length) return null;
  const [rows, ent] = await Promise.all([
    (await col('clientAccess')).find({ workspaceId: ws._id, contactId: { $in: contacts.map((c) => c._id) } }).toArray(),
    getEntitlements(ws._id),
  ]);
  const access: ClientCtx['access'] = new Map();
  for (const r of rows) access.set(String(r.projectId), { roles: new Set<AccessRole>(['view', ...r.roles]), contactId: r.contactId, orgId: r.orgId });
  return { kind: 'client', user, session, ws, contacts, access, orgIds: contacts.map((c) => c.orgId), billingOrgIds: contacts.filter((c) => c.billing).map((c) => c.orgId), ent, requestId };
}
export async function buildGuestCtx(token: string | undefined, requestId = rid()): Promise<GuestCtx | null> {
  if (!token) return null;
  const now = new Date();
  const guest = await (await col('guestSessions')).findOne({ _id: sha256(token), expiresAt: { $gt: now } });
  if (!guest) return null;
  // The link itself is re-read every time so revoking it takes effect immediately.
  const link = await (await col('guestLinks')).findOne({ _id: guest.linkId, revokedAt: null, expiresAt: { $gt: now } });
  const ws = link && (await (await col('workspaces')).findOne({ _id: link.workspaceId }));
  if (!link || !ws) return null;
  return { kind: 'guest', guest, link, ws, ent: await getEntitlements(ws._id), requestId };
}

/** Closed/suspended workspaces are unreadable; archived/closing ones are readable but not writable. */
export function assertReadable(ws: Workspace) {
  if (ws.status === 'suspended') fail('FORBIDDEN', 'Workspace này đang tạm ngưng. Liên hệ hỗ trợ ClientSpace để biết lý do.');
  if (ws.status === 'closed') fail('NOT_FOUND');
}
export function assertWritable(ctx: Ctx) {
  assertReadable(ctx.ws);
  if (ctx.ws.status !== 'active') fail('FORBIDDEN', 'Workspace đang ở chế độ chỉ đọc.');
}

const wsBySlug = cache(async (slug: string) => (await col('workspaces')).findOne({ slug: String(slug).toLowerCase() }));
export const memberCtx = cache(async (slug: string): Promise<MemberCtx> => {
  const a: Auth = (await getAuth()) ?? fail('UNAUTHENTICATED');
  const ws = (await wsBySlug(slug)) ?? fail('NOT_FOUND');
  const ctx = (await buildMemberCtx(a.user, ws, a.session)) ?? fail('NOT_FOUND');
  assertReadable(ws);
  return ctx;
});
export const clientCtx = cache(async (slug: string): Promise<ClientCtx> => {
  const a: Auth = (await getAuth()) ?? fail('UNAUTHENTICATED');
  const ws = (await wsBySlug(slug)) ?? fail('NOT_FOUND');
  const ctx = (await buildClientCtx(a.user, ws, a.session)) ?? fail('NOT_FOUND');
  assertReadable(ws);
  return ctx;
});
export const guestCtx = cache(async (): Promise<GuestCtx> => {
  const ctx = (await buildGuestCtx((await cookies()).get(GUEST_COOKIE)?.value)) ?? fail('UNAUTHENTICATED', 'Link xem này đã hết hạn hoặc bị thu hồi.');
  assertReadable(ctx.ws);
  return ctx;
});
/** For ID-addressed endpoints (media, review feed): find which hat the caller wears in that workspace. */
export async function anyCtx(workspaceId: ObjectId, prefer?: 'client' | 'guest'): Promise<Ctx> {
  const ws = (await (await col('workspaces')).findOne({ _id: workspaceId })) ?? fail('NOT_FOUND');
  assertReadable(ws);
  if (prefer !== 'guest') {
    const a = await getAuth();
    if (a) {
      const m = () => buildMemberCtx(a.user, ws, a.session), c = () => buildClientCtx(a.user, ws, a.session);
      const r = prefer === 'client' ? ((await c()) ?? (await m())) : ((await m()) ?? (await c()));
      if (r) return r;
    }
  }
  const g = await buildGuestCtx((await cookies()).get(GUEST_COOKIE)?.value);
  if (g && eq(g.ws._id, workspaceId)) return g;
  return fail((await getAuth()) ? 'NOT_FOUND' : 'UNAUTHENTICATED');
}

// ── Authorisation helpers ───────────────────────────────────────────────────
export const has = (ctx: Ctx, p: Perm) => ctx.kind === 'member' && ctx.perms.has(p);
export function need(ctx: Ctx, p: Perm): asserts ctx is MemberCtx { if (!has(ctx, p)) fail('FORBIDDEN'); }
export function needMember(ctx: Ctx): asserts ctx is MemberCtx { if (ctx.kind !== 'member') fail('FORBIDDEN'); }
export const isInternal = (ctx: Ctx): ctx is MemberCtx => ctx.kind === 'member';

export type Right = 'manage' | 'contribute' | 'view' | null;
export function projectRight(ctx: Ctx, p: Pick<Project, '_id' | 'workspaceId' | 'visibility' | 'managerId'>): Right {
  if (!eq(p.workspaceId, ctx.ws._id)) return null;
  if (ctx.kind === 'guest') return eq(ctx.link.projectId, p._id) ? 'view' : null;
  if (ctx.kind === 'client') return ctx.access.has(String(p._id)) ? 'view' : null;
  if (ctx.perms.has('project.manageAll') || eq(p.managerId, ctx.user._id)) return 'manage';
  const r = ctx.projectRoles.get(String(p._id));
  if (r === 'manager') return ctx.role === 'member' ? 'contribute' : 'manage';
  if (r === 'contributor') return 'contribute';
  if (r === 'viewer' || ctx.perms.has('project.readAll')) return 'view';
  return p.visibility === 'workspace' && ctx.ws.policies.membersSeeAll ? 'view' : null;
}
/** The same rule as projectRight(), expressed as a Mongo filter for lists, search and counts. */
export function projectScope(ctx: Ctx): Record<string, unknown> {
  const base = { workspaceId: ctx.ws._id };
  if (ctx.kind === 'guest') return { ...base, _id: ctx.link.projectId };
  if (ctx.kind === 'client') return { ...base, _id: { $in: [...ctx.access.keys()].map((k) => new ObjectId(k)) } };
  if (ctx.perms.has('project.readAll') || ctx.perms.has('project.manageAll')) return base;
  const or: Record<string, unknown>[] = [{ _id: { $in: [...ctx.projectRoles.keys()].map((k) => new ObjectId(k)) } }, { managerId: ctx.user._id }];
  if (ctx.ws.policies.membersSeeAll) or.push({ visibility: 'workspace' });
  return { ...base, $or: or };
}
export const scopedProjectIds = async (ctx: Ctx): Promise<ObjectId[]> =>
  (await (await col('projects')).find(projectScope(ctx), { projection: { _id: 1 } }).limit(2000).toArray()).map((p) => p._id);
const RANK = { view: 1, contribute: 2, manage: 3 } as const;
export async function loadProject(ctx: Ctx, id: unknown, atLeast: 'view' | 'contribute' | 'manage' = 'view', session?: any): Promise<Project & { right: NonNullable<Right> }> {
  if (!isOid(String(id))) fail('NOT_FOUND');
  const p = (await (await col('projects')).findOne({ _id: oid(String(id)), workspaceId: ctx.ws._id }, { session })) ?? fail('NOT_FOUND');
  const right = projectRight(ctx, p);
  if (!right) fail('NOT_FOUND');
  if (RANK[right!] < RANK[atLeast]) fail('FORBIDDEN');
  return Object.assign(p, { right: right! });
}
export function clientRole(ctx: Ctx, projectId: ObjectId | string, role: AccessRole): boolean {
  if (ctx.kind === 'guest') return eq(ctx.link.projectId, projectId) && (role === 'view' || (role === 'comment' && ctx.link.roles.includes('comment')));
  return ctx.kind === 'client' && !!ctx.access.get(String(projectId))?.roles.has(role);
}
export function authorOf(ctx: Ctx): Author {
  if (ctx.kind === 'guest') return { kind: 'guest', guestId: ctx.guest._id.slice(0, 16), name: ctx.guest.name, userId: null };
  if (ctx.kind === 'client') return { kind: 'client', userId: ctx.user._id, contactId: ctx.contacts[0]._id, name: ctx.user.name };
  return { kind: 'member', userId: ctx.user._id, name: ctx.user.name };
}
export const tzOf = (ctx: Ctx) => (ctx.kind !== 'guest' && ctx.user.timezone) || ctx.ws.timezone;
