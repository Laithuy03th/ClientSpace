import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, boot, cctx, code, col, imgIntent, key, mkProject, mkReview, mkStudio, newVersion, oid, png, upload, mctx } from './helpers';
import { aggregate, cancelCycle, checkAnchor, createThread, decide, editComment, reopen, requestReview, roomData, reply, setResolved, evidence, anchorSchema } from '@/modules/proofing/review';
import { deleteVersion, publishVersion, restoreVersion } from '@/modules/proofing/versions';
import { createIntent, deleteAsset, expireIntent, finalize, authorizeAsset, loadAsset, cancelIntent } from '@/modules/media/service';
import { receiveLocal } from '@/modules/media/provider';
import { saveChangeRequest, sendCr, decideCr } from '@/modules/quotes/service';
import { createGuestLink, enterGuest, revokeGuestLink } from '@/modules/proofing/guests';
import { buildGuestCtx } from '@/lib/context';
import { runJobs, claim, enqueue } from '@/modules/ops/jobs';
import { HANDLERS, quietDelay } from '@/modules/ops/handlers';
import { saveDeliverable } from '@/modules/projects/service';

beforeAll(boot);
const ask = (ctx: any, did: string, n: number, reviewers: any[], o: any = {}) => requestReview(ctx, { deliverableId: did, versionNumber: n, reviewers: reviewers.map(String), policy: 'any', namedId: null, dueAt: null, message: '', ...o });
const vote = (c: any, cycleId: string, v: number, decision: 'approve' | 'request_changes', k = key()) => decide(c, { cycleId, versionNumber: v, decision, note: decision === 'request_changes' ? 'sửa màu' : '', accept: true, opKey: k });
const counter = async (ws: any, k = 'storage') => (await (await col('usageCounters')).findOne({ _id: ws._id + ':' + k }))!;

