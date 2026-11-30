import sharp from 'sharp';
import { col, db, ObjectId, oid } from '@/lib/db';
import { migrate } from '@/lib/migrations';
import { randomToken } from '@/lib/crypto';
import { buildClientCtx, buildMemberCtx, type ClientCtx, type MemberCtx } from '@/lib/context';
import { AppError, type ErrorCode } from '@/lib/errors';
import { createUser } from '@/modules/auth/service';
import { acceptInvite, createWorkspace, inviteMember } from '@/modules/workspaces/service';
import { addContact, createOrg, inviteContact } from '@/modules/clients/service';
import { createProject, saveDeliverable, setProjectMember } from '@/modules/projects/service';
import { createIntent, finalize } from '@/modules/media/service';
import { receiveLocal } from '@/modules/media/provider';
import { publishVersion } from '@/modules/proofing/versions';
import type { AccessRole, Role, User, Workspace } from '@/lib/schema';

export const boot = async () => { await migrate(await db()); };
export const key = () => 'op_' + randomToken(8);
let n = 0;
const rand = () => randomToken(5).toLowerCase().replace(/[^a-z0-9]/g, 'x');
export const mkUser = (name = 'User') => createUser({ email: 'u' + ++n + rand() + '@test.local', name: name + n, verified: true });
export async function setPlan(ws: Workspace, code: string) {
  await (await col('saasSubscriptions')).updateOne({ workspaceId: ws._id }, { $set: code === 'free' ? { planCode: 'free', status: 'free', periodEnd: null } : { planCode: code, planVersion: 1, status: 'active', periodEnd: new Date(Date.now() + 30 * 864e5), graceUntil: new Date(Date.now() + 37 * 864e5) } });
}
export const wsOf = async (id: ObjectId) => (await (await col('workspaces')).findOne({ _id: id }))!;
export const userOf = async (id: ObjectId) => (await (await col('users')).findOne({ _id: id }))!;
const session = () => ({ _id: 's', pid: 'p', authAt: new Date(), createdAt: new Date() }) as any;
export const mctx = async (u: User, ws: Workspace): Promise<MemberCtx> => (await buildMemberCtx(await userOf(u._id), await wsOf(ws._id), session()))!;
export const cctx = async (u: User, ws: Workspace): Promise<ClientCtx> => (await buildClientCtx(await userOf(u._id), await wsOf(ws._id), session()))!;
export async function mkStudio(name: string, plan = 'agency') {
  const owner = await mkUser(name + 'Owner');
  const ws = await createWorkspace(owner, { name: 'Studio ' + name, slug: name.toLowerCase() + '-' + rand(), industry: 'design', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND' });
  await setPlan(ws, plan);
  return { owner, ws, ctx: await mctx(owner, ws) };
}
export async function addMember(o: MemberCtx, role: Exclude<Role, 'owner'>) {
  const u = await mkUser(role);
  const inv = await inviteMember(o, { email: u.email, role, projectIds: [] });
  await acceptInvite(u, inv.url.split('/').pop()!);
  return { user: u, ctx: await mctx(u, o.ws) };
}
export async function addClient(o: MemberCtx, orgId: ObjectId, projectIds: ObjectId[], roles: AccessRole[], billing = false) {
  const u = await mkUser('Client');
  const c = await addContact(o, { orgId: String(orgId), name: u.name, email: u.email, phone: '', title: '', billing, canInvite: false });
  const inv = await inviteContact(o, { contactId: String(c._id), projectIds: projectIds.map(String), roles });
  await acceptInvite(u, inv.url.split('/').pop()!);
  return { user: u, contact: c, ctx: await cctx(u, o.ws) };
}
export async function mkProject(o: MemberCtx, name = 'Dự án') {
  const orgId = await createOrg(o, { name: 'Khách ' + name, website: '', legalName: '', taxCode: '', address: '', billingEmail: '', ownerId: null });
  const project = await createProject(o, { name, orgId: String(orgId) });
  return { orgId, project, o: await mctx(o.user, o.ws) };
}
export const png = (w = 120, h = 80, c = '#e5461b') => sharp({ create: { width: w, height: h, channels: 3, background: c } }).png().toBuffer();
export async function upload(ctx: MemberCtx | ClientCtx, i: Parameters<typeof createIntent>[1], bytes: Buffer, o: { finalize?: boolean } = {}) {
  const it = await createIntent(ctx, i), f = it.upload.fields;
  await receiveLocal({ publicId: f.public_id, kind: f.kind, max: Number(f.max), exp: Number(f.exp), signature: f.signature, file: new Blob([new Uint8Array(bytes)]), range: null, uploadId: null });
  return { intentId: it.intentId, publicId: f.public_id, res: o.finalize === false ? null : await finalize(ctx, { intentId: it.intentId, changelog: '', resolved: [] }) };
}
export const imgIntent = (deliverableId: string, bytes: number, name = 'a.png') => ({ purpose: 'deliverable' as const, name, bytes, mime: 'image/png', projectId: null, deliverableId, orgId: null, folder: '' });
export async function mkReview(o: MemberCtx, roles: AccessRole[] = ['view', 'comment', 'approve']) {
  const { orgId, project, o: ctx } = await mkProject(o);
  const did = await saveDeliverable(ctx, { id: null, projectId: String(project._id), title: 'Poster', kind: 'image', milestoneId: null, dueAt: null, gate: false, ownerId: null });
  const client = await addClient(ctx, orgId, [project._id], roles, true);
  await newVersion(ctx, did);
  return { orgId, project, did, client, ctx };
}
let tint = 1;
export async function newVersion(ctx: MemberCtx, did: string, publish = true) {
  const b = await png(200, 120, '#' + (0x100000 + tint++ * 997).toString(16));
  const r = await upload(ctx, imgIntent(did, b.length), b);
  if (publish) await publishVersion(ctx, { deliverableId: did, number: r.res!.versionNumber! });
  return r.res!;
}
export async function code(p: Promise<unknown> | (() => Promise<unknown>)): Promise<ErrorCode | 'OK'> {
  try { await (typeof p === 'function' ? p() : p); return 'OK'; } catch (e) { if (e instanceof AppError) return e.code; throw e; }
}
export const projectMember = (ctx: MemberCtx, projectId: ObjectId, userId: ObjectId, role: 'manager' | 'contributor' | 'viewer') => setProjectMember(ctx, { projectId: String(projectId), userId: String(userId), role });
export { col, oid, ObjectId };
