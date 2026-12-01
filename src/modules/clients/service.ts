import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import { randomToken, sha256 } from '@/lib/crypto';
import { rateLimit } from '@/lib/guard';
import { env } from '@/lib/env';
import * as V from '@/lib/validate';
import { fmtDate } from '@/lib/time';
import { has, loadProject, need, scopedProjectIds, type ClientCtx, type MemberCtx } from '@/lib/context';
import type { AccessRole, ClientContact, ClientOrg, Invitation, User, Workspace } from '@/lib/schema';
import { activity, auditCtx, notify, membersWith, stamp } from '@/modules/ops/events';
import { consume, release, requireFeature } from '@/modules/billing/entitlements';
import { deliver } from '@/modules/notifications/email';
import { markOnboarding } from '@/modules/workspaces/service';

export const orgInput = z.object({ name: V.str(120), website: V.optUrl, legalName: V.optStr(160), taxCode: z.string().trim().regex(/^[0-9-]{0,20}$/, 'Mã số thuế chỉ gồm số và dấu gạch.').default(''), address: V.optStr(300), billingEmail: z.union([V.email, z.literal('')]).optional().default(''), ownerId: V.optId });
export async function createOrg(ctx: MemberCtx, i: z.output<typeof orgInput>, session?: any): Promise<ObjectId> {
  need(ctx, 'client.manage');
  const doc: ClientOrg = { _id: new ObjectId(), workspaceId: ctx.ws._id, ...i, ownerId: i.ownerId ? oid(i.ownerId) : null, status: 'active', ...stamp() };
  const go = async (s: any) => {
    await consume(ctx.ws._id, 'clients', 1, s);
    await (await col('clientOrgs')).insertOne(doc, { session: s });
    await markOnboarding(ctx.ws._id, 'client', s);
    await activity(ctx, { orgId: doc._id, type: 'client.created', audience: 'internal', text: 'Thêm khách hàng ' + i.name }, s);
  };
  if (session) await go(session); else await tx(go);
  return doc._id;
}
export async function loadOrg(ctx: MemberCtx, id: string) {
  if (!isOid(id)) fail('NOT_FOUND');
  const org = (await (await col('clientOrgs')).findOne({ _id: oid(id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  // Without client.manage you only see organisations behind a project you can open.
  if (!has(ctx, 'client.manage')) {
    const ok = await (await col('projects')).countDocuments({ workspaceId: ctx.ws._id, orgId: org._id, _id: { $in: await scopedProjectIds(ctx) } }, { limit: 1 });
    if (!ok) fail('NOT_FOUND');
  }
  return org;
}
export async function updateOrg(ctx: MemberCtx, i: z.output<typeof orgInput> & { id: string }) {
  need(ctx, 'client.manage');
  const org = await loadOrg(ctx, i.id);
  const { id: _id, ownerId, ...rest } = i;
  // Issued quotes/invoices keep their own snapshot, so nothing issued changes here.
  await (await col('clientOrgs')).updateOne({ _id: org._id }, { $set: { ...rest, ownerId: ownerId ? oid(ownerId) : null, updatedAt: new Date() } });
  await auditCtx(ctx, 'client.updated', String(org._id));
}
export async function archiveOrg(ctx: MemberCtx, i: { id: string; restore: boolean }) {
  need(ctx, 'client.manage');
  const org = await loadOrg(ctx, i.id);
  await tx(async (s) => {
    const r = await (await col('clientOrgs')).updateOne({ _id: org._id, status: i.restore ? 'archived' : 'active' }, { $set: { status: i.restore ? 'active' : 'archived', updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) return;
    if (i.restore) await consume(ctx.ws._id, 'clients', 1, s); else await release(ctx.ws._id, 'clients', 1, 'used', s);
    await auditCtx(ctx, i.restore ? 'client.restored' : 'client.archived', String(org._id), {}, s);
  });
}
export async function listOrgs(ctx: MemberCtx, q: { q?: string; status?: string } = {}) {
  const f: any = { workspaceId: ctx.ws._id, status: q.status === 'archived' ? 'archived' : 'active' };
  if (q.q) f.name = V.rx(q.q);
  if (!has(ctx, 'client.manage')) f._id = { $in: await (await col('projects')).distinct('orgId', { _id: { $in: await scopedProjectIds(ctx) }, workspaceId: ctx.ws._id }) };
  const orgs = await (await col('clientOrgs')).find(f).sort({ name: 1 }).limit(200).toArray();
  const ids = orgs.map((o) => o._id);
  const [contacts, projects] = await Promise.all([
    (await col('clientContacts')).aggregate<{ _id: ObjectId; n: number; active: number }>([{ $match: { workspaceId: ctx.ws._id, orgId: { $in: ids }, status: { $ne: 'revoked' } } }, { $group: { _id: '$orgId', n: { $sum: 1 }, active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } } } }]).toArray(),
    (await col('projects')).aggregate<{ _id: ObjectId; n: number }>([{ $match: { workspaceId: ctx.ws._id, orgId: { $in: ids }, status: { $nin: ['archived', 'completed'] }, _id: { $in: await scopedProjectIds(ctx) } } }, { $group: { _id: '$orgId', n: { $sum: 1 } } }]).toArray(),
  ]);
  return orgs.map((o) => ({ id: String(o._id), name: o.name, website: o.website ?? '', status: o.status, contacts: contacts.find((c) => eq(c._id, o._id))?.n ?? 0, joined: contacts.find((c) => eq(c._id, o._id))?.active ?? 0, projects: projects.find((p) => eq(p._id, o._id))?.n ?? 0 }));
}

// ── Contacts, portal access, invitations ────────────────────────────────────
const accessRoles = z.preprocess((v) => (v == null ? [] : Array.isArray(v) ? v : [v]), z.array(z.enum(['view', 'comment', 'approve']))).transform((r) => [...new Set<AccessRole>(['view', ...r])]);
export const contactInput = z.object({ orgId: V.id, name: V.str(80), email: V.email, phone: V.optStr(30), title: V.optStr(80), billing: V.bool, canInvite: V.bool });
export async function addContact(ctx: MemberCtx, i: z.output<typeof contactInput>) {
  need(ctx, 'client.manage');
  const org = await loadOrg(ctx, i.orgId);
  const doc: ClientContact = { _id: new ObjectId(), workspaceId: ctx.ws._id, orgId: org._id, name: i.name, email: i.email, phone: i.phone, title: i.title, userId: null, status: 'none', billing: i.billing, canInvite: i.canInvite, ...stamp() };
  try { await (await col('clientContacts')).insertOne(doc); } catch (e) { if (isDup(e)) fail('CONFLICT', undefined, { email: 'Công ty này đã có liên hệ dùng email đó.' }); throw e; }
  return doc;
}
export const contactUpdate = z.object({ id: V.id, name: V.str(80), phone: V.optStr(30), title: V.optStr(80), billing: V.bool, canInvite: V.bool });
export async function updateContact(ctx: MemberCtx, i: z.output<typeof contactUpdate>) {
  need(ctx, 'client.manage');
  const { id, ...rest } = i;
  const r = await (await col('clientContacts')).updateOne({ _id: oid(id), workspaceId: ctx.ws._id }, { $set: { ...rest, updatedAt: new Date() } });
  if (!r.matchedCount) fail('NOT_FOUND');
  await auditCtx(ctx, 'contact.updated', id, { billing: i.billing });
}
export async function revokeContact(ctx: MemberCtx, i: { id: string }) {
  need(ctx, 'client.manage');
  await tx(async (s) => {
    const r = await (await col('clientContacts')).findOneAndUpdate({ _id: oid(i.id), workspaceId: ctx.ws._id }, { $set: { status: 'revoked', updatedAt: new Date() } }, { session: s });
    if (!r) fail('NOT_FOUND');
    await (await col('clientAccess')).deleteMany({ workspaceId: ctx.ws._id, contactId: oid(i.id) }, { session: s });
    await (await col('invitations')).updateMany({ workspaceId: ctx.ws._id, contactId: oid(i.id), status: 'pending' }, { $set: { status: 'revoked' } }, { session: s });
    await auditCtx(ctx, 'contact.revoked', i.id, {}, s);
  });
}
/** Erases the person from the studio's address book. Signed-off decisions keep their own snapshot: they are business records. */
export async function eraseContact(ctx: MemberCtx, i: { id: string }) {
  need(ctx, 'client.manage');
  const C = await col('clientContacts'), c = (await C.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  if (!['revoked', 'none'].includes(c.status)) fail('CONFLICT', 'Hãy thu hồi quyền của liên hệ này trước.');
  await tx(async (s) => {
    await C.updateOne({ _id: c._id, status: c.status }, { $set: { name: 'Liên hệ đã xoá', email: 'erased+' + String(c._id) + '@invalid', phone: '', title: '', userId: null, status: 'revoked', billing: false, canInvite: false, updatedAt: new Date() } }, { session: s });
    await (await col('clientAccess')).deleteMany({ workspaceId: ctx.ws._id, contactId: c._id }, { session: s });
    await (await col('invitations')).updateMany({ workspaceId: ctx.ws._id, contactId: c._id }, { $set: { email: 'erased@invalid' } }, { session: s });
    await (await col('invitations')).updateMany({ workspaceId: ctx.ws._id, contactId: c._id, status: 'pending' }, { $set: { status: 'revoked' } }, { session: s });
    await auditCtx(ctx, 'contact.erased', i.id, {}, s);
  });
}
async function createClientInvite(ws: Workspace, by: User, contact: ClientContact, projectIds: ObjectId[], roles: AccessRole[]) {
  await rateLimit('invite', String(ws._id), 40, 3_600_000);
  const token = randomToken(32), expiresAt = new Date(Date.now() + ws.policies.linkTtlDays * 86_400_000);
  const inv: Invitation = { _id: new ObjectId(), workspaceId: ws._id, tokenHash: sha256(token), kind: 'client', email: contact.email, contactId: contact._id, projectIds, roles, expiresAt, status: 'pending', invitedBy: by._id, sentCount: 1, ...stamp() };
  await tx(async (s) => {
    await (await col('invitations')).updateMany({ workspaceId: ws._id, contactId: contact._id, status: 'pending' }, { $set: { status: 'revoked' } }, { session: s });
    await (await col('invitations')).insertOne(inv, { session: s });
    await (await col('clientContacts')).updateOne({ _id: contact._id, status: { $in: ['none', 'revoked'] } }, { $set: { status: 'invited' } }, { session: s });
    await markOnboarding(ws._id, 'invite', s);
  });
  const url = env().APP_URL.replace(/\/$/, '') + '/invite/' + token;
  const mail = await deliver({ to: contact.email, template: 'invite', workspaceId: ws._id, dedupeKey: 'invite:' + String(inv._id) + ':1', data: { inviter: by.name, workspace: ws.branding.portalName, kind: 'client', email: contact.email, expires: fmtDate(expiresAt, ws.timezone), url }, brand: { name: ws.branding.portalName, accent: ws.branding.accent, hideBranding: ws.branding.hideBranding } }).catch(() => 'failed' as const);
  return { url, mail };
}
export const clientInviteInput = z.object({ contactId: V.id, projectIds: V.ids, roles: accessRoles });
export async function inviteContact(ctx: MemberCtx, i: z.output<typeof clientInviteInput>) {
  need(ctx, 'client.manage');
  const contact = (await (await col('clientContacts')).findOne({ _id: oid(i.contactId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  const projects = await (await col('projects')).find({ workspaceId: ctx.ws._id, orgId: contact.orgId, _id: { $in: i.projectIds.map((x) => oid(x)) } }, { projection: { _id: 1 } }).toArray();
  if (projects.length !== i.projectIds.length) fail('VALIDATION_ERROR', 'Chỉ chia sẻ được dự án thuộc đúng công ty của liên hệ này.');
  if (contact.status === 'active' && contact.userId) {
    for (const p of projects) await setAccess(ctx, { contactId: i.contactId, projectId: String(p._id), roles: i.roles });
    return { url: '', mail: 'already' as const };
  }
  await auditCtx(ctx, 'client.invited', contact.email, { projects: projects.length, roles: i.roles });
  return createClientInvite(ctx.ws, ctx.user, contact, projects.map((p) => p._id), i.roles);
}
export const accessInput = z.object({ contactId: V.id, projectId: V.id, roles: accessRoles, remove: V.bool.optional() });
export async function setAccess(ctx: MemberCtx, i: z.input<typeof accessInput> & { roles: AccessRole[] }) {
  const p = await loadProject(ctx, i.projectId, 'manage');
  const contact = (await (await col('clientContacts')).findOne({ _id: oid(i.contactId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  if (!eq(contact.orgId, p.orgId)) fail('VALIDATION_ERROR', 'Liên hệ này không thuộc khách hàng của dự án.');
  const c = await col('clientAccess'), key = { workspaceId: ctx.ws._id, projectId: p._id, contactId: contact._id };
  if (i.remove) await c.deleteOne(key);
  else await c.updateOne(key, { $set: { roles: i.roles, orgId: contact.orgId, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  await auditCtx(ctx, i.remove ? 'access.removed' : 'access.set', String(contact._id), { projectId: i.projectId, roles: i.roles });
}
export const inviteColleagueInput = z.object({ projectId: V.id, name: V.str(80), email: V.email, roles: accessRoles });
/** A client may bring in a colleague only when the studio allows it, and never with more rights than their own. */
export async function inviteColleague(ctx: ClientCtx, i: z.output<typeof inviteColleagueInput>) {
  const a = ctx.access.get(i.projectId) ?? fail('NOT_FOUND');
  const me = ctx.contacts.find((c) => eq(c._id, a.contactId)) ?? fail('FORBIDDEN');
  if (!ctx.ws.policies.clientCanInvite || !me.canInvite) fail('FORBIDDEN', 'Studio chưa cho phép bạn mời thêm người. Hãy nhắn studio.');
  if (i.roles.some((r) => !a.roles.has(r))) fail('FORBIDDEN', 'Bạn không thể cấp quyền cao hơn quyền của mình.');
  const c = await col('clientContacts');
  let contact = await c.findOne({ workspaceId: ctx.ws._id, orgId: me.orgId, email: i.email });
  if (!contact) { contact = { _id: new ObjectId(), workspaceId: ctx.ws._id, orgId: me.orgId, name: i.name, email: i.email, userId: null, status: 'none', billing: false, canInvite: false, ...stamp() }; await c.insertOne(contact); }
  if (contact.status === 'revoked') fail('FORBIDDEN', 'Studio đã thu hồi quyền của người này.');
  if (contact.status === 'active') fail('CONFLICT', undefined, { email: 'Người này đã tham gia. Hãy nhờ studio mở dự án cho họ.' });
  await auditCtx(ctx, 'client.colleague_invited', i.email, { projectId: i.projectId });
  return createClientInvite(ctx.ws, ctx.user, contact, [oid(i.projectId)], i.roles);
}

// ── Notes (internal only) ───────────────────────────────────────────────────
export const noteInput = z.object({ orgId: V.id, body: V.str(4000) });
export async function addNote(ctx: MemberCtx, i: z.output<typeof noteInput>) {
  need(ctx, 'client.notes');
  const org = await loadOrg(ctx, i.orgId);
  await (await col('clientNotes')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, orgId: org._id, body: i.body, authorId: ctx.user._id, authorName: ctx.user.name, ...stamp() });
}
export async function listNotes(ctx: MemberCtx, orgId: ObjectId) {
  need(ctx, 'client.notes');
  return (await col('clientNotes')).find({ workspaceId: ctx.ws._id, orgId }).sort({ createdAt: -1 }).limit(100).toArray();
}
export async function deleteNote(ctx: MemberCtx, i: { id: string }) {
  need(ctx, 'client.notes');
  await (await col('clientNotes')).deleteOne({ _id: oid(i.id), workspaceId: ctx.ws._id, ...(ctx.role === 'owner' || ctx.role === 'admin' ? {} : { authorId: ctx.user._id }) });
}
// ── Brand kit (immutable versions) ─────────────────────────────────────────
export const brandKitInput = z.object({ orgId: V.id, colors: V.lines(24, 60), fonts: V.lines(12, 80), guideline: V.optStr(4000), assetIds: V.ids });
export async function saveBrandKit(ctx: MemberCtx, i: z.output<typeof brandKitInput>) {
  need(ctx, 'client.manage');
  const org = await loadOrg(ctx, i.orgId);
  const colors = i.colors.map((l) => { const m = /^(.*?)\s*(#[0-9a-fA-F]{6})$/.exec(l); if (!m) fail('VALIDATION_ERROR', undefined, { colors: 'Mỗi dòng: tên màu rồi mã #RRGGBB.' }); return { name: m![1].trim() || m![2], hex: m![2].toLowerCase() }; });
  const assets = await (await col('mediaAssets')).find({ workspaceId: ctx.ws._id, _id: { $in: i.assetIds.map((x) => oid(x)) }, status: 'ready' }).toArray();
  await tx(async (s) => {
    const c = await col('brandKits'), o = { session: s };
    const last = await c.find({ workspaceId: ctx.ws._id, orgId: org._id }, o).sort({ version: -1 }).limit(1).next();
    await c.updateMany({ workspaceId: ctx.ws._id, orgId: org._id, current: true }, { $set: { current: false } }, o);
    await c.insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, orgId: org._id, version: (last?.version ?? 0) + 1, colors, fonts: i.fonts, guideline: i.guideline, assetIds: assets.map((a) => a._id), createdBy: ctx.user._id, current: true, ...stamp() }, o);
  });
}
// ── Leads ───────────────────────────────────────────────────────────────────
export const LEAD_STAGES = { new: 'Mới', qualified: 'Phù hợp', proposal: 'Đã gửi đề xuất', won: 'Thành khách', lost: 'Dừng' } as const;
export const leadInput = z.object({ id: V.optId, name: V.str(80), company: V.optStr(120), email: z.union([V.email, z.literal('')]).default(''), phone: V.optStr(30), stage: z.enum(Object.keys(LEAD_STAGES) as [keyof typeof LEAD_STAGES]).default('new'), source: V.optStr(80), nextAction: V.optStr(200), nextAt: V.optDate, brief: V.optStr(4000), consent: V.bool });
export async function saveLead(ctx: MemberCtx, i: z.output<typeof leadInput>) {
  need(ctx, 'lead.manage');
  const { id, consent, nextAt, ...rest } = i;
  const doc = { ...rest, nextAt: V.deadline(nextAt, ctx.ws.timezone), updatedAt: new Date() };
  if (id) {
    const r = await (await col('leads')).updateOne({ _id: oid(id), workspaceId: ctx.ws._id, convertedOrgId: null }, { $set: { ...doc, ...(consent ? {} : {}) }, $inc: { revision: 1 } });
    if (!r.matchedCount) fail('NOT_FOUND');
    return id;
  }
  const _id = new ObjectId();
  await (await col('leads')).insertOne({ _id, workspaceId: ctx.ws._id, ...doc, ownerId: ctx.user._id, consentAt: consent ? new Date() : null, convertedOrgId: null, revision: 0, createdAt: new Date() });
  return String(_id);
}
export async function convertLead(ctx: MemberCtx, i: { id: string }): Promise<ObjectId> {
  need(ctx, 'lead.manage'); need(ctx, 'client.manage');
  return tx(async (s) => {
    const c = await col('leads');
    const lead = (await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, { session: s })) ?? fail('NOT_FOUND');
    if (lead.convertedOrgId) return lead.convertedOrgId;
    const orgId = await createOrg(ctx, { name: lead.company || lead.name, website: '', legalName: '', taxCode: '', address: '', billingEmail: '', ownerId: String(ctx.user._id) }, s);
    if (lead.email) await (await col('clientContacts')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, orgId, name: lead.name, email: lead.email, phone: lead.phone, userId: null, status: 'none', billing: true, canInvite: false, ...stamp() }, { session: s });
    if (lead.brief) await (await col('clientNotes')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, orgId, body: 'Brief từ lead (nguồn: ' + (lead.source || 'không rõ') + '):\n' + lead.brief, authorId: ctx.user._id, authorName: ctx.user.name, ...stamp() }, { session: s });
    const r = await c.updateOne({ _id: lead._id, convertedOrgId: null }, { $set: { convertedOrgId: orgId, stage: 'won', updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    return orgId;
  });
}
/** Interaction history assembled from what the viewer may see (finance rows need finance.read). */
export async function orgHistory(ctx: MemberCtx, orgId: ObjectId) {
  const scope = await scopedProjectIds(ctx), w = { workspaceId: ctx.ws._id };
  const fin = has(ctx, 'finance.read');
  const [req, cyc, quo, inv] = await Promise.all([
    has(ctx, 'request.manage') ? (await col('requests')).find({ ...w, orgId, status: { $ne: 'draft' } }).sort({ createdAt: -1 }).limit(20).toArray() : [],
    (async () => { const ps = await (await col('projects')).find({ ...w, orgId, _id: { $in: scope } }, { projection: { _id: 1 } }).toArray(); return (await col('reviewCycles')).find({ ...w, projectId: { $in: ps.map((p) => p._id) } }).sort({ createdAt: -1 }).limit(20).toArray(); })(),
    fin ? (await col('quotes')).find({ ...w, orgId, status: { $ne: 'draft' } }).sort({ createdAt: -1 }).limit(20).toArray() : [],
    fin ? (await col('studioInvoices')).find({ ...w, orgId, status: { $ne: 'draft' } }).sort({ createdAt: -1 }).limit(20).toArray() : [],
  ]);
  return [
    ...req.map((r) => ({ at: r.createdAt, kind: 'Yêu cầu', text: '#' + r.number + ' ' + r.title, status: r.status, href: '/w/' + ctx.ws.slug + '/requests/' + r._id })),
    ...cyc.map((c) => ({ at: c.createdAt, kind: 'Vòng duyệt', text: 'Bản v' + c.versionNumber, status: c.status, href: '/w/' + ctx.ws.slug + '/projects/' + c.projectId + '/d/' + c.deliverableId })),
    ...quo.map((q) => ({ at: q.createdAt, kind: 'Báo giá', text: q.title + ' (v' + q.version + ')', status: q.status, href: '/w/' + ctx.ws.slug + '/quotes/' + q._id })),
    ...inv.map((v) => ({ at: v.createdAt, kind: 'Yêu cầu thanh toán', text: v.number + ' · ' + v.title, status: v.status, href: '/w/' + ctx.ws.slug + '/invoices/' + v._id })),
  ].sort((a, b) => +b.at - +a.at).slice(0, 40);
}
export async function notifyFinance(ws: Workspace, n: Parameters<typeof notify>[2], session?: any) { await notify(ws, await membersWith(ws._id, 'finance.verify', session), n, { session }); }
export { requireFeature };