describe('T04 / T05 / T08 upload lifecycle', () => {
  it('rejects forged, renamed, oversized and foreign uploads, leaving quota untouched', async () => {
    const A = await mkStudio('Up'), p = await mkProject(A.ctx), did = await saveDeliverable(p.o, { id: null, projectId: String(p.project._id), title: 'x', kind: 'image', milestoneId: null, dueAt: null, gate: false, ownerId: null });
    const fake = Buffer.from('<html>not an image</html>');
    const it1 = await upload(p.o, imgIntent(did, fake.length), fake, { finalize: false });
    expect(await code(finalize(p.o, { intentId: it1.intentId, changelog: '', resolved: [] }))).toBe('VALIDATION_ERROR');
    expect(await code(createIntent(p.o, { ...imgIntent(did, 10), name: 'a.exe', mime: 'application/x-msdownload' }))).toBe('VALIDATION_ERROR');
    expect(await code(createIntent(p.o, imgIntent(did, 1e9)))).toBe('VALIDATION_ERROR');
    expect(await code(createIntent(p.o, { ...imgIntent(did, 10), name: 'a.mp4', mime: 'video/mp4' }))).toBe('VALIDATION_ERROR');
    const it2 = await createIntent(p.o, imgIntent(did, 100)), f = it2.upload.fields;
    expect(await code(finalize(p.o, { intentId: it2.intentId, changelog: '', resolved: [] }))).toBe('CONFLICT'); // nothing uploaded
    expect(await code(receiveLocal({ publicId: f.public_id + 'x', kind: f.kind, max: +f.max, exp: +f.exp, signature: f.signature, file: new Blob(['x']), range: null, uploadId: null }))).toBe('FORBIDDEN');
    expect(await code(receiveLocal({ publicId: '../../evil', kind: f.kind, max: +f.max, exp: +f.exp, signature: f.signature, file: new Blob(['x']), range: null, uploadId: null }))).toBe('FORBIDDEN');
    const B = await mkStudio('Up2');
    expect(await code(finalize(B.ctx, { intentId: it2.intentId, changelog: '', resolved: [] }))).toBe('NOT_FOUND');
    await cancelIntent(p.o, { intentId: it2.intentId });
    const c = await counter(A.ws);
    expect([c.used, c.reserved]).toEqual([0, 0]);
    expect(await (await col('assetVersions')).countDocuments({ deliverableId: oid(did) })).toBe(0);
  });
  it('concurrent finalize yields one version and one settlement', async () => {
    const A = await mkStudio('Fin'), p = await mkProject(A.ctx), did = await saveDeliverable(p.o, { id: null, projectId: String(p.project._id), title: 'x', kind: 'image', milestoneId: null, dueAt: null, gate: false, ownerId: null });
    const b = await png(), u = await upload(p.o, imgIntent(did, b.length), b, { finalize: false });
    await Promise.all([1, 2, 3].map(() => code(finalize(p.o, { intentId: u.intentId, changelog: '', resolved: [] }))));
    const again = await finalize(p.o, { intentId: u.intentId, changelog: '', resolved: [] });
    expect(again.versionNumber).toBe(1);
    expect(await (await col('assetVersions')).countDocuments({ deliverableId: oid(did) })).toBe(1);
    const c = await counter(A.ws);
    expect([c.used, c.reserved]).toEqual([b.length, 0]);
  });
  it('concurrent reservations never pass the plan limit; expiry releases exactly once', async () => {
    const A = await mkStudio('Q', 'free'), p = await mkProject(A.ctx); // 200 MB
    const did = await saveDeliverable(p.o, { id: null, projectId: String(p.project._id), title: 'x', kind: 'image', milestoneId: null, dueAt: null, gate: false, ownerId: null });
    await (await col('usageCounters')).updateOne({ _id: A.ws._id + ':storage' }, { $set: { used: 200 * 1048576 - 5_000_000 } });
    const r = await Promise.all([1, 2, 3, 4].map(() => createIntent(p.o, imgIntent(did, 2_000_000)).then((x) => x.intentId, (e) => e.code)));
    expect(r.filter((x) => x === 'QUOTA_EXCEEDED')).toHaveLength(2);
    expect((await counter(A.ws)).reserved).toBe(4_000_000);
    const ok = r.filter((x) => x !== 'QUOTA_EXCEEDED');
    await (await col('uploadIntents')).updateMany({ workspaceId: A.ws._id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    for (const i of [...ok, ...ok]) await expireIntent(i);
    expect((await counter(A.ws)).reserved).toBe(0);
  });
  it('VER-08 simultaneous uploads get distinct version numbers', async () => {
    const A = await mkStudio('VN'), r = await mkReview(A.ctx);
    await Promise.all([newVersion(r.ctx, r.did, false), newVersion(r.ctx, r.did, false), newVersion(r.ctx, r.did, false)]);
    expect((await (await col('assetVersions')).find({ deliverableId: oid(r.did) }).sort({ number: 1 }).toArray()).map((v) => v.number)).toEqual([1, 2, 3, 4]);
  });
});

describe('T09 / T10 / T11 approval', () => {
  it('T09 a decision on v1 after v2 is published is rejected as stale', async () => {
    const A = await mkStudio('St'), r = await mkReview(A.ctx), cyc = await ask(r.ctx, r.did, 1, [r.client.contact._id]);
    await newVersion(r.ctx, r.did);
    expect(await code(vote(r.client.ctx, cyc, 1, 'approve'))).toBe('VERSION_SUPERSEDED');
    expect(await code(vote(r.client.ctx, cyc, 2, 'approve'))).toBe('VERSION_SUPERSEDED');
    const d = (await (await col('deliverables')).findOne({ _id: oid(r.did) }))!;
    expect([d.status, d.approvedVersionId]).toEqual(['draft', null]);
    expect(await (await col('reviewDecisions')).countDocuments({ cycleId: oid(cyc) })).toBe(0);
  });
  it('T09b publish racing approve: exactly one outcome and it is consistent', async () => {
    const A = await mkStudio('Ra'), r = await mkReview(A.ctx), cyc = await ask(r.ctx, r.did, 1, [r.client.contact._id]);
    await newVersion(r.ctx, r.did, false);
    const [a, b] = await Promise.all([code(vote(r.client.ctx, cyc, 1, 'approve')), code(publishVersion(r.ctx, { deliverableId: r.did, number: 2 }))]);
    const d = (await (await col('deliverables')).findOne({ _id: oid(r.did) }))!, c = (await (await col('reviewCycles')).findOne({ _id: oid(cyc) }))!;
    expect(b).toMatch(/OK|CONFLICT/);
    if (a === 'OK') expect(c.status).toBe('approved'); else { expect(c.status).toBe('canceled'); expect(d.approvedVersionId).toBeNull(); }
  });
  it('T10 two approvers at once under "all" → one approved cycle, two decisions', async () => {
    const A = await mkStudio('All'), r = await mkReview(A.ctx), c2 = await addClient(r.ctx, r.orgId, [r.project._id], ['view', 'comment', 'approve']);
    const cyc = await ask(r.ctx, r.did, 1, [r.client.contact._id, c2.contact._id], { policy: 'all' });
    await Promise.all([vote(r.client.ctx, cyc, 1, 'approve'), vote(c2.ctx, cyc, 1, 'approve')]);
    const c = (await (await col('reviewCycles')).findOne({ _id: oid(cyc) }))!;
    expect([c.status, c.active, c.decisionCount]).toEqual(['approved', false, 2]);
    expect(await (await col('activityEvents')).countDocuments({ projectId: r.project._id, type: 'review.approved' })).toBe(1);
  });
  it('T11 double-clicked request-changes counts one round; same key with another body conflicts', async () => {
    const A = await mkStudio('Rd'), r = await mkReview(A.ctx), cyc = await ask(r.ctx, r.did, 1, [r.client.contact._id]), k = key();
    const res = await Promise.all([1, 2, 3].map(() => code(vote(r.client.ctx, cyc, 1, 'request_changes', k))));
    expect(res.filter((x) => x === 'OK').length).toBeGreaterThan(0);
    expect(await code(vote(r.client.ctx, cyc, 1, 'request_changes'))).toBe('OK'); // a fresh retry is still the same decision
    expect(await code(vote(r.client.ctx, cyc, 1, 'approve', k))).toBe('CONFLICT');
    const d = (await (await col('deliverables')).findOne({ _id: oid(r.did) }))!;
    expect([d.revisionsUsed, d.status]).toEqual([1, 'changes_requested']);
    expect(await (await col('reviewDecisions')).countDocuments({ cycleId: oid(cyc) })).toBe(1);
  });
  it('only a named approver decides; commenters, billing contacts, staff and revoked people cannot', async () => {
    const A = await mkStudio('Who'), r = await mkReview(A.ctx), com = await addClient(r.ctx, r.orgId, [r.project._id], ['view', 'comment'], true);
    expect(await code(ask(r.ctx, r.did, 1, [com.contact._id]))).toBe('VALIDATION_ERROR');
    const cyc = await ask(r.ctx, r.did, 1, [r.client.contact._id]);
    expect(await code(vote(com.ctx, cyc, 1, 'approve'))).toBe('FORBIDDEN');
    expect(await code(vote(r.ctx, cyc, 1, 'approve'))).toBe('FORBIDDEN');
    expect(await code(decide(r.client.ctx, { cycleId: cyc, versionNumber: 1, decision: 'approve', note: '', accept: false, opKey: key() }))).toBe('VALIDATION_ERROR');
    await (await col('clientAccess')).updateOne({ contactId: r.client.contact._id }, { $set: { roles: ['view', 'comment'] } });
    expect(await code(vote(r.client.ctx, cyc, 1, 'approve'))).toBe('FORBIDDEN'); // stale page context, revoked role
  });
  it('withdrawn cycle cannot be decided; a second active cycle is impossible', async () => {
    const A = await mkStudio('Wd'), r = await mkReview(A.ctx);
    const rs = await Promise.all([1, 2].map(() => code(ask(r.ctx, r.did, 1, [r.client.contact._id]))));
    expect(rs.sort()).toEqual(['CONFLICT', 'OK']);
    const c = (await (await col('reviewCycles')).findOne({ deliverableId: oid(r.did), active: true }))!;
    await cancelCycle(r.ctx, { cycleId: String(c._id), reason: 'nhầm bản' });
    expect(await code(vote(r.client.ctx, String(c._id), 1, 'approve'))).toBe('CONFLICT');
  });
  it('snapshot is complete and survives reopen; approval evidence holds no internal feedback', async () => {
    const A = await mkStudio('Sn'), r = await mkReview(A.ctx);
    await createThread(r.ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'general' }, body: 'NOIBO', visibility: 'internal', opKey: key() });
    const cyc = await ask(r.ctx, r.did, 1, [r.client.contact._id]);
    await vote(r.client.ctx, cyc, 1, 'approve');
    const before = (await (await col('reviewDecisions')).findOne({ cycleId: oid(cyc) }))!.snapshot as any;
    expect(before.asset.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(before).toMatchObject({ versionNumber: 1, reviewCycleId: cyc, decision: 'approve', terms: { version: 'approval-2026-11' } });
    await reopen(r.ctx, { deliverableId: r.did, reason: 'khách đổi ý' });
    expect((await (await col('reviewDecisions')).findOne({ cycleId: oid(cyc) }))!.snapshot).toEqual(before);
    const ev = await evidence(r.client.ctx, r.did);
    expect(JSON.stringify(ev)).not.toContain('NOIBO');
  });
  it('aggregate policies', () => {
    const [a, b] = ['a'.repeat(24), 'b'.repeat(24)].map(oid), rv = [{ contactId: a, name: '', email: '' }, { contactId: b, name: '', email: '' }];
    const P = (type: any, named?: any) => ({ policy: { type, version: 1, namedContactId: named }, reviewers: rv });
    expect(aggregate(P('any'), [{ contactId: a, decision: 'approve' }])).toBe('approved');
    expect(aggregate(P('all'), [{ contactId: a, decision: 'approve' }])).toBe('requested');
    expect(aggregate(P('all'), [{ contactId: a, decision: 'approve' }, { contactId: b, decision: 'request_changes' }])).toBe('changes_requested');
    expect(aggregate(P('named', b), [{ contactId: a, decision: 'approve' }])).toBe('requested');
  });
});

describe('feedback', () => {
  it('stays on its version; replies inherit it; anchors are validated', async () => {
    const A = await mkStudio('Fb'), r = await mkReview(A.ctx);
    const t = await createThread(r.client.ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'point', x: 0.25, y: 0.75 }, body: 'nhỏ lại', visibility: 'client', opKey: key() });
    await newVersion(r.ctx, r.did);
    expect((await roomData(r.client.ctx, r.did, 2)).threads).toHaveLength(0);
    const v1 = await roomData(r.client.ctx, r.did, 1);
    expect(v1.threads[0].anchor).toEqual({ type: 'point', x: 0.25, y: 0.75 });
    await reply(r.ctx, { threadId: t.threadId, body: 'đã rõ', opKey: key() });
    const c = (await (await col('comments')).find({ threadId: oid(t.threadId) }).toArray());
    expect(new Set(c.map((x) => String(x.versionId))).size).toBe(1);
    const k = key();
    await Promise.all([1, 2].map(() => createThread(r.client.ctx, { deliverableId: r.did, versionNumber: 2, anchor: { type: 'general' }, body: 'x', visibility: 'client', opKey: k })));
    expect((await roomData(r.client.ctx, r.did, 2)).threads).toHaveLength(1);
    expect(anchorSchema.safeParse({ type: 'point', x: 1.2, y: 0 }).success).toBe(false);
    expect(anchorSchema.safeParse({ type: 'point', x: 0.1, y: 0, evil: 1 }).success).toBe(false);
    expect(() => checkAnchor({ type: 'rect', x: 0.8, y: 0.1, w: 0.5, h: 0.1 }, 'image')).toThrow();
    expect(() => checkAnchor({ type: 'time', tMs: 9000 }, 'video', 5000)).toThrow();
    expect(() => checkAnchor({ type: 'range', tMs: 3000, endMs: 2000 }, 'video', 5000)).toThrow();
    expect(() => checkAnchor({ type: 'time', tMs: 10 }, 'image')).toThrow();
  });
  it('clients resolve only their own threads; edits keep history', async () => {
    const A = await mkStudio('Rs'), r = await mkReview(A.ctx);
    const mine = await createThread(r.client.ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'general' }, body: 'a', visibility: 'client', opKey: key() });
    const staff = await createThread(r.ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'general' }, body: 'b', visibility: 'client', opKey: key() });
    expect(await code(setResolved(r.client.ctx, { threadId: staff.threadId, status: 'resolved' }))).toBe('FORBIDDEN');
    expect(await code(setResolved(r.client.ctx, { threadId: mine.threadId, status: 'resolved' }))).toBe('OK');
    const c = (await (await col('comments')).findOne({ threadId: oid(mine.threadId) }))!;
    await editComment(r.client.ctx, { commentId: String(c._id), body: 'a2' });
    expect(await code(editComment(r.ctx, { commentId: String(c._id), body: 'hack' }))).toBe('FORBIDDEN');
    expect((await (await col('comments')).findOne({ _id: c._id }))!.history[0].body).toBe('a');
  });
});

