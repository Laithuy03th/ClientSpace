import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, boot, code, col, key, mctx, mkReview, mkStudio, oid, projectMember, setPlan } from './helpers';
import * as S from '@/modules/decisions/scope';
import * as O from '@/modules/decisions/offers';
import * as E from '@/modules/decisions/evidence';
import * as X from '@/modules/decisions/scenario';
import * as M from '@/modules/decisions/metrics';
import * as C from '@/modules/decisions/consensus';
import * as L from '@/modules/decisions/release';
import * as K from '@/modules/decisions/campaign';
import * as N from '@/modules/decisions/inbox';
import * as J from '@/modules/decisions/journal';
import { parse } from '@/lib/validate';
import { buildGuestCtx } from '@/lib/context';
import { createThread } from '@/modules/proofing/review';
import { createGuestLink, enterGuest } from '@/modules/proofing/guests';
import { authorizeAsset, loadAsset } from '@/modules/media/service';
import { saveTask } from '@/modules/projects/service';
import { deadline } from '@/lib/validate';
beforeAll(boot);

const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), pt = (x: number, y: number) => ({ type: 'point' as const, x, y });
async function world(name: string) { const st = await mkStudio(name), r = await mkReview(st.ctx), own = await mctx(st.owner, st.ws), m = await addMember(own, 'member'); await projectMember(own, r.project._id, m.user._id, 'contributor'); await (await col('memberships')).updateMany({ workspaceId: st.ws._id }, { $set: { weeklyHours: 10 } }); return { ...st, ...r, own: await mctx(st.owner, st.ws), m, pid: String(r.project._id) }; }
const task = (w: any, o: object = {}) => saveTask(w.own, { id: null, projectId: w.pid, title: 'Việc', description: '', assigneeId: null, priority: 'normal', startAt: null, dueAt: null, labels: [], milestoneId: null, checklist: [], attachments: [], ...o } as any);
const item = (name: string, o: object = {}) => ({ key: '', name, format: 'Ngang', quantity: 1, durationSec: null, languages: 'vi', license: '', ...o });
async function accepted(w: any) {
  const bid = await S.saveBaseline(w.own, parse(S.baselineInput, { projectId: w.pid, items: [item('Poster')], requirementIds: [], revisionCap: 2, deadline: '' })); await S.sendBaseline(w.own, { id: bid }); const b = (await (await col('scopeBaselines')).findOne({ _id: oid(bid) }))!; await S.decideBaseline(w.client.ctx, { id: bid, rev: b.rev, accept: true, confirm: true, note: '', opKey: key() });
  const base = (await S.activeBaseline(w.ws._id, w.project._id))!.items.map((x: any) => ({ ...x, languages: x.languages.join(', ') })), id = await O.saveOffer(w.own, parse(O.offerInput, { projectId: w.pid, title: 'Thêm bản ngang', ask: 'Cho thêm bản ngang nhé', assumptions: '', expiresAt: day(5), options: [{ name: 'Làm thêm', intent: 'expand', outputs: 'Bản ngang', items: [...base, item('Bản ngang')], fee: '2.000.000', dueAt: day(20), extraRevisions: 0, conditions: '', tradeoff: 'Lùi hạn', work: 'Dàn bản ngang', effortLow: '2', effortHigh: '4', capacityPolicy: 'studio_confirms', capacityNote: 'Đã xem lịch' }] }));
  await O.classify(w.own, { id, value: 'out_of_scope', reason: 'Không có trong r1' }); await O.sendOffer(w.own, { id }); const o = (await (await col('changeOffers')).findOne({ _id: oid(id) }))!; await (await col('clientContacts')).updateOne({ _id: w.client.contact._id }, { $set: { billing: true } }); await O.acceptOption(w.client.ctx, { id, rev: o.rev, optionKey: 'A', confirm: true, note: '', opKey: key() });
  return id;
}

