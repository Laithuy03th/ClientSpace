import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, cctx, code, col, key, mctx, mkProject, mkReview, mkStudio, mkUser, newVersion, oid, projectMember, setPlan, upload, imgIntent, png } from './helpers';
import { loadProject, buildMemberCtx } from '@/lib/context';
import { GRANTABLE } from '@/lib/permissions';
import { acceptInvite, inviteMember, revokeInvite, resendInvite, updateMember, saveCustomRole, nominateOwner, respondOwner, setMemberStatus } from '@/modules/workspaces/service';
import { addContact, inviteContact, listNotes, addNote, loadOrg, revokeContact, inviteColleague } from '@/modules/clients/service';
import { listProjects, saveTask, search, moveTask, setDependencies, createProject, copyProject, feed, bulkTasks, taskInput, saveDeliverable } from '@/modules/projects/service';
import { authorizeAsset, loadAsset, listAssets, createIntent } from '@/modules/media/service';
import { createThread, reply, roomData, versionThreads, threadToTask, loadThread } from '@/modules/proofing/review';
import { loadDeliverable } from '@/modules/proofing/versions';
import { saveInvoice, loadInvoice } from '@/modules/invoices/service';
import { projectEconomics, setRate } from '@/modules/time/service';
import { exportRows } from '@/modules/reporting/service';
import { toPricing } from '@/modules/quotes/service';
import { resolveIdentity, createUser } from '@/modules/auth/service';
import { csvCell, formToObject, parse, rx } from '@/lib/validate';
import { saveDraft, submitRequest, requestToProject, transition } from '@/modules/requests/service';
import { checkUrl, isPublicIp, resolvePublic } from '@/modules/ops/integrations';

beforeAll(boot);
const pricing = () => toPricing({ lines: [{ description: 'Thiết kế', qty: '1', unit: '1.000.000' }], discountType: 'none', discountValue: '', taxPercent: '0', currency: 'VND' });

describe('T01 cross-tenant isolation', () => {
  it('denies every id of studio B from studio A, without revealing existence', async () => {
    const A = await mkStudio('A'), B = await mkStudio('B');
    const b = await mkReview(B.ctx);
    const t = await createThread(b.ctx, { deliverableId: b.did, versionNumber: 1, anchor: { type: 'point', x: 0.5, y: 0.5 }, body: 'bí mật của B', visibility: 'client', opKey: key() });
    const inv = await saveInvoice(b.ctx, { id: null, orgId: String(b.orgId), projectId: null, title: 'B', dueAt: '2030-01-01', notes: '' }, pricing());
    const asset = (await (await col('assetVersions')).findOne({ deliverableId: oid(b.did) }))!.assetId;
    for (const p of [() => loadProject(A.ctx, b.project._id), () => loadDeliverable(A.ctx, b.did), () => loadThread(A.ctx, t.threadId), () => roomData(A.ctx, b.did), () => loadInvoice(A.ctx, inv), () => loadOrg(A.ctx, String(b.orgId)), async () => authorizeAsset(A.ctx, await loadAsset(String(asset)), 'thumb', false), () => reply(A.ctx, { threadId: t.threadId, body: 'x', opKey: key() }), () => createThread(A.ctx, { deliverableId: b.did, versionNumber: 1, anchor: { type: 'general' }, body: 'x', visibility: 'client', opKey: key() }), () => createIntent(A.ctx, imgIntent(b.did, 100))])
      expect(await code(p)).toBe('NOT_FOUND');
    expect((await listProjects(A.ctx)).rows).toHaveLength(0);
    expect(await search(A.ctx, 'Poster')).toEqual([]);
    expect(await search(A.ctx, 'bí mật')).toEqual([]);
    expect((await feed(A.ctx)).rows).toHaveLength(0);
    expect((await listAssets(A.ctx)).rows).toHaveLength(0);
  });
  it('a role in A means nothing in B', async () => {
    const A = await mkStudio('A2'), B = await mkStudio('B2');
    expect(await buildMemberCtx(A.owner, B.ws, null)).toBeNull();
  });
  it('a member only sees assigned projects unless policy says otherwise (TEN-06)', async () => {
    const A = await mkStudio('A3'), m = await addMember(A.ctx, 'member'), p1 = await mkProject(A.ctx, 'P1'), p2 = await mkProject(A.ctx, 'P2');
    await projectMember(p1.o, p1.project._id, m.user._id, 'contributor');
    const ctx = await mctx(m.user, A.ws);
    expect((await listProjects(ctx)).rows.map((r) => r.name)).toEqual(['P1']);
    expect(await code(loadProject(ctx, p2.project._id))).toBe('NOT_FOUND');
    expect(await code(loadProject(ctx, p1.project._id, 'manage'))).toBe('FORBIDDEN');
    expect(await code(createProject(ctx, { name: 'không được' }))).toBe('FORBIDDEN');
  });
});

