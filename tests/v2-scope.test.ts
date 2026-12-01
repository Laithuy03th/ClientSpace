import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, code, col, key, mkProject, mkReview, mkStudio, oid, projectMember, cctx, mctx } from './helpers';
import * as S from '@/modules/decisions/scope';
import * as O from '@/modules/decisions/offers';
import * as A from '@/modules/decisions/authority';
import * as G from '@/modules/decisions/graph';
import * as J from '@/modules/decisions/journal';
import * as R from '@/modules/decisions/records';
import { parse } from '@/lib/validate';
import { createThread } from '@/modules/proofing/review';
import { revokeContact } from '@/modules/clients/service';
import { HANDLERS } from '@/modules/ops/handlers';
import { runJobs } from '@/modules/ops/jobs';
beforeAll(boot);

const item = (name: string, o: object = {}) => ({ key: '', name, format: 'Ngang 16:9', quantity: 1, durationSec: 30, languages: 'vi', license: '', ...o });
/** A studio with a project, an approving billing contact and an accepted first baseline. */
async function world(name: string, o: { budgetHours?: number } = {}) {
  const st = await mkStudio(name), p = await mkProject(st.ctx), c = await addClient(p.o, p.orgId, [p.project._id], ['view', 'comment', 'approve'], true), pid = String(p.project._id);
  const m = await addMember(p.o, 'member'); await projectMember(p.o, p.project._id, m.user._id, 'contributor');
  await (await col('memberships')).updateMany({ workspaceId: st.ws._id }, { $set: { weeklyHours: o.budgetHours ?? 40 } });
  const own = await mctx(st.owner, st.ws);
  const rid = await S.saveRequirement(own, parse(S.requirementInput, { projectId: pid, text: 'Phim 30 giây có lời tiếng Việt', criteria: 'Đúng 30 giây, sai số dưới 1 giây\nPhụ đề 2 dòng', visibility: 'client' }));
  const bid = await S.saveBaseline(own, parse(S.baselineInput, { projectId: pid, items: [item('Phim ngang')], requirementIds: [rid], revisionCap: 2, deadline: '' })); await S.sendBaseline(own, { id: bid });
  const b = (await (await col('scopeBaselines')).findOne({ _id: oid(bid) }))!; await S.decideBaseline(c.ctx, { id: bid, rev: b.rev, accept: true, confirm: true, note: '', opKey: key() });
  return { ...st, own, pid, project: p.project, orgId: p.orgId, c, m, rid, bid };
}
const due = (d: number) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const options = (x: object = {}) => [
  { name: 'Giữ lịch', intent: 'keep_date', outputs: 'Thêm bản dọc, giữ phần kết', items: [{ ...item('Phim ngang'), key: 'i1' }, item('Bản dọc', { format: 'Dọc 9:16' })], fee: '4.000.000', dueAt: due(20), effortLow: '4', effortHigh: '6', conditions: 'Chốt trước thứ Sáu', tradeoff: 'Không đổi đoạn kết', work: 'Dựng bản dọc\nXuất tệp', capacityPolicy: 'must_fit', ...x },
  { name: 'Làm hết', intent: 'expand', outputs: 'Bản dọc, vuông và kết mới', items: [{ ...item('Phim ngang'), key: 'i1', durationSec: 45 }, item('Bản dọc'), item('Bản vuông')], fee: '9.000.000', dueAt: due(30), effortLow: '12', effortHigh: '16', conditions: '', tradeoff: '', work: 'Kết mới', waived: '1.000.000', waiveReason: 'Khách lâu năm', goodwill: '2' },
];
async function offer(w: Awaited<ReturnType<typeof world>>, x: object = {}) {
  const id = await O.saveOffer(w.own, parse(O.offerInput, { projectId: w.pid, title: 'Thêm bản dọc và vuông', ask: 'Cho thêm bản dọc, bản vuông, đổi kết.', assumptions: 'Dùng lại phần quay cũ', expiresAt: due(10), options: options(x) }));
  await O.classify(w.own, { id, value: 'out_of_scope', reason: 'Không có trong phạm vi r1' }); await O.sendOffer(w.own, { id });
  return { id, rev: (await (await col('changeOffers')).findOne({ _id: oid(id) }))!.rev };
}
const accept = (w: any, o: { id: string; rev: number }, k = 'A', x: object = {}) => O.acceptOption(w.c.ctx, { id: o.id, rev: o.rev, optionKey: k, confirm: true, note: '', opKey: key(), ...x });
const count = async (c: any, w: any, q: object = {}) => (await col(c)).countDocuments({ workspaceId: w.ws._id, ...q } as any);

