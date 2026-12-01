import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, code, col, key, mctx, mkProject, mkReview, mkStudio, oid, projectMember, setPlan, wsOf } from './helpers';
import * as SH from '@/modules/growth/showcase';
import { insights, nudge } from '@/modules/growth/insights';
import { createSample, SAMPLE } from '@/modules/growth/sample';
import { decisionCode, verifyDecision } from '@/modules/growth/verify';
import * as V from '@/modules/proofing/review';
import { rescheduleTask, saveTask, setProjectStatus, setDependencies } from '@/modules/projects/service';
import { issueInvoice, saveInvoice } from '@/modules/invoices/service';
import { toPricing } from '@/modules/quotes/service';
import { usage } from '@/modules/billing/entitlements';

beforeAll(boot);
const D = (n: number) => new Date(Date.now() + n * 864e5), day = (n: number) => D(n).toISOString().slice(0, 10);
const ask = async (r: any) => { await V.requestReview(r.ctx, { deliverableId: r.did, versionNumber: 1, reviewers: [String(r.client.contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' }); return (await (await col('reviewCycles')).findOne({ deliverableId: oid(r.did), active: true }))!; };
const approve = async (r: any) => { const c = await ask(r); await V.decide(r.client.ctx, { cycleId: String(c._id), versionNumber: 1, decision: 'approve', note: '', accept: true, opKey: key() }); return (await (await col('reviewDecisions')).findOne({ cycleId: c._id }))!; };
const page = (o: object = {}) => ({ enabled: true, headline: 'Thương hiệu từ đất', about: '', services: ['Nhận diện'], items: [] as string[], testimonials: [] as string[], ...o });

describe('public verification', () => {
  it('a printed code stops matching the moment the stored record changes, and reveals nothing private', async () => {
    const A = await mkStudio('Vf'), r = await mkReview(A.ctx), d = await approve(r), ref = String(d._id) + '-' + decisionCode(d);
    const v = (await verifyDecision(ref))!; expect([v.decision, v.version]).toEqual(['approve', 1]);
    const out = JSON.stringify(v); for (const x of ['Poster', r.client.user.email, r.client.user.name, 'Dự án']) expect(out).not.toContain(x);
    for (const bad of [String(d._id) + '-AAAAAAAAAAAAAAAA', String(d._id), 'x-y', '0'.repeat(24) + '-' + decisionCode(d)]) expect(await verifyDecision(bad)).toBeNull();
    await (await col('reviewDecisions')).updateOne({ _id: d._id }, { $set: { 'snapshot.versionNumber': 2 } }); expect(await verifyDecision(ref)).toBeNull();
  });
});
describe('public showcase', () => {
  it('a piece is public only while the page, the pick, the approval and the client’s consent all hold', async () => {
    const A = await mkStudio('Sh'), r = await mkReview(A.ctx), o = await mctx(A.owner, A.ws), slug = A.ws.slug;
    expect(await code(SH.setShowcaseConsent(r.client.ctx, { deliverableId: r.did, allow: true, showName: true }))).toBe('CONFLICT'); // not approved yet
    await approve(r); await SH.saveShowcase(o, page({ items: [r.did] }));
    const show = async () => (await SH.publicShowcase(slug))?.pieces ?? null, img = () => code(SH.publicPiece(slug, r.did));
    expect([await show(), await img()]).toEqual([[], 'NOT_FOUND']); // the studio alone cannot publish a client's work
    const viewer = await addClient(o, r.orgId, [r.project._id], ['view', 'comment']); expect(await code(SH.setShowcaseConsent(viewer.ctx, { deliverableId: r.did, allow: true, showName: false }))).toBe('FORBIDDEN');
    await SH.setShowcaseConsent(r.client.ctx, { deliverableId: r.did, allow: true, showName: false }); let p = (await show())!; expect(p).toHaveLength(1); expect(p[0].client).toBe(''); expect(JSON.stringify(p)).not.toContain('assetId'); expect(await img()).toBe('OK');
    await SH.setShowcaseConsent(r.client.ctx, { deliverableId: r.did, allow: true, showName: true }); p = (await show())!; expect(p[0].client).not.toBe('');
    await SH.setShowcaseConsent(r.client.ctx, { deliverableId: r.did, allow: false, showName: false }); expect([await show(), await img()]).toEqual([[], 'NOT_FOUND']);
    await SH.setShowcaseConsent(r.client.ctx, { deliverableId: r.did, allow: true, showName: false });
    await V.reopen(o, { deliverableId: r.did, reason: 'sửa tiếp' }); expect(await show()).toEqual([]); await (await col('deliverables')).updateOne({ _id: oid(r.did) }, { $set: { status: 'approved', approvedVersionId: (await (await col('assetVersions')).findOne({ deliverableId: oid(r.did) }))!._id } }); expect(await img()).toBe('OK');
    await setPlan(A.ws, 'free'); expect(await SH.publicShowcase(slug)).toBeNull(); expect(await img()).toBe('NOT_FOUND'); await setPlan(A.ws, 'agency');
    await (await col('workspaces')).updateOne({ _id: A.ws._id }, { $set: { status: 'suspended' } }); expect(await SH.publicShowcase(slug)).toBeNull(); await (await col('workspaces')).updateOne({ _id: A.ws._id }, { $set: { status: 'active' } });
    await SH.saveShowcase(await mctx(A.owner, A.ws), page({ enabled: false, items: [r.did] })); expect(await SH.publicShowcase(slug)).toBeNull();
    const B = await mkStudio('Sh2'); await SH.saveShowcase(B.ctx, page({ items: [r.did] })); expect((await SH.publicShowcase(B.ws.slug))!.pieces).toEqual([]); expect(await code(SH.publicPiece(B.ws.slug, r.did))).toBe('NOT_FOUND');
    const m = await addMember(await mctx(A.owner, A.ws), 'member'); expect(await code(SH.saveShowcase(m.ctx, page()))).toBe('FORBIDDEN');
  });
  it('testimonials need consent; an enquiry becomes one lead with consent, bots and floods do not', async () => {
    const A = await mkStudio('En'), r = await mkReview(A.ctx), o = await mctx(A.owner, A.ws), S = await col('surveys'), base = { workspaceId: A.ws._id, projectId: r.project._id, userId: r.client.user._id, score: 5, comment: '', published: false, name: 'Chị Phương', createdAt: new Date(), updatedAt: new Date() };
    const no = await S.insertOne({ ...base, contactId: oid('1'.repeat(24)), testimonialConsent: false, testimonialText: 'kín' } as any), yes = await S.insertOne({ ...base, contactId: oid('2'.repeat(24)), testimonialConsent: true, testimonialText: 'Rất hài lòng' } as any);
    await SH.saveShowcase(o, page({ testimonials: [String(no.insertedId), String(yes.insertedId)] })); expect((await SH.publicShowcase(A.ws.slug))!.quotes.map((q) => q.text)).toEqual(['Rất hài lòng']);
    const e = (x: object = {}) => ({ slug: A.ws.slug, name: 'Hoa', email: 'hoa@test.local', company: '', brief: 'Cần bộ nhận diện mới', consent: true, website: '', started: Date.now() - 60_000, ...x }), n = async () => (await col('leads')).countDocuments({ workspaceId: A.ws._id, source: 'Trang giới thiệu' });
    await SH.enquire(e(), '5.5.5.1'); expect(await n()).toBe(1); expect((await (await col('leads')).findOne({ workspaceId: A.ws._id }))!.consentAt).toBeTruthy();
    await SH.enquire(e({ website: 'spam' }), '5.5.5.2'); await SH.enquire(e({ started: Date.now() }), '5.5.5.2'); expect(await n()).toBe(1);
    expect(SH.enquiryInput.safeParse({ ...e(), consent: 'false' }).success).toBe(false); expect(await code(SH.enquire(e({ slug: 'khong-co' }), '5.5.5.3'))).toBe('NOT_FOUND');
    const rs = []; for (let k = 0; k < 7; k++) rs.push(await code(SH.enquire(e(), '5.5.5.9'))); expect(rs).toContain('RATE_LIMITED');
  });
});
describe('smart suggestions', () => {
  it('come from the viewer’s own scope with a stated reason; money only for people who may see it', async () => {
    const A = await mkStudio('In'), r = await mkReview(A.ctx), o = await mctx(A.owner, A.ws); await setProjectStatus(o, { id: String(r.project._id), status: 'active' });
    const C = await col('reviewCycles'), c = await ask(r), old = async (d: number) => C.insertOne({ ...c, _id: oid(Math.random().toString(16).slice(2, 10).padEnd(24, '7')), active: false, status: 'approved', createdAt: D(-20), decidedAt: D(-20 + d) } as any); await old(1); await old(1.2);
    await C.updateOne({ _id: c._id }, { $set: { createdAt: D(-4) } });
    const inv = await saveInvoice(o, { id: null, orgId: String(r.orgId), projectId: null, title: 'Đợt 1', dueAt: day(-3), notes: '' } as any, toPricing({ lines: [{ description: 'x', qty: '1', unit: '1.000.000' }], discountType: 'none', discountValue: '', taxPercent: '0', currency: 'VND' })); await issueInvoice(o, { id: inv });
    const mine = await insights(o), slow = mine.find((x) => x.key.startsWith('slow:'))!; expect(slow.why).toMatch(/4 ngày.*2 vòng trước.*1,1 ngày/); expect(slow.nudge).toBe(String(c._id)); expect(mine.some((x) => x.key.startsWith('inv:'))).toBe(true);
    const m = await addMember(o, 'member'); expect(await insights(m.ctx)).toEqual([]); await projectMember(o, r.project._id, m.user._id, 'contributor'); const theirs = await insights(await mctx(m.user, A.ws)); expect(theirs.some((x) => x.key.startsWith('slow:'))).toBe(true); expect(theirs.some((x) => x.key.startsWith('inv:'))).toBe(false);
    const N = async () => (await col('notifications')).countDocuments({ userId: r.client.user._id, type: 'reminder' }); await nudge(o, { cycleId: String(c._id) }); expect(await N()).toBe(1); expect(await code(nudge(o, { cycleId: String(c._id) }))).toBe('CONFLICT'); expect(await N()).toBe(1);
    const B = await mkStudio('In2'); expect(await code(nudge(B.ctx, { cycleId: String(c._id) }))).toBe('NOT_FOUND');
    await (await col('deliverables')).updateOne({ _id: oid(r.did) }, { $set: { status: 'changes_requested', revisionsUsed: 3, revisionCap: 2 } }); expect((await insights(o)).find((x) => x.key.startsWith('cap:'))!.why).toContain('3/2');
  });
});
describe('sample project and timeline', () => {
  it('one click, real rows, no storage, no e-mail, not twice', async () => {
    const A = await mkStudio('Sa'), id = await createSample(A.ctx), o = await mctx(A.owner, A.ws), mails = await (await col('emailDeliveries')).countDocuments({ workspaceId: A.ws._id });
    expect(await (await col('deliverables')).countDocuments({ projectId: oid(id) })).toBe(2); expect((await usage(A.ws._id)).storage.used).toBe(0); expect(mails).toBe(0); expect(await code(createSample(o))).toBe('CONFLICT');
    expect((await (await col('threads')).find({ projectId: oid(id) }).toArray()).map((t) => t.author.name)).toContain('Khách mẫu'); expect((await wsOf(A.ws._id)).status).toBe('active'); expect(SAMPLE).toContain('mẫu');
    const m = await addMember(o, 'member'); expect(await code(createSample(m.ctx))).toBe('FORBIDDEN');
  });
  it('PRJ-14 moving a bar checks the revision and only reports dependencies', async () => {
    const A = await mkStudio('Tl'), p = await mkProject(A.ctx), mk = async (title: string, n: number) => saveTask(p.o, { id: null, projectId: String(p.project._id), title, description: '', assigneeId: null, priority: 'normal', startAt: null, dueAt: day(n), labels: [], milestoneId: null, checklist: [], attachments: [] } as any);
    const a = await mk('Thiết kế', 3), b = await mk('In', 5); await setDependencies(p.o, { id: b, blockedBy: [a] }); const T = await col('tasks'), t = (await T.findOne({ _id: oid(a) }))!, u = (await T.findOne({ _id: oid(b) }))!;
    const rs = await Promise.all([code(rescheduleTask(p.o, { id: a, revision: t.revision, days: 4 })), code(rescheduleTask(p.o, { id: a, revision: t.revision, days: 1 }))]); expect(rs.sort()).toEqual(['CONFLICT', 'OK']);
    const now = (await T.findOne({ _id: oid(a) }))!; expect(+(await T.findOne({ _id: oid(b) }))!.dueAt!).toBe(+u.dueAt!); // the dependent task is not moved
    const hit = await rescheduleTask(p.o, { id: a, revision: now.revision, days: 10 }); expect(hit).toEqual(['In']);
    const B = await mkStudio('Tl2'); expect(await code(rescheduleTask(B.ctx, { id: a, revision: 99, days: 1 }))).toBe('NOT_FOUND');
  });
});
