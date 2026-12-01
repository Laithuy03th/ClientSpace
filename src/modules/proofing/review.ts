import 'server-only';
import { capabilities, env } from '@/lib/env';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { AppError, fail, isDup } from '@/lib/errors';
import { once } from '@/lib/guard';
import * as V from '@/lib/validate';
import { authorOf, clientRole, isInternal, loadProject, needMember, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { Anchor, Author, Comment, Deliverable, ReviewCycle, Thread } from '@/lib/schema';
import type { Intent } from '@/lib/schema.v2';
import { activity, auditCtx, notify, projectClients, projectStaff, stamp, track } from '@/modules/ops/events';
import { requireFeature } from '@/modules/billing/entitlements';
import { enqueue } from '@/modules/ops/jobs';
import { newTask } from '@/modules/projects/service';
import { markOnboarding } from '@/modules/workspaces/service';
import type { Present } from './presence';
import { handoverGate, loadDeliverable, loadVersion, paymentGate } from './versions';

export const TERMS = { version: 'approval-2026-11', text: 'Tôi xác nhận đã xem phiên bản này và đồng ý với nội dung hiển thị tại thời điểm duyệt. Đây là xác nhận nghiệp vụ trên ClientSpace, không phải chữ ký số.' };

// ── Anchors ─────────────────────────────────────────────────────────────────
const n01 = z.number().finite().min(0).max(1);
const ms = z.number().int().min(0).max(24 * 3_600_000);
export const anchorSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('general') }).strict(),
  z.object({ type: z.literal('point'), x: n01, y: n01 }).strict(),
  z.object({ type: z.literal('rect'), x: n01, y: n01, w: n01, h: n01 }).strict(),
  z.object({ type: z.literal('path'), points: z.array(n01).min(4).max(600).refine((a) => a.length % 2 === 0) }).strict(),
  z.object({ type: z.literal('time'), tMs: ms }).strict(),
  z.object({ type: z.literal('range'), tMs: ms, endMs: ms }).strict(),
  z.object({ type: z.literal('frame'), tMs: ms, shape: z.enum(['point', 'rect', 'path']), x: n01.optional(), y: n01.optional(), w: n01.optional(), h: n01.optional(), points: z.array(n01).max(600).optional() }).strict(),
  z.object({ type: z.literal('page'), page: z.number().int().min(1).max(500), shape: z.enum(['point', 'rect', 'path']).optional(), x: n01.optional(), y: n01.optional(), w: n01.optional(), h: n01.optional(), points: z.array(n01).max(600).refine((a) => a.length % 2 === 0).optional() }).strict(),
]);
export function checkAnchor(a: Anchor, kind: Deliverable['kind'], durationMs?: number) {
  const bad = (m: string) => fail('VALIDATION_ERROR', m);
  const spatial = ['point', 'rect', 'path'], temporal = ['time', 'range', 'frame'];
  if (kind === 'image' && (temporal.includes(a.type) || a.type === 'page')) bad('Vị trí góp ý không hợp với ảnh.');
  if (kind === 'video' && (spatial.includes(a.type) || a.type === 'page')) bad('Vị trí góp ý không hợp với video.');
  if (kind === 'raw' && !['general', 'page'].includes(a.type)) bad('Vị trí góp ý không hợp với tài liệu.');
  if ((a.type === 'rect' || a.shape === 'rect') && ((a.x ?? 0) + (a.w ?? 0) > 1.0001 || (a.y ?? 0) + (a.h ?? 0) > 1.0001 || !a.w || !a.h)) bad('Vùng đánh dấu nằm ngoài khung.');
  const drawn = a.type === 'frame' || a.type === 'page';
  if (drawn && a.shape === 'path' && (a.points?.length ?? 0) < 4) bad('Nét vẽ quá ngắn.');
  if (drawn && a.shape !== 'path' && (a.x == null || a.y == null)) bad('Thiếu vị trí trên khung hình.');
  if (temporal.includes(a.type)) {
    // A little slack covers players that report the last frame slightly past the container duration.
    if (durationMs && (a.tMs! > durationMs + 250 || (a.endMs ?? 0) > durationMs + 250)) bad('Thời điểm vượt quá độ dài video.');
    if (a.type === 'range' && a.endMs! <= a.tMs!) bad('Điểm kết thúc phải sau điểm bắt đầu.');
  }
}
const canComment = (ctx: Ctx, projectId: ObjectId) => ctx.kind === 'member' || clientRole(ctx, projectId, 'comment');
const visFilter = (ctx: Ctx) => (isInternal(ctx) ? {} : { visibility: 'client' as const });
const body = z.string().trim().min(1, 'Viết nội dung góp ý.').max(4000);

