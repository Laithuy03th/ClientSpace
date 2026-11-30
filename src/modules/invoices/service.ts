import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import { once } from '@/lib/guard';
import { shortCode } from '@/lib/crypto';
import * as V from '@/lib/validate';
import { formatMoney, parseMoney } from '@/lib/money';
import { addDays, addMonths, endOfDay, ymd } from '@/lib/time';
import { authorOf, has, loadProject, need, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { Pricing, StudioInvoice, StudioPayment } from '@/lib/schema';
import { activity, auditCtx, billingContacts, membersWith, notify, stamp } from '@/modules/ops/events';
import { requireFeature } from '@/modules/billing/entitlements';
import { nextNumber } from '@/modules/workspaces/service';

/**
 * STUDIO ↔ CLIENT ledger. Nothing here touches saas_* collections.
 * Invoices are commercial payment requests, not Vietnamese tax e-invoices.
 */
export type InvState = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'void';
export const INV_LABEL: Record<InvState, string> = { draft: 'Nháp', issued: 'Chờ thanh toán', partially_paid: 'Đã trả một phần', paid: 'Đã thanh toán', overdue: 'Quá hạn', void: 'Đã huỷ' };
export const balance = (v: Pick<StudioInvoice, 'totals' | 'paidMinor' | 'creditedMinor'>) => v.totals.totalMinor - v.paidMinor - v.creditedMinor;
export function invState(v: StudioInvoice, now = new Date()): InvState {
  if (v.status !== 'issued') return v.status;
  if (balance(v) <= 0) return 'paid';
  if (v.dueAt && v.dueAt < now) return 'overdue';
  return v.paidMinor > 0 ? 'partially_paid' : 'issued';
}
export interface DraftIn { orgId: ObjectId; projectId?: ObjectId | null; title: string; pricing: Pricing; dueDays: number; kind: StudioInvoice['kind']; sourceKey?: string; quoteId?: ObjectId; scheduleIndex?: number; changeRequestId?: ObjectId; notes: string }
export async function draftInvoice(ctx: { ws: { _id: ObjectId; timezone: string }; user: { _id: ObjectId } }, i: DraftIn, s?: any): Promise<ObjectId> {
  const n = await nextNumber(ctx.ws._id, 'invoice', s), _id = new ObjectId();
  await (await col('studioInvoices')).insertOne({ _id, workspaceId: ctx.ws._id, number: 'TT-' + new Date().getFullYear() + '-' + String(n).padStart(4, '0'), orgId: i.orgId, projectId: i.projectId ?? null, title: i.title, status: 'draft', dueAt: endOfDay(ymd(addDays(new Date(), i.dueDays), ctx.ws.timezone), ctx.ws.timezone), issuedAt: null, snapshot: null, notes: i.notes, reference: 'CS' + shortCode(8), paidMinor: 0, creditedMinor: 0, quoteId: i.quoteId ?? null, scheduleIndex: i.scheduleIndex ?? null, changeRequestId: i.changeRequestId ?? null, sourceKey: i.sourceKey, createdBy: ctx.user._id, revision: 0, kind: i.kind, ...i.pricing, ...stamp() }, { session: s });
  return _id;
}
export const invoiceMeta = z.object({ id: V.optId, orgId: V.id, projectId: V.optId, title: V.str(160), dueAt: V.dateStr, notes: V.optStr(2000) });
export async function saveInvoice(ctx: MemberCtx, i: z.output<typeof invoiceMeta>, pricing: Pricing): Promise<string> {
  need(ctx, 'finance.write'); requireFeature(ctx, 'invoices');
  const org = (await (await col('clientOrgs')).findOne({ _id: oid(i.orgId), workspaceId: ctx.ws._id })) ?? fail('VALIDATION_ERROR', undefined, { orgId: 'Chọn khách hàng.' });
  const project = i.projectId ? await loadProject(ctx, i.projectId) : null;
  if (project && !eq(project.orgId, org._id)) fail('VALIDATION_ERROR', undefined, { projectId: 'Dự án không thuộc khách hàng này.' });
  const set = { ...pricing, orgId: org._id, projectId: project?._id ?? null, title: i.title, dueAt: endOfDay(i.dueAt, ctx.ws.timezone), notes: i.notes, updatedAt: new Date() };
  if (!i.id) { const id = await draftInvoice(ctx, { orgId: org._id, projectId: project?._id, title: i.title, pricing, dueDays: 7, kind: 'standard', notes: i.notes }); await (await col('studioInvoices')).updateOne({ _id: id }, { $set: set }); return String(id); }
  const r = await (await col('studioInvoices')).updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, status: 'draft' }, { $set: set, $inc: { revision: 1 } });
  if (!r.matchedCount) fail('CONFLICT', 'Yêu cầu thanh toán đã phát hành thì không sửa được. Dùng điều chỉnh hoặc huỷ.');
  return i.id;
}
export async function loadInvoice(ctx: Ctx, id: string): Promise<StudioInvoice> {
  const v = (isOid(id) ? await (await col('studioInvoices')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  if (ctx.kind === 'member') { if (!has(ctx, 'finance.read')) fail('NOT_FOUND'); return v; }
  if (ctx.kind !== 'client' || v.status === 'draft' || !ctx.billingOrgIds.some((o) => eq(o, v.orgId))) fail('NOT_FOUND');
  return v;
}
export async function issueInvoice(ctx: MemberCtx, i: { id: string }) {
  need(ctx, 'finance.write'); requireFeature(ctx, 'invoices');
  const v = await loadInvoice(ctx, i.id);
  if (v.totals.totalMinor <= 0) fail('VALIDATION_ERROR', 'Tổng tiền phải lớn hơn 0.');
  const org = (await (await col('clientOrgs')).findOne({ _id: v.orgId }))!;
  await tx(async (s) => {
    // Names, tax code and address are frozen here; later CRM edits do not reach issued documents.
    const snapshot = { studio: { name: ctx.ws.branding.portalName, bank: ctx.ws.bank?.name ?? '', account: ctx.ws.bank?.account ?? '', holder: ctx.ws.bank?.holder ?? '', note: ctx.ws.bank?.note ?? '' }, client: { name: org.name, legalName: org.legalName ?? '', taxCode: org.taxCode ?? '', address: org.address ?? '', email: org.billingEmail ?? '' } };
    const r = await (await col('studioInvoices')).updateOne({ _id: v._id, status: 'draft' }, { $set: { status: 'issued', issuedAt: new Date(), snapshot, updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await notify(ctx.ws, await billingContacts(ctx.ws._id, v.orgId, s), { type: 'invoice', title: 'Yêu cầu thanh toán ' + v.number, body: v.title + ' · ' + formatMoney(v.totals.totalMinor, v.currency), href: '/p/' + ctx.ws.slug + '/invoices/' + v._id, audience: 'client', key: 'inv:' + v._id }, { session: s });
    await activity(ctx, { projectId: v.projectId, orgId: v.orgId, type: 'invoice.issued', audience: 'client', finance: true, text: 'Phát hành ' + v.number }, s);
    await auditCtx(ctx, 'invoice.issued', v.number, { total: v.totals.totalMinor, currency: v.currency }, s);
  });
}
export async function voidInvoice(ctx: MemberCtx, i: { id: string; reason: string }) {
  need(ctx, 'finance.write');
  const v = await loadInvoice(ctx, i.id);
  if (i.reason.trim().length < 5) fail('VALIDATION_ERROR', undefined, { reason: 'Nêu lý do huỷ.' });
  const r = await (await col('studioInvoices')).updateOne({ _id: v._id, status: { $in: ['draft', 'issued'] }, paidMinor: 0 }, { $set: { status: 'void', voidReason: i.reason.trim(), sourceKey: v.sourceKey ? v.sourceKey + ':void:' + v._id : undefined, updatedAt: new Date() } });
  if (!r.modifiedCount) fail('CONFLICT', 'Đã có tiền được ghi nhận. Hoàn hoặc chuyển khoản tiền đó trước khi huỷ.');
  // Approved hours billed on a voided request become billable again.
  await (await col('timeEntries')).updateMany({ workspaceId: ctx.ws._id, invoiceId: v._id }, { $set: { invoiceId: null } });
  await auditCtx(ctx, 'invoice.void', v.number, { reason: i.reason });
}

// ── Payments ────────────────────────────────────────────────────────────────
export const submitInput = z.object({ invoiceId: V.id, amount: V.str(24), note: V.optStr(500), evidenceAssetId: V.optId, opKey: V.opKey });
/** A client saying "I have paid" is a claim. It changes no balance and unlocks nothing. */
export async function submitPayment(ctx: ClientCtx, i: z.output<typeof submitInput>) {
  const v = await loadInvoice(ctx, i.invoiceId);
  if (v.status !== 'issued' || balance(v) <= 0) fail('CONFLICT', 'Khoản này không còn chờ thanh toán.');
  const amountMinor = parseMoney(i.amount, v.currency);
  if (amountMinor <= 0) fail('VALIDATION_ERROR', undefined, { amount: 'Số tiền phải lớn hơn 0.' });
  let evidenceAssetId: ObjectId | null = null;
  if (i.evidenceAssetId) evidenceAssetId = (await (await col('mediaAssets')).findOne({ _id: oid(i.evidenceAssetId), workspaceId: ctx.ws._id, purpose: 'receipt', ownerId: ctx.user._id, status: 'ready' }))?._id ?? fail('VALIDATION_ERROR', 'Ảnh biên lai chưa sẵn sàng.');
  const P = await col('studioPayments');
  if (await P.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey })) return;
  if ((await P.countDocuments({ workspaceId: ctx.ws._id, invoiceId: v._id, status: 'pending_verification' })) >= 5) fail('RATE_LIMITED', 'Đã có nhiều lần báo chuyển khoản đang chờ đối soát.');
  const doc: StudioPayment = { _id: new ObjectId(), workspaceId: ctx.ws._id, orgId: v.orgId, amountMinor, currency: v.currency, reference: v.reference, method: 'bank_transfer', status: 'pending_verification', invoiceId: v._id, submittedBy: authorOf(ctx), evidenceAssetId, evidenceNote: i.note, allocatedMinor: 0, refundedMinor: 0, opKey: i.opKey, bankRef: null, ...stamp() };
  try { await P.insertOne(doc); } catch (e) { if (isDup(e)) return; throw e; }
  await notify(ctx.ws, await membersWith(ctx.ws._id, 'finance.verify'), { type: 'invoice', title: 'Khách báo đã chuyển: ' + formatMoney(amountMinor, v.currency), body: v.number + '. Cần đối chiếu sao kê.', href: '/w/' + ctx.ws.slug + '/payments', audience: 'internal', key: 'pay:' + doc._id });
  await activity(ctx, { projectId: v.projectId, orgId: v.orgId, type: 'payment.claimed', audience: 'client', finance: true, text: 'Báo đã chuyển khoản cho ' + v.number });
}
export const confirmInput = z.object({ paymentId: V.optId, invoiceId: V.optId, amount: V.str(24), receivedAt: V.dateStr, bankRef: V.str(80, 3), reason: V.optStr(500), method: z.enum(['bank_transfer', 'cash', 'other']).default('bank_transfer'), opKey: V.opKey });
/**
 * Reconciliation. The actual amount and the bank reference come from the bank statement, typed by someone holding
 * finance.verify. bankRef is unique per workspace, so one statement line can be recorded once only.
 */
export async function confirmPayment(ctx: MemberCtx, i: z.output<typeof confirmInput>) {
  need(ctx, 'finance.verify');
  const P = await col('studioPayments');
  const claim = i.paymentId ? (await P.findOne({ _id: oid(i.paymentId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND') : null;
  const inv = await loadInvoice(ctx, String(claim?.invoiceId ?? i.invoiceId ?? ''));
  const actual = parseMoney(i.amount, inv.currency);
  if (actual <= 0) fail('VALIDATION_ERROR', undefined, { amount: 'Số tiền phải lớn hơn 0.' });
  if (claim && actual !== claim.amountMinor && i.reason.length < 5) fail('VALIDATION_ERROR', undefined, { reason: 'Số thực nhận khác số khách báo. Ghi rõ lý do.' });
  const { opKey, ...b } = i;
  try {
    return await tx((s) => once('studio.pay:' + String(ctx.ws._id), opKey, b, s, async () => {
      const x = { session: s }, now = new Date();
      const base = { status: 'confirmed' as const, amountMinor: actual, bankRef: i.bankRef, receivedAt: endOfDay(i.receivedAt, ctx.ws.timezone), verifiedBy: ctx.user._id, verifiedByName: ctx.user.name, verifiedAt: now, reason: i.reason, updatedAt: now };
      let id: ObjectId;
      if (claim) { const r = await P.updateOne({ _id: claim._id, status: 'pending_verification' }, { $set: { ...base, evidenceNote: claim.evidenceNote + (actual !== claim.amountMinor ? ' [Khách báo ' + formatMoney(claim.amountMinor, claim.currency) + ']' : '') } }, x); if (!r.modifiedCount) fail('CONFLICT', 'Khoản này đã được xử lý.'); id = claim._id; }
      else { id = new ObjectId(); await P.insertOne({ _id: id, workspaceId: ctx.ws._id, orgId: inv.orgId, currency: inv.currency, reference: inv.reference, method: i.method, invoiceId: inv._id, submittedBy: authorOf(ctx), evidenceNote: '', allocatedMinor: 0, refundedMinor: 0, opKey, createdAt: now, ...base }, x); }
      const cur = (await (await col('studioInvoices')).findOne({ _id: inv._id }, x))!;
      const take = cur.status === 'issued' ? Math.min(actual, Math.max(0, balance(cur))) : 0;
      if (take > 0) await allocateTx(ctx, id, inv._id, take, s);
      await activity(ctx, { projectId: inv.projectId, orgId: inv.orgId, type: 'payment.confirmed', audience: 'client', finance: true, text: 'Xác nhận ' + formatMoney(actual, inv.currency) + ' cho ' + inv.number }, s);
      await notify(ctx.ws, await billingContacts(ctx.ws._id, inv.orgId, s), { type: 'invoice', title: 'Đã nhận ' + formatMoney(actual, inv.currency), body: inv.number, href: '/p/' + ctx.ws.slug + '/invoices/' + inv._id, audience: 'client', key: 'paid:' + id }, { session: s });
      await auditCtx(ctx, 'payment.confirmed', String(id), { invoice: inv.number, amount: actual, claimed: claim?.amountMinor ?? null, bankRefTail: i.bankRef.slice(-4) }, s);
      return { paymentId: String(id), allocated: take, unallocated: actual - take };
    }));
  } catch (e) { if (isDup(e)) fail('CONFLICT', 'Mã giao dịch ngân hàng này đã được ghi nhận cho một khoản khác.'); throw e; }
}
/** Both sides are conditional increments: an invoice cannot be over-allocated and a payment cannot be over-spent. */
async function allocateTx(ctx: MemberCtx, paymentId: ObjectId, invoiceId: ObjectId, amount: number, s: any) {
  const x = { session: s };
  const p = await (await col('studioPayments')).findOneAndUpdate({ _id: paymentId, workspaceId: ctx.ws._id, status: 'confirmed', $expr: { $gte: ['$amountMinor', { $add: ['$allocatedMinor', '$refundedMinor', amount] }] } }, { $inc: { allocatedMinor: amount } }, { ...x, returnDocument: 'after' });
  if (!p) fail('CONFLICT', 'Khoản tiền không còn đủ để phân bổ.');
  const v = await (await col('studioInvoices')).findOneAndUpdate({ _id: invoiceId, workspaceId: ctx.ws._id, status: 'issued', currency: p!.currency, orgId: p!.orgId, $expr: { $gte: ['$totals.totalMinor', { $add: ['$paidMinor', '$creditedMinor', amount] }] } }, { $inc: { paidMinor: amount }, $set: { updatedAt: new Date() } }, { ...x, returnDocument: 'after' });
  if (!v) fail('CONFLICT', 'Vượt số còn phải trả, khác tiền tệ hoặc khác khách hàng.');
  await (await col('studioPaymentAllocations')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, paymentId, invoiceId, amountMinor: amount, currency: p!.currency, kind: 'payment', by: ctx.user._id, ...stamp() }, x);
  if (v!.changeRequestId && balance(v!) <= 0) {
    const c = await (await col('changeRequests')).findOne({ _id: v!.changeRequestId, startPolicy: 'on_payment' }, x);
    if (c) { const { unlockCr } = await import('@/modules/quotes/service'); await unlockCr(c, s); }
  }
  if (balance(v!) <= 0) {
    const p2 = v!.projectId && v!.kind === 'deposit' ? await (await col('projects')).findOne({ _id: v!.projectId }, x) : null;
    const dep = p2?.checklist.find((c) => c.label === 'Đặt cọc' && !c.done);
    if (dep) await (await col('projects')).updateOne({ _id: p2!._id, 'checklist.key': dep.key }, { $set: { 'checklist.$.done': true } }, x);
  }
}
export const allocateInput = z.object({ paymentId: V.id, invoiceId: V.id, amount: V.str(24) });
export async function allocate(ctx: MemberCtx, i: z.output<typeof allocateInput>) {
  need(ctx, 'finance.verify');
  const v = await loadInvoice(ctx, i.invoiceId);
  const amount = parseMoney(i.amount, v.currency);
  if (amount <= 0) fail('VALIDATION_ERROR', undefined, { amount: 'Số tiền phải lớn hơn 0.' });
  await tx(async (s) => { await allocateTx(ctx, oid(i.paymentId), v._id, amount, s); await auditCtx(ctx, 'payment.allocated', i.paymentId, { invoice: v.number, amount }, s); });
}
export async function rejectPayment(ctx: MemberCtx, i: { paymentId: string; reason: string }) {
  need(ctx, 'finance.verify');
  if (i.reason.trim().length < 5) fail('VALIDATION_ERROR', undefined, { reason: 'Nêu lý do để khách kiểm tra lại.' });
  const p = await (await col('studioPayments')).findOneAndUpdate({ _id: oid(i.paymentId), workspaceId: ctx.ws._id, status: 'pending_verification' }, { $set: { status: 'rejected', reason: i.reason.trim(), verifiedBy: ctx.user._id, verifiedByName: ctx.user.name, verifiedAt: new Date() } });
  if (!p) fail('CONFLICT', 'Khoản này đã được xử lý.');
  if (p!.submittedBy.userId) await notify(ctx.ws, [p!.submittedBy.userId], { type: 'invoice', title: 'Chưa đối soát được khoản chuyển', body: i.reason, href: '/p/' + ctx.ws.slug + '/invoices/' + p!.invoiceId, audience: 'client', key: 'payr:' + p!._id });
  await auditCtx(ctx, 'payment.rejected', i.paymentId, { reason: i.reason });
}

// ── Adjustments ─────────────────────────────────────────────────────────────
export const adjustInput = z.object({ type: z.enum(['credit', 'refund']), invoiceId: V.optId, paymentId: V.optId, amount: V.str(24), reason: V.str(500, 5), opKey: V.opKey });
export async function requestAdjustment(ctx: MemberCtx, i: z.output<typeof adjustInput>) {
  need(ctx, 'finance.write');
  const A = await col('studioAdjustments');
  if (await A.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey })) return;
  const base = { _id: new ObjectId(), workspaceId: ctx.ws._id, reason: i.reason, requestedBy: ctx.user._id, opKey: i.opKey, ...stamp() };
  if (i.type === 'credit') {
    const v = await loadInvoice(ctx, i.invoiceId ?? '');
    const amountMinor = parseMoney(i.amount, v.currency);
    await tx(async (s) => {
      const r = await (await col('studioInvoices')).updateOne({ _id: v._id, status: 'issued', $expr: { $gte: ['$totals.totalMinor', { $add: ['$paidMinor', '$creditedMinor', amountMinor] }] } }, { $inc: { creditedMinor: amountMinor } }, { session: s });
      if (!r.modifiedCount || amountMinor <= 0) fail('CONFLICT', 'Số giảm vượt quá số còn phải trả.');
      await A.insertOne({ ...base, type: 'credit', invoiceId: v._id, paymentId: null, amountMinor, currency: v.currency, status: 'confirmed', confirmedBy: ctx.user._id, confirmedAt: new Date() }, { session: s });
      await auditCtx(ctx, 'invoice.credited', v.number, { amount: amountMinor, reason: i.reason }, s);
    });
  } else {
    const p = (isOid(i.paymentId) ? await (await col('studioPayments')).findOne({ _id: oid(i.paymentId!), workspaceId: ctx.ws._id, status: 'confirmed' }) : null) ?? fail('NOT_FOUND');
    const amountMinor = parseMoney(i.amount, p.currency);
    if (amountMinor <= 0 || amountMinor > p.amountMinor - p.refundedMinor) fail('VALIDATION_ERROR', undefined, { amount: 'Vượt số còn có thể hoàn.' });
    // Only a request: no money is considered returned yet.
    await A.insertOne({ ...base, type: 'refund', invoiceId: p.invoiceId ?? null, paymentId: p._id, amountMinor, currency: p.currency, status: 'requested' });
    await auditCtx(ctx, 'refund.requested', String(p._id), { amount: amountMinor, reason: i.reason });
  }
}
export const refundConfirmInput = z.object({ id: V.id, confirm: V.bool, bankRef: V.optStr(80) });
/** Marks money as actually returned. Reverses allocations as needed, which re-locks any payment gate that relied on them. */
export async function settleRefund(ctx: MemberCtx, i: z.output<typeof refundConfirmInput>) {
  need(ctx, 'finance.verify');
  if (i.confirm && i.bankRef.length < 3) fail('VALIDATION_ERROR', undefined, { bankRef: 'Cần mã giao dịch hoàn tiền từ ngân hàng.' });
  await tx(async (s) => {
    const x = { session: s }, A = await col('studioAdjustments');
    const a = await A.findOneAndUpdate({ _id: oid(i.id), workspaceId: ctx.ws._id, type: 'refund', status: 'requested' }, { $set: { status: i.confirm ? 'confirmed' : 'rejected', confirmedBy: ctx.user._id, confirmedAt: new Date(), bankRef: i.bankRef, updatedAt: new Date() } }, x);
    if (!a) fail('CONFLICT', 'Yêu cầu hoàn này đã được xử lý.');
    if (i.confirm) {
      const P = await col('studioPayments');
      const p = await P.findOneAndUpdate({ _id: a!.paymentId!, status: 'confirmed', $expr: { $gte: ['$amountMinor', { $add: ['$refundedMinor', a!.amountMinor] }] } }, { $inc: { refundedMinor: a!.amountMinor } }, { ...x, returnDocument: 'after' });
      if (!p) fail('CONFLICT', 'Không thể hoàn quá số tiền đã nhận.');
      let need2 = Math.max(0, p!.allocatedMinor - (p!.amountMinor - p!.refundedMinor));
      if (need2 > 0) {
        const L = await col('studioPaymentAllocations');
        const net = await L.aggregate<{ _id: ObjectId; n: number }>([{ $match: { workspaceId: ctx.ws._id, paymentId: p!._id } }, { $group: { _id: '$invoiceId', n: { $sum: { $cond: [{ $eq: ['$kind', 'reversal'] }, { $multiply: ['$amountMinor', -1] }, '$amountMinor'] } } } }], x).toArray();
        for (const g of net) {
          const back = Math.min(need2, g.n); if (back <= 0) continue;
          await L.insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, paymentId: p!._id, invoiceId: g._id, amountMinor: back, currency: p!.currency, kind: 'reversal', by: ctx.user._id, note: 'Hoàn tiền', ...stamp() }, x);
          await (await col('studioInvoices')).updateOne({ _id: g._id, paidMinor: { $gte: back } }, { $inc: { paidMinor: -back } }, x);
          await P.updateOne({ _id: p!._id }, { $inc: { allocatedMinor: -back } }, x);
          need2 -= back;
        }
        if (need2 > 0) fail('CONFLICT');
      }
      await activity(ctx, { orgId: p!.orgId, type: 'payment.refunded', audience: 'client', finance: true, text: 'Hoàn ' + formatMoney(a!.amountMinor, a!.currency) }, s);
    }
    await auditCtx(ctx, i.confirm ? 'refund.confirmed' : 'refund.rejected', i.id, { amount: a!.amountMinor }, s);
  });
}
// ── Lists, aging, reminders, recurring ─────────────────────────────────────
export async function listInvoices(ctx: Ctx, q: { state?: string; org?: string; project?: string } = {}) {
  const f: any = { workspaceId: ctx.ws._id };
  if (ctx.kind === 'client') { f.orgId = { $in: ctx.billingOrgIds }; f.status = { $in: ['issued', 'void'] }; }
  else { need(ctx, 'finance.read'); if (isOid(q.org)) f.orgId = oid(q.org!); if (isOid(q.project)) f.projectId = oid(q.project!); }
  const rows = await (await col('studioInvoices')).find(f).sort({ createdAt: -1 }).limit(300).toArray();
  return q.state && q.state in INV_LABEL ? rows.filter((r) => invState(r) === q.state) : rows;
}
export async function receivables(ctx: MemberCtx) {
  need(ctx, 'finance.read');
  const rows = await (await col('studioInvoices')).find({ workspaceId: ctx.ws._id, status: 'issued', $expr: { $gt: ['$totals.totalMinor', { $add: ['$paidMinor', '$creditedMinor'] }] } }).sort({ dueAt: 1 }).limit(500).toArray();
  const now = Date.now(), out: Record<string, { current: number; d30: number; d60: number; over: number; total: number }> = {};
  for (const v of rows) {
    const b = balance(v), late = v.dueAt ? Math.floor((now - +v.dueAt) / 86_400_000) : -1;
    const o = (out[v.currency] ??= { current: 0, d30: 0, d60: 0, over: 0, total: 0 });
    o[late < 0 ? 'current' : late < 30 ? 'd30' : late < 60 ? 'd60' : 'over'] += b; o.total += b;
  }
  return { byCurrency: out, rows };
}
/** At most one reminder a week per invoice, and none once the balance is settled. */
export async function remindInvoices(now = new Date()) {
  const I = await col('studioInvoices');
  const rows = await I.find({ status: 'issued', dueAt: { $lt: now }, $or: [{ remindedAt: { $exists: false } }, { remindedAt: { $lt: addDays(now, -7) } }], $expr: { $gt: ['$totals.totalMinor', { $add: ['$paidMinor', '$creditedMinor'] }] } } as any).limit(200).toArray();
  for (const v of rows) {
    const c = await I.updateOne({ _id: v._id, remindedAt: v.remindedAt ?? { $exists: false } } as any, { $set: { remindedAt: now } });
    if (!c.modifiedCount) continue;
    const ws = await (await col('workspaces')).findOne({ _id: v.workspaceId, status: 'active' });
    if (ws) await notify(ws, await billingContacts(v.workspaceId, v.orgId), { type: 'reminder', title: 'Quá hạn thanh toán: ' + v.number, body: v.title, href: '/p/' + ws.slug + '/invoices/' + v._id, audience: 'client', key: 'invr:' + v._id + ':' + ymd(now) });
  }
  return rows.length;
}
export const recurringInput = z.object({ invoiceId: V.id, everyMonths: V.int(1, 12), firstAt: V.dateStr, dueDays: V.int(0, 90) });
export async function makeRecurring(ctx: MemberCtx, i: z.output<typeof recurringInput>) {
  need(ctx, 'finance.write');
  const v = await loadInvoice(ctx, i.invoiceId);
  await (await col('recurringInvoices')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, orgId: v.orgId, projectId: v.projectId, title: v.title, pricing: { lines: v.lines, discount: v.discount, taxBp: v.taxBp, currency: v.currency, totals: v.totals }, everyMonths: i.everyMonths, nextAt: endOfDay(i.firstAt, ctx.ws.timezone), dueDays: i.dueDays, active: true, runs: 0, ...stamp() });
}
export async function stopRecurring(ctx: MemberCtx, i: { id: string }) { need(ctx, 'finance.write'); await (await col('recurringInvoices')).updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, { $set: { active: false } }); }
/** Creates a draft for a person to issue. It never charges anyone. */
export async function runRecurring(now = new Date()) {
  const R = await col('recurringInvoices');
  for (const r of await R.find({ active: true, nextAt: { $lte: now } }).limit(100).toArray()) {
    const ws = await (await col('workspaces')).findOne({ _id: r.workspaceId, status: 'active' });
    if (!ws) continue;
    await tx(async (s) => {
      const u = await R.updateOne({ _id: r._id, active: true, runs: r.runs }, { $inc: { runs: 1 }, $set: { nextAt: addMonths(r.nextAt, r.everyMonths) } }, { session: s });
      if (!u.modifiedCount) return;
      const id = await draftInvoice({ ws, user: { _id: ws.ownerId } }, { orgId: r.orgId, projectId: r.projectId, title: r.title, pricing: r.pricing, dueDays: r.dueDays, kind: 'standard', sourceKey: 'recur:' + r._id + ':' + r.runs, notes: '' }, s);
      await notify(ws, await membersWith(ws._id, 'finance.write', s), { type: 'invoice', title: 'Yêu cầu thanh toán định kỳ cần phát hành', body: r.title, href: '/w/' + ws.slug + '/invoices/' + id, audience: 'internal', key: 'recur:' + r._id + ':' + r.runs, email: false }, { session: s });
    });
  }
}
