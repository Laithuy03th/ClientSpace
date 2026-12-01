import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import * as V from '@/lib/validate';
import { has, need, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { FormField, Project, RequestStatus, ServiceRequest, Workspace } from '@/lib/schema';
import { activity, auditCtx, membersWith, notify, stamp } from '@/modules/ops/events';
import { consume, release, requireFeature } from '@/modules/billing/entitlements';
import { moveCredits } from '@/modules/time/service';
import { markOnboarding, nextNumber } from '@/modules/workspaces/service';
import { createProject, decodeCursor, encodeCursor, newTask, PAGE } from '@/modules/projects/service';
import { parseMoney } from '@/lib/money';

export const REQUEST_LABEL: Record<RequestStatus, string> = { draft: 'Nháp', submitted: 'Đã gửi', needs_info: 'Cần bổ sung', accepted: 'Đã nhận', rejected: 'Từ chối', in_progress: 'Đang làm', delivered: 'Đã giao', closed: 'Đã đóng' };
export const ACTIVE: RequestStatus[] = ['submitted', 'needs_info', 'accepted', 'in_progress'];
export const FLOW: Record<RequestStatus, { to: RequestStatus; by: 'staff' | 'client' }[]> = {
  draft: [{ to: 'submitted', by: 'client' }], submitted: [{ to: 'accepted', by: 'staff' }, { to: 'needs_info', by: 'staff' }, { to: 'rejected', by: 'staff' }], needs_info: [{ to: 'submitted', by: 'client' }, { to: 'rejected', by: 'staff' }, { to: 'accepted', by: 'staff' }],
  accepted: [{ to: 'in_progress', by: 'staff' }, { to: 'rejected', by: 'staff' }], in_progress: [{ to: 'delivered', by: 'staff' }], delivered: [{ to: 'closed', by: 'staff' }, { to: 'closed', by: 'client' }, { to: 'in_progress', by: 'staff' }], rejected: [], closed: [],
};
export const DEFAULT_FIELDS: FormField[] = [
  { key: 'goal', label: 'Mục tiêu', type: 'textarea', required: true, help: 'Bạn muốn sản phẩm này đạt được điều gì?' },
  { key: 'audience', label: 'Đối tượng xem', type: 'text', required: true },
  { key: 'size', label: 'Kích thước / định dạng', type: 'text', required: true, help: 'Ví dụ: 1080×1350 px, video dọc 15 giây' },
  { key: 'deadline', label: 'Cần trước ngày', type: 'date', required: false },
  { key: 'reference', label: 'Tham khảo hoặc điều cần tránh', type: 'textarea', required: false },
];
const BRIEF_CHECK = ['Mục tiêu rõ ràng', 'Đủ kích thước và định dạng', 'Đủ tài liệu nguồn'];

async function fieldsFor(ws: Workspace, serviceId: ObjectId | null): Promise<{ fields: FormField[]; versionId: ObjectId | null; serviceName?: string; creditCost?: number }> {
  if (!serviceId) return { fields: DEFAULT_FIELDS, versionId: null };
  const s = (await (await col('services')).findOne({ _id: serviceId, workspaceId: ws._id, active: true })) ?? fail('VALIDATION_ERROR', undefined, { serviceId: 'Dịch vụ không còn nhận yêu cầu.' });
  const t = s.formTemplateId ? await (await col('formTemplates')).findOne({ _id: s.formTemplateId, workspaceId: ws._id }) : null;
  const v = t ? await (await col('formVersions')).findOne({ _id: t.currentVersionId }) : null;
  return { fields: v?.fields ?? DEFAULT_FIELDS, versionId: v?._id ?? null, serviceName: s.name, creditCost: s.creditCost };
}
export const visibleField = (f: FormField, a: Record<string, string>) => !f.showIf || a[f.showIf.key] === f.showIf.equals;
/** Same rules the browser shows, enforced here. Unknown keys are dropped. */
export function checkAnswers(fields: FormField[], raw: Record<string, string>, strict: boolean) {
  const out: Record<string, string> = {}, err: Record<string, string> = {};
  for (const f of fields) {
    const v = String(raw[f.key] ?? '').trim().slice(0, 5000);
    if (!visibleField(f, raw)) continue;
    if (!v) { if (strict && f.required && f.type !== 'file') err['answers.' + f.key] = 'Cần điền mục này.'; continue; }
    if (f.type === 'select' && !f.options?.includes(v)) err['answers.' + f.key] = 'Lựa chọn không hợp lệ.';
    if (f.type === 'date' && !V.dateStr.safeParse(v).success) err['answers.' + f.key] = 'Ngày không hợp lệ.';
    if (f.type === 'number' && !/^-?\d+([.,]\d+)?$/.test(v)) err['answers.' + f.key] = 'Cần là số.';
    out[f.key] = v;
  }
  if (Object.keys(err).length && strict) fail('VALIDATION_ERROR', undefined, err);
  return out;
}
export const draftInput = z.object({ id: V.optId, opKey: V.opKey, orgId: V.optId, serviceId: V.optId, title: V.optStr(160), answers: z.record(z.string().max(40), z.string().max(5000)).default({}), attachments: V.ids });
function orgOf(ctx: Ctx, wanted: string | null): ObjectId {
  if (ctx.kind === 'client') return (wanted ? ctx.orgIds.find((o) => eq(o, wanted)) : ctx.orgIds[0]) ?? fail('FORBIDDEN');
  need(ctx, 'request.manage');
  return wanted ? oid(wanted) : fail('VALIDATION_ERROR', undefined, { orgId: 'Chọn khách hàng.' });
}
/** Autosave. The client's opKey makes a double click or a retried save land on the same draft. */
export async function saveDraft(ctx: ClientCtx | MemberCtx, i: z.output<typeof draftInput>): Promise<string> {
  const c = await col('requests'), orgId = orgOf(ctx, i.orgId);
  if (!(await (await col('clientOrgs')).findOne({ _id: orgId, workspaceId: ctx.ws._id, status: 'active' }))) fail('VALIDATION_ERROR', undefined, { orgId: 'Khách hàng không hợp lệ.' });
  const serviceId = i.serviceId ? oid(i.serviceId) : null;
  const { fields, versionId } = await fieldsFor(ctx.ws, serviceId);
  const attachments = (await (await col('mediaAssets')).find({ workspaceId: ctx.ws._id, _id: { $in: i.attachments.map((x) => oid(x)) }, ownerId: ctx.user._id, status: 'ready' }).toArray()).map((a) => a._id);
  const set = { serviceId, formVersionId: versionId, title: i.title || 'Yêu cầu chưa đặt tên', answers: checkAnswers(fields, i.answers, false), attachments, updatedAt: new Date() };
  const mine = { workspaceId: ctx.ws._id, orgId, createdBy: ctx.user._id, status: { $in: ['draft', 'needs_info'] as RequestStatus[] } };
  if (i.id) { const r = await c.updateOne({ _id: oid(i.id), ...mine }, { $set: set, $inc: { revision: 1 } }); if (!r.matchedCount) fail('NOT_FOUND'); return i.id; }
  const prev = await c.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey });
  if (prev) { if (!eq(prev.createdBy, ctx.user._id)) fail('CONFLICT'); await c.updateOne({ _id: prev._id, ...mine }, { $set: set }); return String(prev._id); }
  const doc: ServiceRequest = { _id: new ObjectId(), workspaceId: ctx.ws._id, number: await nextNumber(ctx.ws._id, 'request'), orgId, contactId: ctx.kind === 'client' ? ctx.contacts.find((x) => eq(x.orgId, orgId))!._id : null, createdBy: ctx.user._id, status: 'draft', priority: 'normal', order: Date.now(), revision: 0, opKey: i.opKey, checklist: BRIEF_CHECK.map((label) => ({ label, required: true, done: false })), source: ctx.kind === 'client' ? 'portal' : 'studio', snapshot: null, ...stamp(), ...set };
  try { await c.insertOne(doc); } catch (e) { if (isDup(e)) return String((await c.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey }))!._id); throw e; }
  return String(doc._id);
}
export async function submitRequest(ctx: ClientCtx | MemberCtx, i: { id: string }) {
  const c = await col('requests');
  const r = (isOid(i.id) ? await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, createdBy: ctx.user._id }) : null) ?? fail('NOT_FOUND');
  if (r.status === 'submitted') return r; // double click
  if (!['draft', 'needs_info'].includes(r.status)) fail('CONFLICT', 'Yêu cầu này đã được xử lý.');
  if (r.title === 'Yêu cầu chưa đặt tên' || r.title.length < 3) fail('VALIDATION_ERROR', undefined, { title: 'Đặt tên ngắn gọn cho yêu cầu.' });
  const { fields, versionId, serviceName } = await fieldsFor(ctx.ws, r.serviceId ?? null);
  const answers = checkAnswers(fields, r.answers, true);
  const fresh = r.status === 'draft';
  await tx(async (s) => {
    if (fresh) await reserveActive(ctx.ws, r.orgId, s);
    const u = await c.updateOne({ _id: r._id, status: r.status }, { $set: { status: 'submitted', answers, formVersionId: versionId, submittedAt: r.submittedAt ?? new Date(), snapshot: { title: r.title, answers, fields, attachments: r.attachments, at: new Date(), serviceName }, updatedAt: new Date() }, $inc: { revision: 1 } }, { session: s });
    if (!u.modifiedCount) fail('CONFLICT');
    await activity(ctx, { orgId: r.orgId, type: 'request.submitted', audience: 'internal', text: 'Yêu cầu #' + r.number + ' ' + r.title }, s);
    await notify(ctx.ws, r.assigneeId ? [r.assigneeId] : await staff(ctx.ws._id, s), { type: 'request', title: (fresh ? 'Yêu cầu mới: ' : 'Đã bổ sung: ') + r.title, href: '/w/' + ctx.ws.slug + '/requests/' + r._id, audience: 'internal', key: 'req:' + r._id + ':' + (r.revision + 1) }, { session: s, except: ctx.user._id });
    await markOnboarding(ctx.ws._id, 'request', s);
  });
  return { ...r, status: 'submitted' as const };
}
/** Per-client concurrent work limit (productised services) plus the plan quota, both conditional increments. */
async function reserveActive(ws: Workspace, orgId: ObjectId, s: any) {
  const org = (await (await col('clientOrgs')).findOneAndUpdate({ _id: orgId, workspaceId: ws._id }, { $set: { updatedAt: new Date() } }, { session: s })) ?? fail('NOT_FOUND');
  const n = await (await col('requests')).countDocuments({ workspaceId: ws._id, orgId, status: { $in: ACTIVE } }, { session: s });
  const max = org.maxActiveRequests ?? ws.policies.maxActiveRequests;
  if (n >= max) fail('QUOTA_EXCEEDED', 'Bạn đang có ' + n + '/' + max + ' yêu cầu được xử lý cùng lúc. Đợi một yêu cầu hoàn tất rồi gửi tiếp; bản nháp vẫn được giữ.');
  await consume(ws._id, 'activeRequests', 1, s);
}
const staff = async (w: ObjectId, s?: any) => (await (await col('memberships')).find({ workspaceId: w, status: 'active', $or: [{ role: { $in: ['owner', 'admin', 'manager'] } }, { grants: 'request.manage' }] }, { session: s }).toArray()).map((m) => m.userId);