describe('T02 / T13 client never reaches internal data', () => {
  it('internal notes, cost and margin are refused server-side', async () => {
    const A = await mkStudio('N'), r = await mkReview(A.ctx);
    await addNote(A.ctx, { orgId: String(r.orgId), body: 'ghi chú mật' });
    expect(await code(listNotes(r.client.ctx as any, r.orgId))).toBe('FORBIDDEN');
    const m = await addMember(A.ctx, 'member');
    expect(await code(listNotes(m.ctx, r.orgId))).toBe('FORBIDDEN');
    expect(await code(setRate(m.ctx, { userId: String(m.user._id), bill: '1', cost: '1' }))).toBe('FORBIDDEN');
    await projectMember(r.ctx, r.project._id, m.user._id, 'contributor');
    const e = await projectEconomics(await mctx(m.user, A.ws), r.project._id);
    expect([e.cost, e.marginAccrual, e.accrual]).toEqual([null, null, null]);
  });
  it('internal feedback is absent from payload, counts, search, export and task derivation', async () => {
    const A = await mkStudio('I'), r = await mkReview(A.ctx);
    const t = await createThread(r.ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'general' }, body: 'xyznoibo khách khó tính', visibility: 'internal', opKey: key() });
    await createThread(r.ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'general' }, body: 'góp ý công khai', visibility: 'client', opKey: key() });
    const room = await roomData(r.client.ctx, r.did);
    expect(room.threads).toHaveLength(1);
    expect(room.versions[0].total).toBe(1);
    expect(JSON.stringify(room)).not.toContain('xyznoibo');
    expect(await code(loadThread(r.client.ctx, t.threadId))).toBe('NOT_FOUND');
    expect(await code(reply(r.client.ctx, { threadId: t.threadId, body: 'hi', opKey: key() }))).toBe('NOT_FOUND');
    await threadToTask(r.ctx, { threadId: t.threadId });
    expect(await threadToTask(r.ctx, { threadId: t.threadId })).toBeTruthy();
    expect(await (await col('tasks')).countDocuments({ 'source.threadId': oid(t.threadId) })).toBe(1);
    expect(await search(r.client.ctx, 'xyznoibo')).toEqual([]);
    expect(JSON.stringify((await feed(r.client.ctx)).rows)).not.toContain('xyznoibo');
    expect(await (await col('notifications')).countDocuments({ userId: r.client.user._id, body: /xyznoibo/ })).toBe(0);
    expect(await (await col('jobs')).countDocuments({ type: 'email.notify', 'payload.userId': String(r.client.user._id), 'payload.body': /xyznoibo/ })).toBe(0);
    expect(await code(exportRows(r.client.ctx as any, 'feedback'))).toBe('FORBIDDEN');
  });
  it('a client posting visibility=internal is forced to client-visible', async () => {
    const A = await mkStudio('V'), r = await mkReview(A.ctx);
    const t = await createThread(r.client.ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'general' }, body: 'thử', visibility: 'internal', opKey: key() });
    expect((await (await col('threads')).findOne({ _id: oid(t.threadId) }))!.visibility).toBe('client');
  });
  it('unpublished versions are invisible to clients', async () => {
    const A = await mkStudio('U'), r = await mkReview(A.ctx);
    await newVersion(r.ctx, r.did, false);
    const room = await roomData(r.client.ctx, r.did);
    expect(room.versions.map((v) => v.number)).toEqual([1]);
    const v2 = (await (await col('assetVersions')).findOne({ deliverableId: oid(r.did), number: 2 }))!;
    expect(await code(async () => authorizeAsset(r.client.ctx, await loadAsset(String(v2.assetId)), 'preview', false))).toBe('NOT_FOUND');
  });
  it('a client with two projects cannot see a third (CLI-02)', async () => {
    const A = await mkStudio('C2'), p = await mkProject(A.ctx, 'một'), p2 = await createProject(p.o, { name: 'hai', orgId: String(p.orgId) }), p3 = await createProject(p.o, { name: 'ba', orgId: String(p.orgId) });
    const c = await addClient(p.o, p.orgId, [p.project._id, p2._id], ['view', 'comment']);
    expect((await listProjects(c.ctx)).rows.map((x) => x.name).sort()).toEqual(['hai', 'một']);
    expect(await code(loadProject(c.ctx, p3._id))).toBe('NOT_FOUND');
  });
});

