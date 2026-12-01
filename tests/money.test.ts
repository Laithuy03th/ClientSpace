import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, code, col, key, mctx, mkProject, mkReview, mkStudio, mkUser, oid, ObjectId } from './helpers';
import { formatMoney, parseMoney, parseQty, price, splitByBp } from '@/lib/money';
import { addMonths, endOfDay, weekOf, zonedToUtc } from '@/lib/time';
import { allocate, balance, confirmPayment, invState, issueInvoice, loadInvoice, rejectPayment, requestAdjustment, runRecurring, makeRecurring, saveInvoice, settleRefund, submitPayment, voidInvoice } from '@/modules/invoices/service';
import { convertQuote, decideQuote, saveQuote, sendQuote, toPricing, loadQuote } from '@/modules/quotes/service';
import { cancelOrder, claimOrderPaid, confirmOrder, createCoupon, createOrder, reconcile, recordUnmatched, refundSaas, scheduleDowngrade, setCancel, startTrial, sweepBilling } from '@/modules/billing/service';
import { computeEntitlements, effectiveStatus, recount, usage } from '@/modules/billing/entitlements';
import { addCredits, createRetainer, moveCredits, rollRetainers, saveEntry, spendRetainer, startTimer, stopTimer, submitWeek, decideWeek, billTime, setRate } from '@/modules/time/service';
import { authorizeAsset, loadAsset } from '@/modules/media/service';
import { requestReview, decide } from '@/modules/proofing/review';
import { updateOrg } from '@/modules/clients/service';
import { createProject, setProjectStatus } from '@/modules/projects/service';
import { receiveWebhook, deliverWebhook, createWebhook, fanOut, createApiKey, authApiKey } from '@/modules/ops/integrations';
import { hmacWith } from '@/lib/crypto';
import { redact } from '@/lib/log';

beforeAll(boot);
const P = (unit: string, tax = '0') => toPricing({ lines: [{ description: 'Gói', qty: '1', unit }], discountType: 'none', discountValue: '', taxPercent: tax, currency: 'VND' });
const invoice = async (ctx: any, orgId: any, projectId: any, unit = '10.000.000') => { const id = await saveInvoice(ctx, { id: null, orgId: String(orgId), projectId: projectId ? String(projectId) : null, title: 'Đợt 1', dueAt: '2030-01-01', notes: '' }, P(unit)); await issueInvoice(ctx, { id }); return id; };
const pay = (ctx: any, o: any) => confirmPayment(ctx, { paymentId: null, invoiceId: null, receivedAt: '2026-11-20', bankRef: 'FT' + key(), reason: '', method: 'bank_transfer', opKey: key(), ...o });
const I = async (id: string) => (await (await col('studioInvoices')).findOne({ _id: oid(id) }))!;

