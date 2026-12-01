import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, cctx, code, col, key, mctx, mkProject, mkReview, mkStudio, mkUser, newVersion, oid, png, projectMember, setPlan, upload, userOf, wsOf, ObjectId } from './helpers';
import * as W from '@/modules/workspaces/service';
import * as C from '@/modules/clients/service';
import * as P from '@/modules/projects/service';
import * as Q from '@/modules/requests/service';
import * as R from '@/modules/reporting/service';
import * as Adm from '@/modules/admin/service';
import * as T from '@/modules/time/service';
import * as M from '@/modules/media/service';
import * as V from '@/modules/proofing/review';
import * as Quo from '@/modules/quotes/service';
import * as Auth from '@/modules/auth/service';
import { parseVtt as parseSubtitles } from '@/modules/proofing/subtitles';
import { runAutomation, saveRule } from '@/modules/ops/integrations';
import { confirmPayment, issueInvoice, remindInvoices, saveInvoice } from '@/modules/invoices/service';
import { confirmOrder, createOrder } from '@/modules/billing/service';
import { visibleNotifications } from '@/modules/notifications/inbox';
import { notify, wants } from '@/modules/ops/events';
import { HANDLERS } from '@/modules/ops/handlers';
import { usage } from '@/modules/billing/entitlements';
import { PLAN_FIXTURES } from '@/modules/billing/plans';

beforeAll(boot);
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const D = (n: number) => new Date(Date.now() + n * 864e5);
const O = { website: '', legalName: '', taxCode: '', address: '', billingEmail: '', ownerId: null };
const price = (unit: string) => Quo.toPricing({ lines: [{ description: 'Gói', qty: '1', unit }], discountType: 'none', discountValue: '', taxPercent: '0', currency: 'VND' });
const task = (projectId: ObjectId, o: object = {}) => ({ id: null, projectId: String(projectId), title: 'Việc', description: '', assigneeId: null, priority: 'normal', startAt: null, dueAt: null, labels: [], milestoneId: null, checklist: [], attachments: [], ...o }) as any;
const admin = async (roles: any[] = ['admin']) => { const u = await mkUser('Adm'); await (await col('users')).updateOne({ _id: u._id }, { $set: { platformRoles: roles } }); return { user: await userOf(u._id), requestId: 't' }; };

describe('teams and workspace', () => {
  it('TEN-08 groups never add permission; TEN-12 custom roles cannot exceed the granter or reach owner-only rights', async () => {
    const A = await mkStudio('Gr'), m = await addMember(A.ctx, 'member'), p = await mkProject(A.ctx);
    const before = [...(await mctx(m.user, A.ws)).perms].sort();
    await W.saveGroup(A.ctx, { id: null, name: 'Thiết kế', leadUserId: String(m.user._id), memberIds: [String(m.user._id)], visibility: 'members' });
    const after = await mctx(m.user, A.ws); expect([...after.perms].sort()).toEqual(before);
    expect(await code(P.saveTask(after, task(p.project._id)))).not.toBe('OK');
    expect(await code(W.saveGroup(m.ctx, { id: null, name: 'x', leadUserId: null, memberIds: [], visibility: 'all' }))).toBe('FORBIDDEN');
    const ad = await addMember(A.ctx, 'admin');
    for (const g of ['workspace.close', 'owner.transfer', 'billing.manage']) { const r = await code(W.saveCustomRole(ad.ctx, { id: null, name: 'Siêu ' + g, base: 'member', grants: [g] })); if (r === 'OK') { const role = (await (await col('customRoles')).findOne({ workspaceId: A.ws._id, name: 'Siêu ' + g }))!; expect(role.grants).not.toContain(g); } else expect(['FORBIDDEN', 'VALIDATION_ERROR']).toContain(r); }
    await setPlan(A.ws, 'solo'); expect(await code(async () => W.saveCustomRole(await mctx(A.owner, A.ws), { id: null, name: 'Biên tập', base: 'member', grants: [] }))).toBe('FEATURE_UNAVAILABLE');
  });
  it('TEN-11 archive is read-only and reversible; closing waits, can be cancelled, then ends access and billing', async () => {
    const A = await mkStudio('Cl'), p = await mkProject(A.ctx), c = await addClient(p.o, p.orgId, [p.project._id], ['view']);
    await W.setWorkspaceState(await mctx(A.owner, A.ws), { op: 'archive' });
    expect(await code(async () => { const x = await mctx(A.owner, A.ws); const { assertWritable } = await import('@/lib/context'); assertWritable(x); })).not.toBe('OK');
    expect((await cctx(c.user, A.ws)).orgIds.length).toBe(1);
    await W.setWorkspaceState(await mctx(A.owner, A.ws), { op: 'restore' });
    expect(await code(async () => W.setWorkspaceState(await mctx(A.owner, A.ws), { op: 'close', confirm: 'sai tên' }))).toBe('VALIDATION_ERROR');
    await W.setWorkspaceState(await mctx(A.owner, A.ws), { op: 'close', confirm: A.ws.name }); expect((await wsOf(A.ws._id)).status).toBe('closing');
    await W.setWorkspaceState(await mctx(A.owner, A.ws), { op: 'cancel_close' }); expect((await wsOf(A.ws._id)).status).toBe('active');
    await W.setWorkspaceState(await mctx(A.owner, A.ws), { op: 'close', confirm: A.ws.name });
    const close = HANDLERS['workspace.close'], job = { payload: { id: String(A.ws._id) } } as any;
    await close(job); expect((await wsOf(A.ws._id)).status).toBe('closing'); // too early: nothing happens
    await (await col('workspaces')).updateOne({ _id: A.ws._id }, { $set: { closeAt: D(-1) } }); await close(job); await close(job);
    expect((await wsOf(A.ws._id)).status).toBe('closed'); expect((await (await col('clientContacts')).findOne({ _id: c.contact._id }))!.status).toBe('revoked'); expect((await (await col('saasSubscriptions')).findOne({ workspaceId: A.ws._id }))!.status).toBe('expired');
    expect(await (await col('projects')).countDocuments({ workspaceId: A.ws._id })).toBe(1); // records stay for retention
  });
  it('AUTH-04 e-mail changes only through a link sent to the new address; AUTH-12 no orphan workspace, delayed anonymisation', async () => {
    const A = await mkStudio('De'), u = await mkUser('Gone');
    expect(await code(Auth.requestDeletion(A.owner))).toBe('CONFLICT');
    const at = await Auth.requestDeletion(u); expect(+at).toBeGreaterThan(+D(13)); expect(await Auth.anonymize(u._id)).toBe(false);
    await (await col('users')).updateOne({ _id: u._id }, { $set: { deletionAt: D(-1) } }); expect(await Auth.anonymize(u._id)).toBe(true);
    const g = await userOf(u._id); expect([g.name, g.status, g.passwordHash]).toEqual(['Người dùng đã xoá', 'anonymized', null]); expect(g.email).not.toBe(u.email);
    const b = await mkUser('Mail'), t = await Auth.issueToken('change_email', 'moi-' + b.email, 60_000, { userId: b._id, data: { from: b.email } }); expect((await userOf(b._id)).email).toBe(b.email);
    await Auth.confirmEmailChange(t); expect((await userOf(b._id)).email).toBe('moi-' + b.email); expect(await code(Auth.confirmEmailChange(t))).not.toBe('OK');
  });
  it('TEN-09 workspace policies are validated and take effect', async () => {
    const A = await mkStudio('Po'), i = { revisionCap: 4, workStart: '09:00', workEnd: '17:00', workDays: [1, 2, 3], holidays: [day(5)], linkTtlDays: 3, retentionDays: 30, maxActiveRequests: 2, membersSeeAll: true, clientCanInvite: false, clientCanReorder: true, gateDefault: true, requireOnboarding: false, allowTimeOverlap: false, silentApproval: false } as any;
    await W.updatePolicies(A.ctx, i); const o = await mctx(A.owner, A.ws), p = await mkProject(o), x = await mctx(A.owner, A.ws);
    const inv = await W.inviteMember(x, { email: 'ttl@test.local', role: 'member', projectIds: [] }); void inv;
    const row = (await (await col('invitations')).findOne({ workspaceId: A.ws._id, email: 'ttl@test.local' }))!; expect(+row.expiresAt).toBeLessThan(+D(3.1));
    const id = await P.saveDeliverable(x, { id: null, projectId: String(p.project._id), title: 'A', kind: 'image', milestoneId: null, dueAt: null, gate: true, ownerId: null }); const d = (await (await col('deliverables')).findOne({ _id: oid(id) }))!; expect([d.revisionCap, d.gate]).toEqual([4, true]);
    const m = await addMember(x, 'member'); expect((await P.listProjects(await mctx(m.user, A.ws))).rows.length).toBe(0); await (await col('projects')).updateOne({ _id: p.project._id }, { $set: { visibility: 'workspace' } }); expect((await P.listProjects(await mctx(m.user, A.ws))).rows.length).toBe(1);
  });
});

