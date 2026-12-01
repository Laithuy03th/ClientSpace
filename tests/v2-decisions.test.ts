import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, cctx, code, col, key, mctx, mkReview, mkStudio, newVersion, oid, projectMember } from './helpers';
import * as C from '@/modules/decisions/consensus';
import * as E from '@/modules/decisions/evidence';
import * as X from '@/modules/decisions/scenario';
import * as L from '@/modules/decisions/release';
import * as A from '@/modules/decisions/authority';
import * as S from '@/modules/decisions/scope';
import * as J from '@/modules/decisions/journal';
import { parse } from '@/lib/validate';
import { createThread, decide, requestReview } from '@/modules/proofing/review';
import { authorizeAsset, loadAsset } from '@/modules/media/service';
import { confirmPayment, issueInvoice, saveInvoice, submitPayment } from '@/modules/invoices/service';
import { price } from '@/lib/money';
import { HANDLERS } from '@/modules/ops/handlers';
beforeAll(boot);

const pt = (x: number, y: number) => ({ type: 'point' as const, x, y });
async function world(name: string) {
  const st = await mkStudio(name), r = await mkReview(st.ctx), own = await mctx(st.owner, st.ws), m = await addMember(own, 'member'); await projectMember(own, r.project._id, m.user._id, 'contributor');
  const c2 = await addClient(own, r.orgId, [r.project._id], ['view', 'comment']);
  return { ...st, ...r, own, pid: String(r.project._id), maker: await mctx(m.user, st.ws), c2 };
}
const say = async (ctx: any, w: any, body: string, anchor: any = pt(0.4, 0.4), v = 1, visibility: 'client' | 'internal' = 'client') => (await createThread(ctx, { deliverableId: w.did, versionNumber: v, anchor, body, visibility, opKey: key() })).threadId;
const approve = async (w: any, v: number) => { const cy = await requestReview(w.own, { deliverableId: w.did, versionNumber: v, reviewers: [String(w.client.contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' } as any); await decide(w.client.ctx, { cycleId: cy, versionNumber: v, decision: 'approve', note: '', accept: true, opKey: key() }); };

describe('CNS consensus', () => {
  it('comments stay whole when grouped; intent instructs nobody; internal notes never join', async () => {
    const w = await world('Co'), a = await say(w.client.ctx, w, 'Logo to lên'), b = await say(w.c2.ctx, w, 'Logo nhỏ lại', pt(0.42, 0.42)), hid = await say(w.own, w, 'Nội bộ: khách hay đổi ý', pt(0.4, 0.4), 1, 'internal');
    await C.setIntent(w.c2.ctx, { threadId: b, intent: 'preference' }); expect(await code(C.setIntent(w.c2.ctx, { threadId: a, intent: 'change' }))).toBe('FORBIDDEN'); // not theirs
    expect((await (await col('threads')).findOne({ _id: oid(b) }))!.status).toBe('open'); expect(await (await col('reviewDecisions')).countDocuments({ workspaceId: w.ws._id })).toBe(0);
    expect(await code(C.createIssue(w.own, { deliverableId: w.did, threadIds: [a, hid], title: 'Cỡ logo', topic: 'logo' }))).toBe('VALIDATION_ERROR');
    const id = await C.createIssue(w.own, { deliverableId: w.did, threadIds: [a, b], title: 'Cỡ logo', topic: 'logo' }), x = (await (await col('feedbackIssues')).findOne({ _id: oid(id) }))!;
    expect(x.members.map((q) => [q.author, q.excerpt])).toEqual([[w.client.user.name, 'Logo to lên'], [w.c2.user.name, 'Logo nhỏ lại']]); expect(await (await col('comments')).countDocuments({ workspaceId: w.ws._id, deletedAt: null })).toBe(3);
    expect(await code(C.createIssue(w.own, { deliverableId: w.did, threadIds: [a], title: 'Lần nữa', topic: 'logo' }))).toBe('CONFLICT'); expect(await code(C.packetView(w.client.ctx, id))).toBe('NOT_FOUND'); // not shared yet
    await C.flagConflict(w.own, { id, value: 'confirmed', note: 'Hai ý trái nhau về cỡ logo' });
  });
  it('V209 different versions or places are never declared a certain conflict', async () => {
    const w = await world('Cv'), a = await say(w.client.ctx, w, 'To lên'); await newVersion(w.own, w.did); const b = await say(w.c2.ctx, w, 'Nhỏ lại', pt(0.4, 0.4), 2), id = await C.createIssue(w.own, { deliverableId: w.did, threadIds: [a, b], title: 'Cỡ', topic: 'logo' });
    expect(await code(C.flagConflict(w.own, { id, value: 'confirmed', note: 'trái nhau' }))).toBe('CONFLICT'); expect(await code(C.flagConflict(w.own, { id, value: 'suspected', note: 'có thể' }))).toBe('OK'); expect((await (await col('feedbackIssues')).findOne({ _id: oid(id) }))!.members.map((m) => m.versionNumber)).toEqual([1, 2]);
    expect(C.comparable({ versionNumber: 1, anchor: pt(0.1, 0.1) }, { versionNumber: 1, anchor: pt(0.9, 0.9) })).toBe(false); expect(C.comparable({ versionNumber: 1, anchor: { type: 'range', tMs: 0, endMs: 2000 } }, { versionNumber: 1, anchor: { type: 'time', tMs: 9000 } })).toBe(false); expect(C.comparable({ versionNumber: 1, anchor: { type: 'general' } }, { versionNumber: 1, anchor: { type: 'general' } })).toBe(false);
  });
  it('ballots advise, the owner binds once, the reason is kept, commenters learn it, production gets a closed list', async () => {
    const w = await world('Cd'), a = await say(w.client.ctx, w, 'Logo to lên'), b = await say(w.c2.ctx, w, 'Logo nhỏ lại'), id = await C.createIssue(w.own, { deliverableId: w.did, threadIds: [a, b], title: 'Cỡ logo', topic: 'logo' }); await C.flagConflict(w.own, { id, value: 'confirmed', note: 'trái nhau' });
    const commit = (o: object = {}) => C.commitFeedback(w.own, { deliverableId: w.did, number: 1, summary: 'Làm theo phương án đã chốt', issueIds: [id], threadIds: [], opKey: key(), ...o }); expect(await code(commit())).toBe('CONFLICT');
    await C.sendPacket(w.own, { id, question: 'Logo rộng bao nhiêu?', options: [{ label: 'Rộng 160 px', consequence: 'Ngắn tiêu đề' }, { label: 'Giữ 120 px', consequence: '' }], recommendation: 'Nên 160', dueAt: null });
    await C.ballot(w.c2.ctx, { id, key: 'B', note: 'Nhỏ đẹp hơn' }); let x = (await (await col('feedbackIssues')).findOne({ _id: oid(id) }))!; expect([x.status, x.ballots.length, x.decisionId]).toEqual(['packet', 1, null]); // advice decides nothing
    const dec = (ctx: any, o: object = {}) => C.decideIssue(ctx, { id, rev: x.rev, key: 'A', rationale: 'Biển đứng xa 5 mét vẫn đọc được', confirm: true, opKey: key(), ...o });
    expect(await code(dec(w.c2.ctx))).toBe('FORBIDDEN'); expect(await code(C.decideIssue(w.own as any, { id, rev: x.rev, key: 'A', rationale: 'studio chốt hộ', confirm: true, opKey: key() }))).toBe('FORBIDDEN'); expect(await code(dec(w.client.ctx, { rev: x.rev - 1 }))).toBe('CONFLICT');
    const r = await Promise.all([code(dec(w.client.ctx)), code(dec(w.client.ctx, { key: 'B' }))]); expect(r.sort()).toEqual(['CONFLICT', 'OK']);
    x = (await (await col('feedbackIssues')).findOne({ _id: oid(id) }))!; const d = (await (await col('decisionRecords')).findOne({ _id: x.decisionId! }))!; expect([x.status, d.authority.kind, d.sources.length, (await (await col('decisionRecords')).countDocuments({ workspaceId: w.ws._id }))]).toEqual(['decided', 'client', 2, 1]);
    expect(await (await col('notifications')).countDocuments({ userId: w.c2.user._id, dedupeKey: { $regex: '^issue-dec:' } })).toBe(1); expect((await C.packetView(w.c2.ctx, id)).decision!.rationale).toContain('5 mét'); expect(await (await col('comments')).countDocuments({ workspaceId: w.ws._id, deletedAt: null })).toBe(2);
    expect(await commit()).toEqual({ number: 1, amends: false }); expect(await commit({ issueIds: [], threadIds: [await say(w.client.ctx, w, 'Thêm ý')], summary: 'Bổ sung sau' })).toEqual({ number: 2, amends: true }); expect(await code(C.commitFeedback(w.maker, { deliverableId: w.did, number: 1, summary: 'Tự giao', issueIds: [id], threadIds: [], opKey: key() }))).toBe('FORBIDDEN');
  });
  it('a topic owner excludes other approvers; reminders are capped and never decide', async () => {
    const w = await world('Co2'), c3 = await addClient(w.own, w.orgId, [w.project._id], ['view', 'comment', 'approve']); await A.setOwner(w.own, { projectId: w.pid, topic: 'logo', contactId: String(c3.contact._id) });
    const a = await say(w.client.ctx, w, 'To'), id = await C.createIssue(w.own, { deliverableId: w.did, threadIds: [a], title: 'Cỡ logo', topic: 'logo' }); await C.sendPacket(w.own, { id, question: 'Chọn cỡ nào?', options: [{ label: 'A to', consequence: '' }, { label: 'B nhỏ', consequence: '' }], recommendation: '', dueAt: null }); const rev = (await (await col('feedbackIssues')).findOne({ _id: oid(id) }))!.rev;
    expect(await code(C.decideIssue(w.client.ctx, { id, rev, key: 'A', rationale: 'theo ý tôi', confirm: true, opKey: key() }))).toBe('FORBIDDEN'); expect(await (await col('notifications')).countDocuments({ userId: w.client.user._id, dedupeKey: { $regex: '^issue:' } })).toBe(0);
    expect([await code(C.remindIssue(w.own, { id })), await code(C.remindIssue(w.own, { id }))]).toEqual(['OK', 'RATE_LIMITED']); expect((await (await col('feedbackIssues')).findOne({ _id: oid(id) }))!.status).toBe('packet');
    const s = await C.saveSession(w.own, { id: null, projectId: w.pid, title: 'Họp duyệt', at: null, agenda: ['Cỡ logo'], attendees: ['Mai', 'Khách: Lan'] }); await C.closeSession(w.own, { id: s, minutes: 'Đã xem', present: ['Lan'], done: ['a0'], outcomes: { a0: 'Chờ chị chốt trong hộp quyết định' } }); expect((await (await col('feedbackIssues')).findOne({ _id: oid(id) }))!.status).toBe('packet'); expect(await code(C.closeSession(w.own, { id: s, minutes: '', present: [], done: [], outcomes: {} }))).toBe('CONFLICT');
  });
});
describe('DIF evidence', () => {
  it('V210/V213 a claim is not acceptance; each version starts unchecked; the maker cannot pass their own work', async () => {
    const w = await world('Ev'), a = await say(w.client.ctx, w, 'Đổi hotline thành 0900'); await say(w.client.ctx, w, 'Sao lại màu này?', pt(0.1, 0.1)).then((t) => C.setIntent(w.client.ctx, { threadId: t, intent: 'question' })); await newVersion(w.own, w.did);
    let m = await E.matrix(w.own, w.did, 2); expect(m.rows.map((r) => [r.kind, r.result, r.claim])).toEqual([['thread', 'not_checked', null]]); // the question is not a fix to verify
    const row = m.rows[0]; await E.claim(w.maker, { id: String(row._id), rev: row.rev, claim: 'done', note: 'Đã đổi', regions: [{ anchor: pt(0.4, 0.4), note: '' }], keepOut: [] });
    m = await E.matrix(w.own, w.did, 2); expect([m.rows[0].claim, m.rows[0].result, (await (await col('threads')).findOne({ _id: oid(a) }))!.status]).toEqual(['done', 'not_checked', 'open']);
    const cf = (ctx: any, o: object = {}) => E.confirm(ctx, { id: String(row._id), rev: m.rows[0].rev, result: 'pass', method: 'manual_view', coverage: '', note: '', ...o }); expect(await code(cf(w.maker))).toBe('FORBIDDEN'); expect(await code(cf(w.c2.ctx))).toBe('FORBIDDEN');
    expect(await code(cf(w.client.ctx, { result: 'pass', method: 'sampled_frames' }))).toBe('VALIDATION_ERROR'); // V212: sampling must say what it covered
    await cf(w.client.ctx); m = await E.matrix(w.own, w.did, 2); expect(m.rows[0].result).toBe('pass'); expect((await (await col('deliverables')).findOne({ _id: oid(w.did) }))!.status).not.toBe('approved');
    await say(w.client.ctx, w, 'Đổi hotline lần nữa', pt(0.4, 0.4), 2); await newVersion(w.own, w.did); const m3 = await E.matrix(w.own, w.did, 3); expect(m3.rows.every((r) => r.result === 'not_checked')).toBe(true);
  });
  it('an agreed requirement is checked again on every version, and reopened when its text moves on', async () => {
    const w = await world('Rq'), rid = await S.saveRequirement(w.own, parse(S.requirementInput, { projectId: w.pid, text: 'Logo rộng 120 px', criteria: 'Rộng 120 px' })), bid = await S.saveBaseline(w.own, parse(S.baselineInput, { projectId: w.pid, items: [{ key: '', name: 'Poster', format: '', quantity: 1, durationSec: null, languages: '', license: '' }], requirementIds: [rid], revisionCap: 2 })); await S.sendBaseline(w.own, { id: bid }); await S.decideBaseline(w.client.ctx, { id: bid, rev: 1, accept: true, confirm: true, note: '', opKey: key() });
    let m = await E.matrix(w.own, w.did, 1); const r = m.rows.find((x) => x.kind === 'requirement')!; await E.confirm(w.client.ctx, { id: String(r._id), rev: r.rev, result: 'pass', method: 'manual_view', coverage: '', note: '' });
    await newVersion(w.own, w.did); m = await E.matrix(w.own, w.did, 2); const r2 = m.rows.find((x) => x.kind === 'requirement')!; expect([r2.result, r2.needsReconfirm, r2.before]).toEqual(['not_checked', true, { version: 1, result: 'pass' }]);
    await E.confirm(w.client.ctx, { id: String(r2._id), rev: r2.rev, result: 'pass', method: 'side_by_side', coverage: '', note: '' }); await (await col('scopeBaselines')).updateOne({ _id: oid(bid) }, { $set: { 'requirements.0.revision': 2, 'requirements.0.text': 'Logo rộng 160 px' } });
    m = await E.matrix(w.own, w.did, 2); const r3 = m.rows.find((x) => x.kind === 'requirement')!; expect([r3.result, r3.needsReconfirm, r3.label]).toEqual(['not_checked', true, 'YC-1 · Logo rộng 160 px']);
  });
  it('V211 pixel and text hints stay suggestions; internal rows stay internal', async () => {
    const w = await world('Hn'); await say(w.client.ctx, w, 'Đổi giá'); await say(w.own, w, 'Nội bộ: giá sai', pt(0.2, 0.2), 1, 'internal'); await newVersion(w.own, w.did); const m = await E.matrix(w.own, w.did, 2), pub = m.rows.find((r) => r.visibility === 'client')!, hid = m.rows.find((r) => r.visibility === 'internal')!;
    expect((await E.matrix(w.client.ctx, w.did, 2)).rows.map((r) => String(r._id))).toEqual([String(pub._id)]); expect(await code(E.confirm(w.client.ctx, { id: String(hid._id), rev: 0, result: 'pass', method: 'manual_view', coverage: '', note: '' }))).toBe('NOT_FOUND');
    expect((await E.suggest(w.own, { id: String(pub._id), changedRatio: 0.4, outsideRatio: 0.3, aligned: true, note: '' })).note).toContain('ngoài vùng'); expect((await E.suggest(w.own, { id: String(pub._id), changedRatio: 0, outsideRatio: 0, aligned: false, note: '' })).note).toContain('chưa so được');
    const t = await E.textCheck(w.own, { id: String(pub._id), expected: 'Giá 45.000đ\nMở 6:30', found: 'GIÁ  45.000đ hôm nay' }); expect(t.missing).toEqual(['Mở 6:30']); const row = (await (await col('evidenceItems')).findOne({ _id: pub._id }))!; expect([row.result, row.suggested!.result]).toEqual(['not_checked', 'fail']);
  });
});
describe('SIM scenario', () => {
  const P = (o: object = {}): X.Person => ({ userId: 'u', name: 'An', weeklyMinutes: 2400, costMinor: 200_000, billMinor: null, currency: 'VND', bookedMinutes: 0, unestimated: 0, ...o }), cal: X.Calendar = { start: '2026-12-07', workDays: [1, 2, 3, 4, 5], holidays: ['2026-12-08'], timezone: 'Asia/Ho_Chi_Minh' };
  const W = (low: number | null, high: number | null, o: object = {}): X.Work => ({ label: 'w', userId: 'u', low, high, afterPrev: false, ...o }), Cs = (o: object = {}): X.Case => ({ key: 'A', name: 'A', fee: 5_000_000, currency: 'VND', external: 0, externalCurrency: 'VND', work: [W(480, 960)], ...o });
  it('range arithmetic, holidays, booked time and sequence', () => {
    const r = X.compute(Cs(), [P()], cal); expect([r.cost.VND, r.marginLow, r.marginHigh, r.finishLow, r.finishHigh]).toEqual([{ low: 1_600_000, high: 3_200_000 }, 1_800_000, 3_400_000, '2026-12-07', '2026-12-09']); // the 8th is a holiday
    expect(X.compute(Cs(), [P({ bookedMinutes: 960 })], cal).finishLow).toBe('2026-12-10'); const two = [P(), P({ userId: 'v', name: 'Bo' })]; expect(X.compute(Cs({ work: [W(480, 480), W(480, 480)] }), two, cal).finishHigh).toBe('2026-12-09'); expect(X.compute(Cs({ work: [W(480, 480), W(480, 480, { userId: 'v' })] }), two, cal).finishHigh).toBe('2026-12-07'); expect(X.compute(Cs({ work: [W(480, 480), W(480, 480, { userId: 'v', afterPrev: true })] }), two, cal).finishHigh).not.toBe('2026-12-07');
  });
  it('V218 missing hours, rate or person gives unknown with a reason; never zero, never a probability', () => {
    for (const [c, p, why] of [[Cs({ work: [W(null, null)] }), P(), 'khoảng giờ'], [Cs(), P({ costMinor: null }), 'đơn giá'], [Cs({ work: [W(60, 60, { userId: null })] }), P(), 'người làm'], [Cs({ work: [] }), P(), 'Chưa nhập']] as const) { const r = X.compute(c as X.Case, [p as X.Person], cal); expect([r.marginLow, r.marginHigh]).toEqual([null, null]); expect(r.missing.join(' ')).toContain(why); expect(JSON.stringify(r)).not.toMatch(/P9\d|confidence|prob/i); }
    const n = X.compute(Cs(), [P({ weeklyMinutes: null })], cal); expect([n.finishLow, n.marginLow]).toEqual([null, 1_800_000]);
  });
  it('V219 currencies are never added together', () => { const r = X.compute(Cs({ external: 10_000, externalCurrency: 'USD' }), [P()], cal); expect(Object.keys(r.cost).sort()).toEqual(['USD', 'VND']); expect([r.marginLow, r.marginHigh]).toEqual([null, null]); expect(r.missing.join()).toContain('nhiều loại tiền'); });
  it('a run writes only its own snapshot, internal only, and goes stale when the data moves', async () => {
    const w = await world('Sc'); await (await col('memberships')).updateMany({ workspaceId: w.ws._id }, { $set: { weeklyHours: 40 } }); await (await col('rateCards')).insertOne({ _id: oid('d'.repeat(24)), workspaceId: w.ws._id, userId: w.maker.user._id, billRateMinor: 400000, costRateMinor: 200000, currency: 'VND', from: new Date(), by: w.owner._id, createdAt: new Date(), updatedAt: new Date() } as any);
    const before = [await (await col('tasks')).countDocuments({ workspaceId: w.ws._id }), (await (await col('projects')).findOne({ _id: w.project._id }))!.updatedAt], id = await X.run(w.own, parse(X.scenarioInput, { projectId: w.pid, title: 'Thêm bản dọc', start: '2026-12-07', cases: [{ name: 'A', fee: '5.000.000', work: [{ label: 'Dựng', userId: String(w.maker.user._id), low: '4', high: '6' }] }] }));
    expect([await (await col('tasks')).countDocuments({ workspaceId: w.ws._id }), (await (await col('projects')).findOne({ _id: w.project._id }))!.updatedAt]).toEqual(before); const s = await X.loadScenario(w.own, id); expect(s.method).toBe('range-v1'); expect(await X.revalidate(w.own, s)).toEqual([]);
    expect(await code(X.loadScenario(w.maker, id))).toBe('FORBIDDEN'); expect(await code(X.scenarios(w.client.ctx as any, w.project._id))).toBe('FORBIDDEN');
    await (await col('memberships')).updateOne({ workspaceId: w.ws._id, userId: w.maker.user._id }, { $set: { weeklyHours: 10 } }); expect((await X.revalidate(w.own, s)).join()).toContain('giờ làm'); expect(await code(X.applyScenario(w.own, { id, caseKey: 'A', offerId: 'a'.repeat(24), optionKey: 'A' }))).toBe('CONFLICT');
    expect((await X.accuracy(w.own)).every((g) => g.enough || g.median === null)).toBe(true);
  });
});
describe('REL release', () => {
  const bundle = async (w: any, o: object = {}) => L.saveBundle(w.own, parse(L.bundleInput, { projectId: w.pid, title: 'Bàn giao poster', deliverableIds: [w.did], required: ['rights'], ...o })), rev = async (id: string) => (await (await col('releaseBundles')).findOne({ _id: oid(id) }))!.rev, pub = async (w: any, id: string) => L.publish(w.own, { id, rev: await rev(id), opKey: key() });
  it('V220 required unknown or unpaid keeps it shut; the request cannot loosen the stored policy; original stays locked', async () => {
    const w = await world('Re'), inv = await saveInvoice(w.own, { id: null, orgId: String(w.orgId), projectId: w.pid, title: 'Đợt cuối', dueAt: '2027-01-10', notes: '' } as any, price({ lines: [{ description: 'x', qtyMilli: 1000, unitMinor: 1_000_000 }], discount: { type: 'none', value: 0 }, taxBp: 0, currency: 'VND' })); await issueInvoice(w.own, { id: inv }); await L.setReleaseOnly(w.own, { projectId: w.pid, on: true });
    const id = await bundle(w, { invoiceIds: [inv] }); expect(await code(pub(w, id))).toBe('CONFLICT'); await approve(w, 1); const id2 = id; await L.saveBundle(w.own, parse(L.bundleInput, { id: id2, projectId: w.pid, title: 'Bàn giao poster', deliverableIds: [w.did], required: [], invoiceIds: [inv] })); // "required: []" still keeps approval and payment
    expect((await (await col('releaseBundles')).findOne({ _id: oid(id2) }))!.policy.required.sort()).toEqual(['approval', 'payment']); await L.saveBundle(w.own, parse(L.bundleInput, { id: id2, projectId: w.pid, title: 'Bàn giao poster', deliverableIds: [w.did], required: ['rights'], invoiceIds: [inv] }));
    const gs = L.gates((await (await col('releaseBundles')).findOne({ _id: oid(id2) }))!); expect((await gs).filter((g) => g.state !== 'pass' && g.required).map((g) => g.key)).toEqual(['payment', 'rights']);
    await submitPayment(w.client.ctx, { invoiceId: inv, amount: '1000000', note: '', evidenceAssetId: null, opKey: key() } as any); expect(await code(pub(w, id2))).toBe('CONFLICT'); // a claim is not a payment
    const asset = String((await (await col('assetVersions')).findOne({ deliverableId: oid(w.did), number: 1 }))!.assetId), orig = () => code(async () => authorizeAsset(w.client.ctx, await loadAsset(asset), 'original', true)); expect(await orig()).toBe('FORBIDDEN');
    await confirmPayment(w.own, { paymentId: null, invoiceId: inv, amount: '1000000', receivedAt: new Date().toISOString().slice(0, 10), bankRef: 'R' + key(), reason: '', method: 'bank_transfer', opKey: key() } as any); expect(await code(pub(w, id2))).toBe('CONFLICT'); // rights still unknown
    await L.declareRights(w.own, parse(L.rightsInput, { projectId: w.pid, label: 'Ảnh nền', claimant: 'Studio', source: 'Tự vẽ', license: 'Toàn quyền in và đăng' })); expect(await pub(w, id2)).toEqual({ number: 1 }); expect(await orig()).toBe('OK');
    // Rights withdrawn later: access is a live policy; the published record is untouched.
    const r = (await L.rights(w.own, w.project._id))[0]; await L.revokeRights(w.own, { id: String(r._id) }); expect(await orig()).toBe('FORBIDDEN'); expect((await (await col('releaseBundles')).findOne({ _id: oid(id2) }))!.gatesAtPublish.find((g) => g.key === 'rights')!.state).toBe('pass');
  });
  it('V221/V223 the manifest decides, receipts claim no more than they know', async () => {
    const w = await world('Rc'), z = await world('Rz'); await approve(w, 1); const id = await bundle(w, { required: [] }); await pub(w, id); await approve(z, 1); const idz = await bundle(z, { required: [] }); await pub(z, idz);
    expect(await code(L.grantLine(w.client.ctx, { bundleId: idz, lineKey: 'l1' }))).toBe('NOT_FOUND'); expect(await code(L.grantLine(w.client.ctx, { bundleId: id, lineKey: 'l9' }))).toBe('NOT_FOUND');
    await L.grantLine(w.client.ctx, { bundleId: id, lineKey: 'l1' }); await L.markStarted(w.client.ctx, { bundleId: id, lineKey: 'l1' }); const rs = await L.receipts(w.own, oid(id)); expect(rs.map((r) => r.kind).sort()).toEqual(['download_started', 'url_issued']); expect(rs.some((r) => r.kind === 'acknowledged')).toBe(false); expect(rs.find((r) => r.kind === 'download_started')!.limits).toContain('chưa đủ');
    expect(await code(L.acknowledge(w.c2.ctx, { id, confirm: true, opKey: key() }))).toBe('FORBIDDEN'); const k = key(); await L.acknowledge(w.client.ctx, { id, confirm: true, opKey: k }); await L.acknowledge(w.client.ctx, { id, confirm: true, opKey: k }); expect((await L.receipts(w.own, oid(id))).filter((r) => r.kind === 'acknowledged')).toHaveLength(1);
    const x = await L.manifestExport(w.client.ctx, id); expect([x.matchesPublished, L.verifyManifest(x.digest, x.signature), L.verifyManifest(x.digest, 'nope')]).toEqual([true, true, false]); expect(x.trust).toContain('không phải'); expect(JSON.stringify(x)).not.toMatch(/https?:\/\//);
    await (await col('releaseBundles')).updateOne({ _id: oid(id) }, { $set: { 'lines.0.bytes': 1 } }); expect((await L.manifestExport(w.own, id)).matchesPublished).toBe(false);
  });
  it('V222 a newer bundle supersedes: history and receipts stay, the old one stops granting, another version is not the approved one', async () => {
    const w = await world('Rs'); await approve(w, 1); const a = await bundle(w, { required: [] }); await pub(w, a); await L.grantLine(w.client.ctx, { bundleId: a, lineKey: 'l1' }); await newVersion(w.own, w.did); const b = await bundle(w, { required: [], supersedes: a }); expect(await code(pub(w, b))).toBe('CONFLICT'); // v2 is not approved
    await approve(w, 2); await L.saveBundle(w.own, parse(L.bundleInput, { id: b, projectId: w.pid, title: 'Bản mới', deliverableIds: [w.did], required: [], supersedes: a })); await pub(w, b);
    const old = (await (await col('releaseBundles')).findOne({ _id: oid(a) }))!; expect([old.status, String(old.supersededBy), old.lines[0].versionNumber]).toEqual(['superseded', b, 1]); expect((await L.receipts(w.own, oid(a)))).toHaveLength(1); expect(await code(L.grantLine(w.client.ctx, { bundleId: a, lineKey: 'l1' }))).toBe('CONFLICT'); expect((await L.bundles(w.client.ctx, w.project._id)).map((x) => x.status)).toEqual(['published', 'superseded']);
    while ((await (await col('jobs')).countDocuments({ workspaceId: w.ws._id, type: 'event.project', status: 'pending' })) > 0) { const { runJobs } = await import('@/modules/ops/jobs'); await runJobs(HANDLERS, { max: 100 }); } expect((await J.replayCheck(w.own, { projectId: w.pid })).same).toBe(true);
  });
  it('names: no collision is hidden, the asset keeps its identity; rights reminders fire once', async () => {
    expect(L.fileName('{project}-{title}-{v}', { project: 'Rừng Mây', title: 'Poster đẹp', version: 3, format: 'jpg', number: 1 })).toBe('Rung-May-Poster-dep-v3.jpg'); expect(L.collisions(['A.jpg', 'a.jpg', 'b.jpg'])).toEqual(['a.jpg']);
    const w = await world('Rn'); await approve(w, 1); const before = (await (await col('mediaAssets')).find({ workspaceId: w.ws._id }).toArray()).map((a) => a.publicId); await bundle(w, { required: [], pattern: 'giao-{title}' }); expect((await (await col('mediaAssets')).find({ workspaceId: w.ws._id }).toArray()).map((a) => a.publicId)).toEqual(before);
    await L.declareRights(w.own, parse(L.rightsInput, { projectId: w.pid, label: 'Nhạc', claimant: 'Studio', license: '1 năm', expiresAt: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10) })); await L.remindRights(); await L.remindRights(); expect(await (await col('notifications')).countDocuments({ workspaceId: w.ws._id, dedupeKey: { $regex: '^rights:' }, userId: w.owner._id })).toBeLessThanOrEqual(1); expect((await cctx(w.client.user, w.ws))).not.toBeNull();
  });
});
