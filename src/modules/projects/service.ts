import 'server-only';
import { serverT } from '@/lib/i18n.server';
import { capabilities } from '@/lib/env';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import { randomToken } from '@/lib/crypto';
import * as V from '@/lib/validate';
import { addDays, ymd } from '@/lib/time';
import { loadProject, need, needMember, projectScope, type Ctx, type MemberCtx } from '@/lib/context';
import type { Deliverable, Project, ProjectStatus, ProjectTemplate, Task, TaskStatus } from '@/lib/schema';
import { activity, auditCtx, notify, projectClients, stamp, track } from '@/modules/ops/events';
import { consume, release, requireFeature } from '@/modules/billing/entitlements';
import { markOnboarding, nextNumber } from '@/modules/workspaces/service';

// ── State machine ───────────────────────────────────────────────────────────
export const PROJECT_FLOW: Record<ProjectStatus, ProjectStatus[]> = {
  planned: ['active', 'on_hold', 'archived'], active: ['waiting_client', 'on_hold', 'completed', 'archived'], waiting_client: ['active', 'on_hold', 'completed', 'archived'],
  on_hold: ['active', 'archived'], completed: ['active', 'archived'], archived: ['planned', 'active', 'completed'],
};

const projectBase = { name: V.str(120, 2), description: V.optStr(4000), clientSummary: V.optStr(2000), orgId: V.optId, startAt: V.optDate, dueAt: V.optDate, visibility: z.enum(['workspace', 'assigned']).default('assigned'), managerId: V.optId, revisionCap: V.optInt(0, 50), gate: V.bool, budgetHours: V.hours.optional(), budgetAmount: z.string().trim().max(30).optional().default('') };
export const createProjectInput = z.object({ ...projectBase, templateId: V.optId, opKey: V.opKey.optional() });
export async function createProject(ctx: MemberCtx, i: Partial<z.output<typeof createProjectInput>> & { name: string }, o: { session?: any; requestId?: ObjectId; quoteId?: ObjectId; extra?: Partial<Project> } = {}): Promise<Project> {
  need(ctx, 'project.create');
  if (i.startAt && i.dueAt && i.startAt > i.dueAt) fail('VALIDATION_ERROR', undefined, { dueAt: 'Hạn phải sau ngày bắt đầu.' });
  let orgId: ObjectId | null = null;
  if (i.orgId) orgId = (await (await col('clientOrgs')).findOne({ _id: oid(i.orgId), workspaceId: ctx.ws._id, status: 'active' }))?._id ?? fail('VALIDATION_ERROR', undefined, { orgId: 'Khách hàng không hợp lệ.' });
  const managerId = i.managerId ? await assertMember(ctx, i.managerId, 'managerId') : ctx.user._id;
  const tpl = i.templateId ? await loadTemplate(ctx, i.templateId) : null;
  if (tpl && !tpl.builtin) requireFeature(ctx, 'templates');
  const tz = ctx.ws.timezone, due = V.deadline(i.dueAt, tz), now = new Date();
  const checklist = (tpl?.body.checklist ?? (ctx.ws.policies.requireOnboarding ? ['Thông tin liên hệ', 'Tài nguyên thương hiệu', 'Brief đầy đủ', 'Đặt cọc'] : [])).map((label) => ({ key: randomToken(6), label, done: false, required: true, client: true }));
  const { parseMoney } = await import('@/lib/money');
  const doc: Project = {
    _id: new ObjectId(), workspaceId: ctx.ws._id, number: 0, name: i.name, description: i.description ?? '', clientSummary: i.clientSummary || tpl?.body.clientSummary || '', orgId, status: 'planned', startAt: i.startAt ? new Date(i.startAt + 'T00:00:00Z') : null, dueAt: due, dueSnapshot: due, completedAt: null,
    visibility: i.visibility ?? 'assigned', managerId, revisionCap: i.revisionCap ?? tpl?.body.revisionCap ?? ctx.ws.policies.revisionCap, gate: i.gate ?? ctx.ws.policies.gateDefault, currency: ctx.ws.currency, budgetMinutes: i.budgetHours ?? null, budgetMinor: i.budgetAmount ? parseMoney(i.budgetAmount, ctx.ws.currency) : null, budgetThresholds: [80, 100],
    template: tpl ? { id: tpl._id, version: tpl.version } : null, requestId: o.requestId ?? null, quoteId: o.quoteId ?? null, custom: {}, createdBy: ctx.user._id, revision: 0, checklist, folders: [], extraRevisions: 0, ...stamp(), ...(o.extra ?? {}),
  };
  const go = async (s: any) => {
    const x = { session: s };
    await consume(ctx.ws._id, 'projects', 1, s);
    doc.number = await nextNumber(ctx.ws._id, 'project', s);
    await (await col('projects')).insertOne(doc, x);
    await (await col('projectMembers')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: doc._id, userId: managerId, role: 'manager', ...stamp() }, x);
    if (!eq(managerId, ctx.user._id)) await (await col('projectMembers')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: doc._id, userId: ctx.user._id, role: 'manager', ...stamp() }, x);
    if (tpl) await applyTemplate(ctx, doc, tpl.body, now, s);
    await markOnboarding(ctx.ws._id, 'project', s);
    await activity(ctx, { projectId: doc._id, orgId, type: 'project.created', audience: 'internal', text: 'Tạo dự án ' + doc.name }, s);
    await auditCtx(ctx, 'project.created', String(doc._id), { number: doc.number }, s);
  };
  if (o.session) await go(o.session); else await tx(go);
  await track('project_created', { workspaceId: ctx.ws._id, userId: ctx.user._id, once: true });
  return doc;
}
export async function assertMember(ctx: MemberCtx, userId: string, field: string): Promise<ObjectId> {
  const m = isOid(userId) && (await (await col('memberships')).findOne({ workspaceId: ctx.ws._id, userId: oid(userId), status: 'active' }));
  return m ? m.userId : fail('VALIDATION_ERROR', undefined, { [field]: 'Người này không còn trong workspace.' });
}
export const updateProjectInput = z.object({ id: V.id, revision: V.int(0), ...projectBase });
export async function updateProject(ctx: MemberCtx, i: z.output<typeof updateProjectInput>) {
  const p = await loadProject(ctx, i.id, 'manage');
  if (i.startAt && i.dueAt && i.startAt > i.dueAt) fail('VALIDATION_ERROR', undefined, { dueAt: 'Hạn phải sau ngày bắt đầu.' });
  const managerId = i.managerId ? await assertMember(ctx, i.managerId, 'managerId') : p.managerId ?? null;
  let orgId = p.orgId;
  if (i.orgId && !eq(i.orgId, p.orgId)) {
    if (p.orgId && (await (await col('clientAccess')).countDocuments({ projectId: p._id }, { limit: 1 }))) fail('CONFLICT', undefined, { orgId: 'Dự án đã chia sẻ với khách hiện tại. Thu hồi quyền trước khi đổi khách.' });
    orgId = (await (await col('clientOrgs')).findOne({ _id: oid(i.orgId), workspaceId: ctx.ws._id }))?._id ?? fail('VALIDATION_ERROR', undefined, { orgId: 'Khách hàng không hợp lệ.' });
  }
  const { parseMoney } = await import('@/lib/money');
  const r = await (await col('projects')).updateOne({ _id: p._id, revision: i.revision }, { $set: { name: i.name, description: i.description, clientSummary: i.clientSummary, orgId, startAt: i.startAt ? new Date(i.startAt + 'T00:00:00Z') : null, dueAt: V.deadline(i.dueAt, ctx.ws.timezone), visibility: i.visibility, managerId, revisionCap: i.revisionCap ?? p.revisionCap, gate: i.gate, budgetMinutes: i.budgetHours ?? null, budgetMinor: i.budgetAmount ? parseMoney(i.budgetAmount, p.currency) : null, updatedAt: new Date() }, $inc: { revision: 1 } });
  if (!r.modifiedCount) fail('CONFLICT');
  if (managerId) await (await col('projectMembers')).updateOne({ workspaceId: ctx.ws._id, projectId: p._id, userId: managerId }, { $set: { role: 'manager', updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  await auditCtx(ctx, 'project.updated', i.id);
}
export const statusInput = z.object({ id: V.id, status: z.enum(Object.keys(PROJECT_FLOW) as [ProjectStatus]) });
export async function setProjectStatus(ctx: MemberCtx, i: z.output<typeof statusInput>) {
  const p = await loadProject(ctx, i.id, 'manage');
  if (p.status === i.status) return;
  if (!PROJECT_FLOW[p.status].includes(i.status)) fail('CONFLICT', 'Không thể chuyển từ trạng thái hiện tại sang trạng thái này.');
  if (i.status === 'active' && p.status === 'planned') {
    const miss = p.checklist.filter((c) => c.required && !c.done);
    if (ctx.ws.policies.requireOnboarding && miss.length) fail('CONFLICT', 'Checklist khởi động còn thiếu: ' + miss.map((m) => m.label).join(', ') + '.');
  }
  if (i.status === 'completed') {
    const open = await (await col('milestones')).countDocuments({ workspaceId: ctx.ws._id, projectId: p._id, status: 'open' });
    if (open) fail('CONFLICT', 'Còn ' + open + ' mốc chưa xong. Hoàn tất các mốc trước khi đóng dự án.');
  }
  await tx(async (s) => {
    const r = await (await col('projects')).updateOne({ _id: p._id, status: p.status }, { $set: { status: i.status, completedAt: i.status === 'completed' ? new Date() : i.status === 'archived' ? p.completedAt ?? null : null, updatedAt: new Date() }, $inc: { revision: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    if (i.status === 'archived') await release(ctx.ws._id, 'projects', 1, 'used', s);
    if (p.status === 'archived') await consume(ctx.ws._id, 'projects', 1, s);
    await activity(ctx, { projectId: p._id, type: 'project.status', audience: 'client', text: 'Dự án chuyển sang “' + STATUS_LABEL[i.status] + '”' }, s);
    await auditCtx(ctx, 'project.status', i.id, { from: p.status, to: i.status }, s);
  });
}
export const STATUS_LABEL: Record<ProjectStatus, string> = { planned: 'Lên kế hoạch', active: 'Đang làm', waiting_client: 'Chờ khách', on_hold: 'Tạm dừng', completed: 'Hoàn thành', archived: 'Lưu trữ' };

/** Copies structure only: no people, files, versions, approvals, links, invoices or payments. */
export async function copyProject(ctx: MemberCtx, i: { id: string; name: string }) {
  const p = await loadProject(ctx, i.id, 'manage');
  return tx(async (s) => {
    const n = await createProject(ctx, { name: i.name, description: p.description, clientSummary: p.clientSummary, orgId: p.orgId ? String(p.orgId) : null, visibility: p.visibility, revisionCap: p.revisionCap, gate: p.gate }, { session: s });
    const w = { workspaceId: ctx.ws._id, projectId: p._id }, x = { session: s };
    const ms = await (await col('milestones')).find(w, x).toArray(), ts = await (await col('tasks')).find({ ...w, source: null }, x).limit(500).toArray(), ds = await (await col('deliverables')).find({ ...w, deletedAt: null }, x).toArray();
    const mm = new Map(ms.map((m) => [String(m._id), new ObjectId()]));
    if (ms.length) await (await col('milestones')).insertMany(ms.map((m) => ({ _id: mm.get(String(m._id))!, workspaceId: ctx.ws._id, projectId: n._id, title: m.title, status: 'open' as const, requiresApproval: m.requiresApproval, clientVisible: m.clientVisible, order: m.order, dueAt: null, ...stamp() })), x);
    if (ts.length) await (await col('tasks')).insertMany(ts.map((t) => newTask(ctx, n._id, { title: t.title, description: t.description, labels: t.labels, estimateMinutes: t.estimateMinutes, milestoneId: t.milestoneId ? mm.get(String(t.milestoneId)) : null, checklist: t.checklist.map((c) => ({ ...c, done: false })), order: t.order, priority: t.priority })), x);
    if (ds.length) await (await col('deliverables')).insertMany(ds.map((d, k) => newDeliverable(ctx, n, { title: d.title, kind: d.kind, order: k, milestoneId: d.milestoneId ? mm.get(String(d.milestoneId)) ?? null : null })), x);
    return n;
  });
}
export const projectMemberInput = z.object({ projectId: V.id, userId: V.id, role: z.enum(['manager', 'contributor', 'viewer', 'remove']) });
export async function setProjectMember(ctx: MemberCtx, i: z.output<typeof projectMemberInput>) {
  const p = await loadProject(ctx, i.projectId, 'manage');
  const userId = await assertMember(ctx, i.userId, 'userId');
  const c = await col('projectMembers'), key = { workspaceId: ctx.ws._id, projectId: p._id, userId };
  if (i.role === 'remove') { if (eq(p.managerId, userId)) fail('CONFLICT', 'Đổi người phụ trách dự án trước khi gỡ.'); await c.deleteOne(key); }
  else { await c.updateOne(key, { $set: { role: i.role, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true }); await notify(ctx.ws, [userId], { type: 'task', title: 'Bạn được thêm vào dự án ' + p.name, href: '/w/' + ctx.ws.slug + '/projects/' + p._id, audience: 'internal', projectId: p._id, key: 'pm:' + p._id + ':' + i.role }, { except: ctx.user._id }); }
  await auditCtx(ctx, 'project.member', i.userId, { projectId: i.projectId, role: i.role });
}

// ── Lists ───────────────────────────────────────────────────────────────────
export const PAGE = 30;
export interface ListQuery { status?: string; q?: string; org?: string; mine?: string; cursor?: string }
export async function listProjects(ctx: Ctx, q: ListQuery = {}) {
  const and: any[] = [projectScope(ctx)];
  if (q.status && q.status in PROJECT_FLOW) and.push({ status: q.status }); else if (q.status !== 'all') and.push({ status: { $ne: 'archived' } });
  if (q.q) and.push({ name: V.rx(q.q) });
  if (q.org && isOid(q.org)) and.push({ orgId: oid(q.org) });
  if (q.mine && ctx.kind === 'member') and.push({ managerId: ctx.user._id });
  const c = decodeCursor(q.cursor);
  if (c) and.push({ $or: [{ createdAt: { $lt: c.at } }, { createdAt: c.at, _id: { $lt: c.id } }] });
  const rows = await (await col('projects')).find({ $and: and }).sort({ createdAt: -1, _id: -1 }).limit(PAGE + 1).toArray();
  const next = rows.length > PAGE ? encodeCursor(rows[PAGE - 1]) : null;
  return { rows: rows.slice(0, PAGE), next };
}
export const encodeCursor = (r: { createdAt: Date; _id: ObjectId }) => Buffer.from(r.createdAt.getTime() + '.' + String(r._id)).toString('base64url');
export function decodeCursor(c?: string | null) {
  if (!c) return null;
  const [t, i] = Buffer.from(c, 'base64url').toString().split('.');
  return /^\d{1,15}$/.test(t ?? '') && isOid(i) ? { at: new Date(Number(t)), id: oid(i) } : null;
}
/** Progress and counts derived from the source rows, never stored. */
/** The newest picture of each project the viewer may see: any version for the team, published versions for clients. */
export async function projectCovers(ctx: Ctx, ids: ObjectId[]) {
  const ds = await (await col('deliverables')).find({ workspaceId: ctx.ws._id, projectId: { $in: ids }, deletedAt: null, kind: { $in: ['image', 'video'] } }, { projection: { _id: 1 } }).toArray();
  const vs = await (await col('assetVersions')).aggregate<{ _id: ObjectId; assetId: ObjectId }>([{ $match: { workspaceId: ctx.ws._id, deliverableId: { $in: ds.map((x) => x._id) }, status: 'ready', ...(ctx.kind === 'member' ? {} : { publishedAt: { $ne: null } }) } }, { $sort: { createdAt: -1 } }, { $group: { _id: '$projectId', assetId: { $first: '$assetId' } } }]).toArray();
  return new Map(vs.map((v) => [String(v._id), String(v.assetId)]));
}
export async function projectStats(ctx: Ctx, ids: ObjectId[]) {
  const w = { workspaceId: ctx.ws._id, projectId: { $in: ids } };
  const [m, t, d] = await Promise.all([
    (await col('milestones')).aggregate<any>([{ $match: { ...w, ...(ctx.kind === 'member' ? {} : { clientVisible: true }) } }, { $group: { _id: '$projectId', n: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } } } }]).toArray(),
    ctx.kind === 'member' ? (await col('tasks')).aggregate<any>([{ $match: w }, { $group: { _id: '$projectId', n: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } }, late: { $sum: { $cond: [{ $and: [{ $ne: ['$status', 'done'] }, { $lt: ['$dueAt', new Date()] }, { $ne: ['$dueAt', null] }] }, 1, 0] } } } }]).toArray() : [],
    (await col('deliverables')).aggregate<any>([{ $match: { ...w, deletedAt: null, ...(ctx.kind === 'member' ? {} : { publishedVersionNumber: { $gt: 0 } }) } }, { $group: { _id: '$projectId', n: { $sum: 1 }, approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } }, review: { $sum: { $cond: [{ $eq: ['$status', 'in_review'] }, 1, 0] } }, changes: { $sum: { $cond: [{ $eq: ['$status', 'changes_requested'] }, 1, 0] } } } }]).toArray(),
  ]);
  return new Map(ids.map((id) => {
    const M = m.find((x) => eq(x._id, id)), T = t.find((x) => eq(x._id, id)), D = d.find((x) => eq(x._id, id));
    // Milestones lead; without any, approved deliverables stand in. Unknown stays null, it is not 0%.
    const progress = M?.n ? Math.round((M.done / M.n) * 100) : D?.n ? Math.round((D.approved / D.n) * 100) : null;
    return [String(id), { milestones: M?.n ?? 0, milestonesDone: M?.done ?? 0, tasks: T?.n ?? 0, tasksDone: T?.done ?? 0, late: T?.late ?? 0, deliverables: D?.n ?? 0, approved: D?.approved ?? 0, inReview: D?.review ?? 0, changes: D?.changes ?? 0, progress }];
  }));
}

// ── Milestones ──────────────────────────────────────────────────────────────
export const milestoneInput = z.object({ id: V.optId, projectId: V.id, title: V.str(120), dueAt: V.optDate, ownerId: V.optId, requiresApproval: V.bool, clientVisible: V.bool });
export async function saveMilestone(ctx: MemberCtx, i: z.output<typeof milestoneInput>) {
  const p = await loadProject(ctx, i.projectId, 'manage');
  const doc = { title: i.title, dueAt: V.deadline(i.dueAt, ctx.ws.timezone), ownerId: i.ownerId ? await assertMember(ctx, i.ownerId, 'ownerId') : null, requiresApproval: i.requiresApproval, clientVisible: i.clientVisible, updatedAt: new Date() };
  const c = await col('milestones');
  if (i.id) { const r = await c.updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id }, { $set: doc }); if (!r.matchedCount) fail('NOT_FOUND'); }
  else await c.insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, status: 'open', order: await c.countDocuments({ projectId: p._id }), createdAt: new Date(), ...doc });
}
export async function toggleMilestone(ctx: MemberCtx, i: { id: string; done: boolean }) {
  const c = await col('milestones');
  const m = (await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  await loadProject(ctx, m.projectId, 'contribute');
  if (i.done && m.requiresApproval) {
    const open = await (await col('deliverables')).countDocuments({ workspaceId: ctx.ws._id, projectId: m.projectId, milestoneId: m._id, deletedAt: null, status: { $ne: 'approved' } });
    if (open) fail('CONFLICT', 'Mốc này cần khách duyệt: còn ' + open + ' sản phẩm chưa được duyệt.');
  }
  const r = await c.updateOne({ _id: m._id, status: i.done ? 'open' : 'done' }, { $set: { status: i.done ? 'done' : 'open', completedAt: i.done ? new Date() : null, updatedAt: new Date() } });
  if (r.modifiedCount) await activity(ctx, { projectId: m.projectId, type: i.done ? 'milestone.done' : 'milestone.reopened', audience: m.clientVisible ? 'client' : 'internal', text: (i.done ? 'Hoàn thành mốc ' : 'Mở lại mốc ') + m.title });
}
export async function deleteMilestone(ctx: MemberCtx, i: { id: string }) {
  const c = await col('milestones');
  const m = (await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  await loadProject(ctx, m.projectId, 'manage');
  await tx(async (s) => {
    await c.deleteOne({ _id: m._id }, { session: s });
    for (const n of ['tasks', 'deliverables'] as const) await (await col(n)).updateMany({ workspaceId: ctx.ws._id, milestoneId: m._id } as any, { $set: { milestoneId: null } }, { session: s });
    await auditCtx(ctx, 'milestone.deleted', m.title, {}, s);
  });
}

// ── Tasks ───────────────────────────────────────────────────────────────────
export function newTask(ctx: MemberCtx, projectId: ObjectId, t: Partial<Task> & { title: string }): Task {
  return { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId, description: '', status: 'todo', assigneeId: null, priority: 'normal', startAt: null, dueAt: null, labels: [], checklist: [], attachments: [], order: Date.now(), milestoneId: null, estimateMinutes: null, blockedBy: [], custom: {}, source: null, createdBy: ctx.user._id, revision: 0, completedAt: null, ...stamp(), ...t };
}
export const TASK_STATUS: Record<TaskStatus, string> = { todo: 'Cần làm', doing: 'Đang làm', review: 'Chờ kiểm tra', done: 'Xong' };
export const PRIORITY = { low: 'Thấp', normal: 'Thường', high: 'Cao', urgent: 'Gấp' } as const;
const prio = z.enum(['low', 'normal', 'high', 'urgent']).default('normal');
export const taskInput = z.object({ id: V.optId, projectId: V.id, revision: V.optInt().optional(), title: V.str(200), description: V.optStr(5000), assigneeId: V.optId, priority: prio, startAt: V.optDate, dueAt: V.optDate, labels: V.csv(10, 24), milestoneId: V.optId, estimate: V.hours.optional(), checklist: V.lines(40, 200), attachments: V.ids, custom: z.record(z.string(), z.string().max(300)).optional() });
export async function saveTask(ctx: MemberCtx, i: z.output<typeof taskInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'contribute');
  const assigneeId = i.assigneeId ? await assertMember(ctx, i.assigneeId, 'assigneeId') : null;
  if (i.startAt && i.dueAt && i.startAt > i.dueAt) fail('VALIDATION_ERROR', undefined, { dueAt: 'Hạn phải sau ngày bắt đầu.' });
  const milestoneId = i.milestoneId ? (await (await col('milestones')).findOne({ _id: oid(i.milestoneId), projectId: p._id }))?._id ?? null : null;
  const attachments = (await (await col('mediaAssets')).find({ workspaceId: ctx.ws._id, projectId: p._id, _id: { $in: i.attachments.map((x) => oid(x)) } }).toArray()).map((a) => a._id);
  const c = await col('tasks');
  const base = { title: i.title, description: i.description, assigneeId, priority: i.priority, startAt: i.startAt ? new Date(i.startAt + 'T00:00:00Z') : null, dueAt: V.deadline(i.dueAt, ctx.ws.timezone), labels: i.labels, milestoneId, estimateMinutes: i.estimate ?? null, attachments, ...(i.custom ? { custom: await cleanCustom(ctx, 'task', i.custom) } : {}) };
  let id: ObjectId, prevAssignee: ObjectId | null | undefined = null;
  if (i.id) {
    const t = (await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id })) ?? fail('NOT_FOUND');
    prevAssignee = t.assigneeId;
    const old = new Map(t.checklist.map((x) => [x.label, x]));
    const r = await c.updateOne({ _id: t._id, ...(i.revision != null ? { revision: i.revision } : {}) }, { $set: { ...base, checklist: i.checklist.map((label) => old.get(label) ?? { id: randomToken(5), label, done: false }), updatedAt: new Date() }, $inc: { revision: 1 } });
    if (!r.modifiedCount) fail('CONFLICT');
    id = t._id;
  } else {
    const t = newTask(ctx, p._id, { ...base, checklist: i.checklist.map((label) => ({ id: randomToken(5), label, done: false })) });
    await c.insertOne(t); id = t._id;
    await activity(ctx, { projectId: p._id, type: 'task.created', audience: 'internal', text: 'Tạo việc ' + i.title, ref: { type: 'task', id: String(id) } });
  }
  if (assigneeId && !eq(assigneeId, prevAssignee)) await notify(ctx.ws, [assigneeId], { type: 'task', title: 'Việc mới cho bạn: ' + i.title, body: p.name, href: '/w/' + ctx.ws.slug + '/projects/' + p._id + '/tasks?t=' + id, audience: 'internal', projectId: p._id, key: 'task:' + id + ':' + assigneeId }, { except: ctx.user._id });
  return String(id);
}
async function loadTask(ctx: MemberCtx, id: string, right: 'view' | 'contribute' = 'contribute') {
  const t = isOid(id) ? await (await col('tasks')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null;
  if (!t) fail('NOT_FOUND');
  const p = await loadProject(ctx, t!.projectId, right);
  return { t: t!, p };
}
export const moveInput = z.object({ id: V.id, status: z.enum(['todo', 'doing', 'review', 'done']), order: z.coerce.number().finite(), revision: V.optInt().optional() });
/** Board move. A blocked task cannot be finished; resolving its feedback stays a separate, explicit step. */
export async function moveTask(ctx: MemberCtx, i: z.output<typeof moveInput>) {
  const { t, p } = await loadTask(ctx, i.id);
  if (i.status === 'done' && t.blockedBy.length) {
    const open = await (await col('tasks')).find({ workspaceId: ctx.ws._id, _id: { $in: t.blockedBy }, status: { $ne: 'done' } }).toArray();
    if (open.length) fail('CONFLICT', 'Việc này đang chờ: ' + open.map((o) => o.title).join(', ') + '.');
  }
  const r = await (await col('tasks')).updateOne({ _id: t._id, ...(i.revision != null ? { revision: i.revision } : {}) }, { $set: { status: i.status, order: i.order, completedAt: i.status === 'done' ? t.completedAt ?? new Date() : null, updatedAt: new Date() }, $inc: { revision: 1 } });
  if (!r.modifiedCount) fail('CONFLICT');
  if (t.status !== i.status) await activity(ctx, { projectId: p._id, type: 'task.moved', audience: 'internal', text: t.title + ' → ' + TASK_STATUS[i.status], ref: { type: 'task', id: i.id } });
  if (i.status === 'done' && t.source && t.status !== 'done') return { hint: 'Góp ý gốc vẫn đang mở. Kiểm tra lại rồi đánh dấu đã xử lý trong màn hình review.' };
  return {};
}
export const rescheduleInput = z.object({ id: V.id, revision: V.int(0), days: z.coerce.number().int().min(-365).max(365) });
/** Moves one task by whole days. Nothing else is moved; a dependency that no longer fits is reported, not "fixed". */
export async function rescheduleTask(ctx: MemberCtx, i: z.output<typeof rescheduleInput>): Promise<string[]> {
  const { t, p } = await loadTask(ctx, i.id);
  if (!t.dueAt) fail('VALIDATION_ERROR', 'Việc này chưa có hạn.');
  const shift = (d: Date) => new Date(+d + i.days * 86_400_000), dueAt = shift(t.dueAt!);
  const r = await (await col('tasks')).updateOne({ _id: t._id, revision: i.revision }, { $set: { dueAt, ...(t.startAt ? { startAt: shift(t.startAt) } : {}), updatedAt: new Date() }, $inc: { revision: 1 } });
  if (!r.modifiedCount) fail('CONFLICT');
  await activity(ctx, { projectId: p._id, type: 'task.rescheduled', audience: 'internal', text: t.title + ': dời hạn ' + (i.days > 0 ? '+' : '') + i.days + ' ngày', ref: { type: 'task', id: i.id } });
  const after = await (await col('tasks')).find({ workspaceId: ctx.ws._id, blockedBy: t._id, status: { $ne: 'done' } }).toArray(), before = await (await col('tasks')).find({ workspaceId: ctx.ws._id, _id: { $in: t.blockedBy }, status: { $ne: 'done' } }).toArray();
  return [...after.filter((x) => x.dueAt && x.dueAt < dueAt).map((x) => x.title), ...before.filter((x) => x.dueAt && x.dueAt > dueAt).map((x) => x.title)];
}
export async function toggleCheck(ctx: MemberCtx, i: { id: string; item: string; done: boolean }) {
  const { t } = await loadTask(ctx, i.id);
  await (await col('tasks')).updateOne({ _id: t._id, 'checklist.id': i.item }, { $set: { 'checklist.$.done': i.done, updatedAt: new Date() } });
}
export async function deleteTask(ctx: MemberCtx, i: { id: string }) {
  const { t, p } = await loadTask(ctx, i.id);
  if (p.right !== 'manage' && !eq(t.createdBy, ctx.user._id)) fail('FORBIDDEN');
  if (await (await col('timeEntries')).countDocuments({ workspaceId: ctx.ws._id, taskId: t._id, deletedAt: null }, { limit: 1 })) fail('CONFLICT', 'Việc này đã có giờ làm được ghi nhận nên không xoá được.');
  await tx(async (s) => {
    await (await col('tasks')).deleteOne({ _id: t._id }, { session: s });
    await (await col('tasks')).updateMany({ workspaceId: ctx.ws._id, blockedBy: t._id }, { $pull: { blockedBy: t._id } }, { session: s });
    if (t.source) await (await col('threads')).updateOne({ _id: t.source.threadId, workspaceId: ctx.ws._id }, { $set: { taskId: null } }, { session: s });
  });
}
/** Dependencies must stay acyclic; the walk is bounded and scoped to the project. */
export async function setDependencies(ctx: MemberCtx, i: { id: string; blockedBy: string[] }) {
  const { t, p } = await loadTask(ctx, i.id);
  const want = [...new Set(i.blockedBy)].filter((x) => isOid(x) && x !== i.id).slice(0, 20);
  const all = await (await col('tasks')).find({ workspaceId: ctx.ws._id, projectId: p._id }, { projection: { blockedBy: 1, title: 1, dueAt: 1, status: 1 } }).limit(1000).toArray();
  const g = new Map(all.map((x) => [String(x._id), x.blockedBy.map(String)]));
  if (want.some((w) => !g.has(w))) fail('VALIDATION_ERROR', 'Chỉ phụ thuộc được việc trong cùng dự án.');
  g.set(i.id, want);
  const seen = new Set<string>(), stack = [...want];
  while (stack.length) { const n = stack.pop()!; if (n === i.id) fail('CONFLICT', 'Phụ thuộc này tạo thành vòng lặp.'); if (!seen.has(n)) { seen.add(n); stack.push(...(g.get(n) ?? [])); } }
  await (await col('tasks')).updateOne({ _id: t._id }, { $set: { blockedBy: want.map((x) => oid(x)), updatedAt: new Date() }, $inc: { revision: 1 } });
  const late = all.filter((x) => want.includes(String(x._id)) && x.status !== 'done' && x.dueAt && t.dueAt && x.dueAt > t.dueAt);
  return { warning: late.length ? 'Lưu ý: ' + late.map((x) => x.title).join(', ') + ' có hạn muộn hơn việc này.' : '' };
}
export const bulkInput = z.object({ ids: V.ids, op: z.enum(['status', 'assign', 'priority', 'delete']), value: V.optStr(40) });
/** Each task is authorised on its own; the result says what happened to each one. */
export async function bulkTasks(ctx: MemberCtx, i: z.output<typeof bulkInput>) {
  const out: { id: string; ok: boolean; message?: string }[] = [];
  for (const id of i.ids.slice(0, 100)) {
    try {
      const { t } = await loadTask(ctx, id);
      if (i.op === 'status') await moveTask(ctx, moveInput.parse({ id, status: i.value, order: t.order }));
      else if (i.op === 'assign') await (await col('tasks')).updateOne({ _id: t._id }, { $set: { assigneeId: i.value ? await assertMember(ctx, i.value, 'value') : null }, $inc: { revision: 1 } });
      else if (i.op === 'priority') await (await col('tasks')).updateOne({ _id: t._id }, { $set: { priority: prio.parse(i.value) }, $inc: { revision: 1 } });
      else await deleteTask(ctx, { id });
      out.push({ id, ok: true });
    } catch (e) { out.push({ id, ok: false, message: (e as Error).message }); }
  }
  return out;
}
export interface TaskFilter { status?: string; assignee?: string; priority?: string; q?: string; milestone?: string; label?: string; due?: string }
export function taskFilter(ctx: MemberCtx, q: TaskFilter): Record<string, unknown> {
  const f: Record<string, unknown> = {};
  if (q.status && q.status in TASK_STATUS) f.status = q.status;
  if (q.assignee === 'me') f.assigneeId = ctx.user._id; else if (q.assignee === 'none') f.assigneeId = null; else if (isOid(q.assignee)) f.assigneeId = oid(q.assignee);
  if (q.priority && q.priority in PRIORITY) f.priority = q.priority;
  if (isOid(q.milestone)) f.milestoneId = oid(q.milestone);
  if (q.label) f.labels = String(q.label).slice(0, 24);
  if (q.q) f.title = V.rx(q.q);
  if (q.due === 'overdue') { f.dueAt = { $lt: new Date(), $ne: null }; f.status = { $ne: 'done' }; }
  if (q.due === 'week') f.dueAt = { $gte: new Date(), $lt: addDays(new Date(), 7) };
  return f;
}
export async function listTasks(ctx: MemberCtx, projectId: ObjectId, q: TaskFilter = {}) {
  return (await col('tasks')).find({ ...taskFilter(ctx, q), workspaceId: ctx.ws._id, projectId }).sort({ status: 1, order: 1, _id: 1 }).limit(500).toArray();
}
export async function myTasks(ctx: MemberCtx) {
  return (await col('tasks')).find({ workspaceId: ctx.ws._id, assigneeId: ctx.user._id, status: { $ne: 'done' } }).sort({ dueAt: 1 }).limit(50).toArray();
}

// ── Custom fields, saved views ─────────────────────────────────────────────
export const customFieldInput = z.object({ entity: z.enum(['project', 'task']), label: V.str(40), type: z.enum(['text', 'select', 'number', 'date']), options: V.lines(20, 40) });
export async function addCustomField(ctx: MemberCtx, i: z.output<typeof customFieldInput>) {
  need(ctx, 'template.manage');
  if (i.type === 'select' && i.options.length < 2) fail('VALIDATION_ERROR', undefined, { options: 'Cần ít nhất 2 lựa chọn.' });
  const c = await col('customFields');
  if ((await c.countDocuments({ workspaceId: ctx.ws._id, entity: i.entity })) >= 15) fail('QUOTA_EXCEEDED', 'Mỗi loại tối đa 15 trường.');
  await c.insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, key: 'f_' + randomToken(5).replace(/[^a-z0-9]/gi, 'x').toLowerCase(), ...i, ...stamp() });
}
export async function deleteCustomField(ctx: MemberCtx, i: { id: string }) { need(ctx, 'template.manage'); await (await col('customFields')).deleteOne({ _id: oid(i.id), workspaceId: ctx.ws._id }); }
async function cleanCustom(ctx: MemberCtx, entity: 'project' | 'task', raw: Record<string, string>) {
  const defs = await (await col('customFields')).find({ workspaceId: ctx.ws._id, entity }).toArray();
  const out: Record<string, string> = {};
  for (const d of defs) {
    const v = raw[d.key]; if (!v) continue;
    if (d.type === 'select' && !d.options.includes(v)) continue;
    if (d.type === 'number' && !/^-?\d+([.,]\d+)?$/.test(v)) continue;
    if (d.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) continue;
    out[d.key] = v;
  }
  return out;
}
export async function setProjectCustom(ctx: MemberCtx, i: { id: string; custom: Record<string, string> }) {
  const p = await loadProject(ctx, i.id, 'manage');
  await (await col('projects')).updateOne({ _id: p._id }, { $set: { custom: await cleanCustom(ctx, 'project', i.custom) } });
}
export const viewInput = z.object({ scope: z.string().regex(/^[\w:-]{1,60}$/), name: V.str(40), query: z.string().max(400) });
export async function saveView(ctx: MemberCtx, i: z.output<typeof viewInput>) {
  const allowed = new Set(['status', 'assignee', 'priority', 'q', 'milestone', 'label', 'due', 'view', 'org', 'mine', 'service']);
  const query = Object.fromEntries([...new URLSearchParams(i.query)].filter(([k, v]) => allowed.has(k) && v.length < 80));
  await (await col('savedViews')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, userId: ctx.user._id, scope: i.scope, name: i.name, query, shared: false, ...stamp() });
}
export async function deleteView(ctx: MemberCtx, i: { id: string }) { await (await col('savedViews')).deleteOne({ _id: oid(i.id), workspaceId: ctx.ws._id, userId: ctx.user._id }); }

