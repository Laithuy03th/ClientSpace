import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import { once } from '@/lib/guard';
import * as V from '@/lib/validate';
import { CURRENCIES, parseMoney, parseQty, price, splitByBp } from '@/lib/money';
import { authorOf, clientRole, has, loadProject, need, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { ChangeRequest, Pricing, Quote } from '@/lib/schema';
import { activity, auditCtx, billingContacts, membersWith, notify, projectClients, projectStaff, stamp } from '@/modules/ops/events';
import { requireFeature } from '@/modules/billing/entitlements';
import { nextNumber } from '@/modules/workspaces/service';
import { createProject } from '@/modules/projects/service';
import { draftInvoice } from '@/modules/invoices/service';

export const QUOTE_LABEL = { draft: 'Nháp', sent: 'Đã gửi', accepted: 'Đã chấp thuận', rejected: 'Từ chối', superseded: 'Đã thay bằng bản mới', expired: 'Hết hạn' } as const;
export const quoteState = (q: Pick<Quote, 'status' | 'validUntil'>): keyof typeof QUOTE_LABEL => (q.status === 'sent' && q.validUntil && q.validUntil < new Date() ? 'expired' : q.status);

const line = z.object({ description: V.str(300), qty: z.string().max(14), unit: z.string().max(24) });
export const pricingInput = z.object({ lines: z.array(line).min(1, 'Cần ít nhất một dòng.').max(60), discountType: z.enum(['none', 'percent', 'fixed']).default('none'), discountValue: z.string().max(24).default(''), taxPercent: z.string().max(8).default('0'), currency: z.enum(Object.keys(CURRENCIES) as [string]) });
const bp = (s: string, field: string) => { const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(s.trim() || '0'); if (!m) fail('VALIDATION_ERROR', undefined, { [field]: 'Phần trăm chưa đúng.' }); return Number(m![1]) * 100 + Number((m![2] ?? '').padEnd(2, '0') || '0'); };
/** The browser sends text; every number that matters is parsed and totalled here. */
export function toPricing(i: z.output<typeof pricingInput>): Pricing {
  return price({ lines: i.lines.map((l) => ({ description: l.description, qtyMilli: parseQty(l.qty), unitMinor: parseMoney(l.unit, i.currency) })), discount: { type: i.discountType, value: i.discountType === 'percent' ? bp(i.discountValue, 'discountValue') : i.discountType === 'fixed' ? parseMoney(i.discountValue || '0', i.currency) : 0 }, taxBp: bp(i.taxPercent, 'taxPercent'), currency: i.currency });
}
export const quoteInput = pricingInput.extend({ id: V.optId, orgId: V.id, title: V.str(160), scope: V.optStr(6000), timeline: V.optStr(2000), terms: V.optStr(6000), revisionCap: V.int(0, 50), validUntil: V.optDate, schedule: z.array(z.object({ label: V.str(80), percent: z.string().max(8), dueDays: V.int(0, 365) })).min(1, 'Cần ít nhất một đợt thanh toán.').max(12) });
export async function saveQuote(ctx: MemberCtx, i: z.output<typeof quoteInput>): Promise<string> {
  need(ctx, 'finance.write'); requireFeature(ctx, 'quotes');
  const org = (await (await col('clientOrgs')).findOne({ _id: oid(i.orgId), workspaceId: ctx.ws._id, status: 'active' })) ?? fail('VALIDATION_ERROR', undefined, { orgId: 'Chọn khách hàng.' });
  const pricing = toPricing(i), bps = i.schedule.map((s, k) => bp(s.percent, 'schedule.' + k + '.percent')), parts = splitByBp(pricing.totals.totalMinor, bps);
  const set = { ...pricing, orgId: org._id, title: i.title, scope: i.scope, timeline: i.timeline, terms: i.terms, revisionCap: i.revisionCap, validUntil: V.deadline(i.validUntil, ctx.ws.timezone), schedule: i.schedule.map((s, k) => ({ label: s.label, percentBp: bps[k], dueDays: s.dueDays, amountMinor: parts[k] })), updatedAt: new Date() };
  const Q = await col('quotes');
  if (!i.id) {
    const _id = new ObjectId();
    await Q.insertOne({ _id, workspaceId: ctx.ws._id, number: await nextNumber(ctx.ws._id, 'quote'), version: 1, rootId: _id, status: 'draft', createdBy: ctx.user._id, revision: 0, projectId: null, createdAt: new Date(), ...set } as Quote);
    return String(_id);
  }
  const q = (await Q.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  if (q.status === 'draft') { await Q.updateOne({ _id: q._id, status: 'draft' }, { $set: set, $inc: { revision: 1 } }); return i.id; }
  if (q.status === 'accepted') fail('CONFLICT', 'Báo giá đã được chấp thuận nên không sửa được. Dùng “Phát sinh” cho phần thay đổi.');
  if (q.status === 'superseded') fail('CONFLICT', 'Đã có phiên bản mới hơn của báo giá này.');
  // Editing something already sent writes a new version and retires the old one.
  return tx(async (s) => {
    const r = await Q.updateOne({ _id: q._id, status: q.status }, { $set: { status: 'superseded', updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    const _id = new ObjectId();
    await Q.insertOne({ _id, workspaceId: ctx.ws._id, number: q.number, version: q.version + 1, rootId: q.rootId, status: 'draft', createdBy: ctx.user._id, revision: 0, projectId: null, createdAt: new Date(), ...set } as Quote, { session: s });
    return String(_id);
  });
}
export async function loadQuote(ctx: Ctx, id: string): Promise<Quote> {
  const q = (isOid(id) ? await (await col('quotes')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  if (ctx.kind === 'member') { if (!has(ctx, 'finance.read')) fail('NOT_FOUND'); return q; }
  if (ctx.kind !== 'client' || q.status === 'draft' || !ctx.billingOrgIds.some((o) => eq(o, q.orgId))) fail('NOT_FOUND');
  return q;
}
export async function sendQuote(ctx: MemberCtx, i: { id: string }) {
  need(ctx, 'finance.write');
  const q = await loadQuote(ctx, i.id);
  if (q.validUntil && q.validUntil < new Date()) fail('VALIDATION_ERROR', 'Hạn hiệu lực đã qua. Sửa ngày rồi gửi lại.');
  const to = await billingContacts(ctx.ws._id, q.orgId);
  if (!to.length) fail('CONFLICT', 'Khách chưa có người phụ trách thanh toán đã tham gia cổng. Mời một liên hệ và bật quyền thanh toán trước.');
  await tx(async (s) => {
    const r = await (await col('quotes')).updateOne({ _id: q._id, status: 'draft' }, { $set: { status: 'sent', sentAt: new Date(), updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await notify(ctx.ws, to, { type: 'quote', title: 'Báo giá: ' + q.title, href: '/p/' + ctx.ws.slug + '/quotes/' + q._id, audience: 'client', key: 'quote:' + q._id }, { session: s });
    await activity(ctx, { orgId: q.orgId, type: 'quote.sent', audience: 'client', finance: true, text: 'Gửi báo giá ' + q.title + ' v' + q.version }, s);
    await auditCtx(ctx, 'quote.sent', i.id, { total: q.totals.totalMinor, currency: q.currency }, s);
  });
}
export const decideQuoteInput = z.object({ id: V.id, accept: V.bool, confirm: V.bool, note: V.optStr(1000), opKey: V.opKey });
/** Accepting records a snapshot of scope, price and terms. It does not charge anything and is not an e-signature. */
export async function decideQuote(ctx: ClientCtx, i: z.output<typeof decideQuoteInput>) {
  const q = await loadQuote(ctx, i.id);
  if (i.accept && !i.confirm) fail('VALIDATION_ERROR', undefined, { confirm: 'Hãy xác nhận bạn đồng ý với phạm vi, chi phí và điều khoản.' });
  const want = i.accept ? 'accepted' : 'rejected';
  if (q.status === want && eq(q.decision?.by.userId, ctx.user._id)) return;
  await tx((s) => once('quote:' + i.id + ':' + String(ctx.user._id), i.opKey, { accept: i.accept }, s, async () => {
    const { decision: _d, ...plain } = q;
    const snapshot = JSON.parse(JSON.stringify({ title: plain.title, version: plain.version, lines: plain.lines, discount: plain.discount, taxBp: plain.taxBp, totals: plain.totals, currency: plain.currency, scope: plain.scope, timeline: plain.timeline, terms: plain.terms, revisionCap: plain.revisionCap, schedule: plain.schedule, validUntil: plain.validUntil, email: ctx.user.email }));
    const r = await (await col('quotes')).updateOne({ _id: q._id, status: 'sent', $or: [{ validUntil: null }, { validUntil: { $gte: new Date() } }] }, { $set: { status: want, decision: { by: authorOf(ctx), at: new Date(), note: i.note, snapshot }, updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT', 'Báo giá đã hết hạn hoặc được thay bằng bản khác.');
    await notify(ctx.ws, await membersWith(ctx.ws._id, 'finance.read', s), { type: 'quote', title: (i.accept ? 'Khách chấp thuận: ' : 'Khách từ chối: ') + q.title, body: i.note, href: '/w/' + ctx.ws.slug + '/quotes/' + q._id, audience: 'internal', key: 'quoted:' + q._id }, { session: s });
    await activity(ctx, { orgId: q.orgId, type: 'quote.' + want, audience: 'client', finance: true, text: (i.accept ? 'Chấp thuận báo giá ' : 'Từ chối báo giá ') + q.title + ' v' + q.version }, s);
    await auditCtx(ctx, 'quote.' + want, i.id, { version: q.version }, s);
  }));
}
/** One project and one set of draft payment requests per accepted quote, however many times this is clicked. */
export async function convertQuote(ctx: MemberCtx, i: { id: string }): Promise<string> {
  need(ctx, 'finance.write'); need(ctx, 'project.create');
  const q = await loadQuote(ctx, i.id);
  if (q.status !== 'accepted') fail('CONFLICT', 'Chỉ chuyển báo giá đã được chấp thuận.');
  const existing = await (await col('projects')).findOne({ workspaceId: ctx.ws._id, quoteId: q._id });
  if (existing) return String(existing._id);
  try {
    return await tx(async (s) => {
      const p = await createProject(ctx, { name: q.title, description: q.scope, orgId: String(q.orgId), revisionCap: q.revisionCap }, { session: s, quoteId: q._id, extra: { currency: q.currency } });
      for (const [k, sc] of q.schedule.entries()) await draftInvoice(ctx, { orgId: q.orgId, projectId: p._id, title: q.title + ' · ' + sc.label, pricing: price({ lines: [{ description: sc.label + ' theo báo giá #' + q.number + ' v' + q.version, qtyMilli: 1000, unitMinor: sc.amountMinor }], discount: { type: 'none', value: 0 }, taxBp: 0, currency: q.currency }), dueDays: sc.dueDays, kind: k === 0 && q.schedule.length > 1 ? 'deposit' : 'milestone', sourceKey: 'quote:' + q._id + ':' + k, quoteId: q._id, scheduleIndex: k, notes: 'Số tiền đã gồm giảm giá và thuế theo báo giá.' }, s);
      const bc = await (await col('clientContacts')).find({ workspaceId: ctx.ws._id, orgId: q.orgId, status: 'active' }, { session: s }).toArray();
      for (const c of bc.filter((c) => eq(c.userId, q.decision?.by.userId))) await (await col('clientAccess')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, contactId: c._id, orgId: q.orgId, roles: ['view', 'comment'], ...stamp() }, { session: s });
      await (await col('quotes')).updateOne({ _id: q._id }, { $set: { projectId: p._id, invoicedAt: new Date() } }, { session: s });
      await auditCtx(ctx, 'quote.converted', i.id, { projectId: String(p._id) }, s);
      return String(p._id);
    });
  } catch (e) {
    const again = await (await col('projects')).findOne({ workspaceId: ctx.ws._id, quoteId: q._id });
    if (again) return String(again._id);
    throw e;
  }
}
export async function listQuotes(ctx: Ctx, q: { status?: string; org?: string } = {}) {
  const f: any = { workspaceId: ctx.ws._id };
  if (ctx.kind === 'client') { f.orgId = { $in: ctx.billingOrgIds }; f.status = { $in: ['sent', 'accepted', 'rejected'] }; }
  else { need(ctx, 'finance.read'); f.status = q.status && q.status in QUOTE_LABEL && q.status !== 'expired' ? q.status : { $ne: 'superseded' }; if (isOid(q.org)) f.orgId = oid(q.org!); }
  return (await col('quotes')).find(f).sort({ createdAt: -1 }).limit(100).toArray();
}
export const quoteTplInput = z.object({ quoteId: V.id, name: V.str(80), rootId: V.optId });
export async function saveQuoteTemplate(ctx: MemberCtx, i: z.output<typeof quoteTplInput>) {
  need(ctx, 'template.manage'); requireFeature(ctx, 'quotes');
  const q = await loadQuote(ctx, i.quoteId);
  await tx(async (s) => {
    const T = await col('quoteTemplates'), _id = new ObjectId();
    const prev = i.rootId ? await T.findOne({ workspaceId: ctx.ws._id, rootId: oid(i.rootId), current: true }, { session: s }) : null;
    if (prev) await T.updateOne({ _id: prev._id }, { $set: { current: false } }, { session: s });
    await T.insertOne({ _id, workspaceId: ctx.ws._id, name: i.name, version: (prev?.version ?? 0) + 1, rootId: prev?.rootId ?? _id, current: true, body: { lines: q.lines, discount: q.discount, taxBp: q.taxBp, scope: q.scope, timeline: q.timeline, terms: q.terms, revisionCap: q.revisionCap, schedule: q.schedule, currency: q.currency }, ...stamp() }, { session: s });
  });
}

// ── Change requests ─────────────────────────────────────────────────────────
export const CR_LABEL = { draft: 'Nháp', sent: 'Chờ khách', accepted: 'Đã chấp thuận', rejected: 'Từ chối', canceled: 'Đã huỷ' } as const;
export const crInput = z.object({ id: V.optId, projectId: V.id, deliverableId: V.optId, title: V.str(160), description: V.str(4000, 5), amount: V.optStr(24), deadlineDays: V.int(0, 365), extraRevisions: V.int(0, 20), startPolicy: z.enum(['on_accept', 'on_payment']).default('on_accept') });
export async function saveChangeRequest(ctx: MemberCtx, i: z.output<typeof crInput>): Promise<string> {
  requireFeature(ctx, 'change_requests');
  const p = await loadProject(ctx, i.projectId, 'manage');
  const amountMinor = i.amount ? parseMoney(i.amount, p.currency) : 0;
  if (amountMinor > 0) need(ctx, 'finance.write');
  const deliverableId = i.deliverableId ? (await (await col('deliverables')).findOne({ _id: oid(i.deliverableId), projectId: p._id }))?._id ?? null : null;
  const set = { title: i.title, description: i.description, amountMinor, currency: p.currency, deadlineDays: i.deadlineDays, extraRevisions: i.extraRevisions, startPolicy: amountMinor ? i.startPolicy : 'on_accept' as const, deliverableId, updatedAt: new Date() };
  const C = await col('changeRequests');
  if (i.id) { const r = await C.updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id, status: 'draft' }, { $set: set, $inc: { revision: 1 } }); if (!r.matchedCount) fail('CONFLICT', 'Chỉ sửa được bản nháp.'); return i.id; }
  const doc: ChangeRequest = { _id: new ObjectId(), workspaceId: ctx.ws._id, number: await nextNumber(ctx.ws._id, 'change'), projectId: p._id, orgId: p.orgId, status: 'draft', decision: null, invoiceId: null, milestoneId: null, createdBy: ctx.user._id, revision: 0, unlockedAt: null, createdAt: new Date(), ...set };
  await C.insertOne(doc);
  return String(doc._id);
}
export async function loadCr(ctx: Ctx, id: string): Promise<ChangeRequest> {
  const c = (isOid(id) ? await (await col('changeRequests')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  await loadProject(ctx, c.projectId);
  if (ctx.kind === 'guest' || (ctx.kind === 'client' && ['draft', 'canceled'].includes(c.status))) fail('NOT_FOUND');
  return c;
}
/** Who on the client side may answer: money needs the billing contact, scope-only needs an approver. */
export const canDecideCr = (ctx: Ctx, c: ChangeRequest) => ctx.kind === 'client' && c.status === 'sent' && (c.amountMinor > 0 ? ctx.billingOrgIds.some((o) => eq(o, c.orgId)) : clientRole(ctx, c.projectId, 'approve'));
export async function sendCr(ctx: MemberCtx, i: { id: string; cancel?: boolean }) {
  const c = await loadCr(ctx, i.id);
  const p = await loadProject(ctx, c.projectId, 'manage');
  const r = await (await col('changeRequests')).updateOne({ _id: c._id, status: i.cancel ? { $in: ['draft', 'sent'] } : 'draft' }, { $set: { status: i.cancel ? 'canceled' : 'sent', updatedAt: new Date() } });
  if (!r.modifiedCount) fail('CONFLICT');
  if (!i.cancel) {
    const to = c.amountMinor > 0 && c.orgId ? await billingContacts(ctx.ws._id, c.orgId) : await projectClients(ctx.ws._id, p._id, 'approve');
    await notify(ctx.ws, to, { type: 'quote', title: 'Đề nghị phát sinh: ' + c.title, body: p.name, href: '/p/' + ctx.ws.slug + '/projects/' + p._id + '/changes', audience: 'client', projectId: p._id, key: 'cr:' + c._id });
    await activity(ctx, { projectId: p._id, type: 'change.sent', audience: 'client', text: 'Đề nghị phát sinh: ' + c.title });
  }
  await auditCtx(ctx, i.cancel ? 'change.canceled' : 'change.sent', i.id, { amount: c.amountMinor });
}
export const decideCrInput = z.object({ id: V.id, accept: V.bool, confirm: V.bool, note: V.optStr(1000), opKey: V.opKey });
export async function decideCr(ctx: ClientCtx, i: z.output<typeof decideCrInput>) {
  const c = await loadCr(ctx, i.id);
  if (['accepted', 'rejected'].includes(c.status) && eq(c.decision?.by.userId, ctx.user._id) && (c.status === 'accepted') === i.accept) return;
  if (!canDecideCr(ctx, c)) fail('FORBIDDEN', c.amountMinor > 0 ? 'Cần người phụ trách thanh toán chấp thuận.' : 'Cần người có quyền duyệt chấp thuận.');
  if (i.accept && !i.confirm) fail('VALIDATION_ERROR', undefined, { confirm: 'Hãy xác nhận bạn đồng ý với phần phát sinh.' });
  await tx((s) => once('cr:' + i.id + ':' + String(ctx.user._id), i.opKey, { accept: i.accept }, s, async () => {
    const x = { session: s };
    const snapshot = { title: c.title, description: c.description, amountMinor: c.amountMinor, currency: c.currency, deadlineDays: c.deadlineDays, extraRevisions: c.extraRevisions, startPolicy: c.startPolicy, email: ctx.user.email };
    const r = await (await col('changeRequests')).updateOne({ _id: c._id, status: 'sent', revision: c.revision }, { $set: { status: i.accept ? 'accepted' : 'rejected', decision: { by: authorOf(ctx), at: new Date(), note: i.note, snapshot }, updatedAt: new Date() } }, x);
    if (!r.modifiedCount) fail('CONFLICT');
    if (i.accept) await materializeCr(ctx, c, s);
    const n = { type: 'quote' as const, title: (i.accept ? 'Khách chấp thuận phát sinh: ' : 'Khách từ chối phát sinh: ') + c.title, body: i.note, href: '/w/' + ctx.ws.slug + '/projects/' + c.projectId + '/changes', audience: 'internal' as const, projectId: c.projectId, key: 'crd:' + c._id };
    await notify(ctx.ws, await projectStaff(ctx.ws._id, c.projectId, s), n, { session: s });
    await activity(ctx, { projectId: c.projectId, type: i.accept ? 'change.accepted' : 'change.rejected', audience: 'client', text: (i.accept ? 'Chấp thuận phát sinh: ' : 'Từ chối phát sinh: ') + c.title }, s);
    await auditCtx(ctx, i.accept ? 'change.accepted' : 'change.rejected', i.id, snapshot, s);
  }));
}
/** What an accepted change creates: one milestone, at most one invoice draft, and the unlock. Called inside the accepting transaction. */
export async function materializeCr(ctx: ClientCtx, c: ChangeRequest, s: any) {
  const x = { session: s }, mid = new ObjectId();
  await (await col('milestones')).insertOne({ _id: mid, workspaceId: ctx.ws._id, projectId: c.projectId, title: 'Phát sinh: ' + c.title, status: 'open', requiresApproval: false, clientVisible: true, order: 900 + c.number, dueAt: null, changeRequestId: c._id, ...stamp() }, x);
  let invoiceId: ObjectId | null = null;
  if (c.amountMinor > 0 && c.orgId) invoiceId = await draftInvoice(ctx, { orgId: c.orgId, projectId: c.projectId, title: 'Phát sinh: ' + c.title, pricing: price({ lines: [{ description: c.title, qtyMilli: 1000, unitMinor: c.amountMinor }], discount: { type: 'none', value: 0 }, taxBp: 0, currency: c.currency }), dueDays: 7, kind: 'change', sourceKey: 'cr:' + c._id, changeRequestId: c._id, notes: '' }, s);
  await (await col('changeRequests')).updateOne({ _id: c._id }, { $set: { milestoneId: mid, invoiceId } }, x);
  if (c.startPolicy === 'on_accept') await unlockCr({ ...c, milestoneId: mid, invoiceId }, s);
}
/** Extra revisions and the deadline shift take effect once, when the chosen start condition is met. */
export async function unlockCr(c: ChangeRequest, s: any) {
  const x = { session: s };
  const r = await (await col('changeRequests')).updateOne({ _id: c._id, unlockedAt: null }, { $set: { unlockedAt: new Date() } }, x);
  if (!r.modifiedCount) return;
  if (c.deliverableId) await (await col('deliverables')).updateOne({ _id: c.deliverableId }, { $inc: { revisionCap: c.extraRevisions } }, x);
  else if (c.extraRevisions) { await (await col('projects')).updateOne({ _id: c.projectId }, { $inc: { extraRevisions: c.extraRevisions } }, x); await (await col('deliverables')).updateMany({ projectId: c.projectId, deletedAt: null }, { $inc: { revisionCap: c.extraRevisions } }, x); }
  if (c.deadlineDays) { const p = await (await col('projects')).findOne({ _id: c.projectId }, x); if (p?.dueAt) await (await col('projects')).updateOne({ _id: p._id }, { $set: { dueAt: new Date(+p.dueAt + c.deadlineDays * 86_400_000) } }, x); }
}
export async function listCrs(ctx: Ctx, projectId: ObjectId) {
  return (await col('changeRequests')).find({ workspaceId: ctx.ws._id, projectId, ...(ctx.kind === 'member' ? {} : { status: { $in: ['sent', 'accepted', 'rejected'] } }) }).sort({ createdAt: -1 }).limit(100).toArray();
}
export { isDup };