const voiceInput = z.object({ id: V.id, ms: z.number().int().min(0).max(180_000) }).nullish();
/** Only the recorder's own, ready, still unused recording from this project can be attached. */
async function ownVoice(ctx: Ctx, projectId: ObjectId, v: z.output<typeof voiceInput>, opKey: string) {
  if (!v) return null;
  if (ctx.kind === 'guest') fail('FORBIDDEN');
  const a = (await (await col('mediaAssets')).findOne({ _id: oid(v.id), workspaceId: ctx.ws._id, purpose: 'voice', ownerId: ctx.user._id, projectId, status: 'ready' })) ?? fail('VALIDATION_ERROR', 'Bản ghi âm không còn dùng được.');
  if (a.durationMs && a.durationMs > 180_000) fail('VALIDATION_ERROR', 'Ghi âm tối đa 2 phút.');
  if (await (await col('comments')).findOne({ workspaceId: ctx.ws._id, 'voice.assetId': a._id, opKey: { $ne: opKey } })) fail('CONFLICT');
  return { assetId: a._id, ms: a.durationMs ?? v.ms };
}
// ── Threads & comments ─────────────────────────────────────────────────────
export const threadInput = z.object({ deliverableId: V.id, versionNumber: V.int(1), anchor: anchorSchema, body, visibility: z.enum(['internal', 'client']), opKey: V.opKey, mentions: V.ids.optional(), important: z.boolean().optional(), voice: voiceInput });
export async function createThread(ctx: Ctx, i: z.output<typeof threadInput>) {
  const { d, p } = await loadDeliverable(ctx, i.deliverableId);
  if (!canComment(ctx, p._id)) fail('FORBIDDEN', 'Bạn được xem nhưng chưa được cấp quyền góp ý.');
  // Visibility is a server decision: anyone outside the studio can only ever write client-visible threads.
  const visibility = isInternal(ctx) ? i.visibility : 'client';
  const v = (await loadVersion(ctx, d, i.versionNumber)) ?? fail('NOT_FOUND');
  if (v.status !== 'ready') fail('CONFLICT', 'Phiên bản này đã bị gỡ.');
  if (visibility === 'client' && !v.publishedAt) fail('CONFLICT', 'Bản này chưa gửi cho khách nên chỉ góp ý nội bộ được.');
  checkAnchor(i.anchor as Anchor, d.kind, v.snapshot.durationMs);
  const T = await col('threads');
  const prev = await T.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey });
  if (prev) return { threadId: String(prev._id) };
  const author = authorOf(ctx), mentions = await mentionable(ctx, p._id, visibility, i.mentions ?? []), voice = await ownVoice(ctx, p._id, i.voice, i.opKey);
  const id = new ObjectId();
  try {
    await tx(async (s) => {
      const x = { session: s };
      const n = (await (await col('deliverables')).findOneAndUpdate({ _id: d._id }, { $inc: { threadSeq: 1 } }, { ...x, returnDocument: 'after' }))!.threadSeq;
      await T.insertOne({ _id: id, workspaceId: ctx.ws._id, scope: 'version', projectId: p._id, deliverableId: d._id, versionId: v._id, versionNumber: v.number, number: n, visibility, anchor: i.anchor as Anchor, status: 'open', important: !!i.important, author, taskId: null, commentCount: 1, lastAt: new Date(), watchers: ctx.kind === 'guest' ? [] : [ctx.user._id], opKey: i.opKey, deletedAt: null, ...stamp() }, x);
      await (await col('comments')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, threadId: id, projectId: p._id, deliverableId: d._id, versionId: v._id, visibility, body: i.body, author, history: [], reactions: [], mentions, opKey: i.opKey, ...(voice ? { voice } : {}), ...stamp() }, x);
      await announce(ctx, { projectId: p._id, deliverableId: d._id, title: d.title, threadId: id, versionNumber: v.number, visibility, body: i.body, mentions, watchers: [], key: 'c:' + i.opKey, project: p.name, fresh: true }, s);
      if (ctx.kind !== 'member') await markOnboarding(ctx.ws._id, 'feedback', s);
    });
  } catch (e) { if (isDup(e)) { const t = await T.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey }); if (t) return { threadId: String(t._id) }; } throw e; }
  if (ctx.kind !== 'member') await track('feedback_received', { workspaceId: ctx.ws._id, once: true });
  return { threadId: String(id) };
}
/** Only people who can already read the thread can be mentioned; everyone else is silently dropped. */
async function mentionable(ctx: Ctx, projectId: ObjectId, visibility: 'internal' | 'client', wanted: string[]): Promise<ObjectId[]> {
  if (!wanted.length) return [];
  const staff = (await mentionCandidates(ctx, projectId, visibility)).map((c) => c.id);
  return wanted.filter((w) => staff.includes(w)).map((x) => oid(x));
}
export async function mentionCandidates(ctx: Ctx, projectId: ObjectId, visibility: 'internal' | 'client') {
  if (ctx.kind === 'guest') return [];
  const ids = [...(await projectStaff(ctx.ws._id, projectId)), ...(visibility === 'client' ? await projectClients(ctx.ws._id, projectId) : [])];
  const users = await (await col('users')).find({ _id: { $in: ids }, status: 'active' }, { projection: { name: 1 } }).limit(100).toArray();
  return users.map((u) => ({ id: String(u._id), name: u.name }));
}
async function announce(ctx: Ctx, o: { projectId: ObjectId; deliverableId: ObjectId; title: string; threadId: ObjectId; versionNumber: number; visibility: 'internal' | 'client'; body: string; mentions: ObjectId[]; watchers: ObjectId[]; key: string; project: string; fresh: boolean }, s: any) {
  const me = ctx.kind === 'guest' ? null : ctx.user._id, who = authorOf(ctx).name;
  const q = '?v=' + o.versionNumber + '&thread=' + o.threadId, path = '/projects/' + o.projectId + '/d/' + o.deliverableId + q;
  const staff = await projectStaff(ctx.ws._id, o.projectId, s), clients = o.visibility === 'client' ? await projectClients(ctx.ws._id, o.projectId, undefined, s) : [];
  const watch = new Set(o.watchers.map(String));
  const common = { title: who + (o.fresh ? ' góp ý ở ' : ' trả lời ở ') + o.title, body: o.body.slice(0, 160), projectId: o.projectId };
  const toStaff = staff.filter((u) => o.fresh || watch.has(String(u)) || o.mentions.some((m) => eq(m, u)) || staff.length <= 3), toClient = clients.filter((u) => ctx.kind === 'member' || watch.has(String(u)));
  for (const [list, aud, base] of [[toStaff, 'internal', '/w/' + ctx.ws.slug], [toClient, 'client', '/p/' + ctx.ws.slug]] as const) {
    const m = list.filter((u) => o.mentions.some((y) => eq(y, u))), rest = list.filter((u) => !o.mentions.some((y) => eq(y, u)));
    await notify(ctx.ws, m, { ...common, type: 'mention', title: who + ' nhắc bạn ở ' + o.title, href: base + path, audience: aud, key: o.key + ':m' }, { except: me, session: s });
    await notify(ctx.ws, rest, { ...common, type: 'comment', href: base + path, audience: aud, key: o.key, email: false }, { except: me, session: s });
  }
  await activity(ctx, { projectId: o.projectId, type: o.fresh ? 'feedback.created' : 'feedback.replied', audience: o.visibility, text: (o.fresh ? 'Góp ý ở ' : 'Trả lời ở ') + o.title + ' v' + o.versionNumber, ref: { type: 'deliverable', id: String(o.deliverableId) } }, s);
}
export async function loadThread(ctx: Ctx, id: string): Promise<Thread> {
  const t = (isOid(id) ? await (await col('threads')).findOne({ _id: oid(id), workspaceId: ctx.ws._id, deletedAt: null, ...visFilter(ctx) }) : null) ?? fail('NOT_FOUND');
  if (t.scope === 'version') {
    const { d } = await loadDeliverable(ctx, t.deliverableId);
    if (ctx.kind !== 'member' && !(await (await col('assetVersions')).findOne({ _id: t.versionId!, deliverableId: d._id, publishedAt: { $ne: null } }))) fail('NOT_FOUND');
  } else { if (ctx.kind === 'guest') fail('NOT_FOUND'); await loadProject(ctx, t.projectId); }
  return t;
}
export const replyInput = z.object({ threadId: V.id, body, opKey: V.opKey, mentions: V.ids.optional(), voice: voiceInput });
export async function reply(ctx: Ctx, i: z.output<typeof replyInput>) {
  const t = await loadThread(ctx, i.threadId);
  if (!canComment(ctx, t.projectId)) fail('FORBIDDEN', 'Bạn được xem nhưng chưa được cấp quyền góp ý.');
  const C = await col('comments');
  if (await C.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey })) return;
  const p = await loadProject(ctx, t.projectId), mentions = await mentionable(ctx, t.projectId, t.visibility, i.mentions ?? []), voice = await ownVoice(ctx, t.projectId, i.voice, i.opKey);
  const d = t.deliverableId ? await (await col('deliverables')).findOne({ _id: t.deliverableId }) : null;
  await tx(async (s) => {
    // Thread, version and visibility are copied from the thread itself: a reply cannot cross versions or projects.
    await C.insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, threadId: t._id, projectId: t.projectId, deliverableId: t.deliverableId, versionId: t.versionId, visibility: t.visibility, body: i.body, author: authorOf(ctx), history: [], reactions: [], mentions, opKey: i.opKey, ...(voice ? { voice } : {}), ...stamp() }, { session: s });
    await (await col('threads')).updateOne({ _id: t._id }, { $inc: { commentCount: 1 }, $set: { lastAt: new Date(), updatedAt: new Date() }, ...(ctx.kind === 'guest' ? {} : { $addToSet: { watchers: ctx.user._id } }) }, { session: s });
    if (d) await announce(ctx, { projectId: t.projectId, deliverableId: d._id, title: d.title, threadId: t._id, versionNumber: t.versionNumber ?? 1, visibility: t.visibility, body: i.body, mentions, watchers: t.watchers, key: 'c:' + i.opKey, project: p.name, fresh: false }, s);
    else await discussionNotify(ctx, t, i.body, mentions, p.name, 'c:' + i.opKey, s);
  });
}
async function discussionNotify(ctx: Ctx, t: Pick<Thread, '_id' | 'projectId' | 'visibility' | 'title'>, text: string, mentions: ObjectId[], project: string, key: string, s: any) {
  const me = ctx.kind === 'guest' ? null : ctx.user._id, who = authorOf(ctx).name, path = '/projects/' + t.projectId + '/discussion?t=' + t._id;
  const n = { type: 'comment' as const, title: who + ': ' + (t.title ?? project), body: text.slice(0, 160), projectId: t.projectId, key, email: false };
  const staff = await projectStaff(ctx.ws._id, t.projectId, s);
  await notify(ctx.ws, staff, { ...n, type: 'comment', href: '/w/' + ctx.ws.slug + path, audience: 'internal' }, { except: me, session: s });
  if (mentions.length) await notify(ctx.ws, mentions.filter((m) => staff.some((x) => eq(x, m))), { ...n, type: 'mention', href: '/w/' + ctx.ws.slug + path, audience: 'internal', key: key + ':m', email: true }, { except: me, session: s });
  if (t.visibility === 'client') await notify(ctx.ws, await projectClients(ctx.ws._id, t.projectId, undefined, s), { ...n, href: '/p/' + ctx.ws.slug + path, audience: 'client' }, { except: me, session: s });
  await activity(ctx, { projectId: t.projectId, type: 'discussion.posted', audience: t.visibility, text: 'Trao đổi: ' + (t.title ?? project) }, s);
}
export const discussionInput = z.object({ projectId: V.id, title: V.str(120), body, visibility: z.enum(['internal', 'client']).default('client'), opKey: V.opKey, mentions: V.ids.optional() });
export async function startDiscussion(ctx: Ctx, i: z.output<typeof discussionInput>) {
  if (ctx.kind === 'guest') fail('FORBIDDEN');
  const p = await loadProject(ctx, i.projectId);
  if (!canComment(ctx, p._id)) fail('FORBIDDEN');
  const visibility = isInternal(ctx) ? i.visibility : 'client', T = await col('threads');
  const prev = await T.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey });
  if (prev) return String(prev._id);
  const mentions = await mentionable(ctx, p._id, visibility, i.mentions ?? []), id = new ObjectId(), author = authorOf(ctx);
  await tx(async (s) => {
    await T.insertOne({ _id: id, workspaceId: ctx.ws._id, scope: 'project', projectId: p._id, deliverableId: null, versionId: null, versionNumber: null, number: 0, visibility, anchor: { type: 'general' }, status: 'open', important: false, title: i.title, author, taskId: null, commentCount: 1, lastAt: new Date(), watchers: [(ctx as MemberCtx).user._id], opKey: i.opKey, deletedAt: null, ...stamp() }, { session: s });
    await (await col('comments')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, threadId: id, projectId: p._id, visibility, body: i.body, author, history: [], reactions: [], mentions, opKey: i.opKey, ...stamp() }, { session: s });
    await discussionNotify(ctx, { _id: id, projectId: p._id, visibility, title: i.title }, i.body, mentions, p.name, 'd:' + i.opKey, s);
  });
  return String(id);
}
export const resolveInput = z.object({ threadId: V.id, status: z.enum(['open', 'resolved']) });
export async function setResolved(ctx: Ctx, i: z.output<typeof resolveInput>) {
  const t = await loadThread(ctx, i.threadId);
  // Staff resolve; a client may resolve or reopen only a thread they started.
  if (ctx.kind !== 'member' && !isAuthor(ctx, t.author)) fail('FORBIDDEN', 'Chỉ studio hoặc người mở góp ý đổi được trạng thái.');
  if (ctx.kind === 'member' && (await loadProject(ctx, t.projectId)).right === 'view') fail('FORBIDDEN');
  const r = await (await col('threads')).updateOne({ _id: t._id, status: i.status === 'open' ? 'resolved' : 'open' }, { $set: { status: i.status, resolvedBy: i.status === 'resolved' ? authorOf(ctx).name : undefined, resolvedAt: i.status === 'resolved' ? new Date() : null, updatedAt: new Date() } });
  if (r.modifiedCount) await activity(ctx, { projectId: t.projectId, type: 'feedback.' + i.status, audience: t.visibility, text: (i.status === 'resolved' ? 'Đã xử lý góp ý #' : 'Mở lại góp ý #') + t.number, ref: t.deliverableId ? { type: 'deliverable', id: String(t.deliverableId) } : undefined });
}
const isAuthor = (ctx: Ctx, a: Author) => (ctx.kind === 'guest' ? a.kind === 'guest' && a.guestId === ctx.guest._id.slice(0, 16) : eq(a.userId, ctx.user._id));
async function loadComment(ctx: Ctx, id: string): Promise<{ c: Comment; t: Thread }> {
  const c = (isOid(id) ? await (await col('comments')).findOne({ _id: oid(id), workspaceId: ctx.ws._id, ...visFilter(ctx) }) : null) ?? fail('NOT_FOUND');
  return { c, t: await loadThread(ctx, String(c.threadId)) };
}
async function inDecision(c: Comment) { return !!c.versionId && (await (await col('reviewDecisions')).countDocuments({ versionId: c.versionId, createdAt: { $gt: c.createdAt } }, { limit: 1 })) > 0; }
export const editInput = z.object({ commentId: V.id, body });
export async function editComment(ctx: Ctx, i: z.output<typeof editInput>) {
  const { c } = await loadComment(ctx, i.commentId);
  if (!isAuthor(ctx, c.author) || c.deletedAt) fail('FORBIDDEN');
  const locked = await inDecision(c);
  const r = await (await col('comments')).updateOne({ _id: c._id, updatedAt: c.updatedAt }, { $set: { body: i.body, editedAt: new Date(), updatedAt: new Date() }, $push: { history: { $each: [{ body: c.body, at: new Date() }], $slice: -20 } } });
  if (!r.modifiedCount) fail('CONFLICT');
  if (locked) await auditCtx(ctx, 'comment.edited_after_decision', i.commentId);
}
export async function deleteComment(ctx: Ctx, i: { commentId: string }) {
  const { c } = await loadComment(ctx, i.commentId);
  const mod = ctx.kind === 'member' && (ctx.role === 'owner' || ctx.role === 'admin');
  if (!isAuthor(ctx, c.author) && !mod) fail('FORBIDDEN');
  if (await inDecision(c)) await auditCtx(ctx, 'comment.deleted_after_decision', i.commentId);
  await (await col('comments')).updateOne({ _id: c._id }, { $set: { deletedAt: new Date(), updatedAt: new Date() }, $push: { history: { $each: [{ body: c.body, at: new Date() }], $slice: -20 } } });
}
export const EMOJI = ['👍', '❤️', '👀', '🎯', '❓'];
export const reactInput = z.object({ commentId: V.id, emoji: z.enum(EMOJI as [string]) });
export async function react(ctx: Ctx, i: z.output<typeof reactInput>) {
  const { c, t } = await loadComment(ctx, i.commentId);
  if (!canComment(ctx, t.projectId)) fail('FORBIDDEN');
  const by = ctx.kind === 'guest' ? 'g' + ctx.guest._id.slice(0, 16) : String(ctx.user._id);
  const C = await col('comments');
  const off = await C.updateOne({ _id: c._id, reactions: { $elemMatch: { emoji: i.emoji, by } } }, { $pull: { reactions: { emoji: i.emoji, by } } });
  if (!off.modifiedCount) await C.updateOne({ _id: c._id, 'reactions.200': { $exists: false } }, { $push: { reactions: { emoji: i.emoji, by } } });
}
export async function setImportant(ctx: Ctx, i: { threadId: string; important: boolean }) {
  const t = await loadThread(ctx, i.threadId);
  if (!canComment(ctx, t.projectId)) fail('FORBIDDEN');
  await (await col('threads')).updateOne({ _id: t._id }, { $set: { important: i.important } });
}
/** One task per thread (unique index). The task inherits the thread's visibility and stays internal by nature. */
export async function threadToTask(ctx: Ctx, i: { threadId: string }): Promise<string> {
  needMember(ctx);
  const t = await loadThread(ctx, i.threadId);
  const p = await loadProject(ctx, t.projectId, 'contribute');
  if (!t.deliverableId || !t.versionId) fail('VALIDATION_ERROR');
  const T = await col('tasks');
  const prev = await T.findOne({ workspaceId: ctx.ws._id, 'source.threadId': t._id });
  if (prev) return String(prev._id);
  const first = await (await col('comments')).find({ threadId: t._id, deletedAt: null }).sort({ createdAt: 1 }).limit(1).next();
  const d = await (await col('deliverables')).findOne({ _id: t.deliverableId! });
  const task = newTask(ctx, p._id, { title: 'Góp ý #' + t.number + ': ' + (first?.body ?? d?.title ?? '').slice(0, 120), description: (first?.body ?? '') + '\n\nNguồn: ' + d?.title + ' v' + t.versionNumber, priority: t.important ? 'high' : 'normal', source: { threadId: t._id, deliverableId: t.deliverableId!, versionId: t.versionId!, visibility: t.visibility }, assigneeId: d?.ownerId ?? null });
  try { await tx(async (s) => { await T.insertOne(task, { session: s }); await (await col('threads')).updateOne({ _id: t._id }, { $set: { taskId: task._id } }, { session: s }); }); }
  catch (e) { if (isDup(e)) return String((await T.findOne({ workspaceId: ctx.ws._id, 'source.threadId': t._id }))!._id); throw e; }
  return String(task._id);
}

