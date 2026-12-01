import 'server-only';
import { z } from 'zod';
import { col, eq, ObjectId, oid, tx, type Tx } from '@/lib/db';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import { authorOf, clientRole, loadProject, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { DecisionGrant } from '@/lib/schema.v2';
import { activity, auditCtx, notify, stamp } from '@/modules/ops/events';
import { emit } from './journal';

/**
 * Who may bind what, decided on the server at the moment of the command. A role, a mention, an open tab or an old page
 * grants nothing. Topics are free words within a project; `*` is every topic, `scope` covers baselines and offers.
 */
export const TOPIC = z.string().trim().min(1, 'Không được để trống.').max(40, 'Tối đa 40 ký tự.');
const live = (now = new Date()) => ({ revokedAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] });
export async function grantsFor(workspaceId: ObjectId, projectId: ObjectId, topic: string, s?: Tx): Promise<DecisionGrant[]> {
  return (await col('decisionGrants')).find({ workspaceId, projectId, topic: { $in: [topic, '*'] }, ...live() }, { session: s }).toArray();
}
export interface Authority { ok: boolean; capability: string; contactId: ObjectId | null; reason: string }
/** Money needs the billing contact. A named owner or a live delegate of that owner takes precedence over plain approvers. */
export async function clientAuthority(ctx: Ctx, projectId: ObjectId, topic: string, o: { feeMinor?: number; orgId?: ObjectId | null } = {}, s?: Tx): Promise<Authority> {
  const no = (reason: string): Authority => ({ ok: false, capability: '', contactId: null, reason });
  if (ctx.kind !== 'client') return no('Chỉ người phía khách hàng được chốt.');
  const a = ctx.access.get(String(projectId));
  if (!a) return no('Bạn không có quyền trong dự án này.');
  // Read again inside the command: access may have been revoked after this page was opened.
  const row = await (await col('clientAccess')).findOne({ workspaceId: ctx.ws._id, projectId, contactId: a.contactId }, { session: s }), contact = await (await col('clientContacts')).findOne({ _id: a.contactId, workspaceId: ctx.ws._id, status: 'active' }, { session: s });
  if (!row || !contact) return no('Quyền của bạn đã được thu hồi.');
  if (o.feeMinor && o.feeMinor > 0 && !contact.billing) return no('Có chi phí: cần người phụ trách thanh toán chốt.');
  const gs = await grantsFor(ctx.ws._id, projectId, topic, s);
  if (gs.length) {
    const g = gs.find((x) => eq(x.contactId, a.contactId));
    if (!g) return no('Chủ đề này đã có người được chỉ định chốt.');
    if (g.kind === 'delegate') { const by = gs.some((x) => x.kind === 'owner' && eq(x.contactId, g.grantedByContactId)); if (!by) return no('Người uỷ quyền không còn quyền chốt chủ đề này.'); }
    return { ok: true, capability: g.kind + ':' + g.topic, contactId: a.contactId, reason: '' };
  }
  if (!row.roles.includes('approve')) return no('Cần người có quyền duyệt.');
  return { ok: true, capability: 'approver', contactId: a.contactId, reason: '' };
}
export async function requireAuthority(ctx: Ctx, projectId: ObjectId, topic: string, o: { feeMinor?: number } = {}, s?: Tx) {
  const a = await clientAuthority(ctx, projectId, topic, o, s);
  if (!a.ok) fail('FORBIDDEN', a.reason);
  return { capability: a.capability, contactId: a.contactId! };
}
export const grantInput = z.object({ projectId: V.id, topic: TOPIC, contactId: V.id });
/** The studio records which client person owns a topic. It cannot act for them. */
export async function setOwner(ctx: MemberCtx, i: z.output<typeof grantInput>) {
  const p = await loadProject(ctx, i.projectId, 'manage'), acc = await (await col('clientAccess')).findOne({ workspaceId: ctx.ws._id, projectId: p._id, contactId: oid(i.contactId) });
  if (!acc) fail('VALIDATION_ERROR', undefined, { contactId: 'Người này chưa có quyền trong dự án.' });
  if (!acc!.roles.includes('approve')) fail('VALIDATION_ERROR', undefined, { contactId: 'Người chốt cần có quyền duyệt trước.' });
  await tx(async (s) => {
    const G = await col('decisionGrants'), old = await G.find({ workspaceId: ctx.ws._id, projectId: p._id, topic: i.topic, kind: 'owner', revokedAt: null }, { session: s }).toArray();
    if (old.some((g) => eq(g.contactId, i.contactId))) return;
    await G.updateMany({ workspaceId: ctx.ws._id, projectId: p._id, topic: i.topic, revokedAt: null }, { $set: { revokedAt: new Date(), updatedAt: new Date() } }, { session: s });
    const g: DecisionGrant = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, topic: i.topic, contactId: oid(i.contactId), kind: 'owner', grantedBy: authorOf(ctx), expiresAt: null, revokedAt: null, ...stamp() };
    await G.insertOne(g, { session: s });
    await emit(ctx, { type: 'grant.given', projectId: p._id, aggregate: { type: 'grant', id: g._id, revision: 1 }, payload: { topic: i.topic, kind: 'owner' } }, s);
    await auditCtx(ctx, 'decision.owner_set', i.projectId, { topic: i.topic, contactId: i.contactId }, s);
  });
}
export const delegateInput = z.object({ projectId: V.id, topic: TOPIC, contactId: V.id, days: V.int(1, 60) });
/** Only a topic owner delegates, inside the same client company and project, never beyond their own rights, always with an end. */
export async function delegate(ctx: ClientCtx, i: z.output<typeof delegateInput>) {
  const p = await loadProject(ctx, i.projectId), me = ctx.access.get(String(p._id))!;
  const gs = await grantsFor(ctx.ws._id, p._id, i.topic), mine = gs.find((g) => g.kind === 'owner' && eq(g.contactId, me.contactId));
  if (!mine) fail('FORBIDDEN', 'Chỉ người được chỉ định chốt chủ đề này mới uỷ quyền được.');
  const to = await (await col('clientAccess')).findOne({ workspaceId: ctx.ws._id, projectId: p._id, contactId: oid(i.contactId) });
  if (!to || !eq(to.orgId, me.orgId) || eq(to.contactId, me.contactId)) fail('VALIDATION_ERROR', undefined, { contactId: 'Chọn người cùng công ty trong dự án này.' });
  if (!clientRole(ctx, p._id, 'approve')) fail('FORBIDDEN');
  await tx(async (s) => {
    const g: DecisionGrant = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, topic: mine!.topic === '*' ? i.topic : mine!.topic, contactId: oid(i.contactId), kind: 'delegate', grantedBy: authorOf(ctx), grantedByContactId: me.contactId, expiresAt: new Date(Date.now() + i.days * 86_400_000), revokedAt: null, ...stamp() };
    await (await col('decisionGrants')).insertOne(g, { session: s });
    await emit(ctx, { type: 'grant.given', projectId: p._id, aggregate: { type: 'grant', id: g._id, revision: 1 }, payload: { topic: g.topic, kind: 'delegate' } }, s);
    const c = await (await col('clientContacts')).findOne({ _id: oid(i.contactId) }, { session: s });
    if (c?.userId) await notify(ctx.ws, [c.userId], { type: 'system', title: 'Bạn được uỷ quyền chốt: ' + g.topic, body: p.name, href: '/p/' + ctx.ws.slug + '/decisions', audience: 'client', projectId: p._id, key: 'grant:' + g._id }, { session: s });
    await activity(ctx, { projectId: p._id, type: 'decision.delegated', audience: 'client', text: 'Uỷ quyền chốt: ' + g.topic }, s);
    await auditCtx(ctx, 'decision.delegated', i.projectId, { topic: g.topic, contactId: i.contactId, days: i.days }, s);
  });
}
export async function revokeGrant(ctx: MemberCtx | ClientCtx, i: { id: string }) {
  const G = await col('decisionGrants'), g = (await G.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, revokedAt: null })) ?? fail('NOT_FOUND'), p = await loadProject(ctx, g.projectId, ctx.kind === 'member' ? 'manage' : 'view');
  // A client may withdraw only a delegation they gave; the studio may withdraw anything it can manage.
  if (ctx.kind === 'client' && !eq(g.grantedByContactId, ctx.access.get(String(p._id))?.contactId)) fail('FORBIDDEN');
  await tx(async (s) => {
    const r = await G.updateMany({ workspaceId: ctx.ws._id, projectId: p._id, revokedAt: null, $or: [{ _id: g._id }, ...(g.kind === 'owner' ? [{ topic: g.topic, grantedByContactId: g.contactId }] : [])] }, { $set: { revokedAt: new Date(), updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await emit(ctx, { type: 'grant.revoked', projectId: p._id, aggregate: { type: 'grant', id: g._id, revision: 2 }, payload: { topic: g.topic } }, s);
    await auditCtx(ctx, 'decision.grant_revoked', String(g._id), { topic: g.topic }, s);
  });
}
export async function listGrants(ctx: Ctx, projectId: ObjectId) {
  const gs = await (await col('decisionGrants')).find({ workspaceId: ctx.ws._id, projectId, ...live() }).sort({ topic: 1, kind: -1 }).toArray(), cs = await (await col('clientContacts')).find({ _id: { $in: gs.map((g) => g.contactId) } }, { projection: { name: 1 } }).toArray();
  return gs.map((g) => ({ id: String(g._id), topic: g.topic, kind: g.kind, contactId: String(g.contactId), name: cs.find((c) => eq(c._id, g.contactId))?.name ?? '', expiresAt: g.expiresAt, by: g.grantedBy.name, mine: ctx.kind === 'client' && eq(ctx.access.get(String(projectId))?.contactId, g.contactId), gave: ctx.kind === 'client' && eq(ctx.access.get(String(projectId))?.contactId, g.grantedByContactId) }));
}