describe('clients', () => {
  it('CLI-01 two companies can share a contact e-mail; CLI-07 a lead converts once with its brief and consent; CLI-08 history; CLI-10 brand kit versions', async () => {
    const A = await mkStudio('Cr'), a = await C.createOrg(A.ctx, { name: 'A', ...O } as any), b = await C.createOrg(A.ctx, { name: 'B', ...O } as any), same = 'chung@test.local';
    for (const orgId of [a, b]) expect(await code(C.addContact(A.ctx, { orgId: String(orgId), name: 'X', email: same, phone: '', title: '', billing: false, canInvite: false }))).toBe('OK');
    await C.saveLead(A.ctx, { id: null, name: 'Chị Hoa', company: 'Hoa Co', email: 'hoa@test.local', phone: '', stage: 'qualified', source: 'giới thiệu', nextAction: 'gọi', nextAt: null, brief: 'Cần bộ nhận diện', consent: true, value: '', ownerId: null, revision: 0 } as any);
    const l = (await (await col('leads')).findOne({ workspaceId: A.ws._id }))!, ids = await Promise.all([C.convertLead(A.ctx, { id: String(l._id) }), C.convertLead(A.ctx, { id: String(l._id) }).catch(() => null)]);
    const org = ids.find(Boolean)!; expect(await (await col('clientOrgs')).countDocuments({ workspaceId: A.ws._id, name: 'Hoa Co' })).toBe(1);
    const l2 = (await (await col('leads')).findOne({ _id: l._id }))!; expect(l2.brief).toBe('Cần bộ nhận diện'); expect(l2.consentAt).toBeTruthy(); expect(String(l2.convertedOrgId)).toBe(String(org));
    const inv = await saveInvoice(A.ctx, { id: null, orgId: String(org), projectId: null, title: 'Đợt 1', dueAt: day(5), notes: '' } as any, price('1.000.000')); await issueInvoice(A.ctx, { id: inv });
    const man = await addMember(A.ctx, 'manager'); const own = JSON.stringify(await C.orgHistory(A.ctx, org)), lim = JSON.stringify(await C.orgHistory(man.ctx, org));
    expect(own).toContain('Đợt 1'); if (!man.ctx.perms.has('finance.read')) expect(lim).not.toContain('Đợt 1');
    const kit = { orgId: String(org), colors: ['Đỏ #C8380F'], fonts: ['Be Vietnam Pro'], guideline: 'v1', assetIds: [] };
    await C.saveBrandKit(A.ctx, kit); await C.saveBrandKit(A.ctx, { ...kit, guideline: 'v2' });
    const ks = await (await col('brandKits')).find({ orgId: org }).sort({ version: 1 }).toArray(); expect(ks.map((k) => [k.version, k.current, k.guideline])).toEqual([[1, false, 'v1'], [2, true, 'v2']]);
  });
  it('CLI-12 survey: once per person, testimonial only with its own consent', async () => {
    const A = await mkStudio('Su'), r = await mkReview(A.ctx), c = r.client.ctx as any, i = { projectId: String(r.project._id), score: 5, comment: 'Tốt', testimonialConsent: false, testimonialText: 'Studio tuyệt vời' };
    expect(await code(Adm.submitSurvey(c, i))).toBe('CONFLICT'); await (await col('projects')).updateOne({ _id: r.project._id }, { $set: { status: 'completed' } });
    await Adm.submitSurvey(c, i); const s = (await (await col('surveys')).find({ workspaceId: A.ws._id }).toArray()); expect(s).toHaveLength(1); expect(s[0].testimonialText ?? '').toBe('');
    await Adm.submitSurvey(c, { ...i, testimonialConsent: true }).catch(() => {}); expect(await (await col('surveys')).countDocuments({ workspaceId: A.ws._id })).toBe(1);
  });
});