describe('versions and media retention', () => {
  it('restore adds a version; decided versions and their files cannot be removed', async () => {
    const A = await mkStudio('Vr'), r = await mkReview(A.ctx);
    const cyc = await ask(r.ctx, r.did, 1, [r.client.contact._id]);
    await vote(r.client.ctx, cyc, 1, 'request_changes');
    await newVersion(r.ctx, r.did);
    expect(await restoreVersion(r.ctx, { deliverableId: r.did, number: 1 })).toBe(3);
    expect(await code(deleteVersion(r.ctx, { deliverableId: r.did, number: 1 }))).toBe('CONFLICT');
    const v1 = (await (await col('assetVersions')).findOne({ deliverableId: oid(r.did), number: 1 }))!;
    expect(await code(deleteAsset(r.ctx, { id: String(v1.assetId) }))).toBe('CONFLICT');
    expect(await code(deleteVersion(r.ctx, { deliverableId: r.did, number: 3 }))).toBe('OK');
    expect((await (await col('assetVersions')).findOne({ deliverableId: oid(r.did), number: 3 }))!.status).toBe('deleted');
    await newVersion(r.ctx, r.did, false);
    expect((await (await col('deliverables')).findOne({ _id: oid(r.did) }))!.currentVersionNumber).toBe(4);
  });
});

