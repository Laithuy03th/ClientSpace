import 'server-only';
import { col, ObjectId, oid, type Tx } from '@/lib/db';
import { isDup } from '@/lib/errors';
import type { Author, User } from '@/lib/schema';
import { authorOf, type Ctx } from '@/lib/context';
import { pingLater } from '@/lib/live';
import { enqueue } from './jobs';
import { ESSENTIAL, type NotifyType } from './notify-types';

export const stamp = () => { const now = new Date(); return { createdAt: now, updatedAt: now }; };

export async function audit(a: { scope: 'workspace' | 'platform' | 'user'; workspaceId?: ObjectId | null; actorId?: ObjectId | null; actorName: string; action: string; target: string; data?: Record<string, unknown>; requestId?: string }, session?: Tx) {
  await (await col('auditEvents')).insertOne({ workspaceId: null, actorId: null, data: {}, ...a, ...stamp() } as any, { session });
}
export const auditCtx = (ctx: Ctx, action: string, target: string, data: Record<string, unknown> = {}, session?: Tx) =>
  audit({ scope: 'workspace', workspaceId: ctx.ws._id, actorId: ctx.kind === 'guest' ? null : ctx.user._id, actorName: authorOf(ctx).name, action, target, data, requestId: ctx.requestId }, session);

export type ActivityCtx = Ctx | { ws: { _id: ObjectId }; system: true };
export async function activity(ctx: ActivityCtx, e: { projectId?: ObjectId | null; orgId?: ObjectId | null; type: string; audience: 'internal' | 'client'; text: string; finance?: boolean; ref?: { type: string; id: string } }, session?: Tx) {
  const actor: Author = 'system' in ctx ? { kind: 'system', name: 'Hệ thống' } : authorOf(ctx);
  await (await col('activityEvents')).insertOne({ workspaceId: ctx.ws._id, projectId: e.projectId ?? null, orgId: e.orgId ?? null, type: e.type, audience: e.audience, actor, text: e.text, finance: !!e.finance, ref: e.ref, ...stamp() } as any, { session });
  if (e.ref?.type === 'deliverable') pingLater(e.ref.id, e.audience);
  await enqueue('automation.event', { type: e.type, audience: e.audience, projectId: e.projectId ? String(e.projectId) : null, ref: e.ref ?? null, actor: actor.kind, text: e.audience === 'client' ? e.text : e.type }, { workspaceId: ctx.ws._id, session });
}

export const wants = (u: User, type: NotifyType, channel: 'app' | 'email') =>
  ESSENTIAL.includes(type) || (u.prefs?.[channel]?.[type] ?? (channel === 'app' || ['mention', 'review_requested', 'decision', 'invoice', 'quote', 'version'].includes(type)));

export interface NotifyInput { type: NotifyType; title: string; body?: string; href: string; audience: 'internal' | 'client'; projectId?: ObjectId | null; key: string; email?: boolean }
/** Written with the domain event (same transaction when given). The dedupe key makes retries harmless. */
export async function notify(ws: { _id: ObjectId }, userIds: (ObjectId | null | undefined)[], n: NotifyInput, o: { except?: ObjectId | null; session?: Tx } = {}) {
  const uniq = [...new Set(userIds.filter(Boolean).map(String))].filter((u) => !o.except || u !== String(o.except));
  if (!uniq.length) return;
  const users = await (await col('users')).find({ _id: { $in: uniq.map((x) => oid(x)) }, status: 'active' }, { session: o.session }).toArray();
  for (const u of users) {
    const key = n.key + ':' + String(u._id);
    let fresh = true;
    if (wants(u, n.type, 'app')) {
      const r = await (await col('notifications')).updateOne({ userId: u._id, dedupeKey: key }, { $setOnInsert: { workspaceId: ws._id, type: n.type, title: n.title.slice(0, 160), body: (n.body ?? '').slice(0, 240), href: n.href, readAt: null, projectId: n.projectId ?? null, audience: n.audience, ...stamp() } }, { upsert: true, session: o.session });
      fresh = r.upsertedCount === 1;
    }
    if (fresh && u.push?.length && wants(u, n.type, 'app')) await enqueue('push.notify', { userId: String(u._id), type: n.type, projectId: n.projectId ? String(n.projectId) : null, audience: n.audience }, { workspaceId: ws._id, dedupeKey: 'push:' + key, session: o.session });
    if (n.email !== false && fresh && wants(u, n.type, 'email')) await enqueue('email.notify', { userId: String(u._id), type: n.type, title: n.title, body: n.body ?? '', href: n.href, projectId: n.projectId ? String(n.projectId) : null, audience: n.audience, key }, { workspaceId: ws._id, dedupeKey: 'email.notify:' + key, session: o.session });
  }
}
/** Who on the studio side should hear about a project: manager and project members, else owner/admins. */
export async function projectStaff(workspaceId: ObjectId, projectId: ObjectId, session?: Tx): Promise<ObjectId[]> {
  const p = await (await col('projects')).findOne({ _id: projectId, workspaceId }, { session });
  const pm = await (await col('projectMembers')).find({ workspaceId, projectId }, { session }).toArray();
  const ids = [...pm.map((m) => m.userId), ...(p?.managerId ? [p.managerId] : [])];
  const active = await (await col('memberships')).find({ workspaceId, status: 'active', ...(ids.length ? { userId: { $in: ids } } : { role: { $in: ['owner', 'admin'] } }) }, { session }).toArray();
  return active.map((m) => m.userId);
}
export async function projectClients(workspaceId: ObjectId, projectId: ObjectId, role?: 'comment' | 'approve', session?: Tx): Promise<ObjectId[]> {
  const rows = await (await col('clientAccess')).find({ workspaceId, projectId, ...(role ? { roles: role } : {}) }, { session }).toArray();
  const contacts = await (await col('clientContacts')).find({ workspaceId, _id: { $in: rows.map((r) => r.contactId) }, status: 'active' }, { session }).toArray();
  return contacts.map((c) => c.userId).filter((x): x is ObjectId => !!x);
}
export async function billingContacts(workspaceId: ObjectId, orgId: ObjectId, session?: Tx): Promise<ObjectId[]> {
  return (await (await col('clientContacts')).find({ workspaceId, orgId, billing: true, status: 'active' }, { session }).toArray()).map((c) => c.userId).filter((x): x is ObjectId => !!x);
}
export async function membersWith(workspaceId: ObjectId, grant: string, session?: Tx) {
  return (await (await col('memberships')).find({ workspaceId, status: 'active', $or: [{ role: 'owner' }, { grants: grant }] }, { session }).toArray()).map((m) => m.userId);
}

export const PRODUCT_EVENTS = ['signup', 'workspace_created', 'project_created', 'upload_ready', 'feedback_received', 'approval_received', 'order_created', 'paid', 'cta_click', 'demo_started', 'trial_started', 'lead_submitted'] as const;
/** Product analytics: allow-listed event names, no customer content, `once` gives a per-tenant first occurrence. */
export async function track(type: (typeof PRODUCT_EVENTS)[number], o: { workspaceId?: ObjectId | null; userId?: ObjectId | null; once?: boolean; props?: Record<string, string | number> } = {}) {
  try { await (await col('productEvents')).insertOne({ type, workspaceId: o.workspaceId ?? null, userId: o.userId ?? null, at: new Date(), once: o.once ? type + ':' + String(o.workspaceId ?? o.userId) : undefined, props: o.props } as any); }
  catch (e) { if (!isDup(e)) throw e; }
}