// ── Review cycles ───────────────────────────────────────────────────────────
export const cycleInput = z.object({ deliverableId: V.id, versionNumber: V.int(1), reviewers: V.ids, policy: z.enum(['any', 'all', 'named']).default('any'), namedId: V.optId, dueAt: V.optDate, message: V.optStr(1000) });
export async function requestReview(ctx: MemberCtx, i: z.output<typeof cycleInput>) {
  const { d, p } = await loadDeliverable(ctx, i.deliverableId, 'contribute');
  if (!i.reviewers.length) fail('VALIDATION_ERROR', undefined, { reviewers: 'Chọn ít nhất một người duyệt.' });
  if ((i.reviewers.length > 1 || i.policy !== 'any') && !ctx.ent.features.has('multi_approver')) requireFeature(ctx, 'multi_approver');
  const v = (await loadVersion(ctx, d, i.versionNumber)) ?? fail('NOT_FOUND');
  if (!v.publishedAt || v.status !== 'ready') fail('CONFLICT', 'Hãy gửi bản này cho khách trước khi yêu cầu duyệt.');
  if (v.number !== d.publishedVersionNumber) fail('VERSION_SUPERSEDED', 'Chỉ yêu cầu duyệt bản mới nhất đã gửi khách.');
  if (d.status === 'approved') fail('CONFLICT', 'Sản phẩm đã được duyệt. Tải bản mới hoặc mở lại để duyệt tiếp.');
  const access = await (await col('clientAccess')).find({ workspaceId: ctx.ws._id, projectId: p._id, roles: 'approve' }).toArray();
  const contacts = await (await col('clientContacts')).find({ workspaceId: ctx.ws._id, _id: { $in: access.map((a) => a.contactId) }, status: 'active' }).toArray();
  const picked = i.reviewers.map((r) => contacts.find((c) => eq(c._id, r)) ?? fail('VALIDATION_ERROR', undefined, { reviewers: 'Người được chọn chưa có quyền duyệt hoặc chưa nhận lời mời.' }));
  if (i.policy === 'named' && !picked.some((c) => eq(c._id, i.namedId))) fail('VALIDATION_ERROR', undefined, { namedId: 'Chọn người quyết định trong danh sách.' });
  const due = V.deadline(i.dueAt, ctx.ws.timezone);
  if (due && due <= new Date()) fail('VALIDATION_ERROR', undefined, { dueAt: 'Hạn duyệt phải ở tương lai.' });
  const cyc: ReviewCycle = { _id: new ObjectId(), workspaceId: ctx.ws._id, deliverableId: d._id, projectId: p._id, versionId: v._id, versionNumber: v.number, status: 'requested', policy: { type: i.policy, version: 1, namedContactId: i.policy === 'named' ? oid(i.namedId!) : null }, reviewers: picked.map((c) => ({ contactId: c._id, userId: c.userId, name: c.name, email: c.email })), dueAt: due, message: i.message, terms: TERMS, requestedBy: ctx.user._id, requestedByName: ctx.user.name, roundCounted: false, decisionCount: 0, active: true, ...stamp() };
  try {
    await tx(async (s) => {
      const x = { session: s };
      // The partial unique index allows a single active cycle per deliverable.
      await (await col('reviewCycles')).insertOne(cyc, x);
      const u = await (await col('deliverables')).updateOne({ _id: d._id, publishedVersionNumber: v.number, activeCycleId: null, status: { $ne: 'approved' } }, { $set: { status: 'in_review', activeCycleId: cyc._id, updatedAt: new Date() }, $inc: { revision: 1 } }, x);
      if (!u.modifiedCount) fail('CONFLICT', 'Đang có vòng duyệt mở, hoặc vừa có bản mới.');
      await (await col('projects')).updateOne({ _id: p._id, status: 'active' }, { $set: { status: 'waiting_client' }, $inc: { revision: 1 } }, x);
      await activity(ctx, { projectId: p._id, type: 'review.requested', audience: 'client', text: 'Yêu cầu duyệt ' + d.title + ' v' + v.number, ref: { type: 'deliverable', id: String(d._id) } }, s);
      await notify(ctx.ws, picked.map((c) => c.userId), { type: 'review_requested', title: 'Cần bạn duyệt: ' + d.title + ' v' + v.number, body: i.message || p.name, href: '/p/' + ctx.ws.slug + '/projects/' + p._id + '/d/' + d._id + '?v=' + v.number, audience: 'client', projectId: p._id, key: 'rev:' + cyc._id }, { session: s });
      if (due) {
        await enqueue('review.remind', { cycleId: String(cyc._id) }, { workspaceId: ctx.ws._id, runAt: new Date(Math.max(Date.now(), +due - 86_400_000)), dedupeKey: 'rev.remind:' + cyc._id, session: s });
        await enqueue('review.overdue', { cycleId: String(cyc._id) }, { workspaceId: ctx.ws._id, runAt: due, dedupeKey: 'rev.overdue:' + cyc._id, session: s });
      }
      await auditCtx(ctx, 'review.requested', String(cyc._id), { version: v.number, policy: i.policy, reviewers: i.reviewers }, s);
    });
  } catch (e) { if (isDup(e)) fail('CONFLICT', 'Sản phẩm này đang có một vòng duyệt mở.'); throw e; }
  return String(cyc._id);
}
export async function cancelCycle(ctx: MemberCtx, i: { cycleId: string; reason: string }) {
  const c = (isOid(i.cycleId) ? await (await col('reviewCycles')).findOne({ _id: oid(i.cycleId), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  const { d, p } = await loadDeliverable(ctx, c.deliverableId, 'contribute');
  if (i.reason.trim().length < 3) fail('VALIDATION_ERROR', undefined, { reason: 'Nêu lý do thu hồi.' });
  await tx(async (s) => {
    // Conditional on "still undecided": a decision that lands first wins.
    const u = await (await col('reviewCycles')).updateOne({ _id: c._id, active: true, status: 'requested', decisionCount: c.decisionCount }, { $set: { status: 'canceled', active: false, canceledReason: i.reason.trim().slice(0, 300), updatedAt: new Date() } }, { session: s });
    if (!u.modifiedCount) fail('CONFLICT', 'Vòng duyệt vừa có quyết định hoặc đã đóng.');
    await (await col('deliverables')).updateOne({ _id: d._id, activeCycleId: c._id }, { $set: { activeCycleId: null, status: 'draft' }, $inc: { revision: 1 } }, { session: s });
    await activity(ctx, { projectId: p._id, type: 'review.canceled', audience: 'client', text: 'Thu hồi yêu cầu duyệt ' + d.title + ' v' + c.versionNumber }, s);
    await notify(ctx.ws, c.reviewers.map((r) => r.userId), { type: 'review_requested', title: 'Đã thu hồi yêu cầu duyệt: ' + d.title, body: i.reason, href: '/p/' + ctx.ws.slug + '/projects/' + p._id + '/d/' + d._id, audience: 'client', projectId: p._id, key: 'revc:' + c._id, email: false }, { session: s });
    await auditCtx(ctx, 'review.canceled', String(c._id), { reason: i.reason }, s);
  });
}
export const decideInput = z.object({ cycleId: V.id, versionNumber: V.int(1), decision: z.enum(['approve', 'request_changes']), note: V.optStr(2000), accept: V.bool, opKey: V.opKey });
export interface DecideResult { status: ReviewCycle['status']; mine: 'approve' | 'request_changes'; waiting: number }
/**
 * The one place an approval can happen. Reviewer identity, active status and role are re-read inside the transaction;
 * the version must still be the one under review; each reviewer decides once; the aggregate follows the cycle's own
 * frozen policy; a revision round is counted once, when the cycle closes with "request changes".
 */
export async function decide(ctx: ClientCtx, i: z.output<typeof decideInput>): Promise<DecideResult> {
  if (ctx.kind !== 'client') fail('FORBIDDEN', 'Chỉ người duyệt phía khách hàng mới quyết định được.');
  const C = await col('reviewCycles');
  const c0 = (isOid(i.cycleId) ? await C.findOne({ _id: oid(i.cycleId), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND');
  const { p } = await loadDeliverable(ctx, c0.deliverableId);
  if (i.decision === 'approve' && !i.accept) fail('VALIDATION_ERROR', undefined, { accept: 'Hãy xác nhận bạn đã xem đúng phiên bản.' });
  if (i.decision === 'request_changes' && i.note.length < 3) fail('VALIDATION_ERROR', undefined, { note: 'Cho studio biết cần sửa gì.' });
  const { opKey, ...bodyForHash } = i;
  const r = await tx(async (s) => once('decide:' + String(ctx.user._id) + ':' + i.cycleId, opKey, bodyForHash, s, async (): Promise<DecideResult> => {
    const x = { session: s };
    const c = (await C.findOne({ _id: c0._id }, x))!;
    const me = c.reviewers.find((r) => eq(r.userId, ctx.user._id)) ?? fail('FORBIDDEN', 'Bạn không nằm trong danh sách người duyệt của vòng này.');
    const mine = await (await col('reviewDecisions')).findOne({ cycleId: c._id, contactId: me.contactId }, x);
    if (mine) { if (mine.decision === i.decision) return { status: c.status, mine: mine.decision, waiting: 0 }; fail('CONFLICT', 'Bạn đã gửi quyết định cho vòng này. Quyết định không sửa được; hãy nhắn studio mở vòng mới.'); }
    const d = (await (await col('deliverables')).findOne({ _id: c.deliverableId }, x))!;
    if (c.versionNumber !== i.versionNumber || d.publishedVersionNumber !== c.versionNumber) fail('VERSION_SUPERSEDED');
    if (!c.active || c.status !== 'requested') fail(c.status === 'canceled' ? 'CONFLICT' : 'CONFLICT', c.status === 'canceled' ? 'Studio đã thu hồi yêu cầu duyệt này.' : 'Vòng duyệt này đã đóng.');
    // Re-check that the reviewer has not been revoked since the page was opened.
    const contact = await (await col('clientContacts')).findOne({ _id: me.contactId, workspaceId: ctx.ws._id, userId: ctx.user._id, status: 'active' }, x);
    const acc = contact && (await (await col('clientAccess')).findOne({ workspaceId: ctx.ws._id, projectId: c.projectId, contactId: me.contactId, roles: 'approve' }, x));
    if (!acc) fail('FORBIDDEN', 'Quyền duyệt của bạn đã được thu hồi.');
    const v = (await (await col('assetVersions')).findOne({ _id: c.versionId }, x))!, a = await (await col('mediaAssets')).findOne({ _id: v.assetId }, x);
    const at = new Date();
    const snapshot = { workspaceId: String(ctx.ws._id), workspace: ctx.ws.branding.portalName, projectId: String(p._id), project: p.name, deliverableId: String(d._id), deliverable: d.title, versionId: String(v._id), versionNumber: v.number, reviewCycleId: String(c._id), policy: c.policy.type, policyVersion: c.policy.version, reviewerId: String(me.contactId), reviewerName: ctx.user.name, reviewerEmail: ctx.user.email, asset: { assetId: String(v.assetId), providerAssetId: v.snapshot.providerAssetId, publicId: a?.publicId, checksum: v.snapshot.checksum ?? null, bytes: v.snapshot.bytes, width: v.snapshot.width ?? null, height: v.snapshot.height ?? null, durationMs: v.snapshot.durationMs ?? null, format: v.snapshot.format }, terms: c.terms, decision: i.decision, note: i.note, at: at.toISOString() };
    await (await col('reviewDecisions')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, cycleId: c._id, deliverableId: d._id, projectId: c.projectId, versionId: v._id, contactId: me.contactId, userId: ctx.user._id, decision: i.decision, note: i.note, opKey, snapshot, ...stamp() }, x);
    const all = await (await col('reviewDecisions')).find({ cycleId: c._id }, x).toArray();
    const status = aggregate(c, all.map((z2) => ({ contactId: z2.contactId, decision: z2.decision })));
    const closing = status !== 'requested';
    // Bumping decisionCount makes two simultaneous reviewers conflict and re-run, so the aggregate never loses a vote.
    const u = await C.updateOne({ _id: c._id, active: true, decisionCount: c.decisionCount }, { $set: { status, active: !closing, decidedAt: closing ? at : null, roundCounted: status === 'changes_requested', updatedAt: at }, $inc: { decisionCount: 1 } }, x);
    if (!u.modifiedCount) fail('CONFLICT');
    if (closing) {
      await (await col('deliverables')).updateOne({ _id: d._id }, { $set: { status: status === 'approved' ? 'approved' : 'changes_requested', activeCycleId: null, ...(status === 'approved' ? { approvedVersionId: v._id } : {}), updatedAt: at }, $inc: { revision: 1, ...(status === 'changes_requested' ? { revisionsUsed: 1 } : {}) } }, x);
      const others = await (await col('reviewCycles')).countDocuments({ workspaceId: ctx.ws._id, projectId: p._id, active: true, _id: { $ne: c._id } }, x);
      if (!others) await (await col('projects')).updateOne({ _id: p._id, status: 'waiting_client' }, { $set: { status: 'active' }, $inc: { revision: 1 } }, x);
      await notify(ctx.ws, [...(await projectStaff(ctx.ws._id, p._id, s)), c.requestedBy], { type: 'decision', title: (status === 'approved' ? 'Đã duyệt: ' : 'Cần sửa: ') + d.title + ' v' + v.number, body: i.note || p.name, href: '/w/' + ctx.ws.slug + '/projects/' + p._id + '/d/' + d._id + '?v=' + v.number, audience: 'internal', projectId: p._id, key: 'dec:' + c._id }, { session: s });
      if (status === 'approved') { await markOnboarding(ctx.ws._id, 'approval', s); await activity(ctx, { projectId: p._id, type: 'review.approved', audience: 'client', text: 'Duyệt ' + d.title + ' v' + v.number, ref: { type: 'deliverable', id: String(d._id) } }, s); }
      else await activity(ctx, { projectId: p._id, type: 'review.changes_requested', audience: 'client', text: 'Yêu cầu sửa ' + d.title + ' v' + v.number, ref: { type: 'deliverable', id: String(d._id) } }, s);
    } else await activity(ctx, { projectId: p._id, type: 'review.partial', audience: 'client', text: ctx.user.name + (i.decision === 'approve' ? ' đã duyệt ' : ' yêu cầu sửa ') + d.title + ' v' + v.number }, s);
    await auditCtx(ctx, 'review.' + i.decision, String(c._id), { version: v.number, result: status }, s);
    return { status, mine: i.decision, waiting: closing ? 0 : c.reviewers.length - all.length };
  }));
  if (r.status === 'approved') await track('approval_received', { workspaceId: ctx.ws._id, once: true });
  return r;
}
/** any: first decision closes. named: only the named person closes. all: one change request closes, approval needs everyone. */
export function aggregate(c: Pick<ReviewCycle, 'policy' | 'reviewers'>, ds: { contactId: ObjectId; decision: string }[]): ReviewCycle['status'] {
  if (c.policy.type === 'named') { const n = ds.find((x) => eq(x.contactId, c.policy.namedContactId)); return !n ? 'requested' : n.decision === 'approve' ? 'approved' : 'changes_requested'; }
  if (ds.some((x) => x.decision === 'request_changes')) return 'changes_requested';
  const ok = c.reviewers.filter((r) => ds.some((x) => eq(x.contactId, r.contactId) && x.decision === 'approve')).length;
  return c.policy.type === 'all' ? (ok === c.reviewers.length ? 'approved' : 'requested') : ok ? 'approved' : 'requested';
}
/** Reopen never touches the old approval: the deliverable just becomes reviewable again, through a new cycle. */
export async function reopen(ctx: MemberCtx, i: { deliverableId: string; reason: string }) {
  const { d, p } = await loadDeliverable(ctx, i.deliverableId, 'manage');
  if (i.reason.trim().length < 5) fail('VALIDATION_ERROR', undefined, { reason: 'Nêu lý do mở lại.' });
  const u = await (await col('deliverables')).updateOne({ _id: d._id, status: 'approved' }, { $set: { status: 'draft', approvedVersionId: null, handoverAt: null, updatedAt: new Date() }, $inc: { revision: 1 } });
  if (!u.modifiedCount) fail('CONFLICT');
  await activity(ctx, { projectId: p._id, type: 'review.reopened', audience: 'client', text: 'Mở lại ' + d.title + ': ' + i.reason });
  await auditCtx(ctx, 'review.reopened', String(d._id), { reason: i.reason });
}
// ── Reminder jobs: conditional flags make a re-run harmless; silence never approves ──
export async function remindCycle(id: string) {
  const C = await col('reviewCycles');
  const c = await C.findOneAndUpdate({ _id: oid(id), active: true, remindedAt: { $exists: false } }, { $set: { remindedAt: new Date() } });
  if (c) await cycleNotice(c, 'Sắp đến hạn duyệt');
}
export async function overdueCycle(id: string) {
  const C = await col('reviewCycles');
  const c = await C.findOneAndUpdate({ _id: oid(id), active: true, dueAt: { $lte: new Date() }, overdueNotifiedAt: { $exists: false } }, { $set: { overdueNotifiedAt: new Date() } });
  if (c) await cycleNotice(c, 'Quá hạn duyệt', true);
}
async function cycleNotice(c: ReviewCycle, label: string, staff = false) {
  const ws = (await (await col('workspaces')).findOne({ _id: c.workspaceId }))!, d = (await (await col('deliverables')).findOne({ _id: c.deliverableId }))!;
  const done = (await (await col('reviewDecisions')).find({ cycleId: c._id }).toArray()).map((x) => String(x.contactId));
  const path = '/projects/' + c.projectId + '/d/' + c.deliverableId + '?v=' + c.versionNumber;
  await notify(ws, c.reviewers.filter((r) => !done.includes(String(r.contactId))).map((r) => r.userId), { type: 'reminder', title: label + ': ' + d.title + ' v' + c.versionNumber, href: '/p/' + ws.slug + path, audience: 'client', projectId: c.projectId, key: label + c._id });
  if (staff) await notify(ws, await projectStaff(c.workspaceId, c.projectId), { type: 'reminder', title: label + ': ' + d.title + ' v' + c.versionNumber, href: '/w/' + ws.slug + path, audience: 'internal', projectId: c.projectId, key: label + 's' + c._id, email: false });
}

// ── Read models ─────────────────────────────────────────────────────────────
export interface FeedThread { intent: Intent | null; issue: { number: number; status: string } | null; id: string; number: number; visibility: 'internal' | 'client'; anchor: Anchor; status: 'open' | 'resolved'; important: boolean; author: string; authorKind: string; mine: boolean; at: string; taskId: string | null; resolvedBy: string | null; comments: { translations: { id: string; lang: string; text: string; by: string; confirmed: boolean }[]; id: string; body: string; author: string; kind: string; at: string; mine: boolean; edited: boolean; deleted: boolean; reactions: { emoji: string; n: number; me: boolean }[]; versions: number; voice: { id: string; ms: number } | null }[] }
/** DTO allow-list. Internal threads are filtered in the query, so clients get neither their payload nor their count. */
export async function versionThreads(ctx: Ctx, d: Deliverable, versionId: ObjectId): Promise<FeedThread[]> {
  const ts = await (await col('threads')).find({ workspaceId: ctx.ws._id, deliverableId: d._id, versionId, deletedAt: null, ...visFilter(ctx) }).sort({ number: 1 }).limit(400).toArray();
  return hydrate(ctx, ts);
}
export async function hydrate(ctx: Ctx, ts: Thread[]): Promise<FeedThread[]> {
  const cs = await (await col('comments')).find({ workspaceId: ctx.ws._id, threadId: { $in: ts.map((t) => t._id) }, ...visFilter(ctx) }).sort({ createdAt: 1 }).limit(3000).toArray();
  const me = ctx.kind === 'guest' ? 'g' + ctx.guest._id.slice(0, 16) : String(ctx.user._id);
  const iss = ts.some((t) => t.issueId) ? await (await col('feedbackIssues')).find({ workspaceId: ctx.ws._id, _id: { $in: ts.map((t) => t.issueId!).filter(Boolean) }, ...(ctx.kind === 'member' ? {} : { status: { $nin: ['open', 'dropped'] } }) }, { projection: { number: 1, status: 1 } }).toArray() : [], trs = await (await col('commentTranslations')).find({ workspaceId: ctx.ws._id, commentId: { $in: cs.map((c) => c._id) } }).toArray();
  return ts.map((t) => ({
    intent: t.intent ?? null, issue: (() => { const x = iss.find((y) => eq(y._id, t.issueId)); return x ? { number: x.number, status: x.status as string } : null; })(),
    id: String(t._id), number: t.number, visibility: t.visibility, anchor: t.anchor, status: t.status, important: t.important, author: t.author.name, authorKind: t.author.kind, mine: isAuthor(ctx, t.author), at: t.createdAt.toISOString(), taskId: ctx.kind === 'member' && t.taskId ? String(t.taskId) : null, resolvedBy: t.resolvedBy ?? null,
    comments: cs.filter((c) => eq(c.threadId, t._id)).map((c) => ({ translations: c.deletedAt ? [] : trs.filter((x) => eq(x.commentId, c._id)).map((x) => ({ id: String(x._id), lang: x.lang as string, text: x.text, by: x.by.name, confirmed: x.confirmed })), id: String(c._id), body: c.deletedAt ? '' : c.body, author: c.author.name, kind: c.author.kind, at: c.createdAt.toISOString(), mine: isAuthor(ctx, c.author), edited: !!c.editedAt, deleted: !!c.deletedAt, versions: c.history.length, voice: c.voice && !c.deletedAt ? { id: String(c.voice.assetId), ms: c.voice.ms } : null, reactions: EMOJI.map((e) => ({ emoji: e, n: c.reactions.filter((r) => r.emoji === e).length, me: c.reactions.some((r) => r.emoji === e && r.by === me) })).filter((r) => r.n) })),
  }));
}
export interface CycleView { id: string; versionNumber: number; status: string; policy: string; dueAt: string | null; overdue: boolean; message: string; terms: string; requestedBy: string; at: string; decidedAt: string | null; canceledReason: string | null; canDecide: boolean; myDecision: string | null; reviewers: { name: string; named: boolean; decision: string | null; at: string | null; note: string }[] }
export async function cycles(ctx: Ctx, d: Deliverable): Promise<CycleView[]> {
  if (ctx.kind === 'guest') return [];
  const cs = await (await col('reviewCycles')).find({ workspaceId: ctx.ws._id, deliverableId: d._id }).sort({ createdAt: -1 }).limit(30).toArray();
  const ds = await (await col('reviewDecisions')).find({ cycleId: { $in: cs.map((c) => c._id) } }).toArray();
  return cs.map((c) => {
    const me = c.reviewers.find((r) => eq(r.userId, ctx.user._id)), mine = me && ds.find((x) => eq(x.cycleId, c._id) && eq(x.contactId, me.contactId));
    return { id: String(c._id), versionNumber: c.versionNumber, status: c.status, policy: c.policy.type, dueAt: c.dueAt?.toISOString() ?? null, overdue: c.active && !!c.dueAt && c.dueAt < new Date(), message: c.message, terms: c.terms.text, requestedBy: c.requestedByName, at: c.createdAt.toISOString(), decidedAt: c.decidedAt?.toISOString() ?? null, canceledReason: c.canceledReason ?? null, canDecide: ctx.kind === 'client' && c.active && !!me && !mine && clientRole(ctx, c.projectId, 'approve') && d.publishedVersionNumber === c.versionNumber, myDecision: mine?.decision ?? null, reviewers: c.reviewers.map((r) => { const x = ds.find((y) => eq(y.cycleId, c._id) && eq(y.contactId, r.contactId)); return { name: r.name, named: eq(c.policy.namedContactId, r.contactId), decision: x?.decision ?? null, at: x?.createdAt.toISOString() ?? null, note: x?.note ?? '' }; }) };
  });
}
export async function roomData(ctx: Ctx, deliverableId: string, number?: number | null) {
  const { d, p } = await loadDeliverable(ctx, deliverableId);
  const vs = await (await col('assetVersions')).find({ deliverableId: d._id, workspaceId: ctx.ws._id, ...(ctx.kind === 'member' ? {} : { publishedAt: { $ne: null } }) }).sort({ number: -1 }).limit(100).toArray();
  const cur = (number ? vs.find((v) => v.number === number) : null) ?? (ctx.kind === 'member' ? vs.find((v) => v.status === 'ready') : vs.find((v) => v.number === d.publishedVersionNumber)) ?? null;
  const asset = cur && cur.status === 'ready' ? await (await col('mediaAssets')).findOne({ _id: cur.assetId, workspaceId: ctx.ws._id }) : null;
  const [threads, cyc, gate, hand] = await Promise.all([cur ? versionThreads(ctx, d, cur._id) : [], cycles(ctx, d), paymentGate(d), handoverGate(d)]);
  const counts = await (await col('threads')).aggregate<{ _id: ObjectId; open: number; n: number }>([{ $match: { workspaceId: ctx.ws._id, deliverableId: d._id, deletedAt: null, ...visFilter(ctx) } }, { $group: { _id: '$versionId', n: { $sum: 1 }, open: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } } } }]).toArray();
  return {
    deliverable: { id: String(d._id), title: d.title, kind: d.kind, status: d.status, revisionsUsed: d.revisionsUsed, revisionCap: d.revisionCap, publishedNumber: d.publishedVersionNumber, currentNumber: ctx.kind === 'member' ? d.currentVersionNumber : d.publishedVersionNumber, dueAt: d.dueAt?.toISOString() ?? null, approvedNumber: vs.find((v) => eq(v._id, d.approvedVersionId))?.number ?? null, gate: d.gate, handoverAt: d.handoverAt?.toISOString() ?? null },
    project: { id: String(p._id), name: p.name }, right: p.right,
    version: cur ? { id: String(cur._id), number: cur.number, status: cur.status, published: !!cur.publishedAt, changelog: cur.changelog, at: cur.createdAt.toISOString(), by: cur.createdByName, restoredFrom: cur.restoredFrom ?? null, width: cur.snapshot.width ?? null, height: cur.snapshot.height ?? null, durationMs: cur.snapshot.durationMs ?? null, format: cur.snapshot.format, bytes: cur.snapshot.bytes, assetId: asset ? String(asset._id) : null, subtitles: cur.subtitles ?? null, resolved: cur.resolvedThreadIds.map(String) } : null,
    versions: vs.map((v) => ({ number: v.number, published: !!v.publishedAt, status: v.status, at: v.createdAt.toISOString(), changelog: v.changelog, by: v.createdByName, assetId: String(v.assetId), width: v.snapshot.width ?? null, height: v.snapshot.height ?? null, open: counts.find((c) => eq(c._id, v._id))?.open ?? 0, total: counts.find((c) => eq(c._id, v._id))?.n ?? 0, approved: eq(v._id, d.approvedVersionId) })),
    threads, cycles: cyc, gate: { locked: gate.locked, dueMinor: ctx.kind === 'guest' ? 0 : gate.dueMinor, currency: gate.currency }, canDownload: ctx.kind === 'member' || (ctx.kind === 'client' && !hand.locked),
    canComment: canComment(ctx, p._id), kind: ctx.kind, present: [] as Present[], studio: ctx.ws.branding.portalName, transcribe: ctx.kind === 'member' && capabilities().transcribe && ctx.ent.features.has('ai') ? new URL(env().TRANSCRIBE_URL!).host : '',
  };
}
export type RoomData = Awaited<ReturnType<typeof roomData>>;
/** Evidence export: snapshots as stored, plus the client-visible timeline. Internal feedback never appears in it. */
export async function evidence(ctx: Ctx, deliverableId: string) {
  if (ctx.kind === 'guest') fail('FORBIDDEN');
  requireFeature(ctx, 'approval_evidence');
  const { d, p } = await loadDeliverable(ctx, deliverableId);
  const w = { workspaceId: ctx.ws._id, deliverableId: d._id };
  const cs = await (await col('reviewCycles')).find(w).sort({ createdAt: 1 }).toArray(), ds = await (await col('reviewDecisions')).find(w).sort({ createdAt: 1 }).toArray();
  const vs = await (await col('assetVersions')).find({ ...w, publishedAt: { $ne: null } }).sort({ number: 1 }).toArray();
  const ev = await (await col('activityEvents')).find({ workspaceId: ctx.ws._id, projectId: p._id, audience: 'client', finance: false, 'ref.id': String(d._id) }).sort({ createdAt: 1 }).limit(500).toArray();
  const org = p.orgId ? await (await col('clientOrgs')).findOne({ _id: p.orgId }, { projection: { name: 1 } }) : null;
  return { d, p, org: org?.name ?? '', cycles: cs, decisions: ds, versions: vs, timeline: ev };
}
export { AppError };