describe('requests', () => {
  it('REQ-05 assignee must be able to take it; REQ-06 old submissions keep their form; REQ-10 reorder; REQ-03 filters', async () => {
    const A = await mkStudio('Rq'), p = await mkProject(A.ctx), c = await addClient(p.o, p.orgId, [p.project._id], ['view', 'comment']), o = await mctx(A.owner, A.ws), cl = await cctx(c.user, A.ws), B = await mkStudio('Rq2');
    await (await col('workspaces')).updateOne({ _id: A.ws._id }, { $set: { 'policies.maxActiveRequests': 9, 'policies.clientCanReorder': false } });
    const f = (label: string) => ({ id: null as string | null, name: 'Mẫu', fields: [{ key: 'goal', label, type: 'text', required: true }, { key: 'kind', label: 'Loại', type: 'select', required: true, options: ['In', 'Web'] }, { key: 'size', label: 'Khổ', type: 'text', required: true, showIf: { key: 'kind', equals: 'In' } }] as any });
    await Q.saveForm(o, f('Mục tiêu cũ')); const tpl = (await (await col('formTemplates')).findOne({ workspaceId: A.ws._id }))!;
    await Q.saveService(o, { id: null, name: 'Dịch vụ', description: '', outputs: [], slaDays: 5, price: '', showPrice: false, conditions: '', formTemplateId: String(tpl._id), active: true, creditCost: 0 } as any);
    const svc = (await (await col('services')).findOne({ workspaceId: A.ws._id }))!;
    const mk = async (t: string, answers: any) => { const id = await Q.saveDraft(cl, { id: null, opKey: key(), orgId: null, serviceId: String(svc._id), title: t, answers, attachments: [] }); await Q.submitRequest(cl, { id }); return id; };
    expect(await code(mk('Thiếu khổ', { goal: 'g', kind: 'In' }))).toBe('VALIDATION_ERROR'); // conditional field is required when shown
    const r1 = await mk('Web thôi', { goal: 'g', kind: 'Web' }); // and not when hidden
    await Q.saveForm(o, { ...f('Mục tiêu mới'), id: String(tpl._id) });
    expect((await (await col('requests')).findOne({ _id: oid(r1) }))!.snapshot!.fields[0].label).toBe('Mục tiêu cũ');
    const r2 = await mk('Cái hai', { goal: 'g', kind: 'Web' }); expect((await (await col('requests')).findOne({ _id: oid(r2) }))!.snapshot!.fields[0].label).toBe('Mục tiêu mới');
    expect(await code(Q.assignRequest(o, { id: r1, assigneeId: String(B.owner._id), dueAt: null, priority: 'high' }))).not.toBe('OK');
    expect(await code(Q.assignRequest(o, { id: r1, assigneeId: String(A.owner._id), dueAt: day(3), priority: 'high' } as any))).toBe('OK');
    expect(await (await col('auditEvents')).countDocuments({ workspaceId: A.ws._id, action: /request\./ })).toBeGreaterThan(0);
    expect((await Q.listRequests(o, { priority: 'high' })).rows.map((r: any) => String(r._id))).toEqual([r1]);
    for (const id of [r1, r2]) await Q.transition(o, { id, to: 'accepted', reason: '', override: false });
    expect(await code(Q.reorder(cl, { id: r2, before: r1 }))).not.toBe('OK'); expect(await code(Q.reorder(o, { id: r2, before: r1 }))).toBe('OK');
    const q = await (await col('requests')).find({ workspaceId: A.ws._id }).sort({ queueOrder: 1 } as any).toArray(); expect(q.filter((x) => x.status !== 'draft').length).toBe(2); // the refused one stays a draft
  });
});