describe('DGR requirements and baseline', () => {
  it('vague text is flagged, every edit is a revision, and only an accepted baseline is active', async () => {
    const w = await world('Dg');
    expect(S.unclearReasons('Logo đẹp và nổi bật', [])).not.toEqual([]); expect(S.unclearReasons('Logo', ['Rộng tối thiểu 120 px'])).toEqual([]);
    const id = await S.saveRequirement(w.own, parse(S.requirementInput, { projectId: w.pid, text: 'Logo nổi bật hơn', criteria: '' })), R0 = await col('requirements');
    expect((await R0.findOne({ _id: oid(id) }))!.status).toBe('needs_clarity');
    await S.saveRequirement(w.own, parse(S.requirementInput, { id, projectId: w.pid, revision: 1, text: 'Logo rộng hơn', criteria: 'Rộng ít nhất 120 px', reason: 'Làm rõ' })); expect((await R0.findOne({ _id: oid(id) }))!.status).toBe('active');
    expect(await code(S.saveRequirement(w.own, parse(S.requirementInput, { id, projectId: w.pid, revision: 1, text: 'Bản cũ ghi đè', criteria: 'x 1' })))).toBe('CONFLICT'); // stale tab
    expect((await S.requirementHistory(w.own, id)).map((x) => x.revision)).toEqual([2, 1]);
    const b = (await (await col('scopeBaselines')).findOne({ _id: oid(w.bid) }))!; expect([b.status, b.acceptance!.capability, b.requirements[0].revision]).toEqual(['active', 'approver', 1]);
    // Later edits do not rewrite what was agreed; an agreed requirement cannot be quietly removed.
    await S.saveRequirement(w.own, parse(S.requirementInput, { id: w.rid, projectId: w.pid, revision: 1, text: 'Phim 45 giây có lời tiếng Việt', criteria: 'Đúng 45 giây' })); expect((await (await col('scopeBaselines')).findOne({ _id: oid(w.bid) }))!.requirements[0].text).toContain('30 giây');
    expect(await code(S.withdrawRequirement(w.own, { id: w.rid, reason: 'x' }))).toBe('CONFLICT'); expect(await code(S.saveBaseline(w.own, parse(S.baselineInput, { projectId: w.pid, items: [item('Khác')], requirementIds: [], revisionCap: 1 })))).toBe('CONFLICT');
  });
  it('V229 imported scope is labelled unconfirmed, has no acceptance, and cannot carry an offer', async () => {
    const st = await mkStudio('Lg'), r = await mkReview(st.ctx), own = await mctx(st.owner, st.ws), id = await S.importBaseline(own, { projectId: String(r.project._id) }), b = (await (await col('scopeBaselines')).findOne({ _id: oid(id) }))!;
    expect([b.unconfirmed, b.origin, b.acceptance ?? null, b.status]).toEqual([true, 'legacy', null, 'draft']);
    expect((await (await col('domainEvents')).findOne({ aggregateId: b._id }))!).toMatchObject({ actorKind: 'import', imported: true });
    expect(await code(O.saveOffer(own, parse(O.offerInput, { projectId: String(r.project._id), title: 'Thêm', ask: 'Thêm một bản', options: options() })))).toBe('CONFLICT');
  });
  it('the studio cannot accept for the client; money and topic owners are respected', async () => {
    const w = await world('Au'), c2 = await addClient(w.own, w.orgId, [w.project._id], ['view', 'comment', 'approve']), o = await offer(w);
    expect(await code(O.acceptOption(w.own as any, { id: o.id, rev: o.rev, optionKey: 'A', confirm: true, note: '', opKey: key() }))).toBe('FORBIDDEN');
    expect(await code(accept({ c: c2 }, o))).toBe('FORBIDDEN'); // no billing right, the option costs money
    await (await col('clientContacts')).updateOne({ _id: c2.contact._id }, { $set: { billing: true } });
    await A.setOwner(w.own, { projectId: w.pid, topic: 'scope', contactId: String(c2.contact._id) });
    expect(await code(accept(w, o))).toBe('FORBIDDEN'); // someone else owns this topic now
    // V208: a delegate whose time is over keeps the tab but not the right.
    const c2x = await cctx(c2.user, w.ws); await A.delegate(c2x, { projectId: w.pid, topic: 'scope', contactId: String(w.c.contact._id), days: 1 });
    await (await col('decisionGrants')).updateOne({ workspaceId: w.ws._id, kind: 'delegate' }, { $set: { expiresAt: new Date(Date.now() - 1000) } }); expect(await code(accept(w, o))).toBe('FORBIDDEN');
    await (await col('decisionGrants')).updateOne({ workspaceId: w.ws._id, kind: 'delegate' }, { $set: { expiresAt: new Date(Date.now() + 1e6) } }); expect(await code(accept(w, o))).toBe('OK');
    expect((await (await col('changeOffers')).findOne({ _id: oid(o.id) }))!.acceptance!.capability).toBe('delegate:scope');
    expect(await code(A.delegate(w.c.ctx, { projectId: w.pid, topic: 'scope', contactId: String(c2.contact._id), days: 5 }))).toBe('FORBIDDEN'); // a delegate cannot pass it on
  });
});
describe('SCP offers', () => {
  it('structured delta; classification is a person’s; unclear or unchecked promises cannot be sent', async () => {
    const w = await world('De'), base = (await S.activeBaseline(w.ws._id, w.project._id))!;
    expect(S.delta(base.items, [{ ...base.items[0], durationSec: 45, languages: ['vi', 'en'] }, { key: 'z', name: 'Bản dọc', format: '9:16', quantity: 2, durationSec: null, languages: [], license: '' }]).map((d) => d.field)).toEqual(['durationSec', 'languages', 'added']);
    expect(S.delta(base.items, [])[0].field).toBe('removed'); expect(S.delta(base.items, S.withKeys([{ key: '', name: 'Khác hẳn', format: '', quantity: 1, durationSec: null, languages: [], license: '' }], base.items.map((x) => x.key))).map((d) => d.field)).toEqual(['added', 'removed']); // replaced, not renamed expect(S.delta(base.items, base.items)).toEqual([]);
    const id = await O.saveOffer(w.own, parse(O.offerInput, { projectId: w.pid, title: 'Thêm bản', ask: 'Thêm bản dọc', options: options() }));
    expect(await code(O.sendOffer(w.own, { id }))).toBe('CONFLICT'); await O.classify(w.own, { id, value: 'unclear', reason: 'Chưa rõ kích thước' }); expect(await code(O.sendOffer(w.own, { id }))).toBe('CONFLICT');
    // A promised date needs known capacity unless the studio takes responsibility for it.
    await (await col('memberships')).updateMany({ workspaceId: w.ws._id }, { $unset: { weeklyHours: 1 } });
    await O.saveOffer(w.own, parse(O.offerInput, { id, projectId: w.pid, title: 'Thêm bản', ask: 'Thêm bản dọc', options: options() })); await O.classify(w.own, { id, value: 'out_of_scope', reason: 'Ngoài phạm vi' }); expect(await code(O.sendOffer(w.own, { id }))).toBe('CONFLICT');
    expect(await code(async () => O.saveOffer(w.own, parse(O.offerInput, { projectId: w.pid, title: 'Giảm', ask: 'Giảm giá nhé', options: options({ waived: '500.000', waiveReason: '' }) })))).toBe('VALIDATION_ERROR');
  });
  it('V217 the client shape carries no hours, cost, waiver or capacity, whatever the caller does', async () => {
    const w = await world('Cl'), o = await offer(w), raw = (await (await col('changeOffers')).findOne({ _id: oid(o.id) }))!, dto = JSON.stringify(O.offerForClient(raw));
    for (const bad of ['effort', 'waive', 'Khách lâu năm', 'goodwill', 'capacity', 'freeMinutes', 'external', 'cost', 'margin', 'assumptions', 'work']) expect(dto).not.toContain(bad);
    expect((await O.offerInternals(w.own, raw)).rows[0].costLow).toBeNull(); // no rate entered: unknown, never zero
    await (await col('rateCards')).insertOne({ _id: oid('a'.repeat(24)), workspaceId: w.ws._id, userId: w.m.user._id, billRateMinor: 400000, costRateMinor: 200000, currency: 'VND', from: new Date(), by: w.owner._id, createdAt: new Date(), updatedAt: new Date() } as any);
    const x = (await O.offerInternals(w.own, raw)).rows[0]; expect([x.costLow, x.costHigh, x.marginLow, x.marginHigh]).toEqual([800000, 1200000, 2800000, 3200000]);
    expect((await O.offerInternals(w.m.ctx, raw)).canCost).toBe(false);
  });
  it('acceptance makes one baseline, one change request, one invoice draft, the tasks, a decision and the journal, once', async () => {
    const w = await world('Ac'), o = await offer(w), k = key(), body = { opKey: k };
    const r = await accept(w, o, 'A', body); expect(r.baselineRevision).toBe(2); expect(await accept(w, o, 'A', body)).toEqual(r); // same key, same answer
    expect(await code(accept(w, o, 'B', body))).toBe('CONFLICT'); // V235 same key, other payload
    expect([await count('scopeBaselines', w, { status: 'active' }), await count('changeRequests', w), await count('studioInvoices', w, { kind: 'change' }), await count('tasks', w, { opKey: { $exists: true } }), await count('decisionRecords', w), await count('milestones', w, { changeRequestId: { $exists: true } })]).toEqual([1, 1, 1, 2, 1, 1]);
    const inv = (await (await col('studioInvoices')).findOne({ workspaceId: w.ws._id, kind: 'change' }))!; expect([inv.status, inv.totals.totalMinor]).toEqual(['draft', 4_000_000]);
    const p = (await (await col('projects')).findOne({ _id: w.project._id }))!; expect(p.baselineRevision).toBe(2); expect(p.dueAt!.toISOString().slice(0, 10) >= due(19)).toBe(true);
    const of = (await (await col('changeOffers')).findOne({ _id: oid(o.id) }))!; expect(of.acceptance!.snapshot).toMatchObject({ feeMinor: 4_000_000, currency: 'VND', baseRevision: 1, newRevision: 2 });
    expect((await (await col('scopeBaselines')).findOne({ _id: oid(w.bid) }))!.status).toBe('superseded'); // history stays readable
    const t = await G.trail(w.c.ctx, w.pid, 'baseline', String(of.acceptance!.baselineId), { depth: 4 }); expect(t.hops.map((h) => h.node.type)).toEqual(expect.arrayContaining(['decision', 'offer', 'baseline'])); // both directions, client side
    expect(await count('saasOrders', w)).toBe(0); expect(await count('saasLedger', w)).toBe(0);
  });
  it('V204 two contacts choosing at once: one acceptance, one conflict, one new baseline', async () => {
    const w = await world('Ra'), c2 = await addClient(w.own, w.orgId, [w.project._id], ['view', 'comment', 'approve'], true), o = await offer(w);
    const r = await Promise.all([code(accept(w, o, 'A')), code(accept({ c: c2 }, o, 'B'))]); expect(r.sort()).toEqual(['CONFLICT', 'OK']);
    expect([await count('scopeBaselines', w), await count('changeRequests', w), await count('decisionRecords', w)]).toEqual([2, 1, 1]);
  });
  it('V206/V207 a changed baseline, a full calendar or an old revision is stale: nothing is accepted and the studio is told', async () => {
    const w = await world('St'), a = await offer(w), b = await offer(w); await accept(w, a, 'A');
    expect(await code(accept(w, b, 'A'))).toBe('CONFLICT'); const st = (await (await col('changeOffers')).findOne({ _id: oid(b.id) }))!; expect([st.status, st.options.length]).toEqual(['stale', 2]); // text kept
    const w2 = await world('St2'), o = await offer(w2); expect(await code(O.acceptOption(w2.c.ctx, { id: o.id, rev: o.rev - 1, optionKey: 'A', confirm: true, note: '', opKey: key() }))).toBe('CONFLICT');
    await (await col('tasks')).insertOne({ _id: oid('b'.repeat(24)), workspaceId: w2.ws._id, projectId: w2.project._id, title: 'Việc lớn', status: 'todo', assigneeId: w2.m.user._id, estimateMinutes: 100_000, dueAt: new Date(Date.now() + 864e5), labels: [], checklist: [], attachments: [], blockedBy: [], custom: {}, order: 1, priority: 'normal', description: '', createdBy: w2.owner._id, revision: 0, createdAt: new Date(), updatedAt: new Date() } as any);
    expect(await code(accept(w2, o, 'A'))).toBe('CONFLICT'); expect([(await (await col('changeOffers')).findOne({ _id: oid(o.id) }))!.status, await count('changeRequests', w2)]).toEqual(['stale', 0]);
    const w3 = await world('St3'), e = await offer(w3); await (await col('changeOffers')).updateOne({ _id: oid(e.id) }, { $set: { expiresAt: new Date(Date.now() - 1) } }); expect(await code(accept(w3, e, 'A'))).toBe('CONFLICT');
  });
  it('V205 a failure inside the command leaves nothing behind, and the retry completes once', async () => {
    const w = await world('Cr'), o = await offer(w), k = key(), C = await col('changeRequests');
    // Make the last steps impossible: the deterministic task key is already taken by a broken leftover.
    await (await col('tasks')).insertOne({ _id: oid('c'.repeat(24)), workspaceId: w.ws._id, projectId: w.project._id, title: 'kẹt', opKey: 'offer:' + o.id + ':1', status: 'todo', labels: [], checklist: [], attachments: [], blockedBy: [], custom: {}, order: 1, priority: 'normal', description: '', createdBy: w.owner._id, revision: 0, createdAt: new Date(), updatedAt: new Date() } as any);
    await expect(accept(w, o, 'A', { opKey: k })).rejects.toThrow();
    expect([await count('scopeBaselines', w), await C.countDocuments({ workspaceId: w.ws._id }), await count('studioInvoices', w), await count('domainEvents', w, { type: 'scope.option.accepted' }), (await (await col('changeOffers')).findOne({ _id: oid(o.id) }))!.status]).toEqual([1, 0, 0, 0, 'sent']);
    await (await col('tasks')).deleteOne({ _id: oid('c'.repeat(24)) }); await accept(w, o, 'A', { opKey: k }); await accept(w, o, 'A', { opKey: k });
    expect([await count('scopeBaselines', w), await C.countDocuments({ workspaceId: w.ws._id }), await count('tasks', w, { opKey: { $exists: true } })]).toEqual([2, 1, 2]);
  });
  it('similar past offers stay in the workspace and say how many there were', async () => {
    const a = await world('Si'), o1 = await offer(a); await accept(a, o1, 'A'); const base = await offer(a), raw = (await (await col('changeOffers')).findOne({ _id: oid(base.id) }))!, r = await O.similar(a.own, raw); expect(r.sample).toBe(1);
    const b = await world('Si2'), o2 = await offer(b); expect((await O.similar(b.own, (await (await col('changeOffers')).findOne({ _id: oid(o2.id) }))!)).sample).toBe(0);
  });
});
describe('DGR graph', () => {
  it('V201 no edge reaches another tenant or project; nothing about it leaks', async () => {
    const a = await world('Ga'), b = await world('Gb'), e = (to: string, type = 'requirement') => G.addEdge(a.own, parse(G.edgeInput, { projectId: a.pid, fromType: 'requirement', fromId: a.rid, rel: 'affects', toType: type, toId: to }));
    expect(await code(e(b.rid))).toBe('NOT_FOUND'); expect(await code(e('f'.repeat(24)))).toBe('NOT_FOUND'); expect(await code(e(b.rid, 'nope'))).toBe('VALIDATION_ERROR');
    expect(await code(G.trail(b.own, a.pid, 'requirement', a.rid))).toBe('NOT_FOUND');
  });
  it('V202 blocks cannot form a cycle; a long walk is partial, not a clean pass', async () => {
    const w = await world('Cy'), id = async (n: number) => S.saveRequirement(w.own, parse(S.requirementInput, { projectId: w.pid, text: 'Yêu cầu số ' + n, criteria: 'đúng ' + n })), ids = [w.rid]; for (let n = 0; n < 11; n++) ids.push(await id(n));
    const e = (a: string, b: string, rel = 'blocks') => G.addEdge(w.own, parse(G.edgeInput, { projectId: w.pid, fromType: 'requirement', fromId: a, rel, toType: 'requirement', toId: b }));
    for (let n = 0; n < 11; n++) await e(ids[n], ids[n + 1]);
    expect(await code(e(ids[11], ids[0]))).toBe('CONFLICT'); expect(await code(e(ids[3], ids[1]))).toBe('CONFLICT'); expect(await code(e(ids[3], ids[1], 'affects'))).toBe('OK'); // affects is not blocking
    const im = await G.impact(w.own, { projectId: w.pid, type: 'requirement', id: ids[0] }); expect([im.partial, im.blocks.length]).toEqual([true, 8]);
    expect((await (await col('requirements')).countDocuments({ workspaceId: w.ws._id, status: 'withdrawn' }))).toBe(0); // looking changes nothing
  });
  it('DGR-08/V236 a client never sees an internal node, its edge or a hint of it, and loses everything with access', async () => {
    const w = await world('Hi'), hid = await S.saveRequirement(w.own, parse(S.requirementInput, { projectId: w.pid, text: 'Nội bộ giữ biên 30 phần trăm', criteria: '30 phần trăm', visibility: 'internal' }));
    await G.addEdge(w.own, parse(G.edgeInput, { projectId: w.pid, fromType: 'requirement', fromId: w.rid, rel: 'affects', toType: 'requirement', toId: hid, visibility: 'client' }));
    const far = await S.saveRequirement(w.own, parse(S.requirementInput, { projectId: w.pid, text: 'Sau nút ẩn có 1 nút', criteria: '1' })); await G.addEdge(w.own, parse(G.edgeInput, { projectId: w.pid, fromType: 'requirement', fromId: hid, rel: 'affects', toType: 'requirement', toId: far }));
    const c = await G.trail(w.c.ctx, w.pid, 'requirement', w.rid, { depth: 5 }), m = await G.trail(w.own, w.pid, 'requirement', w.rid, { depth: 5 });
    expect(m.hops.some((h) => h.node.id === hid)).toBe(true); expect(JSON.stringify(c)).not.toContain('biên'); expect(c.hops.some((h) => [hid, far].includes(h.node.id))).toBe(false);
    expect(await code(G.trail(w.c.ctx, w.pid, 'requirement', hid))).toBe('NOT_FOUND'); expect(await code(S.requirementHistory(w.c.ctx, hid))).toBe('NOT_FOUND'); expect((await S.requirements(w.c.ctx, w.project._id)).some((r) => String(r._id) === hid)).toBe(false);
    // An internal comment cannot become a client-visible requirement.
    const r = await mkReview(w.own), th = await createThread(r.ctx, { deliverableId: r.did, versionNumber: 1, anchor: { type: 'point', x: 0.1, y: 0.1 }, body: 'nội bộ', visibility: 'internal', opKey: key() });
    expect(await code(S.saveRequirement(r.ctx, parse(S.requirementInput, { projectId: String(r.project._id), text: 'Từ góp ý nội bộ', criteria: '1', sourceKind: 'thread', sourceId: th.threadId, visibility: 'client' })))).toBe('VALIDATION_ERROR');
    await revokeContact(w.own, { id: String(w.c.contact._id) }); const gone = await cctx(w.c.user, w.ws); expect(gone).toBeNull(); const o = await offer(w); expect(await code(accept(w, o))).toBe('FORBIDDEN'); // stale context, re-checked in the command
  });
});
describe('DGR-04 decisions', () => {
  it('a decision is superseded, never edited; the studio cannot replace the client’s', async () => {
    const w = await world('Dc'), mk = (o: object) => R.recordInternal(w.own, parse(R.decisionInput, { projectId: w.pid, topic: 'màu', question: 'Dùng màu nền nào?', options: 'Xanh\nTrắng', selected: 'Xanh', rationale: 'Hợp bảng màu', opKey: key(), ...o }));
    const a = await mk({}), b = await mk({ selected: 'Trắng', rationale: 'In rẻ hơn', supersedes: a }), D = await col('decisionRecords'); expect([(await D.findOne({ _id: oid(a) }))!.status, (await D.findOne({ _id: oid(a) }))!.selected, (await D.findOne({ _id: oid(b) }))!.status]).toEqual(['superseded', 'Xanh', 'binding']);
    expect(await code(mk({ supersedes: a }))).toBe('CONFLICT'); const o = await offer(w); await accept(w, o); const cd = (await D.findOne({ workspaceId: w.ws._id, 'authority.kind': 'client' }))!; expect(await code(mk({ supersedes: String(cd._id) }))).toBe('FORBIDDEN');
    expect((await R.decisions(w.c.ctx, w.project._id)).map((d) => String(d._id))).toEqual([String(cd._id)]);
  });
});
describe('GOV journal', () => {
  it('V225/V230 replay rebuilds the same state; duplicates and late events change nothing; no side effects', async () => {
    const w = await world('Jo'), o = await offer(w); await accept(w, o); while ((await runJobs(HANDLERS, { max: 50 })).ran) { /* drain */ }
    const P = await col('projections'), id = 'decisions:' + w.pid, p1 = (await P.findOne({ _id: id }))!; expect((p1.state as any).baselineRevision).toBe(2); expect((p1.state as any).offers[o.id]).toBe('accepted');
    const before = [await count('notifications', w), await count('emailDeliveries', w), await count('studioInvoices', w), await count('jobs', w)];
    const es = await (await col('domainEvents')).find({ workspaceId: w.ws._id, projectId: w.project._id }).toArray(); for (const e of es.reverse()) await J.project(e.eventId); expect((await P.findOne({ _id: id }))!.state).toEqual(p1.state);
    const st: any = { baselineRevision: 2, baseline: null, offers: { x: 'accepted' }, issues: {}, decisions: {}, releases: {}, evidence: {} }, ap: any = { 'x:scope.option.accepted': 5 }; J.reduce(st, ap, { type: 'scope.offer.sent', aggregateId: 'x', aggregateRevision: 3, payload: {} } as any); expect(st.offers.x).toBe('accepted');
    const c = await J.replayCheck(w.own, { projectId: w.pid }); expect([c.same, c.matchesState, c.partial, c.baselineRevision]).toEqual([true, true, false, 2]);
    await P.updateOne({ _id: id }, { $set: { 'state.baselineRevision': 99 } }); expect((await J.replayCheck(w.own, { projectId: w.pid })).same).toBe(false); await J.replayCheck(w.own, { projectId: w.pid, apply: true }); expect((await J.replayCheck(w.own, { projectId: w.pid })).same).toBe(true);
    expect([await count('notifications', w), await count('emailDeliveries', w), await count('studioInvoices', w), await count('jobs', w)]).toEqual(before);
    for (const e of es) expect(JSON.stringify(e.payload)).not.toMatch(/Phim|@|Khách/); // no content in the journal
    const tr = await J.trace(w.own, { operationId: es.find((e) => e.type === 'scope.option.accepted')!.correlationId }); expect(tr.events.some((e) => e.type === 'scope.option.accepted' && e.projected === 'succeeded')).toBe(true); expect(await code(J.trace(w.m.ctx, { operationId: 'abcdefgh' }))).toBe('FORBIDDEN');
  });
});