describe('T03 invitations', () => {
  it('rejects wrong e-mail, unverified e-mail, revoked, rotated, expired and reused tokens', async () => {
    const A = await mkStudio('Inv'), u = await mkUser(), other = await mkUser();
    const inv = await inviteMember(A.ctx, { email: u.email, role: 'member', projectIds: [] }), tok = inv.url.split('/').pop()!;
    expect(await code(acceptInvite(other, tok))).toBe('FORBIDDEN');
    expect(await code(acceptInvite({ ...u, emailVerifiedAt: null }, tok))).toBe('FORBIDDEN');
    const row = (await (await col('invitations')).findOne({ email: u.email }))!;
    const re = await resendInvite(A.ctx, { id: String(row._id) });
    expect(await code(acceptInvite(u, tok))).toBe('NOT_FOUND');
    const tok2 = re.url.split('/').pop()!;
    await (await col('invitations')).updateOne({ _id: row._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await code(acceptInvite(u, tok2))).toBe('NOT_FOUND');
    await (await col('invitations')).updateOne({ _id: row._id }, { $set: { expiresAt: new Date(Date.now() + 1e6) } });
    expect(await code(acceptInvite(u, tok2))).toBe('OK');
    expect(await code(acceptInvite(u, tok2))).toBe('OK'); // idempotent for the same person
    expect(await code(acceptInvite(other, tok2))).toBe('CONFLICT');
    expect(JSON.stringify(row)).not.toContain(tok);
    const v = await mkUser(), i2 = await inviteMember(A.ctx, { email: v.email, role: 'member', projectIds: [] });
    await revokeInvite(A.ctx, { id: String((await (await col('invitations')).findOne({ email: v.email }))!._id) });
    expect(await code(acceptInvite(v, i2.url.split('/').pop()!))).toBe('NOT_FOUND');
  });
  it('seat quota counts pending invitations and holds under concurrency', async () => {
    const A = await mkStudio('Seat', 'solo'); // 2 seats, owner uses one
    const us = await Promise.all([mkUser(), mkUser(), mkUser()]);
    const r = await Promise.all(us.map((u) => code(inviteMember(A.ctx, { email: u.email, role: 'member', projectIds: [] }))));
    expect(r.filter((x) => x === 'OK')).toHaveLength(1);
    expect(r.filter((x) => x === 'QUOTA_EXCEEDED')).toHaveLength(2);
  });
  it('a client never becomes staff through an invitation; colleague invites need policy and rights', async () => {
    const A = await mkStudio('Cl'), r = await mkReview(A.ctx, ['view', 'comment']);
    expect(await buildMemberCtx(r.client.user, A.ws, null)).toBeNull();
    const i = { projectId: String(r.project._id), name: 'Bạn', email: 'ban@test.local', roles: ['view' as const, 'approve' as const] };
    expect(await code(inviteColleague(r.client.ctx, i))).toBe('FORBIDDEN');
    await (await col('workspaces')).updateOne({ _id: A.ws._id }, { $set: { 'policies.clientCanInvite': true } });
    await (await col('clientContacts')).updateOne({ _id: r.client.contact._id }, { $set: { canInvite: true } });
    const c2 = await cctx(r.client.user, A.ws);
    expect(await code(inviteColleague(c2, i))).toBe('FORBIDDEN'); // cannot grant approve without having it
    expect(await code(inviteColleague(c2, { ...i, roles: ['view'] }))).toBe('OK');
  });
});

describe('roles and escalation', () => {
  it('admin cannot grant owner-only or permissions they lack, nor touch peers', async () => {
    const A = await mkStudio('R'), ad = await addMember(A.ctx, 'admin'), ad2 = await addMember(A.ctx, 'admin'), m = await addMember(A.ctx, 'member');
    const base = { userId: String(m.user._id), role: 'member' as const, customRoleId: null, title: '', weeklyHours: null };
    expect(await code(updateMember(ad.ctx, { ...base, grants: ['finance.verify'] }))).toBe('FORBIDDEN');
    expect(await code(updateMember(ad.ctx, { ...base, grants: ['project.readAll'] }))).toBe('OK');
    expect(await code(updateMember(ad.ctx, { ...base, userId: String(ad2.user._id), role: 'member', grants: [] }))).toBe('FORBIDDEN');
    expect(await code(updateMember(ad.ctx, { ...base, userId: String(A.owner._id), grants: [] }))).toBe('FORBIDDEN');
    expect(await code(saveCustomRole(ad.ctx, { id: null, name: 'X', base: 'member', grants: ['finance.read'] }))).toBe('FORBIDDEN');
    expect(GRANTABLE).not.toContain('workspace.transfer');
    await updateMember(A.ctx, { ...base, grants: ['workspace.transfer', 'finance.read'] });
    const p = (await mctx(m.user, A.ws)).perms;
    expect(p.has('workspace.transfer')).toBe(false);
    expect(p.has('finance.read')).toBe(true);
  });
  it('ownership moves only when the nominee accepts, and exactly one owner remains', async () => {
    const A = await mkStudio('O'), ad = await addMember(A.ctx, 'admin');
    await nominateOwner(A.ctx, { userId: String(ad.user._id) });
    expect(await code(respondOwner(await mctx(A.owner, A.ws), { accept: true }))).toBe('FORBIDDEN');
    await respondOwner(await mctx(ad.user, A.ws), { accept: true });
    const ms = await (await col('memberships')).find({ workspaceId: A.ws._id, role: 'owner' }).toArray();
    expect(ms.map((m) => String(m.userId))).toEqual([String(ad.user._id)]);
    expect(await code(setMemberStatus(await mctx(ad.user, A.ws), { userId: String(ad.user._id), op: 'remove', transferTo: null }))).toBe('FORBIDDEN');
  });
  it('T21 suspended member loses access at once and work is handed over', async () => {
    const A = await mkStudio('S'), m = await addMember(A.ctx, 'member'), p = await mkProject(A.ctx, 'x');
    await projectMember(p.o, p.project._id, m.user._id, 'contributor');
    await saveTask(p.o, parse(taskInput, { projectId: String(p.project._id), title: 'Việc', assigneeId: String(m.user._id) }));
    await setMemberStatus(A.ctx, { userId: String(m.user._id), op: 'suspend', transferTo: String(A.owner._id) });
    expect(await buildMemberCtx(m.user, A.ws, null)).toBeNull();
    expect((await (await col('tasks')).findOne({ projectId: p.project._id }))!.assigneeId!.equals(A.owner._id)).toBe(true);
    expect((await (await col('usageCounters')).findOne({ _id: A.ws._id + ':seats' }))!.used).toBe(1);
  });
  it('revoked client contact loses everything', async () => {
    const A = await mkStudio('RC'), r = await mkReview(A.ctx);
    await revokeContact(r.ctx, { id: String(r.client.contact._id) });
    expect(await cctx(r.client.user, A.ws)).toBeNull();
  });
});

describe('identity', () => {
  it('AUTH-07 never links a provider to an existing account by e-mail alone', async () => {
    const u = await createUser({ email: 'same@test.local', name: 'A', verified: true });
    expect(await code(resolveIdentity({ provider: 'google', subject: 's1', email: 'same@test.local', emailVerified: true, name: 'A' }))).toBe('CONFLICT');
    expect(await code(resolveIdentity({ provider: 'oidc', subject: 's2', email: 'new@test.local', emailVerified: false, name: 'B' }))).toBe('FORBIDDEN');
    await resolveIdentity({ provider: 'google', subject: 's1', email: 'same@test.local', emailVerified: true, name: 'A' }, { linkTo: u._id });
    expect(String((await resolveIdentity({ provider: 'google', subject: 's1', email: 'changed@x.y', emailVerified: true, name: 'A' })).user._id)).toBe(String(u._id));
    const v = await mkUser();
    expect(await code(resolveIdentity({ provider: 'google', subject: 's1', email: '', emailVerified: true, name: '' }, { linkTo: v._id }))).toBe('CONFLICT');
  });
});

describe('work rules', () => {
  it('dependencies stay acyclic and block completion', async () => {
    const A = await mkStudio('D'), p = await mkProject(A.ctx), mk = (t: string) => saveTask(p.o, parse(taskInput, { projectId: String(p.project._id), title: t }));
    const [a, b, c] = [await mk('a'), await mk('b'), await mk('c')];
    await setDependencies(p.o, { id: b, blockedBy: [a] }); await setDependencies(p.o, { id: c, blockedBy: [b] });
    expect(await code(setDependencies(p.o, { id: a, blockedBy: [c] }))).toBe('CONFLICT');
    expect(await code(moveTask(p.o, { id: b, status: 'done', order: 1 }))).toBe('CONFLICT');
    await moveTask(p.o, { id: a, status: 'done', order: 1 });
    expect(await code(moveTask(p.o, { id: b, status: 'done', order: 1 }))).toBe('OK');
  });
  it('stale board move conflicts; bulk reports per item and cannot cross tenants', async () => {
    const A = await mkStudio('K'), B = await mkStudio('K2'), p = await mkProject(A.ctx), q = await mkProject(B.ctx);
    const t = await saveTask(p.o, parse(taskInput, { projectId: String(p.project._id), title: 't' })), x = await saveTask(q.o, parse(taskInput, { projectId: String(q.project._id), title: 'x' }));
    await moveTask(p.o, { id: t, status: 'doing', order: 1, revision: 0 });
    expect(await code(moveTask(p.o, { id: t, status: 'review', order: 1, revision: 0 }))).toBe('CONFLICT');
    const r = await bulkTasks(p.o, { ids: [t, x], op: 'priority', value: 'high' });
    expect(r.map((y) => y.ok)).toEqual([true, false]);
    expect((await (await col('tasks')).findOne({ _id: oid(x) }))!.priority).toBe('normal');
  });
  it('copy carries structure but no people, files, approvals or money', async () => {
    const A = await mkStudio('Cp'), r = await mkReview(A.ctx);
    await saveInvoice(r.ctx, { id: null, orgId: String(r.orgId), projectId: String(r.project._id), title: 'x', dueAt: '2030-01-01', notes: '' }, pricing());
    const n = await copyProject(r.ctx, { id: String(r.project._id), name: 'Bản sao' });
    const w = { projectId: n._id };
    expect(await (await col('deliverables')).countDocuments(w)).toBe(1);
    for (const c of ['assetVersions', 'mediaAssets', 'clientAccess', 'studioInvoices', 'reviewCycles', 'threads'] as const) expect(await (await col(c)).countDocuments(w as any)).toBe(0);
  });
  it('requests: double submit, concurrent limit and one project per request', async () => {
    const A = await mkStudio('Rq'), p = await mkProject(A.ctx), c = await addClient(p.o, p.orgId, [p.project._id], ['view', 'comment']);
    await (await col('workspaces')).updateOne({ _id: A.ws._id }, { $set: { 'policies.maxActiveRequests': 2 } });
    const ctx = await cctx(c.user, A.ws), answers = { goal: 'g', audience: 'a', size: 's' };
    const k = key(), [d1, d2] = await Promise.all([saveDraft(ctx, { id: null, opKey: k, orgId: null, serviceId: null, title: 'Yêu cầu 1', answers, attachments: [] }), saveDraft(ctx, { id: null, opKey: k, orgId: null, serviceId: null, title: 'Yêu cầu 1', answers, attachments: [] })]);
    expect(d1).toBe(d2);
    const ids = [d1]; for (const t of ['Yêu cầu 2', 'Yêu cầu 3']) ids.push(await saveDraft(ctx, { id: null, opKey: key(), orgId: null, serviceId: null, title: t, answers, attachments: [] }));
    const res = await Promise.all(ids.map((id) => code(submitRequest(ctx, { id }))));
    expect(res.filter((x) => x === 'OK')).toHaveLength(2);
    expect(res.filter((x) => x === 'QUOTA_EXCEEDED')).toHaveLength(1);
    const okId = ids[res.indexOf('OK')];
    const o = await mctx(A.owner, A.ws);
    await transition(o, { id: okId, to: 'accepted', reason: '', override: false });
    expect(await code(transition(o, { id: okId, to: 'in_progress', reason: '', override: false }))).toBe('CONFLICT');
    const ps = await Promise.all([requestToProject(o, { id: okId }), requestToProject(o, { id: okId })]);
    expect(ps[0]).toBe(ps[1]);
    expect(await (await col('projects')).countDocuments({ requestId: oid(okId) })).toBe(1);
  });
});

describe('T15 / T24 hostile input', () => {
  it('drops operators, prototype keys and unknown writable fields', async () => {
    const fd = new FormData();
    fd.set('$where', '1'); fd.set('__proto__', 'x'); fd.set('title', 'ok'); fd.set('workspaceId', 'evil'); fd.set('role', 'owner');
    const o = formToObject(fd);
    expect(Object.keys(o)).not.toContain('$where');
    expect(await code(async () => { parse(taskInput, { projectId: { $ne: null }, title: 'x' }); })).toBe('VALIDATION_ERROR');
    const clean = parse(taskInput, { projectId: 'a'.repeat(24), title: 'x', workspaceId: 'evil', createdBy: 'me', paid: true });
    expect(clean).not.toHaveProperty('workspaceId'); expect(clean).not.toHaveProperty('paid');
    expect(rx('.*').test('abc')).toBe(false);
  });
  it('neutralises CSV formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+1')).toBe("'+1"); expect(csvCell('@a')).toBe("'@a"); expect(csvCell(-5)).toBe('-5');
  });
  it('plan gates hold when the browser asks anyway', async () => {
    const A = await mkStudio('F', 'free'), p = await mkProject(A.ctx);
    expect(await code(saveDeliverable(p.o, { id: null, projectId: String(p.project._id), title: 'v', kind: 'video', milestoneId: null, dueAt: null, gate: false, ownerId: null }))).toBe('FEATURE_UNAVAILABLE');
    expect(await code(saveInvoice(p.o, { id: null, orgId: String(p.orgId), projectId: null, title: 'x', dueAt: '2030-01-01', notes: '' }, pricing()))).toBe('FEATURE_UNAVAILABLE');
    await setPlan(A.ws, 'studio');
    expect(await code(saveInvoice(await mctx(A.owner, A.ws), { id: null, orgId: String(p.orgId), projectId: null, title: 'x', dueAt: '2030-01-01', notes: '' }, pricing()))).toBe('OK');
  });
});

