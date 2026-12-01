import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, cctx, code, col, key, mctx, mkReview, mkStudio, newVersion, oid, projectMember } from './helpers';
import * as K from '@/modules/decisions/campaign';
import * as B from '@/modules/decisions/rules';
import * as T from '@/modules/decisions/translate';
import * as N from '@/modules/decisions/inbox';
import * as M from '@/modules/decisions/metrics';
import * as A from '@/modules/decisions/authority';
import * as L from '@/modules/decisions/release';
import { parse } from '@/lib/validate';
import { createThread, decide, requestReview, versionThreads } from '@/modules/proofing/review';
import { loadDeliverable } from '@/modules/proofing/versions';
import { saveDeliverable } from '@/modules/projects/service';
beforeAll(boot);

async function world(name: string) { const st = await mkStudio(name), r = await mkReview(st.ctx), own = await mctx(st.owner, st.ws); return { ...st, ...r, own, pid: String(r.project._id) }; }
const approve = async (w: any, did: string, v = 1) => { const cy = await requestReview(w.own, { deliverableId: did, versionNumber: v, reviewers: [String(w.client.contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' } as any); await decide(w.client.ctx, { cycleId: cy, versionNumber: v, decision: 'approve', note: '', accept: true, opKey: key() }); };
async function camp(w: any) {
  const d2 = await saveDeliverable(w.own, { id: null, projectId: w.pid, title: 'Bản dọc', kind: 'image', milestoneId: null, dueAt: null, gate: false, ownerId: null }); await newVersion(w.own, d2);
  const id = await K.saveCampaign(w.own, parse(K.campaignInput, { projectId: w.pid, name: 'Khai trương', channels: 'Facebook\nZalo', formats: '1:1', locales: 'vi, en', freezeReleased: 'true' })); const v = await K.cells(w.own, id); const set = (n: number, did: string | null, o: object = {}) => K.saveCell(w.own, parse(K.cellInput, { id: v.rows[n].id, deliverableId: did ?? '', ...o }));
  return { id, v, d2, set };
}
describe('CAM campaign', () => {
  it('bounded matrix; every cell is its own deliverable; a client sees only what was published to them', async () => {
    const w = await world('Ca'), c = await camp(w); expect(c.v.rows).toHaveLength(4); expect(await (await col('deliverables')).countDocuments({ workspaceId: w.ws._id })).toBe(2); // nothing generated
    expect(await code(async () => K.saveCampaign(w.own, parse(K.campaignInput, { projectId: w.pid, name: 'To', channels: 'a,b,c,d,e,f,g,h,i,j', formats: 'a,b,c,d,e,f,g', locales: 'vi,en' })))).toBe('VALIDATION_ERROR');
    await c.set(0, w.did); expect(await code(c.set(1, w.did))).toBe('CONFLICT'); await c.set(1, c.d2, { required: 'logo, giá', provided: 'logo' });
    const rows = (await K.cells(w.own, c.id)).rows; expect(rows.map((r) => r.state).sort()).toEqual(['empty', 'empty', 'missing', 'working']); expect(rows.find((r) => r.state === 'missing')!.reason).toContain('giá');
    const cl = await K.cells(w.client.ctx, c.id); expect(cl.rows).toHaveLength(2); expect(JSON.stringify(cl.rows)).not.toContain('"owner":"U'); const z = await world('Cz'); expect(await code(K.cells(z.own, c.id))).toBe('NOT_FOUND');
  });
  it('V224 batch review answers per cell; one refused cell changes nothing for the others', async () => {
    const w = await world('Cb'), c = await camp(w); await c.set(0, w.did); await c.set(1, c.d2, { required: 'giá' }); const rows = (await K.cells(w.own, c.id)).rows, r = await K.batchReview(w.own, { campaignId: c.id, cellIds: [...rows.map((x) => x.id), 'f'.repeat(24)], reviewers: [String(w.client.contact._id)], message: '' });
    expect(r.filter((x) => x.ok)).toHaveLength(1); expect(r).toHaveLength(5); expect(r.find((x) => x.cell === 'f'.repeat(24))!.ok).toBe(false); expect([(await (await col('deliverables')).findOne({ _id: oid(w.did) }))!.status, (await (await col('deliverables')).findOne({ _id: oid(c.d2) }))!.status]).toEqual(['in_review', 'draft']);
    const again = await K.batchReview(w.own, { campaignId: c.id, cellIds: [rows[0].id], reviewers: [String(w.client.contact._id)], message: '' }); expect(again[0].ok).toBe(false);
  });
  it('changing a shared part lists cells, freezes delivered ones, and reopens only what a person ticked', async () => {
    const w = await world('Cc'), c = await camp(w); await c.set(0, w.did); await c.set(1, c.d2); await approve(w, w.did); await approve(w, c.d2); const b = await L.saveBundle(w.own, parse(L.bundleInput, { projectId: w.pid, title: 'Gói 1', deliverableIds: [w.did], required: [] })); await L.publish(w.own, { id: b, rev: 0, opKey: key() });
    const cells = (await K.cells(w.own, c.id)).rows.filter((r) => r.deliverableId), id = await K.saveComponent(w.own, parse(K.componentInput, { campaignId: c.id, name: 'Slogan', kind: 'copy', value: 'Sớm mai', usedBy: cells.map((x) => x.id) })); expect(await code(K.saveComponent(w.own, parse(K.componentInput, { id, campaignId: c.id, name: 'Slogan', kind: 'copy', value: 'Chiều về', usedBy: cells.map((x) => x.id) })))).toBe('VALIDATION_ERROR');
    await K.saveComponent(w.own, parse(K.componentInput, { id, campaignId: c.id, name: 'Slogan', kind: 'copy', value: 'Chiều về', usedBy: cells.map((x) => x.id), reason: 'Khách đổi khẩu hiệu' })); const p = (await (await col('campaignComponents')).findOne({ _id: oid(id) }))!; expect([p.version, p.history.length, p.pendingImpact!.cells.map((x) => x.state).sort()]).toEqual([2, 2, ['frozen', 'review']]);
    const st = async () => Promise.all([w.did, c.d2].map(async (d) => (await (await col('deliverables')).findOne({ _id: oid(d) }))!.status)); expect(await st()).toEqual(['approved', 'approved']); // listing changed nothing
    const r = await K.applyImpact(w.own, { id, cellIds: cells.map((x) => x.id), reason: 'Đổi khẩu hiệu' }); expect(r.reopened).toBe(1); expect(await st()).toEqual(['approved', 'draft']); expect((await (await col('releaseBundles')).findOne({ _id: oid(b) }))!.status).toBe('published');
  });
  it('branches are chosen with a reason and never overwritten; reuse follows declared rights', async () => {
    const w = await world('Cd'), id = await K.saveCampaign(w.own, parse(K.campaignInput, { projectId: w.pid, name: 'Thử', channels: 'FB', formats: '1:1', locales: 'vi', branches: 'Xanh: nổi hơn\nCam: ấm hơn' })); expect((await K.cells(w.own, id)).rows).toHaveLength(2); await K.chooseBranch(w.own, { campaignId: id, key: 'b1', rationale: 'Đọc rõ hơn ngoài trời' }); const k = (await (await col('campaigns')).findOne({ _id: oid(id) }))!; expect(k.branches.map((b) => b.status)).toEqual(['chosen', 'dropped']); expect(await code(K.chooseBranch(w.own, { campaignId: id, key: 'b2', rationale: 'đổi ý nào đó' }))).toBe('CONFLICT'); expect((await K.cells(w.own, id)).rows).toHaveLength(2);
    expect((await K.reuseCheck(w.own, w.did, { channel: 'TV', region: '' })).state).toBe('unknown'); await L.declareRights(w.own, parse(L.rightsInput, { projectId: w.pid, label: 'Ảnh', claimant: 'S', license: 'Web', channels: 'web' })); expect((await K.reuseCheck(w.own, w.did, { channel: 'web', region: '' })).state).toBe('declared_ok'); expect((await K.reuseCheck(w.own, w.did, { channel: 'TV', region: '' })).why[0]).toContain('TV');
  });
});
describe('MEM rules', () => {
  const rule = (w: any, o: object = {}) => parse(B.ruleInput, { orgId: String(w.orgId), scope: 'brand', text: 'Logo không đặt trên nền đỏ', topic: 'logo', ...o });
  it('V214 a comment or a personal preference never becomes a brand rule without authority', async () => {
    const w = await world('Ma'), c2 = await addClient(w.own, w.orgId, [w.project._id], ['view', 'comment']); const id = await B.proposeRule(w.own, rule(w)); expect((await (await col('brandRules')).findOne({ _id: oid(id) }))!.status).toBe('draft'); expect((await B.effective(w.own, w.orgId, w.project._id)).applied).toHaveLength(0);
    expect(await code(B.decideRule(c2.ctx, { id, text: '', decision: 'confirm', reason: '' }))).toBe('FORBIDDEN'); const mine = await B.proposeOwn(c2.ctx, rule(w, { scope: 'contact', contactId: String(c2.contact._id), text: 'Tôi thích màu tím' })); expect(await code(B.decideRule(w.client.ctx, { id: mine, text: '', decision: 'confirm', reason: '' }))).toBe('FORBIDDEN'); await B.decideRule(c2.ctx, { id: mine, text: '', decision: 'confirm', reason: '' });
    const ef = await B.effective(w.own, w.orgId, w.project._id); expect(ef.applied.map((r) => r.scope)).toEqual(['contact']); expect((await B.ruleChecklist(w.own, w.pid))).toHaveLength(0); // advice, not a standard
    expect((await B.rules(w.client.ctx, w.orgId)).some((r) => String(r._id) === mine)).toBe(false); const z = await world('Mz'); expect(await code(B.decideRule(z.client.ctx, { id, text: '', decision: 'confirm', reason: '' }))).toBe('NOT_FOUND'); expect(await code(B.rules(z.client.ctx, w.orgId))).toBe('NOT_FOUND');
    await B.decideRule(w.client.ctx, { id, text: 'Logo không đặt trên nền đỏ hoặc cam', decision: 'confirm', reason: '' }); const r = (await (await col('brandRules')).findOne({ _id: oid(id) }))!; expect([r.text, r.status, r.source.level]).toEqual(['Logo không đặt trên nền đỏ hoặc cam', 'confirmed', 'agreed']); expect((await B.ruleChecklist(w.own, w.pid))[0].state).toBe('unknown');
  });
  it('V215 a live project exception wins there and only there; equal rules on a topic are a conflict, not a guess', async () => {
    const w = await world('Mb'), id = await B.proposeRule(w.own, rule(w)); await B.decideRule(w.client.ctx, { id, text: '', decision: 'confirm', reason: '' }); expect(await code(B.proposeRule(w.own, rule(w, { scope: 'project', projectId: w.pid, exceptionOf: id, text: 'Riêng Tết được dùng nền đỏ' })))).toBe('VALIDATION_ERROR'); // needs an end
    const ex = await B.proposeRule(w.own, rule(w, { scope: 'project', projectId: w.pid, exceptionOf: id, text: 'Riêng Tết được dùng nền đỏ', expiresAt: new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10) })); await B.decideRule(w.client.ctx, { id: ex, text: '', decision: 'confirm', reason: '' });
    const here = await B.effective(w.own, w.orgId, w.project._id), else_ = await B.effective(w.own, w.orgId, null); expect([here.applied.map((r) => String(r._id)), here.overridden.map((r) => String(r._id))]).toEqual([[ex], [id]]); expect(else_.applied.map((r) => String(r._id))).toEqual([id]); expect((await B.effective(w.own, w.orgId, w.project._id, new Date(Date.now() + 20 * 864e5))).applied.map((r) => String(r._id))).toEqual([id]);
    const two = await B.proposeRule(w.own, rule(w, { text: 'Logo luôn ở góc trái' })); await B.decideRule(w.client.ctx, { id: two, text: '', decision: 'confirm', reason: '' }); expect((await B.effective(w.own, w.orgId, null)).conflicts.map((c) => c.topic)).toEqual(['logo']);
    const v2 = await B.proposeRule(w.own, rule(w, { rootId: id, text: 'Logo không đặt trên nền đỏ, cam, nâu' })); await B.decideRule(w.client.ctx, { id: v2, text: '', decision: 'confirm', reason: '' }); expect([(await (await col('brandRules')).findOne({ _id: oid(id) }))!.status, (await (await col('brandRules')).findOne({ _id: oid(v2) }))!.version]).toEqual(['deprecated', 2]); expect((await B.effective(w.own, w.orgId, w.project._id)).applied.some((r) => String(r._id) === ex)).toBe(true); // the exception survives a new wording
  });
  it('V216 impact is a draft: delivered work is listed and untouched; tasks are made once for running work', async () => {
    const w = await world('Mc'), d2 = await saveDeliverable(w.own, { id: null, projectId: w.pid, title: 'Đang làm', kind: 'image', milestoneId: null, dueAt: null, gate: false, ownerId: null }); await approve(w, w.did); const b = await L.saveBundle(w.own, parse(L.bundleInput, { projectId: w.pid, title: 'Gói 1', deliverableIds: [w.did], required: [] })); await L.publish(w.own, { id: b, rev: 0, opKey: key() });
    const id = await B.proposeRule(w.own, rule(w)); await B.decideRule(w.client.ctx, { id, text: '', decision: 'confirm', reason: '' }); const im = await B.previewImpact(w.own, { id }); expect(im.rows.map((r) => [r.title, r.state]).sort()).toEqual([['Poster', 'released'], ['Đang làm', 'active']]); expect(await B.applyImpact(w.own, { id: im.id, deliverableIds: [w.did, d2] })).toBe(1); expect(await code(B.applyImpact(w.own, { id: im.id, deliverableIds: [d2] }))).toBe('CONFLICT'); expect((await (await col('deliverables')).findOne({ _id: oid(w.did) }))!.status).toBe('approved');
  });
  it('MEM-04/07 recall cites decisions it may read; forgetting erases the words', async () => {
    const w = await world('Md'), z = await world('Me'); await (await col('decisionRecords')).insertMany([w, z].map((q, n) => ({ _id: oid(String(n + 1).repeat(24)), workspaceId: q.ws._id, projectId: q.project._id, number: 1, topic: 'màu', question: 'Dùng màu nền xanh?', options: [], selected: 'Xanh', rationale: 'hợp', authority: { kind: 'client', capability: 'approver' }, by: { kind: 'client', name: 'L' }, sources: [], scope: 'project', visibility: 'client', status: 'binding', opKey: 'k' + n + key(), createdAt: new Date(), updatedAt: new Date() })) as any);
    expect((await B.similarDecisions(w.own, w.orgId, 'màu nền')).map((d) => d.id)).toEqual(['1'.repeat(24)]); expect(await B.similarDecisions(w.own, w.orgId, 'phông chữ lạ')).toEqual([]);
    const id = await B.proposeRule(w.own, rule(w, { text: 'Không dùng ảnh trẻ em', reason: 'Khách dặn riêng' })); await B.decideRule(w.client.ctx, { id, text: '', decision: 'confirm', reason: '' }); await B.forgetRule(w.client.ctx, { id }); expect(JSON.stringify(await (await col('brandRules')).find({ rootId: oid(id) }).toArray())).not.toMatch(/trẻ em|dặn riêng/); expect((await B.rules(w.own, w.orgId))).toHaveLength(0);
  });
});
describe('UXP', () => {
  it('the inbox shows what this person can bind, says why when not, and empties after access ends', async () => {
    const w = await world('Ua'), c3 = await addClient(w.own, w.orgId, [w.project._id], ['view', 'comment', 'approve']); const { createIssue, sendPacket } = await import('@/modules/decisions/consensus'); const t = (await createThread(w.client.ctx, { deliverableId: w.did, versionNumber: 1, anchor: { type: 'point', x: 0.2, y: 0.2 }, body: 'Cỡ chữ', visibility: 'client', opKey: key() })).threadId, id = await createIssue(w.own, { deliverableId: w.did, threadIds: [t], title: 'Cỡ chữ', topic: 'chữ' });
    expect(await N.decisionInbox(w.client.ctx)).toHaveLength(0); await sendPacket(w.own, { id, question: 'Chọn cỡ nào?', options: [{ label: 'To', consequence: '' }, { label: 'Nhỏ', consequence: '' }], recommendation: '', dueAt: null }); await A.setOwner(w.own, { projectId: w.pid, topic: 'chữ', contactId: String(c3.contact._id) });
    const a = await N.decisionInbox(w.client.ctx), b = await N.decisionInbox(c3.ctx); expect([a[0].can, a[0].why !== '', b[0].can]).toEqual([false, true, true]); expect((await N.cockpit(w.own)).waiting).toHaveLength(1);
    await (await col('clientAccess')).deleteMany({ contactId: c3.contact._id }); expect(await N.decisionInbox((await cctx(c3.user, w.ws)))).toHaveLength(0); const z = await world('Uz'); expect(await N.decisionInbox(z.client.ctx)).toHaveLength(0);
  });
  it('translations sit beside the original, are marked, and only the author confirms the meaning', async () => {
    const w = await world('Ub'), t = (await createThread(w.client.ctx, { deliverableId: w.did, versionNumber: 1, anchor: { type: 'point', x: 0.2, y: 0.2 }, body: 'Đậm hơn chút', visibility: 'client', opKey: key() })).threadId, c = (await (await col('comments')).findOne({ threadId: oid(t) }))!; await T.saveTranslation(w.own, { commentId: String(c._id), lang: 'en', text: 'A bit bolder' }); const { d } = await loadDeliverable(w.client.ctx, w.did), v = (await (await col('assetVersions')).findOne({ deliverableId: d._id }))!, th = (await versionThreads(w.client.ctx, d, v._id))[0]; expect([th.comments[0].body, th.comments[0].translations[0].text, th.comments[0].translations[0].confirmed]).toEqual(['Đậm hơn chút', 'A bit bolder', false]);
    const tid = th.comments[0].translations[0].id; expect(await code(T.confirmTranslation(w.own, { id: tid }))).toBe('FORBIDDEN'); await T.confirmTranslation(w.client.ctx, { id: tid }); expect((await (await col('commentTranslations')).findOne({ _id: oid(tid) }))!.confirmed).toBe(true); await T.saveTranslation(w.own, { commentId: String(c._id), lang: 'en', text: 'Much bolder' }); expect((await (await col('commentTranslations')).findOne({ _id: oid(tid) }))!.confirmed).toBe(false); // a changed translation is unconfirmed again
  });
});
describe('EXP metrics', () => {
  it('V234 seeds, demos and the studio’s own people never count as activation; small samples are labelled', async () => {
    const w = await world('Xa'); await createThread(w.client.ctx, { deliverableId: w.did, versionNumber: 1, anchor: { type: 'point', x: 0.2, y: 0.2 }, body: 'x', visibility: 'client', opKey: key() }); await approve(w, w.did); const a = await M.activation(w.ws._id); expect([a.activated, a.excluded > 0]).toEqual([false, true]); // every test account is on a reserved domain
    await (await col('users')).updateOne({ _id: w.client.user._id }, { $set: { email: 'khach-that-' + key() + '@congty.vn' } }); expect(await M.activation(w.ws._id)).toMatchObject({ activated: true, external: 1 }); await (await col('workspaces')).updateOne({ _id: w.ws._id }, { $set: { isDemo: true } }); expect((await M.activation(w.ws._id)).activated).toBe(false);
    const r = await M.decisionReport(w.own, new Date(0), new Date(Date.now() + 1e9)); expect(r.lead.every((x) => x.medianHours === null && x.sample === 0)).toBe(true); expect(r.rows).toEqual([]); const m = await addMember(w.own, 'member'); await projectMember(w.own, w.project._id, m.user._id, 'contributor'); expect(await code(M.decisionReport(m.ctx, new Date(0), new Date()))).toBe('FORBIDDEN'); expect((await M.costToServe(w.own)).results).toBeGreaterThan(0);
  });
});
