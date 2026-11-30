import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { capabilities } from '@/lib/env';
import { fail, isDup } from '@/lib/errors';
import { once, rateLimit } from '@/lib/guard';
import { shortCode } from '@/lib/crypto';
import * as V from '@/lib/validate';
import { formatMoney, mulDiv, parseMoney } from '@/lib/money';
import { addDays, addMonths, endOfDay, DEFAULT_TZ, ymd } from '@/lib/time';
import { need, type MemberCtx } from '@/lib/context';
import type { Feature, PlatformRole, SaasOrder, SaasSubscription, User } from '@/lib/schema';
import { audit, auditCtx, membersWith, notify, stamp, track } from '@/modules/ops/events';
import { computeEntitlements, effectiveStatus, plan, usage } from './entitlements';

/** CLIENTSPACE ↔ WORKSPACE ledger. Separate collections, separate permissions, never mixed with studio_* money. */
export const GRACE_DAYS = 7, ORDER_TTL_DAYS = 10;
export interface PlatformCtx { user: User; requestId: string }
export function needPlatform(u: User, ...roles: PlatformRole[]) {
  // Role lives on the user row and is only ever set by the admin:grant CLI; workspace roles never reach here.
  if (!u.platformRoles?.some((r) => r === 'admin' || roles.includes(r))) fail('NOT_FOUND');
}
export async function activePlans() {
  const all = await (await col('planCatalogVersions')).find({ status: 'active' }).sort({ order: 1, version: -1 }).toArray();
  const seen = new Set<string>();
  return all.filter((p) => !seen.has(p.code) && seen.add(p.code));
}
export const trialInput = z.object({ planCode: z.enum(['solo', 'studio']) });
/** One trial per person and per workspace: making another workspace does not reset it. */
export async function startTrial(ctx: MemberCtx, i: z.output<typeof trialInput>) {
  need(ctx, 'billing.manage');
  const p = (await plan(i.planCode)) ?? fail('NOT_FOUND');
  if (!p.trialDays) fail('VALIDATION_ERROR', 'Gói này không có dùng thử.');
  await tx(async (s) => {
    const owner = await (await col('users')).updateOne({ _id: ctx.ws.ownerId, trialUsedAt: null }, { $set: { trialUsedAt: new Date() } }, { session: s });
    if (!owner.modifiedCount) fail('CONFLICT', 'Chủ workspace này đã dùng thử trước đây.');
    const now = new Date();
    const r = await (await col('saasSubscriptions')).updateOne({ workspaceId: ctx.ws._id, status: 'free' }, { $set: { planCode: p.code, planVersion: p.version, status: 'trialing', periodStart: now, periodEnd: addDays(now, p.trialDays), graceUntil: null, cancelAtPeriodEnd: false, updatedAt: now }, $inc: { revision: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT', 'Workspace đang có gói khác.');
    await auditCtx(ctx, 'billing.trial_started', p.code, { days: p.trialDays }, s);
  });
  await track('trial_started', { workspaceId: ctx.ws._id, once: true });
}
// ── Orders ──────────────────────────────────────────────────────────────────
export const orderInput = z.object({ planCode: V.str(20), months: V.int(1, 12), coupon: V.optStr(30), opKey: V.opKey });
/** Amount, currency and entitlements come from the catalogue. The request only names a plan and a period. */
export async function createOrder(ctx: MemberCtx, i: z.output<typeof orderInput>): Promise<string> {
  need(ctx, 'billing.manage');
  if (ctx.ws.isDemo) fail('FEATURE_UNAVAILABLE', 'Bản demo không đặt gói.');
  if (!capabilities().saasBank) fail('PROVIDER_UNAVAILABLE', 'ClientSpace chưa mở nhận thanh toán trên hệ thống này.');
  await rateLimit('order', String(ctx.ws._id), 10, 86_400_000);
  const p = (await plan(i.planCode)) ?? fail('NOT_FOUND');
  const pr = p.prices.find((x) => x.months === i.months && x.currency === 'VND') ?? fail('VALIDATION_ERROR', 'Chu kỳ không hợp lệ.');
  const O = await col('saasOrders');
  return tx((s) => once('saas.order:' + String(ctx.ws._id), i.opKey, { p: p.code, m: i.months, c: i.coupon }, s, async () => {
    const open = await O.findOne({ workspaceId: ctx.ws._id, status: { $in: ['created', 'pending_verification'] }, expiresAt: { $gt: new Date() } }, { session: s });
    if (open) fail('CONFLICT', 'Đang có đơn ' + open.code + ' chờ xử lý. Hoàn tất hoặc huỷ đơn đó trước.');
    const sub = await (await col('saasSubscriptions')).findOne({ workspaceId: ctx.ws._id }, { session: s });
    const live = sub && ['active', 'grace', 'canceled'].includes(effectiveStatus(sub, new Date()));
    const kind: SaasOrder['kind'] = live ? (sub.planCode === p.code ? 'renew' : 'upgrade') : 'new';
    if (kind === 'upgrade') { const cur = await plan(sub!.planCode, sub!.planVersion); if (cur && cur.order > p.order) fail('VALIDATION_ERROR', 'Đây là gói thấp hơn. Dùng “Hạ gói” để đổi khi hết kỳ, không cần đặt đơn mới.'); }
    const _id = new ObjectId();
    let discountMinor = 0, couponCode: string | null = null;
    if (i.coupon) ({ discountMinor, code: couponCode } = await holdCoupon(ctx, i.coupon, p.code, pr.amountMinor, pr.currency, _id, s));
    const doc: SaasOrder = { _id, workspaceId: ctx.ws._id, code: 'CSP' + shortCode(8), kind, plan: { code: p.code, version: p.version, name: p.name, features: p.features, limits: p.limits }, months: i.months, currency: pr.currency, listMinor: pr.amountMinor, discountMinor, amountMinor: pr.amountMinor - discountMinor, couponCode, status: 'created', buyerId: ctx.user._id, expiresAt: addDays(new Date(), ORDER_TTL_DAYS), workspaceName: ctx.ws.name, revision: 0, ...stamp() };
    if (doc.amountMinor <= 0) fail('VALIDATION_ERROR', 'Ưu đãi không được làm đơn về 0. Liên hệ hỗ trợ.');
    await O.insertOne(doc, { session: s });
    await auditCtx(ctx, 'billing.order_created', doc.code, { plan: p.code, months: i.months, amount: doc.amountMinor }, s);
    return String(_id);
  })).then(async (id) => { await track('order_created', { workspaceId: ctx.ws._id, once: true }); return id as string; });
}
/** Cap is enforced by a conditional increment; the redemption row is unique per order, so a retry cannot redeem twice. */
async function holdCoupon(ctx: MemberCtx, raw: string, planCode: string, list: number, currency: string, orderId: ObjectId, s: any) {
  const C = await col('coupons'), code = raw.trim().toUpperCase();
  const bad = () => fail('VALIDATION_ERROR', undefined, { coupon: 'Mã ưu đãi không dùng được cho đơn này.' });
  const c = (await C.findOne({ code, active: true, expiresAt: { $gt: new Date() } }, { session: s })) ?? bad();
  if ((c.planCodes.length && !c.planCodes.includes(planCode)) || (c.amountMinor && c.currency !== currency)) bad();
  const mine = await (await col('couponRedemptions')).countDocuments({ couponId: c._id, workspaceId: ctx.ws._id, status: { $ne: 'released' } }, { session: s });
  if (mine >= c.perWorkspace) bad();
  const r = await C.updateOne({ _id: c._id, $expr: { $lt: ['$redeemed', '$maxRedemptions'] } }, { $inc: { redeemed: 1 } }, { session: s });
  if (!r.modifiedCount) bad();
  await (await col('couponRedemptions')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, couponId: c._id, orderId, status: 'held', ...stamp() }, { session: s });
  return { discountMinor: Math.min(list, c.percentBp ? mulDiv(list, c.percentBp, 10000) : c.amountMinor ?? 0), code };
}
async function releaseCoupon(orderId: ObjectId, s: any) {
  const r = await (await col('couponRedemptions')).findOneAndUpdate({ orderId, status: 'held' }, { $set: { status: 'released', updatedAt: new Date() } }, { session: s });
  if (r) await (await col('coupons')).updateOne({ _id: r.couponId, redeemed: { $gt: 0 } }, { $inc: { redeemed: -1 } }, { session: s });
}
async function loadOrder(ctx: MemberCtx, id: string) {
  need(ctx, 'billing.manage');
  return (isOid(id) ? await (await col('saasOrders')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
}
export { loadOrder };
export async function claimOrderPaid(ctx: MemberCtx, i: { id: string; note: string }) {
  const o = await loadOrder(ctx, i.id);
  const r = await (await col('saasOrders')).updateOne({ _id: o._id, status: 'created', expiresAt: { $gt: new Date() } }, { $set: { status: 'pending_verification', buyerNote: i.note.slice(0, 300), updatedAt: new Date() }, $inc: { revision: 1 } });
  if (!r.modifiedCount && o.status !== 'pending_verification') fail('CONFLICT', 'Đơn đã hết hạn hoặc đã xử lý.');
  await auditCtx(ctx, 'billing.order_claimed', o.code);
}
export async function cancelOrder(ctx: MemberCtx, i: { id: string }) {
  const o = await loadOrder(ctx, i.id);
  await tx(async (s) => {
    const r = await (await col('saasOrders')).updateOne({ _id: o._id, status: 'created' }, { $set: { status: 'canceled', updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT', 'Đơn đã báo thanh toán nên chỉ bộ phận đối soát đóng được.');
    await releaseCoupon(o._id, s);
  });
}
// ── Platform reconciliation ────────────────────────────────────────────────
export const confirmOrderInput = z.object({ orderId: V.id, amount: V.str(24), currency: V.str(3, 3), reference: V.str(30), bankRef: V.str(80, 4), receivedAt: V.dateStr, reason: V.optStr(500), opKey: V.opKey });
/**
 * Confirm one SaaS order. Amount, currency and transfer reference typed from the bank statement must match the order.
 * Payment, ledger line, order and subscription commit together; three unique keys (opKey, bankRef, ledger key = order)
 * each make a second activation impossible. The buyer can never be the confirmer.
 */
export async function confirmOrder(pc: PlatformCtx, i: z.output<typeof confirmOrderInput>) {
  needPlatform(pc.user, 'finance');
  const O = await col('saasOrders');
  const o = (await O.findOne({ _id: oid(i.orderId) })) ?? fail('NOT_FOUND');
  if (o.status === 'confirmed') return { already: true, code: o.code };
  if (await (await col('memberships')).findOne({ workspaceId: o.workspaceId, userId: pc.user._id, status: 'active' })) fail('FORBIDDEN', 'Bạn thuộc workspace mua gói nên không được tự xác nhận. Cần người đối soát khác.');
  const actual = parseMoney(i.amount, i.currency);
  const mismatch = i.currency !== o.currency ? 'Khác đơn vị tiền tệ.' : actual !== o.amountMinor ? 'Số tiền thực nhận khác đơn (' + formatMoney(o.amountMinor, o.currency) + ').' : i.reference.trim().toUpperCase() !== o.code ? 'Nội dung chuyển khoản không khớp mã đơn.' : '';
  if (mismatch) fail('CONFLICT', mismatch + ' Ghi khoản này vào “Chưa khớp” để xử lý, không kích hoạt gói.');
  const { opKey, ...b } = i;
  try {
    return await tx((s) => once('saas.confirm', opKey, b, s, async () => {
      const x = { session: s }, now = new Date();
      const u = await O.updateOne({ _id: o._id, status: { $in: ['created', 'pending_verification', 'expired'] } }, { $set: { status: 'confirmed', confirmedAt: now, updatedAt: now }, $inc: { revision: 1 } }, x);
      if (!u.modifiedCount) fail('CONFLICT', 'Đơn không còn ở trạng thái chờ.');
      const pid = new ObjectId();
      await (await col('saasPayments')).insertOne({ _id: pid, workspaceId: o.workspaceId, orderId: o._id, amountMinor: actual, currency: o.currency, bankRef: i.bankRef.trim(), receivedAt: endOfDay(i.receivedAt, DEFAULT_TZ), status: 'confirmed', confirmedBy: pc.user._id, confirmedByName: pc.user.name, source: 'manual_bank', reason: i.reason, opKey, refundedMinor: 0, ...stamp() }, x);
      const eff = await activate(o, now, s);
      await (await col('saasLedger')).insertOne({ _id: new ObjectId(), workspaceId: o.workspaceId, type: 'payment', orderId: o._id, paymentId: pid, amountMinor: actual, currency: o.currency, key: 'order:' + o._id, note: o.plan.name + ' × ' + o.months + ' tháng', by: pc.user._id, effect: eff as any, ...stamp() }, x);
      await (await col('couponRedemptions')).updateOne({ orderId: o._id, status: 'held' }, { $set: { status: 'used' } }, x);
      await rewardReferral(o, s);
      const ws = (await (await col('workspaces')).findOne({ _id: o.workspaceId }, x))!;
      await notify(ws, await membersWith(ws._id, 'billing.manage', s), { type: 'billing', title: 'Đã kích hoạt gói ' + o.plan.name, body: 'Đơn ' + o.code, href: '/w/' + ws.slug + '/settings/billing', audience: 'internal', key: 'order:' + o._id }, { session: s });
      await audit({ scope: 'platform', workspaceId: o.workspaceId, actorId: pc.user._id, actorName: pc.user.name, action: 'saas.order_confirmed', target: o.code, data: { amount: actual, currency: o.currency, bankRefTail: i.bankRef.slice(-4), reason: i.reason }, requestId: pc.requestId }, s);
      await audit({ scope: 'workspace', workspaceId: o.workspaceId, actorName: 'ClientSpace', action: 'billing.order_confirmed', target: o.code, data: {} }, s);
      return { already: false, code: o.code };
    }));
  } catch (e) {
    if (isDup(e)) { const again = await O.findOne({ _id: o._id }); if (again?.status === 'confirmed') return { already: true, code: o.code }; fail('CONFLICT', 'Mã giao dịch ngân hàng này đã dùng cho một khoản khác.'); }
    throw e;
  }
}
/** Renewal extends from the current end; an upgrade starts now, with no silent proration (docs/BUSINESS_RULES.md). */
async function activate(o: SaasOrder, now: Date, s: any) {
  const S = await col('saasSubscriptions');
  const sub = (await S.findOne({ workspaceId: o.workspaceId }, { session: s })) ?? fail('NOT_FOUND');
  const live = ['active', 'grace', 'canceled'].includes(effectiveStatus(sub, now));
  const same = live && sub.planCode === o.plan.code && sub.periodEnd;
  const from = same && sub.periodEnd! > now ? sub.periodEnd! : now;
  const periodEnd = addMonths(from, o.months);
  const set: Partial<SaasSubscription> = { planCode: o.plan.code, planVersion: o.plan.version, status: 'active', periodStart: same ? sub.periodStart : now, periodEnd, graceUntil: addDays(periodEnd, GRACE_DAYS), cancelAtPeriodEnd: false, scheduled: null, lastOrderId: o._id, updatedAt: now };
  const r = await S.updateOne({ _id: sub._id, revision: sub.revision }, { $set: set, $inc: { revision: 1 } }, { session: s });
  if (!r.modifiedCount) fail('CONFLICT');
  return { from: { plan: sub.planCode, end: sub.periodEnd }, to: { plan: o.plan.code, end: periodEnd } };
}
async function rewardReferral(o: SaasOrder, s: any) {
  const R = await col('referrals');
  const ref = await R.findOne({ referredId: o.buyerId, status: 'signed_up' }, { session: s });
  if (!ref) return;
  // Self-referral guard: someone who already works in the buying workspace earns nothing.
  if (await (await col('memberships')).findOne({ workspaceId: o.workspaceId, userId: ref.referrerId }, { session: s })) { await R.updateOne({ _id: ref._id }, { $set: { status: 'rejected', reason: 'same_workspace' } }, { session: s }); return; }
  const couponId = new ObjectId();
  await (await col('coupons')).insertOne({ _id: couponId, code: 'REF' + shortCode(8), percentBp: 2000, planCodes: [], maxRedemptions: 1, redeemed: 0, expiresAt: addDays(new Date(), 180), active: true, note: 'Thưởng giới thiệu', perWorkspace: 1, ...stamp() }, { session: s });
  await R.updateOne({ _id: ref._id, status: 'signed_up' }, { $set: { status: 'rewarded', workspaceId: o.workspaceId, couponId, updatedAt: new Date() } }, { session: s });
}
export async function rejectOrder(pc: PlatformCtx, i: { orderId: string; reason: string }) {
  needPlatform(pc.user, 'finance');
  if (i.reason.trim().length < 5) fail('VALIDATION_ERROR', undefined, { reason: 'Nêu lý do để người mua kiểm tra.' });
  await tx(async (s) => {
    const o = await (await col('saasOrders')).findOneAndUpdate({ _id: oid(i.orderId), status: { $in: ['created', 'pending_verification'] } }, { $set: { status: 'rejected', reason: i.reason.trim(), updatedAt: new Date() } }, { session: s });
    if (!o) fail('CONFLICT', 'Đơn đã được xử lý.');
    await releaseCoupon(o!._id, s);
    const ws = (await (await col('workspaces')).findOne({ _id: o!.workspaceId }, { session: s }))!;
    await notify(ws, [o!.buyerId], { type: 'billing', title: 'Chưa xác nhận được đơn ' + o!.code, body: i.reason, href: '/w/' + ws.slug + '/settings/billing', audience: 'internal', key: 'orderr:' + o!._id }, { session: s });
    await audit({ scope: 'platform', workspaceId: o!.workspaceId, actorId: pc.user._id, actorName: pc.user.name, action: 'saas.order_rejected', target: o!.code, data: { reason: i.reason }, requestId: pc.requestId }, s);
  });
}
export const unmatchedInput = z.object({ amount: V.str(24), currency: V.str(3, 3), bankRef: V.str(80, 4), receivedAt: V.dateStr, reason: V.str(500, 5), opKey: V.opKey });
/** Wrong amount, missing reference, duplicates: parked as evidence. Grants nothing. */
export async function recordUnmatched(pc: PlatformCtx, i: z.output<typeof unmatchedInput>) {
  needPlatform(pc.user, 'finance');
  try {
    await (await col('saasPayments')).insertOne({ _id: new ObjectId(), workspaceId: null, orderId: null, amountMinor: parseMoney(i.amount, i.currency), currency: i.currency, bankRef: i.bankRef.trim(), receivedAt: endOfDay(i.receivedAt, DEFAULT_TZ), status: 'unmatched', confirmedBy: pc.user._id, confirmedByName: pc.user.name, source: 'manual_bank', reason: i.reason, opKey: i.opKey, refundedMinor: 0, ...stamp() });
  } catch (e) { if (isDup(e)) fail('CONFLICT', 'Mã giao dịch này đã được ghi nhận.'); throw e; }
  await audit({ scope: 'platform', actorId: pc.user._id, actorName: pc.user.name, action: 'saas.payment_unmatched', target: i.bankRef.slice(-4), data: { reason: i.reason }, requestId: pc.requestId });
}
export const saasRefundInput = z.object({ paymentId: V.id, amount: V.str(24), bankRef: V.str(80, 4), reason: V.str(500, 5), endAccess: V.bool, opKey: V.opKey });
export async function refundSaas(pc: PlatformCtx, i: z.output<typeof saasRefundInput>) {
  needPlatform(pc.user, 'finance');
  const { opKey, ...b } = i;
  await tx((s) => once('saas.refund', opKey, b, s, async () => {
    const x = { session: s }, P = await col('saasPayments');
    const p0 = (await P.findOne({ _id: oid(i.paymentId) }, x)) ?? fail('NOT_FOUND');
    const amt = parseMoney(i.amount, p0.currency);
    if (amt <= 0) fail('VALIDATION_ERROR', undefined, { amount: 'Số tiền phải lớn hơn 0.' });
    const p = await P.findOneAndUpdate({ _id: p0._id, $expr: { $gte: ['$amountMinor', { $add: ['$refundedMinor', amt] }] } }, { $inc: { refundedMinor: amt } }, { ...x, returnDocument: 'after' });
    if (!p) fail('CONFLICT', 'Không thể hoàn quá số đã nhận.');
    if (p!.refundedMinor === p!.amountMinor) await P.updateOne({ _id: p!._id }, { $set: { status: 'reversed' } }, x);
    if (p!.workspaceId) {
      await (await col('saasLedger')).insertOne({ _id: new ObjectId(), workspaceId: p!.workspaceId, type: 'refund', orderId: p!.orderId ?? undefined, paymentId: p!._id, amountMinor: -amt, currency: p!.currency, key: 'refund:' + opKey, note: i.reason, by: pc.user._id, ...stamp() }, x);
      if (p!.refundedMinor === p!.amountMinor && p!.orderId) await (await col('saasOrders')).updateOne({ _id: p!.orderId }, { $set: { status: 'refunded' } }, x);
      if (i.endAccess) await (await col('saasSubscriptions')).updateOne({ workspaceId: p!.workspaceId }, { $set: { status: 'expired', periodEnd: new Date(), graceUntil: null }, $inc: { revision: 1 } }, x);
    }
    await audit({ scope: 'platform', workspaceId: p!.workspaceId, actorId: pc.user._id, actorName: pc.user.name, action: 'saas.refunded', target: String(p!._id), data: { amount: amt, reason: i.reason, endAccess: i.endAccess }, requestId: pc.requestId }, s);
  }));
}
// ── Plan changes, overrides, reconcile ─────────────────────────────────────
export async function scheduleDowngrade(ctx: MemberCtx, i: { planCode: string }) {
  need(ctx, 'billing.manage');
  const S = await col('saasSubscriptions'), sub = (await S.findOne({ workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  const p = (await plan(i.planCode)) ?? fail('NOT_FOUND'), cur = await plan(sub.planCode, sub.planVersion);
  if (!sub.periodEnd || !cur || p.order >= cur.order) fail('VALIDATION_ERROR', 'Chỉ hẹn hạ xuống gói thấp hơn.');
  await S.updateOne({ _id: sub._id, revision: sub.revision }, p.code === 'free' ? { $set: { cancelAtPeriodEnd: true, scheduled: null }, $inc: { revision: 1 } } : { $set: { scheduled: { planCode: p.code, planVersion: p.version, at: sub.periodEnd! } }, $inc: { revision: 1 } });
  await auditCtx(ctx, 'billing.downgrade_scheduled', p.code, { at: sub.periodEnd });
}
export async function setCancel(ctx: MemberCtx, i: { cancel: boolean }) {
  need(ctx, 'billing.manage');
  await (await col('saasSubscriptions')).updateOne({ workspaceId: ctx.ws._id, status: { $in: ['active', 'trialing'] } }, { $set: { cancelAtPeriodEnd: i.cancel, ...(i.cancel ? {} : { scheduled: null }) }, $inc: { revision: 1 } });
  await auditCtx(ctx, i.cancel ? 'billing.cancel_scheduled' : 'billing.cancel_undone', ctx.ws.slug);
}
export async function overLimits(workspaceId: ObjectId, code?: string) {
  const p = code ? await plan(code) : null, ent = await computeEntitlements(workspaceId), u = await usage(workspaceId), lim = p?.limits ?? ent.limits;
  return [{ key: 'seats', used: u.seats.used + u.seats.reserved, limit: lim.seats }, { key: 'projects', used: u.projects.used, limit: lim.projects }, { key: 'storageBytes', used: u.storage.used + u.storage.reserved, limit: lim.storageBytes }, { key: 'activeRequests', used: u.activeRequests.used, limit: lim.activeRequests }, { key: 'clients', used: u.clients.used, limit: lim.clients }];
}
export const overrideInput = z.object({ workspaceId: V.id, features: V.list(30), seats: V.optInt(0, 1000), projects: V.optInt(0, 10000), storageGb: V.optInt(0, 1000), days: V.int(1, 365), reason: V.str(500, 5) });
export async function grantOverride(pc: PlatformCtx, i: z.output<typeof overrideInput>) {
  needPlatform(pc.user);
  const limits: any = {};
  if (i.seats != null) limits.seats = i.seats; if (i.projects != null) limits.projects = i.projects; if (i.storageGb != null) limits.storageBytes = i.storageGb * 1024 ** 3;
  if (!(await (await col('workspaces')).findOne({ _id: oid(i.workspaceId) }))) fail('NOT_FOUND');
  await (await col('entitlementOverrides')).insertOne({ _id: new ObjectId(), workspaceId: oid(i.workspaceId), features: i.features as Feature[], limits, reason: i.reason, expiresAt: addDays(new Date(), i.days), by: pc.user._id, revokedAt: null, ...stamp() });
  await audit({ scope: 'platform', workspaceId: oid(i.workspaceId), actorId: pc.user._id, actorName: pc.user.name, action: 'saas.override_granted', target: i.workspaceId, data: { features: i.features, limits, days: i.days, reason: i.reason }, requestId: pc.requestId });
}
export async function revokeOverride(pc: PlatformCtx, i: { id: string }) {
  needPlatform(pc.user);
  await (await col('entitlementOverrides')).updateOne({ _id: oid(i.id) }, { $set: { revokedAt: new Date() } });
  await audit({ scope: 'platform', actorId: pc.user._id, actorName: pc.user.name, action: 'saas.override_revoked', target: i.id, requestId: pc.requestId });
}
export const couponInput = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,20}$/, '4–20 chữ hoặc số.'), percent: V.optInt(1, 90), amount: V.optStr(20), planCodes: V.list(6), max: V.int(1, 10000), perWorkspace: V.int(1, 10), expiresAt: V.dateStr, note: V.optStr(200) });
export async function createCoupon(pc: PlatformCtx, i: z.output<typeof couponInput>) {
  needPlatform(pc.user, 'finance');
  if (!i.percent === !i.amount) fail('VALIDATION_ERROR', undefined, { percent: 'Chọn phần trăm hoặc số tiền, chỉ một trong hai.' });
  try { await (await col('coupons')).insertOne({ _id: new ObjectId(), code: i.code, percentBp: i.percent ? i.percent * 100 : undefined, amountMinor: i.amount ? parseMoney(i.amount, 'VND') : undefined, currency: 'VND', planCodes: i.planCodes, maxRedemptions: i.max, redeemed: 0, perWorkspace: i.perWorkspace, expiresAt: endOfDay(i.expiresAt, DEFAULT_TZ), active: true, note: i.note, ...stamp() }); }
  catch (e) { if (isDup(e)) fail('CONFLICT', undefined, { code: 'Mã đã tồn tại.' }); throw e; }
  await audit({ scope: 'platform', actorId: pc.user._id, actorName: pc.user.name, action: 'saas.coupon_created', target: i.code, requestId: pc.requestId });
}
export interface Drift { workspaceId: string; code: string; detail: string; fixed: boolean }
/**
 * Entitlement reconciliation. A confirmed order with no ledger line, or a subscription that promises more than its
 * confirmed orders paid for, is drift. Missing ledger lines are repaired; unexplained access is reported, not guessed at.
 */
export async function reconcile(fix = false): Promise<Drift[]> {
  const out: Drift[] = [], now = new Date();
  for (const o of await (await col('saasOrders')).find({ status: 'confirmed' }).limit(5000).toArray()) {
    if (await (await col('saasLedger')).findOne({ key: 'order:' + o._id })) continue;
    const pay = await (await col('saasPayments')).findOne({ orderId: o._id, status: 'confirmed' });
    let fixed = false;
    if (fix && pay) {
      await tx(async (s) => { const eff = await activate(o, o.confirmedAt ?? now, s); await (await col('saasLedger')).insertOne({ _id: new ObjectId(), workspaceId: o.workspaceId, type: 'payment', orderId: o._id, paymentId: pay._id, amountMinor: pay.amountMinor, currency: o.currency, key: 'order:' + o._id, note: 'Khôi phục bởi đối soát', by: pay.confirmedBy!, effect: eff as any, ...stamp() }, { session: s }); });
      fixed = true;
    }
    out.push({ workspaceId: String(o.workspaceId), code: 'LEDGER_MISSING', detail: o.code, fixed });
  }
  for (const s of await (await col('saasSubscriptions')).find({ status: 'active' }).limit(5000).toArray()) {
    const o = s.lastOrderId ? await (await col('saasOrders')).findOne({ _id: s.lastOrderId }) : null;
    if (!o || o.status !== 'confirmed' || o.plan.code !== s.planCode) out.push({ workspaceId: String(s.workspaceId), code: 'ACTIVE_WITHOUT_PAYMENT', detail: s.planCode, fixed: false });
  }
  return out;
}
export async function sweepBilling(now = new Date()) {
  for (const o of await (await col('saasOrders')).find({ status: 'created', expiresAt: { $lte: now } }).limit(200).toArray()) await tx(async (s) => { const r = await (await col('saasOrders')).updateOne({ _id: o._id, status: 'created' }, { $set: { status: 'expired' } }, { session: s }); if (r.modifiedCount) await releaseCoupon(o._id, s); });
  // Persisted status follows the clock; access itself is computed live in effectiveStatus().
  const S = await col('saasSubscriptions');
  for (const s of await S.find({ status: { $in: ['active', 'trialing', 'grace'] }, periodEnd: { $lte: addDays(now, 7) } }).limit(500).toArray()) {
    const eff = effectiveStatus(s, now);
    if (eff === 'expired') await S.updateOne({ _id: s._id, revision: s.revision }, { $set: { status: 'expired' }, $inc: { revision: 1 } });
    else if (s.scheduled && s.scheduled.at <= now) await S.updateOne({ _id: s._id, revision: s.revision }, { $set: { planCode: s.scheduled.planCode, planVersion: s.scheduled.planVersion, scheduled: null }, $inc: { revision: 1 } });
    const ws = await (await col('workspaces')).findOne({ _id: s.workspaceId, status: 'active', isDemo: { $ne: true } });
    if (!ws || !s.periodEnd) continue;
    // One reminder per stage (7 days, 1 day, grace, ended), not one per sweep.
    const left = (+s.periodEnd - +now) / 86_400_000, stage = eff === 'expired' ? 'end' : eff === 'grace' ? 'grace' : left <= 1 ? 'd1' : 'd7', key = stage + ':' + ymd(s.periodEnd);
    if (s.remindedFor === key) continue;
    const c = await S.updateOne({ _id: s._id, remindedFor: s.remindedFor ?? { $exists: false } } as any, { $set: { remindedFor: key } });
    if (c.modifiedCount) await notify(ws, await membersWith(ws._id, 'billing.manage'), { type: 'billing', title: { end: 'Gói đã hết hạn', grace: 'Gói quá hạn, đang trong thời gian gia hạn thêm', d1: 'Gói hết hạn trong 1 ngày', d7: 'Gói sắp hết hạn' }[stage], href: '/w/' + ws.slug + '/settings/billing', audience: 'internal', key: 'sub:' + s._id + ':' + key });
  }
}
export { eq };