describe('SIM-08 dry run', () => {
  it('previews without writing, counts what is already promised that week, names the bottleneck and the order problem', async () => {
    const w = await world('Dr'), u = String(w.m.user._id), a = await task(w, { title: 'Vẽ' }), b = await task(w, { title: 'In' }), held = await task(w, { title: 'Đã nhận' }), none = await task(w, { title: 'Chưa ước tính' }), T = await col('tasks');
    await T.updateMany({ _id: { $in: [oid(a), oid(b)] } }, { $set: { estimateMinutes: 240 } }); await T.updateOne({ _id: oid(b) }, { $set: { blockedBy: [oid(a)] } }); await T.updateOne({ _id: oid(held) }, { $set: { estimateMinutes: 180, assigneeId: w.m.user._id, dueAt: deadline('2027-03-03', w.ws.timezone) } });
    const i = { projectId: w.pid, rows: [{ taskId: a, userId: u, due: '2027-03-05' }, { taskId: b, userId: u, due: '2027-03-04' }, { taskId: none, userId: u, due: '2027-03-04' }] }, before = JSON.stringify(await T.find({ workspaceId: w.ws._id }).toArray());
    const r = await X.dryRun(w.own, i as any); expect(r.rows).toMatchObject([{ week: '2027-03-01', minutes: 480, booked: 180, capacity: 600, over: true }]); expect([r.bottlenecks.length, r.clash, r.missing]).toEqual([1, ['In xong trước việc nó phụ thuộc.'], ['Chưa ước tính: chưa ước tính.']]);
    expect(JSON.stringify(await T.find({ workspaceId: w.ws._id }).toArray())).toBe(before); expect(await (await col('notifications')).countDocuments({ userId: w.m.user._id, title: /được giao/ })).toBe(0);
  });
  it('applies only chosen rows, only to this studio’s people, with one notice; a contributor cannot', async () => {
    const w = await world('Da'), z = await world('Db'), a = await task(w, { title: 'Vẽ' }), b = await task(w, { title: 'Để yên' }), row = (userId: string) => ({ projectId: w.pid, rows: [{ taskId: a, userId, due: '2027-03-05' }] }) as any;
    expect(await code(X.applyDry(w.own, row(String(z.m.user._id))))).toBe('VALIDATION_ERROR'); expect((await (await col('tasks')).findOne({ _id: oid(a) }))!.assigneeId).toBeNull(); expect(await code(X.applyDry(w.m.ctx, row(String(w.m.user._id))))).not.toBe('OK');
    expect(await X.applyDry(w.own, row(String(w.m.user._id)))).toBe(1); expect(String((await (await col('tasks')).findOne({ _id: oid(a) }))!.assigneeId)).toBe(String(w.m.user._id)); expect((await (await col('tasks')).findOne({ _id: oid(b) }))!.assigneeId).toBeNull(); expect(await (await col('notifications')).countDocuments({ userId: w.m.user._id, title: /được giao 1 việc/ })).toBe(1);
    expect(await code(X.applyDry(z.own, row(String(z.m.user._id))))).toBe('NOT_FOUND');
  });
});
describe('V212 video sampling', () => {
  it('a sampled check must say what was seen; the coverage stays with the result and the rest is not claimed', async () => {
    const w = await world('Vs'); await S.saveRequirement(w.own, parse(S.requirementInput, { projectId: w.pid, text: 'Phụ đề đủ 8 giây', criteria: 'Phụ đề hiện trong 8 giây', topic: 'chữ' }));
    const bid = await S.saveBaseline(w.own, parse(S.baselineInput, { projectId: w.pid, items: [item('Phim')], requirementIds: (await S.requirements(w.own, w.project._id)).map((r) => String(r._id)), revisionCap: 2, deadline: '' })); await S.sendBaseline(w.own, { id: bid }); const b = (await (await col('scopeBaselines')).findOne({ _id: oid(bid) }))!; await S.decideBaseline(w.client.ctx, { id: bid, rev: b.rev, accept: true, confirm: true, note: '', opKey: key() });
    const x = (await E.matrix(w.own, w.did, 1)).rows[0], cf = (o: object) => E.confirm(w.client.ctx, parse(E.confirmInput, { id: String(x._id), rev: x.rev, result: 'pass', method: 'sampled_frames', ...o }));
    expect(await code(cf({}))).toBe('VALIDATION_ERROR'); await cf({ coverage: '0s, 4s, 8s' }); const r = (await E.matrix(w.client.ctx, w.did, 1)).rows[0]; expect([r.result, r.method, r.coverage]).toEqual(['pass', 'sampled_frames', '0s, 4s, 8s']);
  });
});
describe('UXP-02, UXP-03 packet scope', () => {
  it('a guest link opens its one deliverable and nothing of the decision layer; a packet never carries an original', async () => {
    const w = await world('Gs'), t = (await createThread(w.client.ctx, { deliverableId: w.did, versionNumber: 1, anchor: pt(0.2, 0.2), body: 'Cỡ chữ', visibility: 'client', opKey: key() })).threadId, id = await C.createIssue(w.own, { deliverableId: w.did, threadIds: [t], title: 'Cỡ chữ', topic: 'chữ' }); await C.sendPacket(w.own, { id, question: 'Chọn cỡ nào?', options: [{ label: 'To', consequence: '' }, { label: 'Nhỏ', consequence: '' }], recommendation: '', dueAt: null });
    const tok = (await createGuestLink(w.ctx, { deliverableId: w.did, label: 'Mời', email: '', comment: true, days: 5 })).split('/').pop()!, g = (await buildGuestCtx((await enterGuest({ token: tok, name: 'Khách mời', code: '' }, '1.1.1.1')).token))!, rev = (await (await col('feedbackIssues')).findOne({ _id: oid(id) }))!.rev;
    expect(await code(C.decideIssue(g as any, { id, rev, key: 'A', rationale: 'khách mời chốt hộ', confirm: true, opKey: key() }))).not.toBe('OK'); expect(await code(C.ballot(g as any, { id, key: 'A', note: '' }))).not.toBe('OK');
    const bun = await L.saveBundle(w.own, parse(L.bundleInput, { projectId: w.pid, title: 'Gói', deliverableIds: [w.did], required: [] })); expect(await code(L.loadBundle(g, bun))).toBe('NOT_FOUND'); expect(await code(L.grantLine(g as any, { bundleId: bun, lineKey: 'l1' }))).toBe('NOT_FOUND');
    const p = await C.packetView(w.client.ctx, id), a = await loadAsset(p.assetId!); expect(await code(authorizeAsset(w.client.ctx, a, 'preview', false))).toBe('OK'); expect(await code(authorizeAsset(w.client.ctx, a, 'original', false))).not.toBe('OK'); expect(JSON.stringify(p)).not.toContain('publicId'); // the packet points at an asset; every byte is authorised on its own
    await (await col('guestLinks')).updateMany({ workspaceId: w.ws._id }, { $set: { expiresAt: new Date(Date.now() - 1) } }); expect(await buildGuestCtx((await (await col('guestSessions')).findOne({ workspaceId: w.ws._id }))!._id)).toBeNull();
  });
});
describe('EXP figures keep their own columns', () => {
  it('estimate, approved time, agreed fee, issued and received money are separate; an unpaid agreement is not income', async () => {
    const w = await world('Xr'), id = await accepted(w), from = new Date(0), to = new Date(Date.now() + 1e9); let r = await M.decisionReport(w.own, from, to);
    expect(r.rows[0]).toMatchObject({ id, agreedMinor: 2_000_000, invoicedMinor: 0, receivedMinor: 0, loggedMinutes: null }); expect([r.rows[0].estLow, r.rows[0].estHigh]).toEqual([120, 240]); expect(r.lead.find((x) => x.kind === 'offer')).toMatchObject({ sample: 1 });
    const t = (await (await col('tasks')).findOne({ workspaceId: w.ws._id, opKey: 'offer:' + id + ':0' }))!, e = { _id: oid('c'.repeat(24)), workspaceId: w.ws._id, userId: w.owner._id, projectId: w.project._id, taskId: t._id, minutes: 90, status: 'draft', deletedAt: null, createdAt: new Date(), updatedAt: new Date() } as any; await (await col('timeEntries')).insertOne(e); expect((await M.decisionReport(w.own, from, to)).rows[0].loggedMinutes).toBeNull(); // not approved, not counted
    await (await col('timeEntries')).updateOne({ _id: e._id }, { $set: { status: 'approved' } }); r = await M.decisionReport(w.own, from, to); expect(r.rows[0].loggedMinutes).toBe(90); expect((await X.accuracy(w.own)).every((g) => g.low === null)).toBe(true); // too few to learn from
    const z = await world('Xz'); expect((await M.decisionReport(z.own, from, to)).rows).toEqual([]);
  });
  it('avoided effort exists only when the studio confirms a baseline; cohorts are written first, own data, and can be erased; cost names only what was counted', async () => {
    const w = await world('Xv'), id = await accepted(w), O1 = async () => (await (await col('changeOffers')).findOne({ _id: oid(id) }))!; expect((await O1() as any).value ?? null).toBeNull(); await M.confirmValue(w.own, parse(M.valueInput, { offerId: id, confirmed: true, baselineHours: '', note: '' })); expect((await O1() as any).value.baselineMinutes).toBeNull(); await M.confirmValue(w.own, parse(M.valueInput, { offerId: id, confirmed: true, baselineHours: '6', note: 'Sổ ghi tháng 10' })); expect((await O1() as any).value.baselineMinutes).toBe(360); const z = await world('Xw'); expect(await code(M.confirmValue(z.own, parse(M.valueInput, { offerId: id, confirmed: true })))).toBe('NOT_FOUND');
    await M.setCohort(w.own, parse(M.cohortInput, { name: 'Thử phương án', question: 'Khách chốt nhanh hơn không?', from: day(0), to: day(30) })); const ws = async () => (await (await col('workspaces')).findOne({ _id: w.ws._id }))!; expect([(await ws()).cohort!.name, (await (await col('workspaces')).findOne({ _id: z.ws._id }))!.cohort]).toEqual(['Thử phương án', undefined]); await M.setCohort(w.own, null); expect((await ws()).cohort).toBeUndefined();
    const c = await M.costToServe(w.own); expect([c.ai, c.aiCentsPerResult]).toEqual([[], 0]); expect(c.results).toBeGreaterThan(0); expect(await (await col('saasOrders')).countDocuments({ workspaceId: w.ws._id })).toBe(0); // counting use never bills
  });
  it('EXP-05 a plan change by catalogue does not touch agreements or prices already accepted', async () => {
    const w = await world('Xp'), id = await accepted(w), snap = async () => JSON.stringify([(await (await col('changeOffers')).findOne({ _id: oid(id) })), await (await col('studioInvoices')).find({ workspaceId: w.ws._id }).toArray()]), before = await snap(); await setPlan(w.ws, 'studio'); await setPlan(w.ws, 'free'); expect(await snap()).toBe(before);
  });
});
describe('CAM-07, UXP-07, GOV-07', () => {
  it('a resized variant is from the list and is not an approved creative until it was reviewed as its own version', async () => {
    const w = await world('Cm'), id = await K.saveCampaign(w.own, parse(K.campaignInput, { projectId: w.pid, name: 'Khai trương', channels: 'Zalo', formats: '1:1', locales: 'vi' })), c = (await K.cells(w.own, id)).rows[0], put = (o: object) => K.saveCell(w.own, parse(K.cellInput, { id: c.id, deliverableId: w.did, ...o }));
    expect(await code(put({ rendition: 'w_9999,h_9999' }))).toBe('VALIDATION_ERROR'); await put({ rendition: 'preview-2000' }); expect((await K.cells(w.own, id)).rows[0]).toMatchObject({ state: 'working', reason: 'Biến thể tự co khổ, chưa được duyệt như một bản riêng.' });
  });
  it('the cockpit names who it waits for; a member sees only their projects; a trace stays in its workspace', async () => {
    const w = await world('Ck'), bid = await S.saveBaseline(w.own, parse(S.baselineInput, { projectId: w.pid, items: [item('Poster')], requirementIds: [], revisionCap: 2, deadline: '' })); await S.sendBaseline(w.own, { id: bid }); expect((await N.cockpit(w.own)).waiting).toHaveLength(1); const other = await addMember(w.own, 'member'); expect((await N.cockpit(other.ctx)).waiting).toHaveLength(0);
    const e = (await (await col('domainEvents')).findOne({ workspaceId: w.ws._id }))!, z = await world('Cz'); expect((await J.trace(w.own, { operationId: e.correlationId })).events.length).toBeGreaterThan(0); expect((await J.trace(z.own, { operationId: e.correlationId })).events).toHaveLength(0); expect(JSON.stringify(await J.trace(w.own, { operationId: e.correlationId }))).not.toContain('Poster'); // names and contents are not in a trace
  });
});
describe('OPS-10 rollback', () => {
  it('a runner leaves job types it does not know for the release that does', async () => {
    const { enqueue, runJobs } = await import('@/modules/ops/jobs'), k = 'later:' + key(); await enqueue('from.a.newer.release', { x: 1 }, { dedupeKey: k });
    let ran = 0; await runJobs({ known: async () => { ran++; } }, { max: 200, budgetMs: 5000 }); const j = (await (await col('jobs')).findOne({ dedupeKey: k }))!; expect([j.status, j.attempt, ran]).toEqual(['pending', 0, 0]);
    await runJobs({ 'from.a.newer.release': async () => { ran++; } }, { max: 200, budgetMs: 5000 }); expect([(await (await col('jobs')).findOne({ dedupeKey: k }))!.status, ran]).toEqual(['succeeded', 1]);
  });
});
describe('MED-16 raw attachments', () => {
  it('only PDF/ZIP by their bytes, within the raw limit, never when switched off; a renamed program is refused and leaves quota alone', async () => {
    const { upload, mkProject: mk } = await import('./helpers'), { saveDeliverable } = await import('@/modules/projects/service'), { env } = await import('@/lib/env'), w = await world('Rw'), p = await mk(w.own), did = await saveDeliverable(p.o, { id: null, projectId: String(p.project._id), title: 'Tài liệu', kind: 'raw', milestoneId: null, dueAt: null, gate: false, ownerId: null } as any);
    const it = (name: string, mime: string, bytes: number) => ({ purpose: 'deliverable' as const, name, bytes, mime, projectId: null, deliverableId: did, orgId: null, folder: '' }), used = async () => ((await (await col('usageCounters')).findOne({ workspaceId: w.ws._id, key: 'storage' })) as any)?.used ?? 0;
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60)]); expect((await upload(p.o, it('a.zip', 'application/zip', zip.length), zip)).res!.kind).toBe('raw');
    const before = await used(), exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]); expect(await code(upload(p.o, it('hoa-don.pdf', 'application/pdf', exe.length), exe))).not.toBe('OK'); expect(await used()).toBe(before);
    expect(await code(upload(p.o, it('lon.pdf', 'application/pdf', env().MEDIA_MAX_RAW_BYTES + 1), Buffer.from('%PDF-')))).toBe('VALIDATION_ERROR');
    (env() as any).MEDIA_RAW_ENABLED = false; try { expect(await code(upload(p.o, it('b.pdf', 'application/pdf', 20), Buffer.from('%PDF-1.4\n%%EOF')))).toBe('FEATURE_UNAVAILABLE'); } finally { (env() as any).MEDIA_RAW_ENABLED = true; }
  });
});