export async function loadRequest(ctx: Ctx, id: string): Promise<ServiceRequest> {
  const r = (isOid(id) ? await (await col('requests')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  if (ctx.kind === 'client') { if (!ctx.orgIds.some((o) => eq(o, r.orgId))) fail('NOT_FOUND'); if (r.status === 'draft' && !eq(r.createdBy, ctx.user._id)) fail('NOT_FOUND'); return r; }
  if (ctx.kind !== 'member') fail('NOT_FOUND');
  if (r.status === 'draft' && !eq(r.createdBy, (ctx as MemberCtx).user._id)) fail('NOT_FOUND');
  if (!has(ctx, 'request.manage') && !eq(r.assigneeId, (ctx as MemberCtx).user._id)) fail('NOT_FOUND');
  return r;
}
export const transitionInput = z.object({ id: V.id, to: z.enum(['accepted', 'needs_info', 'rejected', 'in_progress', 'delivered', 'closed']), reason: V.optStr(1000), override: V.bool });
export async function transition(ctx: ClientCtx | MemberCtx, i: z.output<typeof transitionInput>) {
  const r = await loadRequest(ctx, i.id);
  const by = ctx.kind === 'client' ? 'client' : 'staff';
  if (by === 'staff') need(ctx, 'request.manage');
  if (!FLOW[r.status].some((f) => f.to === i.to && f.by === by)) fail('CONFLICT', 'Không thể chuyển trạng thái này.');
  if (['needs_info', 'rejected'].includes(i.to) && i.reason.length < 5) fail('VALIDATION_ERROR', undefined, { reason: 'Nêu lý do để khách hiểu (ít nhất 5 ký tự).' });
  const extra: Partial<ServiceRequest> = {};
  if (i.to === 'in_progress' && r.status === 'accepted') {
    const miss = r.checklist.filter((c) => c.required && !c.done);
    if (miss.length) {
      if (!i.override) fail('CONFLICT', 'Brief còn thiếu: ' + miss.map((m) => m.label).join(', ') + '. Đánh dấu đủ, hoặc chọn bỏ qua kèm lý do.');
      if (i.reason.length < 5) fail('VALIDATION_ERROR', undefined, { reason: 'Cần lý do khi bỏ qua checklist.' });
      extra.override = { by: ctx.user._id, reason: i.reason, at: new Date() };
    }
  }
  await tx(async (s) => {
    const u = await (await col('requests')).updateOne({ _id: r._id, status: r.status, revision: r.revision }, { $set: { status: i.to, decisionReason: i.reason || r.decisionReason, ...extra, updatedAt: new Date() }, $inc: { revision: 1 } }, { session: s });
    if (!u.modifiedCount) fail('CONFLICT');
    // Productised packages: credits leave the balance when the studio takes the work on, and come back if it is turned down.
    if (i.to === 'accepted' && r.serviceId && !r.creditsSpent && ctx.ent.features.has('retainers')) {
      const cost = (await (await col('services')).findOne({ _id: r.serviceId, workspaceId: ctx.ws._id }, { session: s }))?.creditCost ?? 0;
      if (cost > 0) { await moveCredits(ctx.ws._id, r.orgId, -cost, 'use', 'Yêu cầu #' + r.number, 'req:' + r._id, ctx.user._id, null, s); await (await col('requests')).updateOne({ _id: r._id }, { $set: { creditsSpent: cost } }, { session: s }); }
    }
    if (i.to === 'rejected' && r.creditsSpent) await moveCredits(ctx.ws._id, r.orgId, r.creditsSpent, 'refund', 'Hoàn yêu cầu #' + r.number, 'reqback:' + r._id, ctx.user._id, null, s);
    const was = ACTIVE.includes(r.status), is = ACTIVE.includes(i.to);
    if (was && !is) await release(ctx.ws._id, 'activeRequests', 1, 'used', s);
    if (!was && is) await consume(ctx.ws._id, 'activeRequests', 1, s);
    await activity(ctx, { orgId: r.orgId, projectId: r.projectId, type: 'request.' + i.to, audience: 'client', text: 'Yêu cầu #' + r.number + ': ' + REQUEST_LABEL[i.to] }, s);
    await auditCtx(ctx, 'request.' + i.to, String(r._id), { reason: i.reason, override: !!extra.override }, s);
    const n = { type: 'request' as const, title: 'Yêu cầu #' + r.number + ': ' + REQUEST_LABEL[i.to], body: i.reason, key: 'req:' + r._id + ':' + (r.revision + 1) };
    if (by === 'staff') await notify(ctx.ws, [r.createdBy], r.source === 'portal' ? { ...n, href: '/p/' + ctx.ws.slug + '/requests/' + r._id, audience: 'client' } : { ...n, href: '/w/' + ctx.ws.slug + '/requests/' + r._id, audience: 'internal' }, { session: s, except: ctx.user._id });
    else await notify(ctx.ws, r.assigneeId ? [r.assigneeId] : await staff(ctx.ws._id, s), { ...n, href: '/w/' + ctx.ws.slug + '/requests/' + r._id, audience: 'internal' }, { session: s });
  });
}
export const assignInput = z.object({ id: V.id, assigneeId: V.optId, dueAt: V.optDate, priority: z.enum(['low', 'normal', 'high', 'urgent']) });
export async function assignRequest(ctx: MemberCtx, i: z.output<typeof assignInput>) {
  need(ctx, 'request.manage');
  const r = await loadRequest(ctx, i.id);
  let assigneeId: ObjectId | null = null;
  if (i.assigneeId) assigneeId = (await (await col('memberships')).findOne({ workspaceId: ctx.ws._id, userId: oid(i.assigneeId), status: 'active' }))?.userId ?? fail('VALIDATION_ERROR', undefined, { assigneeId: 'Người này không còn trong workspace.' });
  await (await col('requests')).updateOne({ _id: r._id }, { $set: { assigneeId, dueAt: V.deadline(i.dueAt, ctx.ws.timezone), priority: i.priority, updatedAt: new Date() }, $inc: { revision: 1 } });
  await auditCtx(ctx, 'request.assigned', i.id, { assigneeId: i.assigneeId, dueAt: i.dueAt, priority: i.priority });
  if (assigneeId && !eq(assigneeId, r.assigneeId)) await notify(ctx.ws, [assigneeId], { type: 'task', title: 'Bạn phụ trách yêu cầu: ' + r.title, href: '/w/' + ctx.ws.slug + '/requests/' + r._id, audience: 'internal', key: 'reqa:' + r._id + ':' + assigneeId }, { except: ctx.user._id });
}
export async function setBriefCheck(ctx: MemberCtx, i: { id: string; index: number; done: boolean }) {
  need(ctx, 'request.manage');
  const r = await loadRequest(ctx, i.id);
  if (!r.checklist[i.index]) fail('NOT_FOUND');
  await (await col('requests')).updateOne({ _id: r._id }, { $set: { ['checklist.' + i.index + '.done']: i.done } as any });
}
export async function reorder(ctx: ClientCtx | MemberCtx, i: { id: string; before: string | null }) {
  const r = await loadRequest(ctx, i.id);
  if (ctx.kind === 'client') { if (!ctx.ws.policies.clientCanReorder) fail('FORBIDDEN', 'Studio chưa cho phép khách đổi thứ tự.'); } else need(ctx, 'request.manage');
  if (!ACTIVE.includes(r.status)) fail('CONFLICT');
  // The queue is per client, so one client's reorder can never move another client's work.
  const q = await (await col('requests')).find({ workspaceId: ctx.ws._id, orgId: r.orgId, status: { $in: ACTIVE } }).sort({ order: 1 }).limit(200).toArray();
  const rest = q.filter((x) => !eq(x._id, r._id)), at = i.before ? rest.findIndex((x) => eq(x._id, i.before)) : rest.length;
  rest.splice(at < 0 ? rest.length : at, 0, r);
  await (await col('requests')).bulkWrite(rest.map((x, k) => ({ updateOne: { filter: { _id: x._id, workspaceId: ctx.ws._id }, update: { $set: { order: (k + 1) * 1000 } } } })));
}
export interface ReqQuery { status?: string; org?: string; service?: string; assignee?: string; priority?: string; q?: string; cursor?: string; sort?: string }
export async function listRequests(ctx: Ctx, q: ReqQuery = {}) {
  const f: any = { workspaceId: ctx.ws._id };
  if (ctx.kind === 'client') { f.orgId = { $in: ctx.orgIds }; f.$and = [{ $or: [{ status: { $ne: 'draft' } }, { createdBy: ctx.user._id }] }]; }
  else if (ctx.kind === 'member') {
    f.$and = [{ $or: [{ status: { $ne: 'draft' } }, { createdBy: ctx.user._id }] }];
    if (!has(ctx, 'request.manage')) f.assigneeId = ctx.user._id;
    if (isOid(q.org)) f.orgId = oid(q.org!);
    if (q.assignee === 'me') f.assigneeId = ctx.user._id; else if (q.assignee === 'none') f.assigneeId = null; else if (isOid(q.assignee) && has(ctx, 'request.manage')) f.assigneeId = oid(q.assignee!);
  } else fail('FORBIDDEN');
  if (q.status === 'active') f.status = { $in: ACTIVE }; else if (q.status && q.status in REQUEST_LABEL) f.status = q.status;
  if (isOid(q.service)) f.serviceId = oid(q.service!);
  if (q.priority && ['low', 'normal', 'high', 'urgent'].includes(q.priority)) f.priority = q.priority;
  if (q.q) f.title = V.rx(q.q);
  if (q.sort === 'queue') return { rows: await (await col('requests')).find({ ...f, status: { $in: ACTIVE } }).sort({ orgId: 1, order: 1 }).limit(200).toArray(), next: null };
  const c = decodeCursor(q.cursor);
  if (c) f.$and.push({ $or: [{ createdAt: { $lt: c.at } }, { createdAt: c.at, _id: { $lt: c.id } }] });
  const rows = await (await col('requests')).find(f).sort({ createdAt: -1, _id: -1 }).limit(PAGE + 1).toArray();
  return { rows: rows.slice(0, PAGE), next: rows.length > PAGE ? encodeCursor(rows[PAGE - 1]) : null };
}
/** Idempotent: the unique (workspaceId, requestId) index guarantees one project per request. */
export async function requestToProject(ctx: MemberCtx, i: { id: string; projectId?: string | null }): Promise<string> {
  need(ctx, 'request.manage');
  const r = await loadRequest(ctx, i.id);
  if (r.projectId) return String(r.projectId);
  if (!['accepted', 'in_progress'].includes(r.status)) fail('CONFLICT', 'Chỉ chuyển được yêu cầu đã nhận.');
  const summary = Object.entries(r.snapshot?.answers ?? {}).map(([k, v]) => (r.snapshot?.fields.find((f) => f.key === k)?.label ?? k) + ': ' + v).join('\n');
  try {
    return await tx(async (s) => {
      let pid: ObjectId;
      if (i.projectId) {
        const p = (await (await col('projects')).findOne({ _id: oid(i.projectId), workspaceId: ctx.ws._id, orgId: r.orgId }, { session: s })) ?? fail('VALIDATION_ERROR', 'Dự án phải thuộc cùng khách hàng.');
        const t = newTask(ctx, p._id, { title: r.title, description: summary, dueAt: r.dueAt ?? null, attachments: r.attachments });
        await (await col('tasks')).insertOne(t, { session: s });
        pid = p._id;
      } else {
        const p: Project = await createProject(ctx, { name: r.title, description: summary, orgId: String(r.orgId) }, { session: s, requestId: r._id, extra: { dueAt: r.dueAt ?? null, dueSnapshot: r.dueAt ?? null } });
        pid = p._id;
        if (r.contactId) await (await col('clientAccess')).updateOne({ workspaceId: ctx.ws._id, projectId: pid, contactId: r.contactId }, { $setOnInsert: { orgId: r.orgId, roles: ['view', 'comment'], ...stamp() } }, { upsert: true, session: s });
      }
      const u = await (await col('requests')).updateOne({ _id: r._id, projectId: { $in: [null] } }, { $set: { projectId: pid, updatedAt: new Date() }, $inc: { revision: 1 } }, { session: s });
      if (!u.modifiedCount) fail('CONFLICT');
      await (await col('mediaAssets')).updateMany({ workspaceId: ctx.ws._id, _id: { $in: r.attachments }, projectId: { $in: [null] } }, { $set: { projectId: pid, clientVisible: true } }, { session: s });
      await auditCtx(ctx, 'request.converted', String(r._id), { projectId: String(pid) }, s);
      return String(pid);
    });
  } catch (e) {
    const again = await (await col('requests')).findOne({ _id: r._id });
    if (again?.projectId) return String(again.projectId);
    throw e;
  }
}
// ── Services & forms ────────────────────────────────────────────────────────
export const serviceInput = z.object({ id: V.optId, name: V.str(100), description: V.optStr(2000), outputs: V.lines(20, 120), slaDays: V.optInt(1, 365), price: V.optStr(30), showPrice: V.bool, conditions: V.optStr(2000), formTemplateId: V.optId, active: V.bool, creditCost: V.optInt(0, 1000) });
export async function saveService(ctx: MemberCtx, i: z.output<typeof serviceInput>) {
  need(ctx, 'template.manage');
  const { id, price, formTemplateId, creditCost, ...rest } = i;
  if (formTemplateId && !(await (await col('formTemplates')).findOne({ _id: oid(formTemplateId), workspaceId: ctx.ws._id }))) fail('VALIDATION_ERROR', undefined, { formTemplateId: 'Mẫu không hợp lệ.' });
  const doc = { ...rest, priceMinor: price ? parseMoney(price, ctx.ws.currency) : null, currency: ctx.ws.currency, formTemplateId: formTemplateId ? oid(formTemplateId) : null, creditCost: creditCost ?? 0, updatedAt: new Date() };
  if (id) await (await col('services')).updateOne({ _id: oid(id), workspaceId: ctx.ws._id }, { $set: doc });
  else await (await col('services')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, createdAt: new Date(), ...doc });
}
const field = z.object({ key: z.string().regex(/^[a-z][a-z0-9_]{0,30}$/), label: V.str(100), type: z.enum(['text', 'textarea', 'select', 'date', 'number', 'file']), required: z.boolean(), options: z.array(z.string().trim().min(1).max(80)).max(30).optional(), help: z.string().max(200).optional(), showIf: z.object({ key: z.string(), equals: z.string().max(80) }).optional() });
export const formInput = z.object({ id: V.optId, name: V.str(80), fields: z.array(field).min(1, 'Cần ít nhất một câu hỏi.').max(30) });
/** Publishing a form edit adds a version; requests already sent keep their own field snapshot. */
export async function saveForm(ctx: MemberCtx, i: z.output<typeof formInput>) {
  need(ctx, 'template.manage'); requireFeature(ctx, 'templates');
  const seen = new Set<string>();
  i.fields.forEach((f, k) => {
    if (seen.has(f.key)) fail('VALIDATION_ERROR', 'Hai câu hỏi trùng mã “' + f.key + '”.');
    // Conditions may only look backwards, which rules out cycles.
    if (f.showIf && !seen.has(f.showIf.key)) fail('VALIDATION_ERROR', 'Câu hỏi ' + (k + 1) + ' phụ thuộc một câu phải đứng trước nó.');
    if (f.type === 'select' && (f.options?.length ?? 0) < 2) fail('VALIDATION_ERROR', 'Câu hỏi “' + f.label + '” cần ít nhất 2 lựa chọn.');
    seen.add(f.key);
  });
  await tx(async (s) => {
    const T = await col('formTemplates'), F = await col('formVersions'), x = { session: s };
    const t = i.id ? (await T.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, x)) ?? fail('NOT_FOUND') : null;
    const templateId = t?._id ?? new ObjectId(), version = (t?.version ?? 0) + 1, vid = new ObjectId();
    await F.insertOne({ _id: vid, workspaceId: ctx.ws._id, templateId, version, fields: i.fields, createdBy: ctx.user._id, ...stamp() }, x);
    if (t) await T.updateOne({ _id: t._id, version: t.version }, { $set: { name: i.name, currentVersionId: vid, version, updatedAt: new Date() } }, x);
    else await T.insertOne({ _id: templateId, workspaceId: ctx.ws._id, name: i.name, currentVersionId: vid, version, archived: false, ...stamp() }, x);
  });
}
export async function portalServices(ws: Workspace) {
  const ss = await (await col('services')).find({ workspaceId: ws._id, active: true }).sort({ name: 1 }).limit(50).toArray();
  return Promise.all(ss.map(async (s) => ({ id: String(s._id), name: s.name, description: s.description, outputs: s.outputs, slaDays: s.slaDays ?? null, priceMinor: s.showPrice ? s.priceMinor ?? null : null, currency: s.currency, conditions: s.conditions, creditCost: s.creditCost ?? 0, fields: (await fieldsFor(ws, s._id)).fields })));
}
export { membersWith };