describe('8.4 scope control', () => {
  it('accepting a change request adds work, a draft payment and revisions exactly once', async () => {
    const A = await mkStudio('Cr'), r = await mkReview(A.ctx);
    const id = await saveChangeRequest(r.ctx, { id: null, projectId: String(r.project._id), deliverableId: r.did, title: 'Đổi concept', description: 'Làm lại hướng hình ảnh', amount: '3.000.000', deadlineDays: 5, extraRevisions: 2, startPolicy: 'on_accept' });
    await sendCr(r.ctx, { id });
    const com = await addClient(r.ctx, r.orgId, [r.project._id], ['view', 'comment', 'approve'], false);
    expect(await code(decideCr(com.ctx, { id, accept: true, confirm: true, note: '', opKey: key() }))).toBe('FORBIDDEN'); // money needs billing contact
    const k = key();
    await Promise.all([1, 2].map(() => code(decideCr(r.client.ctx, { id, accept: true, confirm: true, note: '', opKey: k }))));
    const d = (await (await col('deliverables')).findOne({ _id: oid(r.did) }))!;
    expect(d.revisionCap).toBe(4);
    const inv = await (await col('studioInvoices')).find({ changeRequestId: oid(id) }).toArray();
    expect(inv.map((v) => [v.status, v.totals.totalMinor])).toEqual([['draft', 3000000]]);
    expect(await (await col('milestones')).countDocuments({ changeRequestId: oid(id) })).toBe(1);
  });
});