describe('T23 SSRF', () => {
  it('refuses non-public targets in every notation', async () => {
    for (const u of ['http://example.com', 'https://localhost/x', 'https://127.0.0.1/', 'https://169.254.169.254/latest', 'https://10.0.0.5/', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://2130706433/', 'https://0x7f.1/', 'https://user:p@example.com/', 'https://example.com:8443/', 'https://metadata.google.internal/', 'https://intranet/', 'ftp://example.com'])
      expect(await code(async () => { const x = checkUrl(u); await resolvePublic(x); }), u).toBe('VALIDATION_ERROR');
    for (const ip of ['100.64.0.1', '192.168.1.1', 'fe80::1', 'fc00::1', '0.0.0.0', '224.0.0.1', '64:ff9b::7f00:1']) expect(isPublicIp(ip), ip).toBe(false);
    expect(isPublicIp('1.1.1.1')).toBe(true);
  });
});

describe('media authorization', () => {
  it('versionThreads and originals stay locked to the right people', async () => {
    const A = await mkStudio('MA'), r = await mkReview(A.ctx);
    const v = (await (await col('assetVersions')).findOne({ deliverableId: oid(r.did) }))!, a = await loadAsset(String(v.assetId));
    expect(await code(authorizeAsset(r.client.ctx, a, 'preview', false))).toBe('OK');
    expect(await code(authorizeAsset(r.client.ctx, a, 'original', true))).toBe('FORBIDDEN'); // not approved yet
    const b = await png(); const lib = await upload(r.ctx, { purpose: 'library', name: 'noibo.png', bytes: b.length, mime: 'image/png', projectId: String(r.project._id), deliverableId: null, orgId: null, folder: '' }, b);
    expect(await code(async () => authorizeAsset(r.client.ctx, await loadAsset(lib.res!.assetId), 'thumb', false))).toBe('NOT_FOUND');
    expect((await listAssets(r.client.ctx)).rows).toHaveLength(0);
    const d = (await (await col('deliverables')).findOne({ _id: oid(r.did) }))!;
    expect(await versionThreads(r.client.ctx, d, v._id)).toEqual([]);
  });
  it('inviteContact refuses projects of another client', async () => {
    const A = await mkStudio('IC'), p = await mkProject(A.ctx, 'a'), q = await mkProject(p.o, 'b');
    const c = await addContact(q.o, { orgId: String(p.orgId), name: 'x', email: 'x@y.zz', phone: '', title: '', billing: false, canInvite: false });
    expect(await code(inviteContact(q.o, { contactId: String(c._id), projectIds: [String(q.project._id)], roles: ['view'] }))).toBe('VALIDATION_ERROR');
  });
});