// ── Templates (versioned) ───────────────────────────────────────────────────
export const BUILTIN: { id: string; name: string; industry: string; description: string; body: ProjectTemplate['body'] }[] = [
  { id: '0000000000000000000000a1', name: 'Nhận diện thương hiệu', industry: 'design', description: 'Logo, bảng màu, ứng dụng cơ bản trong 4 mốc.', body: { revisionCap: 2, clientSummary: 'Bộ nhận diện gồm logo, màu sắc, chữ và các ứng dụng chính.', milestones: [{ title: 'Chốt brief và hướng hình ảnh', offsetDays: 5, requiresApproval: false, clientVisible: true }, { title: 'Phác thảo logo', offsetDays: 14, requiresApproval: true, clientVisible: true }, { title: 'Hoàn thiện hệ thống', offsetDays: 25, requiresApproval: true, clientVisible: true }, { title: 'Bàn giao tệp', offsetDays: 30, requiresApproval: false, clientVisible: true }], tasks: [{ title: 'Nghiên cứu ngành và đối thủ', milestone: 0, estimateMinutes: 240, checklist: ['Thu thập tham chiếu', 'Tóm tắt định vị'] }, { title: 'Moodboard 2 hướng', milestone: 0, estimateMinutes: 240, checklist: [] }, { title: 'Phác thảo 3 phương án', milestone: 1, estimateMinutes: 600, checklist: [] }, { title: 'Quy chuẩn màu và chữ', milestone: 2, estimateMinutes: 360, checklist: [] }, { title: 'Xuất tệp bàn giao', milestone: 3, estimateMinutes: 120, checklist: ['Vector', 'PNG nền trong', 'Hướng dẫn sử dụng'] }], deliverables: [{ title: 'Logo chính', kind: 'image' }, { title: 'Bộ ứng dụng', kind: 'image' }], checklist: ['Thông tin liên hệ', 'Tài nguyên hiện có', 'Brief đầy đủ'] } },
  { id: '0000000000000000000000a2', name: 'Video ngắn mạng xã hội', industry: 'video', description: 'Từ kịch bản tới bản dựng cuối, 3 mốc.', body: { revisionCap: 2, clientSummary: 'Video ngắn cho mạng xã hội, góp ý theo từng giây.', milestones: [{ title: 'Duyệt kịch bản', offsetDays: 4, requiresApproval: false, clientVisible: true }, { title: 'Bản dựng nháp', offsetDays: 10, requiresApproval: true, clientVisible: true }, { title: 'Bản cuối', offsetDays: 15, requiresApproval: true, clientVisible: true }], tasks: [{ title: 'Viết kịch bản và shotlist', milestone: 0, estimateMinutes: 240, checklist: [] }, { title: 'Dựng thô', milestone: 1, estimateMinutes: 480, checklist: [] }, { title: 'Chỉnh màu và âm thanh', milestone: 2, estimateMinutes: 300, checklist: [] }], deliverables: [{ title: 'Video chính', kind: 'video' }, { title: 'Ảnh bìa', kind: 'image' }], checklist: ['Thông tin liên hệ', 'Brief đầy đủ'] } },
  { id: '0000000000000000000000a3', name: 'Landing page', industry: 'web', description: 'Wireframe, giao diện, bàn giao.', body: { revisionCap: 2, clientSummary: 'Một trang giới thiệu gồm wireframe, giao diện và bàn giao.', milestones: [{ title: 'Wireframe', offsetDays: 5, requiresApproval: true, clientVisible: true }, { title: 'Giao diện', offsetDays: 12, requiresApproval: true, clientVisible: true }, { title: 'Bàn giao', offsetDays: 20, requiresApproval: false, clientVisible: true }], tasks: [{ title: 'Sơ đồ nội dung', milestone: 0, estimateMinutes: 180, checklist: [] }, { title: 'Wireframe desktop/mobile', milestone: 0, estimateMinutes: 300, checklist: [] }, { title: 'Thiết kế giao diện', milestone: 1, estimateMinutes: 720, checklist: [] }], deliverables: [{ title: 'Wireframe', kind: 'image' }, { title: 'Giao diện desktop', kind: 'image' }, { title: 'Giao diện mobile', kind: 'image' }], checklist: ['Thông tin liên hệ', 'Nội dung trang', 'Brief đầy đủ'] } },
];
async function loadTemplate(ctx: MemberCtx, id: string): Promise<ProjectTemplate> {
  const b = BUILTIN.find((x) => x.id === id);
  if (b) return { _id: oid(b.id), workspaceId: ctx.ws._id, name: b.name, industry: b.industry, version: 1, rootId: oid(b.id), current: true, description: b.description, builtin: true, body: b.body, ...stamp() };
  return (isOid(id) ? await (await col('projectTemplates')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
}
export async function listTemplates(ctx: MemberCtx) {
  const t = serverT(ctx.user.locale);
  const own = await (await col('projectTemplates')).find({ workspaceId: ctx.ws._id, current: true }).sort({ name: 1 }).limit(100).toArray();
  return [...own.map((o) => ({ id: String(o._id), name: o.name, industry: o.industry, description: o.description, version: o.version, builtin: false, body: o.body })), ...BUILTIN.map((b) => ({ id: b.id, name: t(b.name), industry: b.industry, description: t(b.description), version: 1, builtin: true, body: b.body }))];
}
async function applyTemplate(ctx: MemberCtx, p: Project, b: ProjectTemplate['body'], from: Date, session: any) {
  const x = { session }, base = p.startAt ?? from;
  const ms = b.milestones.map((m, k) => ({ _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, title: m.title, dueAt: V.deadline(ymd(addDays(base, m.offsetDays), ctx.ws.timezone), ctx.ws.timezone), status: 'open' as const, requiresApproval: m.requiresApproval, clientVisible: m.clientVisible, order: k, ...stamp() }));
  if (ms.length) await (await col('milestones')).insertMany(ms, x);
  const ts = b.tasks.map((t, k) => newTask(ctx, p._id, { title: t.title, order: k * 1000, estimateMinutes: t.estimateMinutes ?? null, milestoneId: t.milestone != null ? ms[t.milestone]?._id ?? null : null, dueAt: t.milestone != null ? ms[t.milestone]?.dueAt ?? null : null, checklist: (t.checklist ?? []).map((label) => ({ id: randomToken(5), label, done: false })) }));
  if (ts.length) await (await col('tasks')).insertMany(ts, x);
  const last = ms.filter((m) => m.requiresApproval);
  const ds = b.deliverables.map((d, k) => newDeliverable(ctx, p, { title: d.title, kind: d.kind, order: k, milestoneId: last[Math.min(k, last.length - 1)]?._id ?? null }));
  if (ds.length) await (await col('deliverables')).insertMany(ds, x);
}
export function newDeliverable(ctx: { ws: { _id: ObjectId } }, p: Project, d: Partial<Deliverable> & { title: string; kind: Deliverable['kind'] }): Deliverable {
  return { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, milestoneId: null, ownerId: null, versionSeq: 0, currentVersionId: null, currentVersionNumber: 0, publishedVersionId: null, publishedVersionNumber: 0, status: 'draft', dueAt: null, revisionCap: p.revisionCap + p.extraRevisions, revisionsUsed: 0, gate: p.gate, threadSeq: 0, revision: 0, deletedAt: null, approvedVersionId: null, activeCycleId: null, order: 0, ...stamp(), ...d };
}
export const saveTemplateInput = z.object({ projectId: V.id, name: V.str(80), description: V.optStr(300), rootId: V.optId });
/** Saving over a template creates version n+1; projects already created keep the version they came from. */
export async function saveAsTemplate(ctx: MemberCtx, i: z.output<typeof saveTemplateInput>) {
  need(ctx, 'template.manage'); requireFeature(ctx, 'templates');
  const p = await loadProject(ctx, i.projectId, 'manage'), w = { workspaceId: ctx.ws._id, projectId: p._id };
  const ms = await (await col('milestones')).find(w).sort({ order: 1 }).toArray(), ts = await (await col('tasks')).find({ ...w, source: null }).sort({ order: 1 }).limit(200).toArray(), ds = await (await col('deliverables')).find({ ...w, deletedAt: null }).sort({ order: 1 }).toArray();
  const t0 = p.startAt ?? p.createdAt;
  const body: ProjectTemplate['body'] = { revisionCap: p.revisionCap, clientSummary: p.clientSummary, milestones: ms.map((m) => ({ title: m.title, offsetDays: m.dueAt ? Math.max(0, Math.round((+m.dueAt - +t0) / 86_400_000)) : 14, requiresApproval: m.requiresApproval, clientVisible: m.clientVisible })), tasks: ts.map((t) => ({ title: t.title, milestone: t.milestoneId ? ms.findIndex((m) => eq(m._id, t.milestoneId)) : undefined, estimateMinutes: t.estimateMinutes ?? undefined, checklist: t.checklist.map((c) => c.label) })), deliverables: ds.filter((d) => d.kind !== 'raw').map((d) => ({ title: d.title, kind: d.kind as 'image' | 'video' })), checklist: p.checklist.map((c) => c.label) };
  await tx(async (s) => {
    const c = await col('projectTemplates'), _id = new ObjectId();
    const prev = i.rootId ? await c.findOne({ workspaceId: ctx.ws._id, rootId: oid(i.rootId), current: true }, { session: s }) : null;
    if (prev) await c.updateOne({ _id: prev._id }, { $set: { current: false } }, { session: s });
    await c.insertOne({ _id, workspaceId: ctx.ws._id, name: i.name, industry: ctx.ws.industry, description: i.description, version: (prev?.version ?? 0) + 1, rootId: prev?.rootId ?? _id, current: true, body, ...stamp() }, { session: s });
  });
}
export async function deleteTemplate(ctx: MemberCtx, i: { id: string }) { need(ctx, 'template.manage'); await (await col('projectTemplates')).updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, { $set: { current: false } }); }

// ── Deliverables ────────────────────────────────────────────────────────────
export const deliverableInput = z.object({ id: V.optId, projectId: V.id, title: V.str(120), kind: z.enum(['image', 'video', 'raw']), milestoneId: V.optId, dueAt: V.optDate, gate: V.bool, ownerId: V.optId });
export async function saveDeliverable(ctx: MemberCtx, i: z.output<typeof deliverableInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'contribute');
  if (i.kind === 'video') requireFeature(ctx, 'video_review');
  if (i.kind === 'raw' && !capabilities().raw) fail('FEATURE_UNAVAILABLE', 'Tài liệu PDF đang tắt trên hệ thống này.');
  if (i.kind === 'raw' && i.gate) fail('VALIDATION_ERROR', undefined, { gate: 'Bản xem trước của PDF chính là tệp gốc nên không khoá theo thanh toán được.' });
  const c = await col('deliverables');
  const milestoneId = i.milestoneId ? (await (await col('milestones')).findOne({ _id: oid(i.milestoneId), projectId: p._id }))?._id ?? null : null;
  const base = { title: i.title, milestoneId, dueAt: V.deadline(i.dueAt, ctx.ws.timezone), gate: i.gate, ownerId: i.ownerId ? await assertMember(ctx, i.ownerId, 'ownerId') : null };
  if (i.id) {
    const d = (await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id, deletedAt: null })) ?? fail('NOT_FOUND');
    if (d.gate !== i.gate && p.right !== 'manage') fail('FORBIDDEN', 'Chỉ người quản lý dự án đổi được điều kiện thanh toán.');
    await c.updateOne({ _id: d._id }, { $set: { ...base, updatedAt: new Date() }, $inc: { revision: 1 } });
    if (d.gate !== i.gate) await auditCtx(ctx, 'deliverable.gate', i.id, { gate: i.gate });
    return i.id;
  }
  const d = newDeliverable(ctx, p, { ...base, kind: i.kind, order: await c.countDocuments({ projectId: p._id }) });
  await c.insertOne(d);
  await markOnboarding(ctx.ws._id, 'deliverable');
  await activity(ctx, { projectId: p._id, type: 'deliverable.created', audience: 'internal', text: 'Thêm sản phẩm ' + i.title });
  return String(d._id);
}
export async function deleteDeliverable(ctx: MemberCtx, i: { id: string }) {
  const c = await col('deliverables');
  const d = (await c.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, deletedAt: null })) ?? fail('NOT_FOUND');
  await loadProject(ctx, d.projectId, 'manage');
  if (d.status === 'approved') fail('CONFLICT', 'Sản phẩm đã được duyệt nên phải giữ lại làm bằng chứng.');
  if (d.activeCycleId) fail('CONFLICT', 'Đang có vòng duyệt mở. Thu hồi yêu cầu duyệt trước.');
  await c.updateOne({ _id: d._id }, { $set: { deletedAt: new Date() } });
  await auditCtx(ctx, 'deliverable.deleted', d.title);
}
// ── Onboarding checklist ────────────────────────────────────────────────────
export async function toggleProjectCheck(ctx: Ctx, i: { projectId: string; key: string; done: boolean }) {
  const p = await loadProject(ctx, i.projectId);
  const item = p.checklist.find((c) => c.key === i.key) ?? fail('NOT_FOUND');
  if (ctx.kind === 'member') { if (p.right === 'view') fail('FORBIDDEN'); } else if (ctx.kind !== 'client' || !item.client) fail('FORBIDDEN');
  await (await col('projects')).updateOne({ _id: p._id, 'checklist.key': i.key }, { $set: { 'checklist.$.done': i.done } });
  await activity(ctx, { projectId: p._id, type: 'onboarding.checked', audience: 'client', text: (i.done ? 'Đã xong: ' : 'Bỏ đánh dấu: ') + item.label });
}