describe('guest links', () => {
  it('see only the shared deliverable, never originals, and die on revoke', async () => {
    const A = await mkStudio('G'), r = await mkReview(A.ctx);
    const url = await createGuestLink(r.ctx, { deliverableId: r.did, label: 'Mời', email: '', comment: true, days: 5 }), tok = url.split('/').pop()!;
    const g = await enterGuest({ token: tok, name: 'Khách mời', code: '' }, '1.1.1.1');
    const ctx = (await buildGuestCtx(g.token))!;
    const room = await roomData(ctx, r.did);
    expect(room.cycles).toEqual([]);
    await createThread(ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'general' }, body: 'từ khách mời', visibility: 'internal', opKey: key() });
    const v = (await (await col('assetVersions')).findOne({ deliverableId: oid(r.did) }))!, a = await loadAsset(String(v.assetId));
    expect(await code(authorizeAsset(ctx, a, 'preview', false))).toBe('OK');
    expect(await code(authorizeAsset(ctx, a, 'original', false))).toBe('NOT_FOUND');
    const p2 = await mkReview(r.ctx);
    expect(await code(roomData(ctx, p2.did))).toBe('NOT_FOUND');
    const l = (await (await col('guestLinks')).findOne({ deliverableId: oid(r.did) }))!;
    await revokeGuestLink(r.ctx, { id: String(l._id) });
    expect(await buildGuestCtx(g.token)).toBeNull();
    expect(await code(enterGuest({ token: tok, name: 'Lại', code: '' }, '1.1.1.1'))).toBe('NOT_FOUND');
  });
});