describe('projects', () => {
  it('PRJ-05 only valid transitions; PRJ-06 client feed hides internal and money; PRJ-12 bounded custom fields; PRJ-07 templates', async () => {
    const A = await mkStudio('Pr'), p = await mkProject(A.ctx), c = await addClient(p.o, p.orgId, [p.project._id], ['view']), o = p.o, id = String(p.project._id);
    expect(await code(P.setProjectStatus(o, { id, status: 'active' }))).toBe('OK'); expect(await code(P.setProjectStatus(o, { id, status: 'planned' }))).toBe('CONFLICT');
    const ev = (audience: 'internal' | 'client', text: string, finance = false) => ({ workspaceId: A.ws._id, projectId: p.project._id, orgId: null, type: 'x', audience, actor: { kind: 'system', name: 'x' }, text, finance, createdAt: new Date(), updatedAt: new Date() }) as any;
    await (await col('activityEvents')).insertMany([ev('internal', 'BÍ MẬT'), ev('client', 'Công khai')]);
    const cf = JSON.stringify(await P.feed(await cctx(c.user, A.ws), {})); expect(cf).toContain('Công khai'); expect(cf).not.toContain('BÍ MẬT'); expect(JSON.stringify(await P.feed(o, {}))).toContain('BÍ MẬT');
    await P.addCustomField(o, { entity: 'project', label: 'Kênh', type: 'select', options: ['Web', 'In'] }); const fd = (await (await col('customFields')).findOne({ workspaceId: A.ws._id }))!;
    await P.setProjectCustom(o, { id, custom: { [fd.key]: 'Web', $where: 'x', la: 'y' } as any }).catch(() => {}); const cu = (await (await col('projects')).findOne({ _id: p.project._id }))!.custom ?? {}; expect(Object.keys(cu).every((k) => k === fd.key)).toBe(true);
    await P.setProjectCustom(o, { id, custom: { [fd.key]: 'Ngoài danh sách' } }); expect((await (await col('projects')).findOne({ _id: p.project._id }))!.custom).toEqual({});
    await P.saveMilestone(o, { id: null, projectId: id, title: 'Chốt ý tưởng', dueAt: null, ownerId: null, requiresApproval: false, clientVisible: true }); await P.saveTask(o, task(p.project._id, { title: 'Phác thảo' }));
    await P.saveAsTemplate(o, { projectId: id, name: 'Mẫu poster', description: '', rootId: null }); const t1 = (await P.listTemplates(o)).find((x) => !x.builtin)!; const root = (await (await col('projectTemplates')).findOne({ _id: oid(t1.id) }))!.rootId;
    await P.saveAsTemplate(o, { projectId: id, name: 'Mẫu poster', description: 'v2', rootId: String(root) }); const list = (await P.listTemplates(o)).filter((x) => !x.builtin); expect(list).toHaveLength(1); expect((list[0] as any).version).toBe(2);
    const n = await P.createProject(o, { name: 'Từ mẫu', orgId: String(p.orgId), templateId: list[0].id } as any); expect(await (await col('milestones')).countDocuments({ projectId: n._id, title: 'Chốt ý tưởng' })).toBe(1); expect(await (await col('tasks')).countDocuments({ projectId: n._id, title: 'Phác thảo' })).toBe(1);
  });
  it('PRJ-10 workload uses hours and says what is unknown; PRJ-08 client calendar shows only shared dates', async () => {
    const A = await mkStudio('Wl'), p = await mkProject(A.ctx), c = await addClient(p.o, p.orgId, [p.project._id], ['view']), o = p.o;
    await P.saveTask(o, task(p.project._id, { title: 'Nội bộ', assigneeId: String(A.owner._id), dueAt: day(2), estimate: 120 })); await P.saveTask(o, task(p.project._id, { title: 'Không ước tính', assigneeId: String(A.owner._id), dueAt: day(2) }));
    await P.saveMilestone(o, { id: null, projectId: String(p.project._id), title: 'Mốc chung', dueAt: day(4), ownerId: null, requiresApproval: false, clientVisible: true } as any); await P.saveMilestone(o, { id: null, projectId: String(p.project._id), title: 'Mốc kín', dueAt: day(4), ownerId: null, requiresApproval: false, clientVisible: false } as any);
    const w = JSON.stringify(await P.workload(o)); expect(w).toMatch(/120/); expect(w).toMatch(/"noEstimate\w*":1/i);
    const cal = JSON.stringify(await P.calendarItems(await cctx(c.user, A.ws), D(-1), D(30))); expect(cal).toContain('Mốc chung'); expect(cal).not.toContain('Mốc kín'); expect(cal).not.toContain('Nội bộ');
  });
});