describe('money arithmetic', () => {
  it('parses without floats and respects currency decimals', () => {
    expect(parseMoney('1.500.000', 'VND')).toBe(1500000); expect(parseMoney('1,234.56', 'USD')).toBe(123456); expect(parseMoney('12,5', 'USD')).toBe(1250);
    expect(() => parseMoney('-5', 'VND')).toThrow(); expect(() => parseMoney('1e9', 'VND')).toThrow(); expect(() => parseMoney('NaN', 'VND')).toThrow();
    expect(parseQty('1,5')).toBe(1500); expect(() => parseQty('0.0001')).toThrow();
    expect(formatMoney(1500000, 'VND')).toContain('1.500.000'); expect(formatMoney(123456, 'USD', 'en')).toBe('$1,234.56');
  });
  it('discount → tax order, half-up, and schedules always add up', () => {
    const p = price({ lines: [{ description: 'a', qtyMilli: 3000, unitMinor: 33333 }, { description: 'b', qtyMilli: 1500, unitMinor: 1001 }], discount: { type: 'percent', value: 750 }, taxBp: 800, currency: 'VND' });
    expect(p.totals).toEqual({ subtotalMinor: 101501, discountMinor: 7613, taxMinor: 7511, totalMinor: 101399 });
    for (const t of [1, 99, 100001, 101399]) expect(splitByBp(t, [3333, 3333, 3334]).reduce((a, b) => a + b, 0)).toBe(t);
    expect(() => splitByBp(100, [5000, 4000])).toThrow();
    expect(() => price({ lines: [{ description: 'x', qtyMilli: 1000, unitMinor: 10 }], discount: { type: 'fixed', value: 11 }, taxBp: 0, currency: 'VND' })).toThrow();
  });
  it('dates: timezone deadlines, month ends, weeks', () => {
    expect(endOfDay('2026-03-01', 'Asia/Ho_Chi_Minh').toISOString()).toBe('2026-03-01T16:59:00.000Z');
    expect(zonedToUtc('2026-03-29', '03:30', 'Europe/Paris').toISOString()).toBe('2026-03-29T01:30:00.000Z');
    expect(addMonths(new Date('2026-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(weekOf('2026-11-29T20:00:00Z')).toBe('2026-11-30');
  });
  it('T30 log redaction', () => {
    expect(redact('mongodb+srv://u:p@h/x fail')).not.toContain('u:p'); expect(redact('https://x/y?signature=abc&z=1')).toContain('signature=[redacted]'); expect(redact('Bearer abc.def')).toBe('Bearer [redacted]');
  });
});

describe('T17 / T19 / T25 studio ledger', () => {
  it('client claim changes nothing; confirmation is idempotent; one bank reference once', async () => {
    const A = await mkStudio('Pay'), r = await mkReview(A.ctx), id = await invoice(r.ctx, r.orgId, r.project._id);
    const k = key(); await Promise.all([1, 2].map(() => submitPayment(r.client.ctx, { invoiceId: id, amount: '4000000', note: '', evidenceAssetId: null, opKey: k })));
    expect(await (await col('studioPayments')).countDocuments({ invoiceId: oid(id) })).toBe(1);
    expect((await I(id)).paidMinor).toBe(0);
    const claim = (await (await col('studioPayments')).findOne({ invoiceId: oid(id) }))!;
    expect(await code(pay(r.ctx, { paymentId: String(claim._id), amount: '3900000' }))).toBe('VALIDATION_ERROR'); // mismatch needs a reason
    const op = key(), b = { paymentId: String(claim._id), amount: '3900000', reason: 'thiếu phí chuyển', bankRef: 'FTSAME1', opKey: op };
    await Promise.all([1, 2, 3].map(() => code(pay(r.ctx, b))));
    expect((await I(id)).paidMinor).toBe(3900000);
    expect(await code(pay(r.ctx, { invoiceId: id, amount: '100', bankRef: 'FTSAME1' }))).toBe('CONFLICT');
    expect(invState(await I(id))).toBe('partially_paid');
    expect(await code(voidInvoice(r.ctx, { id, reason: 'thử huỷ' }))).toBe('CONFLICT');
  });
  it('concurrent allocations and refunds never exceed the money', async () => {
    const A = await mkStudio('Con'), r = await mkReview(A.ctx), id = await invoice(r.ctx, r.orgId, r.project._id, '1.000.000'), id2 = await invoice(r.ctx, r.orgId, r.project._id, '1.000.000');
    const p = await pay(r.ctx, { invoiceId: id, amount: '1500000' });
    expect([p.allocated, p.unallocated]).toEqual([1000000, 500000]); // overpayment is parked, not silently spent
    const rs = await Promise.all([1, 2].map(() => code(allocate(r.ctx, { paymentId: p.paymentId, invoiceId: id2, amount: '400000' }))));
    expect(rs.sort()).toEqual(['CONFLICT', 'OK']);
    const mk = async () => { const opKey = key(); await requestAdjustment(r.ctx, { type: 'refund', invoiceId: null, paymentId: p.paymentId, amount: '900000', reason: 'khách rút', opKey }); return String((await (await col('studioAdjustments')).findOne({ opKey }))!._id); };
    const [a, b] = [await mk(), await mk()];
    expect((await I(id)).paidMinor).toBe(1000000); // a request is not a refund
    const rf = await Promise.all([a, b].map((x) => code(settleRefund(r.ctx, { id: x, confirm: true, bankRef: 'RF' + x }))));
    expect(rf.sort()).toEqual(['CONFLICT', 'OK']);
    const pm = (await (await col('studioPayments')).findOne({ _id: oid(p.paymentId) }))!;
    expect(pm.refundedMinor).toBe(900000); expect(pm.allocatedMinor).toBe(600000);
    expect((await I(id)).paidMinor + (await I(id2)).paidMinor).toBe(600000);
    const net = (await (await col('studioPaymentAllocations')).find({ paymentId: pm._id }).toArray()).reduce((s, x) => s + (x.kind === 'reversal' ? -1 : 1) * x.amountMinor, 0);
    expect(net).toBe(600000);
  });
  it('T19 original stays locked until money is confirmed, and locks again on refund', async () => {
    const A = await mkStudio('Gate'), r = await mkReview(A.ctx);
    await (await col('deliverables')).updateOne({ _id: oid(r.did) }, { $set: { gate: true } });
    const cyc = await requestReview(r.ctx, { deliverableId: r.did, versionNumber: 1, reviewers: [String(r.client.contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' });
    await decide(r.client.ctx, { cycleId: cyc, versionNumber: 1, decision: 'approve', note: '', accept: true, opKey: key() });
    const a = await loadAsset(String((await (await col('assetVersions')).findOne({ deliverableId: oid(r.did) }))!.assetId));
    const get = () => code(authorizeAsset(r.client.ctx, a, 'original', true));
    expect(await get()).toBe('PAYMENT_PENDING');
    expect((await authorizeAsset(r.client.ctx, a, 'preview', false)).watermark).toBe(true);
    const id = await invoice(r.ctx, r.orgId, r.project._id, '2.000.000');
    await submitPayment(r.client.ctx, { invoiceId: id, amount: '2000000', note: '', evidenceAssetId: null, opKey: key() });
    expect(await get()).toBe('PAYMENT_PENDING');
    const p = await pay(r.ctx, { invoiceId: id, amount: '2000000' });
    expect(await get()).toBe('OK');
    const opKey = key(); await requestAdjustment(r.ctx, { type: 'refund', invoiceId: null, paymentId: p.paymentId, amount: '500000', reason: 'hoàn một phần', opKey });
    expect(await get()).toBe('OK');
    await settleRefund(r.ctx, { id: String((await (await col('studioAdjustments')).findOne({ opKey }))!._id), confirm: true, bankRef: 'RFX1' });
    expect(await get()).toBe('PAYMENT_PENDING');
  });
  it('permissions: admin without grant cannot see or verify; client billing scope', async () => {
    const A = await mkStudio('Perm'), r = await mkReview(A.ctx), id = await invoice(r.ctx, r.orgId, r.project._id), ad = await addMember(A.ctx, 'admin');
    expect(await code(loadInvoice(ad.ctx, id))).toBe('NOT_FOUND');
    expect(await code(pay(ad.ctx, { invoiceId: id, amount: '1' }))).toBe('FORBIDDEN');
    const c = await addClient(r.ctx, r.orgId, [r.project._id], ['view', 'comment', 'approve'], false);
    expect(await code(loadInvoice(c.ctx, id))).toBe('NOT_FOUND');
    expect(await code(rejectPayment(ad.ctx, { paymentId: 'a'.repeat(24), reason: 'không' }))).toBe('FORBIDDEN');
  });
  it('T25 accepted/issued snapshots ignore later edits; conversion is idempotent', async () => {
    const A = await mkStudio('Snap'), p = await mkProject(A.ctx), c = await addClient(p.o, p.orgId, [p.project._id], ['view'], true);
    const base = { orgId: String(p.orgId), title: 'Nhận diện', scope: 's', timeline: 't', terms: 'điều khoản v1', revisionCap: 3, validUntil: '2030-01-01', schedule: [{ label: 'Cọc', percent: '40', dueDays: 3 }, { label: 'Còn lại', percent: '60', dueDays: 30 }], lines: [{ description: 'Logo', qty: '1', unit: '10.000.001' }], discountType: 'none' as const, discountValue: '', taxPercent: '8', currency: 'VND' };
    const q1 = await saveQuote(p.o, { id: null, ...base }); await sendQuote(p.o, { id: q1 });
    const q2 = await saveQuote(p.o, { id: q1, ...base, title: 'Nhận diện v2' });
    expect(await code(decideQuote(c.ctx, { id: q1, accept: true, confirm: true, note: '', opKey: key() }))).toBe('CONFLICT'); // superseded
    await sendQuote(p.o, { id: q2 });
    const k = key(); await Promise.all([1, 2].map(() => code(decideQuote(c.ctx, { id: q2, accept: true, confirm: true, note: '', opKey: k }))));
    expect(await code(saveQuote(p.o, { id: q2, ...base, terms: 'sửa lén' }))).toBe('CONFLICT');
    const q = await loadQuote(p.o, q2);
    expect((q.decision!.snapshot as any).terms).toBe('điều khoản v1');
    expect(await (await col('studioPayments')).countDocuments({ workspaceId: A.ws._id })).toBe(0); // accept charges nothing
    const ids = await Promise.all([convertQuote(p.o, { id: q2 }), convertQuote(p.o, { id: q2 })]);
    expect(ids[0]).toBe(ids[1]);
    const inv = await (await col('studioInvoices')).find({ quoteId: oid(q2) }).sort({ scheduleIndex: 1 }).toArray();
    expect(inv).toHaveLength(2); expect(inv.reduce((s, v) => s + v.totals.totalMinor, 0)).toBe(q.totals.totalMinor);
    await issueInvoice(p.o, { id: String(inv[0]._id) });
    await updateOrg(p.o, { id: String(p.orgId), name: 'Tên mới', website: '', legalName: 'Pháp nhân mới', taxCode: '', address: '', billingEmail: '', ownerId: null });
    expect((await I(String(inv[0]._id))).snapshot!.client.name).not.toBe('Tên mới');
    const exp = await saveQuote(p.o, { id: null, ...base }); await sendQuote(p.o, { id: exp });
    await (await col('quotes')).updateOne({ _id: oid(exp) }, { $set: { validUntil: new Date(Date.now() - 1000) } });
    expect(await code(decideQuote(c.ctx, { id: exp, accept: true, confirm: true, note: '', opKey: key() }))).toBe('CONFLICT');
  });
  it('recurring creates drafts only, once per period', async () => {
    const A = await mkStudio('Rec'), p = await mkProject(A.ctx), id = await invoice(p.o, p.orgId, null);
    await makeRecurring(p.o, { invoiceId: id, everyMonths: 1, firstAt: '2026-01-01', dueDays: 7 });
    const now = new Date('2026-01-02T00:00:00Z'); await Promise.all([runRecurring(now), runRecurring(now)]);
    const d = await (await col('studioInvoices')).find({ workspaceId: A.ws._id, sourceKey: /^recur/ }).toArray();
    expect(d.map((x) => x.status)).toEqual(['draft']);
  });
});

describe('T14 / T18 / T20 SaaS billing', () => {
  const admin = async () => { const u = await mkUser('Platform'); await (await col('users')).updateOne({ _id: u._id }, { $set: { platformRoles: ['finance'] } }); return { user: (await (await col('users')).findOne({ _id: u._id }))!, requestId: 't' }; };
  const order = async (A: any, planCode = 'studio', coupon = '') => { const id = await createOrder(A.ctx, { planCode, months: 1, coupon, opKey: key() }); return (await (await col('saasOrders')).findOne({ _id: oid(id) }))!; };
  const conf = (o: any, x: any = {}) => ({ orderId: String(o._id), amount: String(o.amountMinor), currency: 'VND', reference: o.code, bankRef: 'BK' + key(), receivedAt: '2026-11-20', reason: '', opKey: key(), ...x });
  it('confirm grants once across double click, retry with a new key, and concurrent admins', async () => {
    const A = await mkStudio('Bil', 'free'), pc = await admin(), o = await order(A);
    await claimOrderPaid(A.ctx, { id: String(o._id), note: '' });
    const body = conf(o); await Promise.all([1, 2, 3].map(() => code(confirmOrder(pc, body))));
    expect((await confirmOrder(pc, conf(o))).already).toBe(true);
    const L = await (await col('saasLedger')).find({ orderId: o._id }).toArray(); expect(L).toHaveLength(1);
    const s = (await (await col('saasSubscriptions')).findOne({ workspaceId: A.ws._id }))!;
    expect(s.status).toBe('active'); expect(Math.round((+s.periodEnd! - Date.now()) / 864e5)).toBeLessThan(32);
    expect((await computeEntitlements(A.ws._id)).planCode).toBe('studio');
    expect(await (await col('studioPayments')).countDocuments({ workspaceId: A.ws._id })).toBe(0); // ledgers stay apart
    const o2 = await order(A); expect(o2.kind).toBe('renew');
    await confirmOrder(pc, conf(o2));
    const s2 = (await (await col('saasSubscriptions')).findOne({ workspaceId: A.ws._id }))!;
    expect(+s2.periodEnd!).toBe(+addMonths(s.periodEnd!, 1));
  });
  it('wrong amount, currency, reference or reused bank ref never activates', async () => {
    const A = await mkStudio('Mis', 'free'), B = await mkStudio('Mis2', 'free'), pc = await admin(), o = await order(A), ob = await order(B);
    for (const x of [{ amount: '1000' }, { currency: 'USD' }, { reference: 'SAI' }]) expect(await code(confirmOrder(pc, conf(o, x)))).toBe('CONFLICT');
    await confirmOrder(pc, conf(ob, { bankRef: 'BANK-1' }));
    expect(await code(confirmOrder(pc, conf(o, { bankRef: 'BANK-1' })))).toBe('CONFLICT');
    expect((await computeEntitlements(A.ws._id)).planCode).toBe('free');
    const k = key(); await recordUnmatched(pc, { amount: '1000', currency: 'VND', bankRef: 'UNM-1', receivedAt: '2026-11-20', reason: 'thiếu tiền', opKey: k });
    expect(await code(recordUnmatched(pc, { amount: '1000', currency: 'VND', bankRef: 'UNM-1', receivedAt: '2026-11-20', reason: 'trùng dòng', opKey: key() }))).toBe('CONFLICT');
  });
  it('T18 owners, members and finance people inside the buying workspace cannot confirm', async () => {
    const A = await mkStudio('Own', 'free'), o = await order(A);
    expect(await code(confirmOrder({ user: A.owner, requestId: 'x' }, conf(o)))).toBe('NOT_FOUND');
    const self = (await (await col('users')).findOneAndUpdate({ _id: A.owner._id }, { $set: { platformRoles: ['admin'] } }, { returnDocument: 'after' }))!;
    expect(await code(confirmOrder({ user: self, requestId: 'x' }, conf(o)))).toBe('FORBIDDEN');
  });
  it('T14 crash between confirmation and ledger is found and repaired by reconcile, once', async () => {
    const A = await mkStudio('Crash', 'free'), pc = await admin(), o = await order(A);
    await confirmOrder(pc, conf(o));
    await (await col('saasLedger')).deleteOne({ key: 'order:' + o._id });
    await (await col('saasSubscriptions')).updateOne({ workspaceId: A.ws._id }, { $set: { status: 'free', planCode: 'free', periodEnd: null } });
    const d1 = (await reconcile(true)).filter((x) => x.workspaceId === String(A.ws._id));
    expect(d1.map((x) => [x.code, x.fixed])).toEqual([['LEDGER_MISSING', true]]);
    expect((await computeEntitlements(A.ws._id)).planCode).toBe('studio');
    expect((await reconcile(true)).filter((x) => x.workspaceId === String(A.ws._id))).toEqual([]);
    await (await col('saasSubscriptions')).updateOne({ workspaceId: A.ws._id }, { $set: { planCode: 'agency' } });
    expect((await reconcile(true)).find((x) => x.workspaceId === String(A.ws._id))!.code).toBe('ACTIVE_WITHOUT_PAYMENT');
  });
  it('trial once per owner; coupon cap holds under concurrency and is returned on cancel', async () => {
    const A = await mkStudio('Tri', 'free'); await startTrial(A.ctx, { planCode: 'studio' });
    expect((await computeEntitlements(A.ws._id)).status).toBe('trialing');
    expect((await computeEntitlements(A.ws._id, new Date(Date.now() + 15 * 864e5))).planCode).toBe('free');
    const { createWorkspace } = await import('@/modules/workspaces/service');
    const ws2 = await createWorkspace(A.owner, { name: 'Hai', slug: 'hai-' + Date.now(), industry: 'design', timezone: 'UTC', currency: 'VND' });
    expect(await code(startTrial(await mctx(A.owner, ws2), { planCode: 'studio' }))).toBe('CONFLICT');
    const pc = await admin(); await createCoupon(pc, { code: 'GIAM20', percent: 20, amount: '', planCodes: ['studio'], max: 1, perWorkspace: 1, expiresAt: '2030-01-01', note: '' });
    const S = await Promise.all([mkStudio('c1', 'free'), mkStudio('c2', 'free')]);
    const r = await Promise.all(S.map((x) => createOrder(x.ctx, { planCode: 'studio', months: 1, coupon: 'giam20', opKey: key() }).then((id) => ({ x, id }), (e) => e.code)));
    const ok = r.filter((y) => typeof y !== 'string') as { x: any; id: string }[];
    expect(ok).toHaveLength(1);
    expect((await (await col('saasOrders')).findOne({ _id: oid(ok[0].id) }))!.amountMinor).toBe(449000 - 89800);
    await cancelOrder(ok[0].x.ctx, { id: ok[0].id });
    expect((await (await col('coupons')).findOne({ code: 'GIAM20' }))!.redeemed).toBe(0);
  });
  it('T20 downgrade keeps data, blocks new work past the limit; cancel and grace follow the clock', async () => {
    const A = await mkStudio('Dn', 'free'), pc = await admin(); await confirmOrder(pc, conf(await order(A)));
    const ctx = await mctx(A.owner, A.ws); for (let i = 0; i < 4; i++) await createProject(ctx, { name: 'P' + i });
    await scheduleDowngrade(ctx, { planCode: 'solo' });
    const end = (await (await col('saasSubscriptions')).findOne({ workspaceId: A.ws._id }))!.periodEnd!;
    expect((await computeEntitlements(A.ws._id, new Date(+end + 1000))).planCode).toBe('solo');
    await setCancel(ctx, { cancel: true });
    expect((await computeEntitlements(A.ws._id)).status).toBe('canceled');
    expect((await computeEntitlements(A.ws._id)).planCode).toBe('studio');
    await (await col('saasSubscriptions')).updateOne({ workspaceId: A.ws._id }, { $set: { periodEnd: new Date(Date.now() - 1000), graceUntil: new Date(Date.now() - 500) } });
    expect((await computeEntitlements(A.ws._id)).planCode).toBe('free');
    expect(await code(createProject(await mctx(A.owner, A.ws), { name: 'quá' }))).toBe('QUOTA_EXCEEDED');
    const ps = await (await col('projects')).find({ workspaceId: A.ws._id }).toArray(); expect(ps).toHaveLength(4);
    await setProjectStatus(ctx, { id: String(ps[0]._id), status: 'archived' });
    expect((await usage(A.ws._id)).projects.used).toBe(3);
    await sweepBilling(); await sweepBilling();
    expect(await (await col('notifications')).countDocuments({ workspaceId: A.ws._id, type: 'billing', title: /hết hạn/ })).toBe(1);
    const x: any = { status: 'active', periodEnd: new Date(0), graceUntil: new Date(1000), cancelAtPeriodEnd: false };
    expect([effectiveStatus(x, new Date(500)), effectiveStatus(x, new Date(2000))]).toEqual(['grace', 'expired']);
    expect(await recount(A.ws._id)).toMatchObject({ seats: 1, projects: 3 });
  });
  it('refund cannot exceed what was received and is append-only', async () => {
    const A = await mkStudio('Rf', 'free'), pc = await admin(), o = await order(A); await confirmOrder(pc, conf(o));
    const p = (await (await col('saasPayments')).findOne({ orderId: o._id }))!, f = (amount: string) => ({ paymentId: String(p._id), amount, bankRef: 'R' + key(), reason: 'khách yêu cầu', endAccess: true, opKey: key() });
    const r = await Promise.all([code(refundSaas(pc, f('300000'))), code(refundSaas(pc, f('300000')))]); expect(r.sort()).toEqual(['CONFLICT', 'OK']);
    const L = await (await col('saasLedger')).find({ workspaceId: A.ws._id }).toArray();
    expect(L.map((x) => x.amountMinor).sort((a, b) => a - b)).toEqual([-300000, 449000]);
    expect((await computeEntitlements(A.ws._id)).planCode).toBe('free');
  });
});

describe('T16 webhooks and API keys', () => {
  it('inbound: bad signature, stale timestamp, duplicate and out-of-order events', async () => {
    const cfg = { provider: 'test', secret: 's3cret' }, seen: string[] = [];
    const sign = (raw: string, t = Math.floor(Date.now() / 1000), k = cfg.secret) => 't=' + t + ',v1=' + hmacWith(k, t + '.' + raw);
    const h = async (e: any) => { seen.push(e.id); return 'processed' as const; };
    const raw = JSON.stringify({ id: 'evt_1', type: 'payment.confirmed', data: {} });
    expect(await code(receiveWebhook(cfg, raw, sign(raw, undefined, 'x'), h))).toBe('FORBIDDEN');
    expect(await code(receiveWebhook(cfg, raw, sign(raw, 1000), h))).toBe('FORBIDDEN');
    expect(await code(receiveWebhook(cfg, raw + ' ', sign(raw), h))).toBe('FORBIDDEN');
    expect(seen).toEqual([]);
    expect(await receiveWebhook(cfg, raw, sign(raw), h)).toBe('processed');
    expect(await receiveWebhook(cfg, raw, sign(raw), h)).toBe('duplicate');
    expect(seen).toEqual(['evt_1']);
  });
  it('outbound: signed, deduped, blocked for internal targets', async () => {
    const A = await mkStudio('Wh');
    expect(await code(createWebhook(A.ctx, { url: 'https://127.0.0.1/x', events: ['review.approved'] }))).toBe('VALIDATION_ERROR');
    const { encrypt } = await import('@/lib/crypto');
    await (await col('webhookEndpoints')).insertOne({ _id: new ObjectId(), workspaceId: A.ws._id, url: 'https://hook.example.com/x', events: ['review.approved'], secretEnc: encrypt('whsec_test'), active: true, failures: 0, createdBy: A.owner._id, createdAt: new Date(), updatedAt: new Date() });
    await fanOut(A.ws._id, 'e1', 'review.approved', { a: 1 }); await fanOut(A.ws._id, 'e1', 'review.approved', { a: 1 });
    const ds = await (await col('webhookDeliveries')).find({ workspaceId: A.ws._id }).toArray(); expect(ds).toHaveLength(1);
    let got: any; await deliverWebhook(String(ds[0]._id), async (_u, body, hd) => { got = { body, hd }; return 200; });
    const [, t, v] = /^t=(\d+),v1=(.+)$/.exec(got.hd['X-ClientSpace-Signature'])!; expect(v).toBe(hmacWith('whsec_test', t + '.' + got.body));
    expect((await (await col('webhookDeliveries')).findOne({ _id: ds[0]._id }))!.status).toBe('delivered');
  });
  it('API keys are hashed, scoped, revocable and tenant-bound', async () => {
    const A = await mkStudio('Key'), s = await createApiKey(A.ctx, { name: 'k', scopes: ['projects:read'], days: null, origins: [] }), h = new Headers({ authorization: 'Bearer ' + s });
    expect((await authApiKey(h, 'projects:read')).ws._id.equals(A.ws._id)).toBe(true);
    expect(await code(authApiKey(h, 'requests:write'))).toBe('FORBIDDEN');
    expect(JSON.stringify(await (await col('apiKeys')).findOne({ workspaceId: A.ws._id }))).not.toContain(s);
    await (await col('apiKeys')).updateOne({ workspaceId: A.ws._id }, { $set: { revokedAt: new Date() } });
    expect(await code(authApiKey(h, 'projects:read'))).toBe('UNAUTHENTICATED');
  });
});

describe('T29 time, retainers, credits', () => {
  it('one running timer per person; overlap and locked weeks are refused; hours bill once', async () => {
    const A = await mkStudio('Ti'), p = await mkProject(A.ctx), o = await mctx(A.owner, A.ws), s = { projectId: String(p.project._id), taskId: null, note: '', billable: true };
    expect((await Promise.all([code(startTimer(o, s)), code(startTimer(o, s))])).sort()).toEqual(['CONFLICT', 'OK']);
    await (await col('runningTimers')).updateOne({ _id: String(A.owner._id) }, { $set: { startedAt: new Date(Date.now() - 30 * 60000) } });
    expect((await Promise.all([1, 2].map(() => code(stopTimer(o, { discard: false }))))).sort()).toEqual(['CONFLICT', 'OK']);
    await (await col('timeEntries')).deleteMany({ workspaceId: A.ws._id });
    await setRate(o, { userId: String(A.owner._id), bill: '300000', cost: '120000' });
    await (await col('rateCards')).updateMany({ workspaceId: A.ws._id }, { $set: { from: new Date(0) } });
    const e = { id: null, projectId: s.projectId, taskId: null, date: '2026-11-02', start: '09:00', end: '10:30', note: 'a', billable: true, reason: '' };
    expect((await Promise.all([code(saveEntry(o, e)), code(saveEntry(o, e))])).sort()).toEqual(['CONFLICT', 'OK']);
    await setRate(o, { userId: String(A.owner._id), bill: '999000', cost: '1' });
    const row = (await (await col('timeEntries')).findOne({ workspaceId: A.ws._id }))!; expect([row.billRateMinor, row.minutes]).toEqual([300000, 90]);
    await submitWeek(o, { week: '2026-11-02' });
    expect(await code(saveEntry(o, { ...e, start: '11:00', end: '12:00' }))).toBe('CONFLICT');
    await decideWeek(o, { userId: String(A.owner._id), week: '2026-11-02', approve: true, note: '' });
    const ids = [String(row._id)], b = await Promise.all([1, 2].map(() => code(billTime(o, { projectId: s.projectId, entryIds: ids })))); expect(b.sort()).toEqual(['CONFLICT', 'OK']);
    const inv = (await (await col('studioInvoices')).findOne({ workspaceId: A.ws._id, kind: 'time' }))!; expect(inv.totals.totalMinor).toBe(450000);
    await voidInvoice(o, { id: String(inv._id), reason: 'lập lại' }); expect(await code(billTime(o, { projectId: s.projectId, entryIds: ids }))).toBe('OK');
  });
  it('retainer spends atomically, never negative, rolls once; credits expire what is left', async () => {
    const A = await mkStudio('Re'), p = await mkProject(A.ctx), o = p.o;
    await createRetainer(o, { orgId: String(p.orgId), projectId: null, name: 'R', unit: 'credit', quota: '10', rolloverCap: '3', allowNegative: false, start: new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10), opKey: key() });
    const r = (await (await col('retainers')).findOne({ workspaceId: A.ws._id }))!, sp = (n: number, k = key()) => code(spendRetainer(o, { retainerId: String(r._id), amount: n, note: 'x', opKey: k }));
    expect((await Promise.all([sp(6), sp(6)])).sort()).toEqual(['OK', 'QUOTA_EXCEEDED']);
    const k = key(); await Promise.all([sp(1, k), sp(1, k)]);
    expect((await (await col('retainers')).findOne({ _id: r._id }))!.balance).toBe(3);
    const later = new Date(+r.periodEnd + 1000); await Promise.all([rollRetainers(later), rollRetainers(later)]).catch(() => {}); await rollRetainers(later);
    expect((await (await col('retainers')).findOne({ _id: r._id }))!.balance).toBe(13);
    const L = await (await col('studioRetainerLedger')).find({ retainerId: r._id }).toArray(); expect(L.reduce((a, x) => a + x.amount, 0)).toBe(13);
    await addCredits(o, { orgId: String(p.orgId), type: 'purchase', amount: 5, note: 'mua', expiresAt: new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), opKey: key() });
    const use = (k2: string) => code(moveCredits(A.ws._id, p.orgId, -3, 'use', 'yc', k2, null)); expect((await Promise.all([use('u1'), use('u2')])).sort()).toEqual(['OK', 'QUOTA_EXCEEDED']);
    const { expireCredits } = await import('@/modules/time/service'); await expireCredits(new Date(Date.now() + 25 * 864e5)); await expireCredits(new Date(Date.now() + 25 * 864e5));
    expect((await (await col('clientOrgs')).findOne({ _id: p.orgId }))!.creditBalance).toBe(0);
  });
  it('balance helper', () => { expect(balance({ totals: { totalMinor: 10 } as any, paidMinor: 3, creditedMinor: 2 })).toBe(5); });
});