// ── Calendar ────────────────────────────────────────────────────────────────
export async function calendarItems(ctx: Ctx, from: Date, to: Date, projectId?: ObjectId) {
  const ids = projectId ? [projectId] : (await (await col('projects')).find({ $and: [projectScope(ctx), { status: { $nin: ['archived'] } }] } as any, { projection: { _id: 1 } }).limit(500).toArray()).map((p) => p._id);
  const w = { workspaceId: ctx.ws._id, projectId: { $in: ids }, dueAt: { $gte: from, $lt: to } };
  const client = ctx.kind !== 'member';
  const [ms, ts, ds, ps] = await Promise.all([
    (await col('milestones')).find({ ...w, ...(client ? { clientVisible: true } : {}) }).limit(500).toArray(),
    client ? [] : (await col('tasks')).find(w).limit(1000).toArray(),
    (await col('deliverables')).find({ ...w, deletedAt: null, ...(client ? { publishedVersionNumber: { $gt: 0 } } : {}) }).limit(500).toArray(),
    (await col('projects')).find({ workspaceId: ctx.ws._id, _id: { $in: ids } }, { projection: { name: 1, dueAt: 1, status: 1 } }).toArray(),
  ]);
  const name = new Map(ps.map((p) => [String(p._id), p.name]));
  return [
    ...ms.map((m) => ({ id: String(m._id), kind: 'milestone' as const, title: m.title, at: m.dueAt!, done: m.status === 'done', project: name.get(String(m.projectId))!, projectId: String(m.projectId), private: false })),
    ...ts.map((t) => ({ id: String(t._id), kind: 'task' as const, title: t.title, at: t.dueAt!, done: t.status === 'done', project: name.get(String(t.projectId))!, projectId: String(t.projectId), private: true })),
    ...ds.map((d) => ({ id: String(d._id), kind: 'deliverable' as const, title: d.title, at: d.dueAt!, done: d.status === 'approved', project: name.get(String(d.projectId))!, projectId: String(d.projectId), private: false })),
    ...ps.filter((p) => p.dueAt && p.dueAt >= from && p.dueAt < to).map((p) => ({ id: String(p._id), kind: 'project' as const, title: 'Hạn dự án', at: p.dueAt!, done: p.status === 'completed', project: p.name, projectId: String(p._id), private: false })),
  ].sort((a, b) => +a.at - +b.at);
}
const icsEsc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, (c) => '\\' + c);
export function toIcs(items: Awaited<ReturnType<typeof calendarItems>>, name: string) {
  const d = (x: Date) => x.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ClientSpace//VI', 'X-WR-CALNAME:' + icsEsc(name), ...items.flatMap((e) => ['BEGIN:VEVENT', 'UID:' + e.kind + '-' + e.id + '@clientspace', 'DTSTAMP:' + d(new Date()), 'DTSTART:' + d(new Date(+e.at - 30 * 60_000)), 'DTEND:' + d(e.at), 'SUMMARY:' + icsEsc(e.title + ' · ' + e.project), 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
}
/** Capacity = weekly hours; load = remaining estimates due in the window. Tasks without an estimate are counted apart. */
export async function workload(ctx: MemberCtx, weeks = 2) {
  need(ctx, 'report.read');
  const to = addDays(new Date(), weeks * 7);
  const ms = await (await col('memberships')).find({ workspaceId: ctx.ws._id, status: 'active' }).toArray();
  const us = await (await col('users')).find({ _id: { $in: ms.map((m) => m.userId) } }, { projection: { name: 1 } }).toArray();
  const ts = await (await col('tasks')).find({ workspaceId: ctx.ws._id, status: { $ne: 'done' }, assigneeId: { $in: ms.map((m) => m.userId) }, $or: [{ dueAt: null }, { dueAt: { $lt: to } }] }).limit(3000).toArray();
  return ms.map((m) => {
    const mine = ts.filter((t) => eq(t.assigneeId, m.userId));
    const est = mine.filter((t) => t.estimateMinutes && t.dueAt);
    return { userId: String(m.userId), name: us.find((u) => eq(u._id, m.userId))?.name ?? '—', capacity: (m.weeklyHours ?? 40) * 60 * weeks, assumed: m.weeklyHours == null, planned: est.reduce((a, t) => a + t.estimateMinutes!, 0), tasks: mine.length, noEstimate: mine.filter((t) => !t.estimateMinutes).length, noDate: mine.filter((t) => !t.dueAt).length };
  });
}
// ── Search ──────────────────────────────────────────────────────────────────
export async function search(ctx: Ctx, q: string) {
  const term = q.trim().slice(0, 60);
  if (term.length < 2) return [];
  const re = V.rx(term), w = { workspaceId: ctx.ws._id };
  const ps = await (await col('projects')).find(projectScope(ctx), { projection: { name: 1, number: 1 } }).limit(1000).toArray();
  const ids = ps.map((p) => p._id), client = ctx.kind !== 'member';
  const base = client ? '/p/' + ctx.ws.slug : '/w/' + ctx.ws.slug, name = (id: ObjectId) => ps.find((p) => eq(p._id, id))?.name ?? '';
  const [ds, ts, cs, orgs, reqs, med] = await Promise.all([
    (await col('deliverables')).find({ ...w, projectId: { $in: ids }, deletedAt: null, title: re, ...(client ? { publishedVersionNumber: { $gt: 0 } } : {}) }).limit(8).toArray(),
    client ? [] : (await col('tasks')).find({ ...w, projectId: { $in: ids }, title: re }).limit(8).toArray(),
    (await col('comments')).find({ ...w, projectId: { $in: ids }, deletedAt: null, body: re, ...(client ? { visibility: 'client' as const } : {}) }).sort({ createdAt: -1 }).limit(8).toArray(),
    !client && ctx.perms.has('client.manage') ? (await col('clientOrgs')).find({ ...w, name: re }).limit(6).toArray() : [],
    client ? (await col('requests')).find({ ...w, orgId: { $in: ctx.kind === 'client' ? ctx.orgIds : [] }, title: re, status: { $ne: 'draft' } }).limit(6).toArray() : ctx.perms.has('request.manage') ? (await col('requests')).find({ ...w, title: re, status: { $ne: 'draft' } }).limit(6).toArray() : [],
    (await col('mediaAssets')).find({ ...w, projectId: { $in: ids }, status: 'ready', name: re, ...(client ? { clientVisible: true } : {}) }).limit(6).toArray(),
  ]);
  return [
    ...ps.filter((p) => re.test(p.name)).slice(0, 6).map((p) => ({ kind: 'Dự án', title: p.name, sub: 'DA-' + p.number, href: base + '/projects/' + p._id })),
    ...ds.map((d) => ({ kind: 'Sản phẩm', title: d.title, sub: name(d.projectId), href: base + '/projects/' + d.projectId + '/d/' + d._id })),
    ...ts.map((t) => ({ kind: 'Việc', title: t.title, sub: name(t.projectId), href: base + '/projects/' + t.projectId + '/tasks?t=' + t._id })),
    ...cs.filter((c) => c.deliverableId || !client).map((c) => ({ kind: 'Góp ý', title: c.body.slice(0, 90), sub: name(c.projectId), href: c.deliverableId ? base + '/projects/' + c.projectId + '/d/' + c.deliverableId + '?thread=' + c.threadId : base + '/projects/' + c.projectId + '/discussion' })),
    ...orgs.map((o) => ({ kind: 'Khách hàng', title: o.name, sub: '', href: base + '/clients/' + o._id })),
    ...reqs.map((r) => ({ kind: 'Yêu cầu', title: r.title, sub: '#' + r.number, href: base + '/requests/' + r._id })),
    ...med.map((m) => ({ kind: 'Tệp', title: m.name, sub: m.projectId ? name(m.projectId) : '', href: base + (client ? '/files' : '/media') + '?q=' + encodeURIComponent(m.name) })),
  ];
}
/** Activity feed with the viewer's scope applied in the query, not after it. */
export async function feed(ctx: Ctx, o: { projectId?: ObjectId; cursor?: string; limit?: number; type?: string } = {}) {
  const ids = o.projectId ? [o.projectId] : (await (await col('projects')).find(projectScope(ctx), { projection: { _id: 1 } }).limit(2000).toArray()).map((p) => p._id);
  const f: any = { workspaceId: ctx.ws._id, projectId: { $in: ids } };
  if (ctx.kind !== 'member') f.audience = 'client';
  if (ctx.kind !== 'member' || !ctx.perms.has('finance.read')) f.finance = { $ne: true };
  if (o.type && /^[a-z]{2,20}$/.test(o.type)) f.type = new RegExp('^' + o.type + '\\.');
  const c = decodeCursor(o.cursor), lim = Math.min(o.limit ?? 20, 50);
  if (c) f.$or = [{ createdAt: { $lt: c.at } }, { createdAt: c.at, _id: { $lt: c.id } }];
  const rows = await (await col('activityEvents')).find(f).sort({ createdAt: -1, _id: -1 }).limit(lim + 1).toArray();
  return { rows: rows.slice(0, lim), next: rows.length > lim ? encodeCursor(rows[lim - 1]) : null };
}
export { isDup, needMember, projectClients };