describe('media and proofing', () => {
  it('MED-06 rename and move need rights on both ends; MED-10 duplicates stay inside the tenant; MED-13 orphans never touch used files; MED-15 public only by choice', async () => {
    const A = await mkStudio('Md'), B = await mkStudio('Md2'), p = await mkProject(A.ctx), q = await mkProject(B.ctx), b = await png(90, 60, '#123456');
    const lib = (pid: ObjectId) => ({ purpose: 'library' as const, name: 'a.png', bytes: b.length, mime: 'image/png', projectId: String(pid), deliverableId: null, orgId: null, folder: '' });
    const a = await upload(p.o, lib(p.project._id), b), z = await upload(q.o, lib(q.project._id), b), aid = String((a.res as any).assetId), zid = (z.res as any).assetId;
    const asset = (await (await col('mediaAssets')).findOne({ _id: oid(aid) }))!; expect([asset.isPublic, asset.clientVisible]).toEqual([false, false]);
    expect(JSON.stringify(await M.duplicatesOf(p.o, asset.checksum!))).not.toContain(String(zid));
    const ed = { id: aid, name: 'Tên mới', folder: 'Logo', tags: ['x'], clientVisible: true, projectId: null };
    expect(await code(M.editAsset(p.o, ed))).toBe('OK'); expect(await code(M.editAsset(p.o, { ...ed, projectId: String(q.project._id) }))).not.toBe('OK'); expect(await code(M.editAsset(q.o, ed))).toBe('NOT_FOUND');
    const now = (await (await col('mediaAssets')).findOne({ _id: oid(aid) }))!; expect([String(now.workspaceId), now.publicId]).toEqual([String(A.ws._id), asset.publicId]);
    await M.destroyOrphan({ provider: 'local', publicId: asset.publicId, kind: 'image', intentId: String(new ObjectId()) } as any).catch(() => {}); expect(await code(async () => { const { local } = await import('@/modules/media/provider'); if (!(await local.inspect(asset.publicId, 'image'))) throw new Error('gone'); })).toBe('OK');
    const logo = await upload(p.o, { ...lib(p.project._id), purpose: 'logo' as any, projectId: null }, b); expect((await (await col('mediaAssets')).findOne({ _id: oid((logo.res as any).assetId) }))!.isPublic).toBe(true);
    const rep = await M.storageReport(p.o); expect(rep.rows.reduce((n, x) => n + x.bytes, 0)).toBe(b.length * 2);
  });
  it('IMG-08 mention only people who can see it; IMG-11 reactions are not approval and cannot be spammed; IMG-05/07 filters and geometry', async () => {
    const A = await mkStudio('Im'), r = await mkReview(A.ctx), m = await addMember(A.ctx, 'member'), th = (o: object) => ({ deliverableId: r.did, versionNumber: 1, anchor: { type: 'rect' as const, x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, body: 'Vùng này', visibility: 'internal' as const, opKey: key(), ...o });
    await V.createThread(r.ctx, th({ mentions: [String(m.user._id), String(r.client.user._id)] }));
    const ns = await (await col('notifications')).find({ type: 'mention' }).toArray(); expect(ns.filter((n) => String(n.userId) === String(r.client.user._id))).toHaveLength(0); expect(ns.filter((n) => String(n.userId) === String(m.user._id))).toHaveLength(0); // outsider to the project
    await projectMember(r.ctx, r.project._id, m.user._id, 'contributor'); await V.createThread(r.ctx, th({ mentions: [String(m.user._id)] })); expect(await (await col('notifications')).countDocuments({ type: 'mention', userId: m.user._id })).toBe(1);
    expect(await code(V.createThread(r.ctx, th({ anchor: { type: 'rect', x: 0.9, y: 0.2, w: 0.3, h: 0.4 } })))).toBe('VALIDATION_ERROR');
    await V.createThread(r.client.ctx, th({ visibility: 'client', body: 'Của khách' })); const cm = (await (await col('comments')).findOne({ workspaceId: A.ws._id, body: 'Của khách' }))!;
    for (let i = 0; i < 4; i++) await V.react(r.client.ctx, { commentId: String(cm._id), emoji: '👍' }); expect((await (await col('comments')).findOne({ _id: cm._id }))!.reactions.length).toBeLessThanOrEqual(1);
    expect((await (await col('deliverables')).findOne({ _id: oid(r.did) }))!.status).not.toBe('approved');
    const room: any = await V.roomData(r.client.ctx, r.did); expect(room.threads.map((t: any) => t.comments[0].body)).toEqual(['Của khách']); expect(JSON.stringify(room)).not.toContain('Vùng này');
    await V.threadToTask(r.ctx, { threadId: room.threads[0].id }); expect(await code(V.threadToTask(r.ctx, { threadId: room.threads[0].id }))).not.toBe('INTERNAL'); expect(await (await col('tasks')).countDocuments({ 'source.threadId': oid(room.threads[0].id) })).toBe(1);
    expect((await (await col('threads')).findOne({ _id: oid(room.threads[0].id) }))!.status).toBe('open');
  });
  it('APR-08 the room shows rounds used from the agreement; COM-01 project threads keep internal apart', async () => {
    const A = await mkStudio('Ap'), r = await mkReview(A.ctx); await (await col('deliverables')).updateOne({ _id: oid(r.did) }, { $set: { revisionCap: 1 } });
    await V.requestReview(r.ctx, { deliverableId: r.did, versionNumber: 1, reviewers: [String(r.client.contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' }); const cy = (await (await col('reviewCycles')).findOne({ deliverableId: oid(r.did), active: true }))!;
    await V.decide(r.client.ctx, { cycleId: String(cy._id), versionNumber: 1, decision: 'request_changes', note: 'Sửa màu nền', accept: false, opKey: key() });
    const room: any = await V.roomData(r.client.ctx, r.did); expect([room.deliverable.revisionsUsed, room.deliverable.revisionCap]).toEqual([1, 1]); expect(room.threads).toBeDefined();
    await V.startDiscussion(r.ctx, { projectId: String(r.project._id), title: 'Kín', body: '<script>alert(1)</script> giá vốn', visibility: 'internal', opKey: key() }); await V.startDiscussion(r.ctx, { projectId: String(r.project._id), title: 'Chung', body: '<b>Lịch họp</b>', visibility: 'client', opKey: key() });
    const { discussion } = await import('@/modules/proofing/discussion'); const seen = JSON.stringify(await discussion(r.client.ctx, r.project._id)); expect(seen).toContain('Chung'); expect(seen).not.toContain('giá vốn');
  });
  it('VID-10 subtitles: schema, size, no markup, inside the clip', async () => {
    expect(() => parseSubtitles('không phải phụ đề', 5000)).toThrow();
    const cues = parseSubtitles('WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n<b>Xin</b> chào\n\n00:00:02,000 --> 00:00:03,000\nHai\n', 5000); expect(cues).toHaveLength(2); expect(cues[0].text).not.toContain('<'); expect(cues.map((c: any) => c.startMs)).toEqual([0, 2000]);
    expect(() => parseSubtitles('WEBVTT\n\n00:00:09.000 --> 00:00:10.000\nquá dài', 5000)).toThrow();
  });
});

describe('communication', () => {
  it('COM-02 lost access hides old notifications; COM-04 preferences; COM-03 no duplicates', async () => {
    const A = await mkStudio('Co'), r = await mkReview(A.ctx), u = r.client.user, n = { type: 'version' as const, title: 'Poster v9 sẵn sàng', href: '/p/x', audience: 'client' as const, projectId: r.project._id, key: key(), email: false };
    await notify(A.ws, [u._id, u._id], n as any); await notify(A.ws, [u._id], n as any); expect(await (await col('notifications')).countDocuments({ userId: u._id, title: n.title })).toBe(1);
    expect(JSON.stringify(await visibleNotifications(await userOf(u._id)))).toContain('Poster v9'); await C.revokeContact(r.ctx, { id: String(r.client.contact._id) }); expect(JSON.stringify(await visibleNotifications(await userOf(u._id)))).not.toContain('Poster v9');
    const x = { ...(await userOf(u._id)), prefs: { app: { version: false, security: false }, email: {}, digest: 'off' } } as any; expect(wants(x, 'version', 'app')).toBe(false); expect(wants(x, 'security' as any, 'app')).toBe(true);
  });
  it('AUT-01 rules are allow-listed, do not loop and do not repeat', async () => {
    const A = await mkStudio('Au'), p = await mkProject(A.ctx), o = p.o;
    const { ruleInput, AUTO_EVENTS } = await import('@/modules/ops/integrations'); for (const bad of [{ event: 'review.approved', action: 'exec_code' }, { event: 'db.drop', action: 'create_task' }]) expect(ruleInput.safeParse({ name: 'x', contains: '', actorKind: '', text: 'abc', ...bad }).success).toBe(false);
    const ev = Object.keys(AUTO_EVENTS)[0];
    await saveRule(o, { name: 'Nhắc', event: ev, contains: '', actorKind: '', action: 'create_task', text: 'Gọi khách' } as any);
    const e = { type: ev, text: 'x', actor: 'client', projectId: String(p.project._id), audience: 'client' }, job = String(new ObjectId());
    await runAutomation(job, A.ws._id, e); await runAutomation(job, A.ws._id, e); await runAutomation(String(new ObjectId()), A.ws._id, { ...e, actor: 'system' });
    expect(await (await col('tasks')).countDocuments({ workspaceId: A.ws._id, title: 'Gọi khách' })).toBe(1);
  });
});

describe('money, time and reports', () => {
  it('QUO-02 template version, INV-06 reminders stop when paid, BIL-07 upgrade starts now with no hidden proration, BIL-06 usage', async () => {
    const A = await mkStudio('Mo', 'solo'), p = await mkProject(A.ctx), c = await addClient(p.o, p.orgId, [p.project._id], ['view'], true), o = p.o;
    const inv = await saveInvoice(o, { id: null, orgId: String(p.orgId), projectId: null, title: 'Nợ', dueAt: day(-3), notes: '' } as any, price('2.000.000')); await issueInvoice(o, { id: inv });
    const reminders = async () => (await col('notifications')).countDocuments({ userId: c.user._id, title: /Nợ|TT-/ , createdAt: { $gte: t0 } }); const t0 = new Date();
    await remindInvoices(); const n1 = await reminders(); expect(n1).toBeGreaterThan(0); await remindInvoices(); expect(await reminders()).toBe(n1); // not twice in a week
    await confirmPayment(o, { paymentId: null, invoiceId: inv, amount: '2000000', receivedAt: day(-1), bankRef: 'FT' + key(), reason: '', method: 'bank_transfer', opKey: key() } as any);
    await (await col('studioInvoices')).updateOne({ _id: oid(inv) }, { $unset: { remindedAt: '' } }); await remindInvoices(); expect(await reminders()).toBe(n1);
    const us = await usage(A.ws._id); expect([us.projects.used, us.clients.used]).toEqual([1, 1]);
    const pc = await admin(['finance']), buy = async (planCode: string, months: number) => { const id = await createOrder(await mctx(A.owner, A.ws), { planCode, months, coupon: '', opKey: key() } as any), ord = (await (await col('saasOrders')).findOne({ _id: oid(id) }))!; await confirmOrder(pc, { orderId: id, amount: String(ord.amountMinor), currency: 'VND', reference: ord.code, bankRef: 'BK' + key(), receivedAt: day(-1), note: '', opKey: key() } as any); return ord; };
    await (await col('saasSubscriptions')).updateOne({ workspaceId: A.ws._id }, { $set: { status: 'free', planCode: 'free', periodEnd: null } });
    const s1 = await buy('solo', 1), sub1 = (await (await col('saasSubscriptions')).findOne({ workspaceId: A.ws._id }))!; expect([s1.kind, sub1.planCode]).toEqual(['new', 'solo']);
    const s2 = await buy('studio', 1), sub2 = (await (await col('saasSubscriptions')).findOne({ workspaceId: A.ws._id }))!; expect([s2.kind, sub2.planCode, s2.amountMinor]).toEqual(['upgrade', 'studio', s2.listMinor]); expect(Math.abs(+sub2.periodStart - Date.now())).toBeLessThan(60_000);
    const s3 = await buy('studio', 1), sub3 = (await (await col('saasSubscriptions')).findOne({ workspaceId: A.ws._id }))!; expect(s3.kind).toBe('renew'); expect(+sub3.periodEnd! - +sub2.periodEnd!).toBeGreaterThan(27 * 864e5);
  });
  it('TIM-06/07/08 estimates, budget and margin use snapshots and are hidden without rights; REP-03/05 exclude what they should', async () => {
    const A = await mkStudio('Rp'), r = await mkReview(A.ctx), o = r.ctx, m = await addMember(o, 'member'); await projectMember(o, r.project._id, m.user._id, 'contributor');
    await T.setRate(o, { userId: String(A.owner._id), bill: '500000', cost: '200000' }); await (await col('rateCards')).updateMany({ workspaceId: A.ws._id }, { $set: { from: D(-10) } });
    const past = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
    await T.saveEntry(o, { id: null, projectId: String(r.project._id), taskId: null, date: past, start: '09:00', end: '11:00', note: 'a', billable: true, reason: '' } as any);
    const e: any = await T.projectEconomics(o, r.project._id), j = JSON.stringify(e); expect(j).toContain('400000'); // 2h × 200 000 cost
    const me: any = await T.projectEconomics(await mctx(m.user, A.ws), r.project._id); expect([me.cost, me.accrual, me.marginAccrual]).toEqual([null, null, null]);
    await T.setRate(o, { userId: String(A.owner._id), bill: '1', cost: '1' }); expect(JSON.stringify(await T.projectEconomics(o, r.project._id))).toContain('400000');
    const ask = async () => { await V.requestReview(o, { deliverableId: r.did, versionNumber: 1, reviewers: [String(r.client.contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' }); return (await (await col('reviewCycles')).findOne({ deliverableId: oid(r.did), active: true }))!; };
    await V.cancelCycle(o, { cycleId: String((await ask())._id), reason: 'gửi nhầm' }); const cy = await ask(); await V.decide(r.client.ctx, { cycleId: String(cy._id), versionNumber: 1, decision: 'approve', note: '', accept: true, opKey: key() });
    const rep: any = await R.approvalReport(o, D(-7), D(1)); expect(rep.sample).toBe(1); expect(JSON.stringify(rep)).toMatch(/"cancell?ed":1/);
    const rev = JSON.stringify(await R.revenueReport(o)); expect(rev).not.toMatch(/saas/i); expect(await code(async () => R.revenueReport(await mctx(m.user, A.ws)))).toBe('FORBIDDEN');
    const del: any = await R.deliveryReport(o, D(-30), D(1)); expect(JSON.stringify(del)).toMatch(/noDeadline|missing|unknown/i);
  });
  it('REP-01/02 dashboards count real work inside the viewer’s scope; REP-10 scheduled report stops when rights are lost', async () => {
    const A = await mkStudio('Ds'), r = await mkReview(A.ctx), other = await mkProject(await mctx(A.owner, A.ws), 'Khác'), m = await addMember(await mctx(A.owner, A.ws), 'member'); await projectMember(await mctx(A.owner, A.ws), r.project._id, m.user._id, 'contributor');
    const o = await mctx(A.owner, A.ws); await P.saveTask(o, task(other.project._id, { title: 'Ngoài phạm vi', assigneeId: String(A.owner._id), dueAt: day(-1) })); await P.saveTask(o, task(r.project._id, { title: 'Của tôi', assigneeId: String(m.user._id), dueAt: day(1) }));
    const mx = await mctx(m.user, A.ws); expect(JSON.stringify(await P.myTasks(mx))).toContain('Của tôi'); const d = JSON.stringify(await R.studioDashboard(mx)); expect(d).not.toContain('Ngoài phạm vi'); expect(JSON.stringify(await R.studioDashboard(o))).toContain('Ngoài phạm vi');
    await R.scheduleReport(o, { report: 'approvals', every: 'week' }); await (await col('scheduledReports')).updateMany({ workspaceId: A.ws._id }, { $set: { nextAt: D(-1) } }); await setPlan(A.ws, 'solo'); await HANDLERS.sweep({ payload: {} } as any);
    expect((await (await col('scheduledReports')).findOne({ workspaceId: A.ws._id }))).toMatchObject({ active: false, lastStatus: 'PERMISSION_LOST' });
  });
});

describe('platform', () => {
  it('ADM-02/04 suspension needs a reason, is audited, blocks members; ADM-06 support sees nothing without a live grant', async () => {
    const A = await mkStudio('Pl'), p = await mkProject(A.ctx, 'Dự án kín'), pc = await admin(), sup = await admin(['support']), id = String(A.ws._id);
    expect(await code(Adm.setWorkspace(sup, { id, op: 'suspend', reason: 'thử quyền' }))).toBe('NOT_FOUND'); expect(Adm.suspendInput.safeParse({ id, op: 'suspend', reason: '' }).success).toBe(false);
    expect(await code(Adm.supportView(sup, id))).not.toBe('OK');
    await Adm.grantSupport(A.ctx, { hours: 1, scope: 'metadata', reason: 'nhờ xem lỗi tải' }); const v = JSON.stringify(await Adm.supportView(sup, id)); expect(v).not.toContain('Dự án kín');
    const g = (await (await col('supportGrants')).findOne({ workspaceId: A.ws._id }))!; expect(g.used).toBe(1); await Adm.revokeSupport(A.ctx, { id: String(g._id) }); expect(await code(Adm.supportView(sup, id))).not.toBe('OK');
    await Adm.setWorkspace(pc, { id, op: 'suspend', reason: 'vi phạm điều khoản' }); expect((await wsOf(A.ws._id)).status).toBe('suspended'); expect(await (await col('auditEvents')).countDocuments({ scope: 'platform', target: id })).toBeGreaterThan(0);
    await Adm.setWorkspace(pc, { id, op: 'restore', reason: 'đã khắc phục' }); expect((await wsOf(A.ws._id)).status).toBe('active');
    expect(JSON.stringify(await Adm.listWorkspaces(pc, {}))).not.toContain('Dự án kín'); void p;
  });
  it('ADM-05 tickets are private; ADM-07 flags roll back; ADM-08 abuse can block uploads; ADM-11 suppression; ADM-12 maintenance', async () => {
    const A = await mkStudio('Tk'), B = await mkStudio('Tk2'), pc = await admin(), sup = await admin(['support']);
    await Adm.openTicket(A.owner, { subject: 'Không tải được', body: 'Tệp lỗi khi tải lên', workspaceSlug: A.ws.slug }); const t = (await (await col('supportTickets')).findOne({ userId: A.owner._id } as any)) ?? (await (await col('supportTickets')).findOne({ subject: 'Không tải được' }))!;
    expect(await code(Adm.replyTicket(B.owner, { id: String(t!._id), body: 'xem trộm', close: false }, false))).toBe('NOT_FOUND'); expect(await code(Adm.replyTicket(sup.user, { id: String(t!._id), body: 'Đã nhận', close: false }, true))).toBe('OK');
    const f = { id: 'new_room', enabled: true, description: 'thử' }; await Adm.setFlag(pc, f); const on = await Adm.flag('new_room', A.ws._id); await Adm.setFlag(pc, { ...f, enabled: false }); expect([on, await Adm.flag('new_room', A.ws._id)]).toEqual([true, false]);
    await Adm.reportAbuse({ target: 'https://x.test/a', reason: 'Nội dung giả mạo thương hiệu', email: '' }, '1.1.1.1'); const ab = (await (await col('abuseReports')).findOne({ target: 'https://x.test/a' }))!; await Adm.resolveAbuse(sup, { id: String(ab._id), status: 'reviewing', resolution: 'đang xem' });
    await Adm.setWorkspace(pc, { id: String(A.ws._id), op: 'block_uploads', reason: 'chờ xử lý báo cáo' }); const p = await mkProject(await mctx(A.owner, A.ws)), b = await png(); const r = await code(M.createIntent(p.o, { purpose: 'library', name: 'a.png', bytes: b.length, mime: 'image/png', projectId: String(p.project._id), deliverableId: null, orgId: null, folder: '' })); expect(r).not.toBe('OK');
    await Adm.suppress(pc, { email: 'bounce@test.local', op: 'add', reason: 'bounce' }); const { deliver } = await import('@/modules/notifications/email'); expect(['suppressed', 'skipped']).toContain(await deliver({ to: 'bounce@test.local', template: 'notify', data: { title: 'x', body: '', url: 'http://x', portal: '' }, dedupeKey: key() }));
    await Adm.setMaintenance(pc, { on: true, message: 'Bảo trì' }); expect(JSON.stringify(await Adm.maintenance())).toContain('Bảo trì'); await Adm.setMaintenance(pc, { on: false, message: '' });
    await Adm.announce(pc, { kind: 'ops', title: 'Cập nhật', body: '', hours: 1 }); expect(JSON.stringify(await Adm.liveAnnouncements())).toContain('Cập nhật');
  });
  it('WEB-05 contact form: consent, honeypot, rate limit; WEB-12 referral rewards once, only after real money, never yourself', async () => {
    const i = { name: 'Hoa', email: 'lead@test.local', company: '', message: 'Cần tư vấn gói studio', consent: true, website: '', started: Date.now() - 60_000, utm: 'utm_source=fb&evil=1' };
    await Adm.submitContact(i as any, '9.9.9.1'); const l = (await (await col('marketingLeads')).findOne({ email: 'lead@test.local' }))!; expect(l.consentVersion).toBeTruthy(); expect(JSON.stringify(l.utm ?? {})).not.toContain('evil');
    await Adm.submitContact({ ...i, email: 'bot@test.local', website: 'http://spam' } as any, '9.9.9.2').catch(() => {}); expect(await (await col('marketingLeads')).countDocuments({ email: 'bot@test.local', status: { $ne: 'spam' } })).toBe(0);
    expect(Adm.contactInput.safeParse({ ...i, consent: 'false' }).success).toBe(false);
    let limited = 0; for (let k = 0; k < 12; k++) if ((await code(Adm.submitContact({ ...i, email: 'l' + k + '@test.local' } as any, '9.9.9.3'))) === 'RATE_LIMITED') limited++; expect(limited).toBeGreaterThan(0);
    const ref = await mkUser('Ref'), code1 = (await userOf(ref._id)).referralCode!, buyer = await Auth.createUser({ email: 'buyer' + key() + '@test.local', name: 'Buyer', verified: true, ref: code1 }), ws = await W.createWorkspace(buyer, { name: 'Buyer', slug: 'buyer-' + Math.random().toString(36).slice(2, 8), industry: 'design', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND' } as any);
    const status = async () => (await (await col('referrals')).findOne({ referrerId: ref._id }))?.status; expect(await status()).not.toBe('rewarded');
    const pc = await admin(['finance']), w = await wsOf((ws as any)._id ?? ws), id = await createOrder(await mctx(await userOf(buyer._id), w), { planCode: 'solo', months: 1, coupon: '', opKey: key() } as any), ord = (await (await col('saasOrders')).findOne({ _id: oid(id) }))!, pay = { orderId: id, amount: String(ord.amountMinor), currency: 'VND', reference: ord.code, bankRef: 'BK' + key(), receivedAt: day(-1), note: '', opKey: key() } as any;
    await confirmOrder(pc, pay); await confirmOrder(pc, pay); expect(await status()).toBe('rewarded'); expect(await (await col('coupons')).countDocuments({ _id: { $in: (await (await col('referrals')).find({ referrerId: ref._id }).toArray()).map((x) => x.couponId!).filter(Boolean) } })).toBe(1);
    expect((await Auth.createUser({ email: 'self' + key() + '@test.local', name: 'S', verified: true, ref: 'KHONGCO' })).referredBy ?? null).toBeNull();
  });
  it('BIL-01 the catalogue is versioned and complete; a retired price never changes an existing order', async () => {
    for (const p of PLAN_FIXTURES) { expect(p.version).toBeGreaterThan(0); for (const k of ['seats', 'projects', 'storageBytes', 'activeRequests', 'clients'] as const) expect(Number.isInteger(p.limits[k])).toBe(true); for (const x of p.prices) expect(Number.isInteger(x.amountMinor)).toBe(true); }
    const A = await mkStudio('Ca'); await (await col('saasSubscriptions')).updateOne({ workspaceId: A.ws._id }, { $set: { status: 'free', planCode: 'free' } }); const id = await createOrder(await mctx(A.owner, A.ws), { planCode: 'solo', months: 1, coupon: '', opKey: key() } as any), before = (await (await col('saasOrders')).findOne({ _id: oid(id) }))!;
    await (await col('planCatalogVersions')).updateMany({ code: 'solo' }, { $set: { 'prices.0.amountMinor': 1 } }); const after = (await (await col('saasOrders')).findOne({ _id: oid(id) }))!; expect(after.amountMinor).toBe(before.amountMinor); expect(after.plan).toEqual(before.plan);
  });
});
void newVersion;