describe('T22 jobs', () => {
  it('reclaims an expired lease, retries, dead-letters and dedupes', async () => {
    const J = await col('jobs'); await J.deleteMany({});
    let runs = 0;
    const h = { ok: async () => { runs++; }, bad: async () => { throw new Error('x'); } };
    await enqueue('ok', {}, { dedupeKey: 'same' }); await enqueue('ok', {}, { dedupeKey: 'same' });
    expect(await J.countDocuments({})).toBe(1);
    const j = (await claim('dead-process'))!;
    expect(await claim('other')).toBeNull();
    await J.updateOne({ _id: j._id }, { $set: { lockedUntil: new Date(Date.now() - 1) } });
    await runJobs(h); expect(runs).toBe(1);
    await enqueue('bad', {}, { dedupeKey: 'bad', maxAttempts: 2 });
    await runJobs(h); expect((await J.findOne({ dedupeKey: 'bad' }))!.status).toBe('retry_wait');
    await J.updateOne({ dedupeKey: 'bad' }, { $set: { runAt: new Date() } });
    await runJobs(h); expect((await J.findOne({ dedupeKey: 'bad' }))!.status).toBe('dead_letter');
  });
  it('two runners never run the same job', async () => {
    const J = await col('jobs'); await J.deleteMany({});
    const seen: string[] = [];
    for (let i = 0; i < 20; i++) await enqueue('n', { i });
    await Promise.all([1, 2, 3].map(() => runJobs({ n: async (j) => { seen.push(String(j._id)); await new Promise((r) => setTimeout(r, 2)); } })));
    expect(seen.length).toBe(20); expect(new Set(seen).size).toBe(20);
  });
  it('T27 e-mail provider off → recorded as skipped, never as sent; domain jobs all have handlers', async () => {
    const A = await mkStudio('Ml'), r = await mkReview(A.ctx);
    await ask(r.ctx, r.did, 1, [r.client.contact._id]);
    const out = await runJobs(HANDLERS, { max: 200, budgetMs: 30000 });
    expect(out.dead).toBe(0);
    const E = await col('emailDeliveries');
    expect(await E.countDocuments({ status: 'sent' })).toBe(0);
    expect(await E.countDocuments({ to: r.client.user.email, status: 'skipped' })).toBeGreaterThan(0);
  });
  it('silence never approves', async () => {
    const A = await mkStudio('Sl'), r = await mkReview(A.ctx), cyc = await ask(r.ctx, r.did, 1, [r.client.contact._id]);
    await (await col('reviewCycles')).updateOne({ _id: oid(cyc) }, { $set: { dueAt: new Date(Date.now() - 1000) } });
    const { overdueCycle } = await import('@/modules/proofing/review');
    await overdueCycle(cyc); await overdueCycle(cyc);
    expect((await (await col('reviewCycles')).findOne({ _id: oid(cyc) }))!.status).toBe('requested');
    expect(await (await col('notifications')).countDocuments({ userId: r.client.user._id, title: /Quá hạn duyệt/ })).toBe(1);
  });
  it('quiet hours wrap past midnight', () => {
    const at = (h: number) => new Date(Date.UTC(2026, 0, 1, h, 0));
    expect(quietDelay({ quietFrom: 22, quietTo: 7 }, 'UTC', at(23))).toBe(480);
    expect(quietDelay({ quietFrom: 22, quietTo: 7 }, 'UTC', at(12))).toBe(0);
  });
});
export { cctx, mctx };
