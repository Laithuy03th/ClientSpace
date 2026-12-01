import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx, type Tx } from '@/lib/db';
import { fail } from '@/lib/errors';
import { once, rateLimit } from '@/lib/guard';
import * as V from '@/lib/validate';
import { authorOf, clientRole, loadProject, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { FeedbackCommit, FeedbackIssue, Intent, ReviewSession } from '@/lib/schema.v2';
import type { Thread } from '@/lib/schema';
import { loadDeliverable, loadVersion } from '@/modules/proofing/versions';
import { nextNumber } from '@/modules/workspaces/service';
import { activity, auditCtx, notify, projectClients, projectStaff, stamp } from '@/modules/ops/events';
import { clientAuthority, grantsFor, requireAuthority, TOPIC } from './authority';
import { emit } from './journal';
import { link } from './graph';
import { record } from './records';

export const INTENT_LABEL: Record<Intent, string> = { comment: 'Nhận xét', question: 'Câu hỏi', preference: 'Sở thích', change: 'Đề nghị sửa', approval_note: 'Lưu ý khi duyệt' };
export const ISSUE_LABEL: Record<FeedbackIssue['status'], string> = { open: 'Đang gom', packet: 'Chờ khách chốt', decided: 'Đã chốt', committed: 'Đã giao làm', dropped: 'Bỏ' };
const loadThread = async (ctx: Ctx, id: string, s?: Tx): Promise<Thread> => { const t = (isOid(id) ? await (await col('threads')).findOne({ _id: oid(id), workspaceId: ctx.ws._id, deletedAt: null }, { session: s }) : null) ?? fail('NOT_FOUND'); await loadProject(ctx, t.projectId); if (ctx.kind !== 'member' && t.visibility === 'internal') fail('NOT_FOUND'); return t; };
/** CNS-01. What a comment is meant as, chosen by its author or the studio. It never turns into an instruction or an approval by itself. */
export async function setIntent(ctx: Ctx, i: { threadId: string; intent: Intent }) {
  const t = await loadThread(ctx, i.threadId), mine = ctx.kind === 'guest' ? t.author.guestId === ctx.guest._id.slice(0, 16) : eq(t.author.userId, ctx.user._id);
  if (ctx.kind !== 'member' && !mine) fail('FORBIDDEN'); if (ctx.kind === 'member') await loadProject(ctx, t.projectId, 'contribute');
  await (await col('threads')).updateOne({ _id: t._id }, { $set: { intent: i.intent, updatedAt: new Date() } });
}
export const loadIssue = async (ctx: Ctx, id: string, s?: Tx): Promise<FeedbackIssue> => { const x = (isOid(id) ? await (await col('feedbackIssues')).findOne({ _id: oid(id), workspaceId: ctx.ws._id }, { session: s }) : null) ?? fail('NOT_FOUND'); await loadProject(ctx, x.projectId, 'view', s); if (ctx.kind !== 'member' && ['open', 'dropped'].includes(x.status)) fail('NOT_FOUND'); return x; };
async function members(ctx: MemberCtx, did: ObjectId, ids: string[], s?: Tx) {
  const ts = await (await col('threads')).find({ workspaceId: ctx.ws._id, deliverableId: did, _id: { $in: ids.map((x) => oid(x)) }, deletedAt: null }, { session: s }).toArray();
  if (ts.length !== new Set(ids).size) fail('NOT_FOUND');
  const cs = await (await col('comments')).find({ threadId: { $in: ts.map((t) => t._id) }, deletedAt: null }, { session: s }).sort({ createdAt: 1 }).toArray();
  return ts.sort((a, b) => a.number - b.number).map((t) => ({ t, m: { threadId: t._id, versionNumber: t.versionNumber ?? 0, anchor: t.anchor, author: t.author.name, excerpt: (cs.find((c) => eq(c.threadId, t._id))?.body ?? '').slice(0, 300) } }));
}
/** Same version and same place. Anything else may still be a conflict, but only a person may say so. */
export function comparable(a: { versionNumber: number; anchor: { type: string; x?: number; y?: number; w?: number; h?: number; tMs?: number; endMs?: number; page?: number } }, b: typeof a): boolean {
  if (a.versionNumber !== b.versionNumber) return false;
  const A = a.anchor, B = b.anchor; if ((A.page ?? 1) !== (B.page ?? 1)) return false;
  if (A.type === 'general' || B.type === 'general') return false;
  const t = (q: typeof A) => (q.tMs == null ? null : [q.tMs, q.endMs ?? q.tMs + 1500] as const), ta = t(A), tb = t(B);
  if (!!ta !== !!tb) return false; if (ta && tb && (ta[0] > tb[1] || tb[0] > ta[1])) return false;
  const box = (q: typeof A) => (q.x == null ? null : [q.x - (q.w ? 0 : 0.08), q.y! - (q.h ? 0 : 0.08), q.x + (q.w ?? 0.08), q.y! + (q.h ?? 0.08)]), x = box(A), y = box(B);
  return !x || !y ? !!ta : x[0] <= y[2] && y[0] <= x[2] && x[1] <= y[3] && y[1] <= x[3];
}
export const issueInput = z.object({ deliverableId: V.id, threadIds: V.ids, title: V.str(160, 3), topic: TOPIC });
export async function createIssue(ctx: MemberCtx, i: z.output<typeof issueInput>): Promise<string> {
  const { d, p } = await loadDeliverable(ctx, i.deliverableId, 'contribute');
  if (!i.threadIds.length) fail('VALIDATION_ERROR', undefined, { threadIds: 'Chọn ít nhất một góp ý.' });
  return tx(async (s) => {
    const ms = await members(ctx, d._id, i.threadIds, s);
    if (ms.some((m) => m.t.visibility === 'internal')) fail('VALIDATION_ERROR', undefined, { threadIds: 'Chỉ gom góp ý khách thấy được. Góp ý nội bộ giữ riêng.' });
    if (ms.some((m) => m.t.issueId)) fail('CONFLICT', 'Có góp ý đã thuộc một vấn đề khác.');
    const v = ms[ms.length - 1].t, doc: FeedbackIssue = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, deliverableId: d._id, versionId: v.versionId!, versionNumber: Math.max(...ms.map((m) => m.m.versionNumber)), number: await nextNumber(ctx.ws._id, 'issue:' + p._id, s), title: i.title, topic: i.topic, members: ms.map((m) => m.m), conflict: 'none', conflictNote: '', status: 'open', question: '', options: [], recommendation: '', dueAt: null, ballots: [], decisionId: null, createdBy: ctx.user._id, rev: 0, ...stamp() };
    await (await col('feedbackIssues')).insertOne(doc, { session: s });
    // Every source comment keeps its author, text and place; the issue only points at it.
    await (await col('threads')).updateMany({ _id: { $in: ms.map((m) => m.t._id) } }, { $set: { issueId: doc._id } }, { session: s });
    for (const m of ms) await link(ctx, { projectId: p._id, from: { type: 'issue', id: doc._id }, rel: 'feedback_on', to: { type: 'thread', id: m.t._id, version: m.m.versionNumber } }, s);
    await auditCtx(ctx, 'issue.created', String(doc._id), { number: doc.number, threads: ms.length }, s);
    return String(doc._id);
  });
}
export async function regroup(ctx: MemberCtx, i: { id: string; add?: string[]; remove?: string[] }) {
  const x = await loadIssue(ctx, i.id); await loadProject(ctx, x.projectId, 'contribute');
  await tx(async (s) => {
    const add = await members(ctx, x.deliverableId, i.add ?? [], s);
    if (add.some((m) => m.t.visibility === 'internal' || (m.t.issueId && !eq(m.t.issueId, x._id)))) fail('CONFLICT');
    const keep = x.members.filter((m) => !(i.remove ?? []).includes(String(m.threadId))), next = [...keep, ...add.map((a) => a.m).filter((a) => !keep.some((k) => eq(k.threadId, a.threadId)))];
    if (!next.length) fail('VALIDATION_ERROR', 'Vấn đề cần ít nhất một góp ý.');
    const r = await (await col('feedbackIssues')).updateOne({ _id: x._id, status: 'open', rev: x.rev }, { $set: { members: next, versionNumber: Math.max(...next.map((m) => m.versionNumber)), updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await (await col('threads')).updateMany({ _id: { $in: (i.remove ?? []).map((y) => oid(y)) }, issueId: x._id }, { $set: { issueId: null } }, { session: s }); await (await col('threads')).updateMany({ _id: { $in: add.map((a) => a.t._id) } }, { $set: { issueId: x._id } }, { session: s });
  });
}
export const conflictInput = z.object({ id: V.id, value: z.enum(['suspected', 'confirmed', 'dismissed']), note: V.str(400, 3) });
export async function flagConflict(ctx: MemberCtx, i: z.output<typeof conflictInput>) {
  const x = await loadIssue(ctx, i.id); await loadProject(ctx, x.projectId, 'contribute');
  if (i.value === 'confirmed') {
    if (x.members.length < 2) fail('VALIDATION_ERROR', 'Cần ít nhất hai góp ý để nói là mâu thuẫn.');
    const pair = x.members.some((a, n) => x.members.slice(n + 1).some((b) => comparable(a, b)));
    if (!pair) fail('CONFLICT', 'Các góp ý ở phiên bản hoặc vị trí khác nhau, nên chưa thể xác nhận là mâu thuẫn. Giữ ở mức nghi ngờ.');
  }
  await (await col('feedbackIssues')).updateOne({ _id: x._id }, { $set: { conflict: i.value, conflictNote: i.note, updatedAt: new Date() }, $inc: { rev: 1 } }); await auditCtx(ctx, 'issue.conflict', i.id, { value: i.value });
}
export const packetInput = z.object({ id: V.id, question: V.str(300, 5), options: z.array(z.object({ label: V.str(160), consequence: V.optStr(300) })).min(2, 'Cần ít nhất hai lựa chọn.').max(5), recommendation: V.optStr(600), dueAt: V.optDate });
/** CNS-05. Choices with stated consequences go to the topic's owner. Ballots advise; only the owner's decision binds. */
export async function sendPacket(ctx: MemberCtx, i: z.output<typeof packetInput>) {
  const x = await loadIssue(ctx, i.id), p = await loadProject(ctx, x.projectId, 'manage');
  await tx(async (s) => {
    const r = await (await col('feedbackIssues')).updateOne({ _id: x._id, status: { $in: ['open', 'packet'] }, rev: x.rev }, { $set: { status: 'packet', question: i.question, options: i.options.map((o, n) => ({ key: String.fromCharCode(65 + n), ...o })), recommendation: i.recommendation, dueAt: V.deadline(i.dueAt, ctx.ws.timezone), packetAt: new Date(), ballots: [], updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await emit(ctx, { type: 'issue.packet', projectId: p._id, aggregate: { type: 'issue', id: x._id, revision: x.rev + 1 }, payload: { number: x.number } }, s);
    await notify(ctx.ws, await deciders(ctx, x, s), { type: 'review_requested', title: 'Cần bạn chốt: ' + x.title, body: i.question, href: '/p/' + ctx.ws.slug + '/projects/' + p._id + '/issues/' + x._id, audience: 'client', projectId: p._id, key: 'issue:' + x._id + ':' + (x.rev + 1) }, { session: s });
    await activity(ctx, { projectId: p._id, type: 'issue.packet', audience: 'client', text: 'Gửi vấn đề cần chốt: ' + x.title, ref: { type: 'deliverable', id: String(x.deliverableId) } }, s);
    await auditCtx(ctx, 'issue.packet', i.id, { options: i.options.length }, s);
  });
}
async function deciders(ctx: Ctx, x: FeedbackIssue, s?: Tx): Promise<ObjectId[]> {
  const gs = await grantsFor(ctx.ws._id, x.projectId, x.topic, s);
  if (!gs.length) return projectClients(ctx.ws._id, x.projectId, 'approve', s);
  return (await (await col('clientContacts')).find({ workspaceId: ctx.ws._id, _id: { $in: gs.map((g) => g.contactId) }, status: 'active' }, { session: s }).toArray()).map((c) => c.userId).filter((u): u is ObjectId => !!u);
}
export const ballotInput = z.object({ id: V.id, key: z.string().max(2), note: V.optStr(400) });
/** Advice from anyone on the client side who may comment. It counts towards nothing. */
export async function ballot(ctx: ClientCtx, i: z.output<typeof ballotInput>) {
  const x = await loadIssue(ctx, i.id), a = ctx.access.get(String(x.projectId));
  if (!a || !clientRole(ctx, x.projectId, 'comment')) fail('FORBIDDEN'); if (x.status !== 'packet') fail('CONFLICT', 'Vấn đề này đã chốt.'); if (!x.options.some((o) => o.key === i.key)) fail('VALIDATION_ERROR');
  const I = await col('feedbackIssues'); await I.updateOne({ _id: x._id, status: 'packet' }, { $pull: { ballots: { contactId: a!.contactId } } });
  await I.updateOne({ _id: x._id, status: 'packet' }, { $push: { ballots: { contactId: a!.contactId, by: authorOf(ctx), key: i.key, note: i.note, at: new Date() } } });
}
export const resolveIssueInput = z.object({ id: V.id, rev: V.int(0), key: z.string().max(2), rationale: V.str(1500, 5), confirm: V.bool, opKey: V.opKey });
export async function decideIssue(ctx: ClientCtx, i: z.output<typeof resolveIssueInput>): Promise<{ decision: number }> {
  if (!i.confirm) fail('VALIDATION_ERROR', undefined, { confirm: 'Hãy xác nhận đây là quyết định của bạn.' });
  const x0 = await loadIssue(ctx, i.id);
  return tx((s) => once('issue:' + i.id + ':' + String(ctx.user._id), i.opKey, { rev: i.rev, key: i.key, rationale: i.rationale }, s, async () => {
    const I = await col('feedbackIssues'), x = (await I.findOne({ _id: x0._id }, { session: s }))!;
    if (x.status !== 'packet') fail('CONFLICT', 'Vấn đề này đã chốt.'); if (x.rev !== i.rev) fail('CONFLICT', 'Vấn đề vừa được cập nhật. Xem lại trước khi chốt.');
    const opt = x.options.find((o) => o.key === i.key) ?? fail('VALIDATION_ERROR', undefined, { key: 'Chọn một phương án.' }), a = await requireAuthority(ctx, x.projectId, x.topic, {}, s);
    const d = await record(ctx, { projectId: x.projectId, topic: x.topic, question: x.question, options: x.options.map((o) => ({ key: o.key, label: o.label })), selected: opt.key, rationale: i.rationale, authority: { kind: 'client', contactId: a.contactId, capability: a.capability }, sources: x.members.map((m) => ({ type: 'thread', id: m.threadId, label: m.author + ' · v' + m.versionNumber })), scope: 'deliverable:' + x.deliverableId, visibility: 'client', supersedes: null, opKey: 'issue:' + x._id + ':' + x.rev }, s);
    const r = await I.updateOne({ _id: x._id, status: 'packet', rev: x.rev }, { $set: { status: 'decided', decisionId: d._id, updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT');
    await link(ctx, { projectId: x.projectId, from: { type: 'decision', id: d._id }, rel: 'decides', to: { type: 'issue', id: x._id } }, s);
    await emit(ctx, { type: 'issue.decided', projectId: x.projectId, aggregate: { type: 'issue', id: x._id, revision: x.rev + 1 }, payload: { number: x.number, key: opt.key } }, s);
    // Those who commented learn the outcome and the stated reason; internal notes are not part of it.
    const us = (await (await col('threads')).find({ _id: { $in: x.members.map((m) => m.threadId) } }, { session: s }).toArray()).map((t) => t.author.userId).filter((u): u is ObjectId => !!u && !eq(u, ctx.user._id)), clients = new Set((await projectClients(ctx.ws._id, x.projectId, undefined, s)).map(String));
    const n = { type: 'decision' as const, title: 'Đã chốt: ' + x.title, body: opt.label, projectId: x.projectId, key: 'issue-dec:' + x._id };
    await notify(ctx.ws, us.filter((u) => clients.has(String(u))), { ...n, href: '/p/' + ctx.ws.slug + '/projects/' + x.projectId + '/issues/' + x._id, audience: 'client' }, { session: s });
    await notify(ctx.ws, await projectStaff(ctx.ws._id, x.projectId, s), { ...n, href: '/w/' + ctx.ws.slug + '/projects/' + x.projectId + '/decisions#vd-' + x.number, audience: 'internal' }, { session: s });
    await activity(ctx, { projectId: x.projectId, type: 'issue.decided', audience: 'client', text: 'Chốt: ' + x.title, ref: { type: 'deliverable', id: String(x.deliverableId) } }, s);
    await auditCtx(ctx, 'issue.decided', i.id, { key: opt.key, capability: a.capability }, s);
    return { decision: d.number };
  }));
}
export const commitInput = z.object({ deliverableId: V.id, number: V.int(1), summary: V.str(2000, 5), issueIds: V.ids, threadIds: V.ids, opKey: V.opKey });
/** CNS-07. The review lead says what is ready for production. Anything later is an amendment, never a silent addition. */
export async function commitFeedback(ctx: MemberCtx, i: z.output<typeof commitInput>): Promise<{ number: number; amends: boolean }> {
  const { d, p } = await loadDeliverable(ctx, i.deliverableId, 'contribute'), v = (await loadVersion(ctx, d, i.number)) ?? fail('NOT_FOUND'), F = await col('feedbackCommits');
  if (p.right !== 'manage') fail('FORBIDDEN', 'Người phụ trách dự án chốt danh sách giao làm.');
  const dup = await F.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey }); if (dup) return { number: dup.number, amends: !!dup.amends };
  return tx(async (s) => {
    const xs = await (await col('feedbackIssues')).find({ workspaceId: ctx.ws._id, deliverableId: d._id, _id: { $in: i.issueIds.map((y) => oid(y)) } }, { session: s }).toArray();
    if (xs.length !== i.issueIds.length) fail('NOT_FOUND'); const un = xs.filter((y) => y.status !== 'decided' && y.conflict === 'confirmed');
    if (un.length) fail('CONFLICT', 'Còn vấn đề mâu thuẫn chưa chốt: ' + un.map((y) => 'VĐ-' + y.number).join(', ') + '.');
    const ts = await members(ctx, d._id, i.threadIds, s); if (!xs.length && !ts.length) fail('VALIDATION_ERROR', 'Chọn ít nhất một mục.');
    const prev = await F.findOne({ workspaceId: ctx.ws._id, deliverableId: d._id, versionNumber: v.number }, { sort: { number: -1 }, session: s });
    const doc: FeedbackCommit = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, deliverableId: d._id, versionNumber: v.number, number: (prev?.number ?? 0) + 1, issueIds: xs.map((y) => y._id), threadIds: ts.map((t) => t.t._id), summary: i.summary, by: authorOf(ctx), amends: prev?._id ?? null, opKey: i.opKey, ...stamp() };
    await F.insertOne(doc, { session: s });
    await (await col('feedbackIssues')).updateMany({ _id: { $in: xs.filter((y) => y.status !== 'committed').map((y) => y._id) } }, { $set: { status: 'committed', updatedAt: new Date() }, $inc: { rev: 1 } }, { session: s });
    await emit(ctx, { type: 'feedback.committed', projectId: p._id, aggregate: { type: 'commit', id: doc._id, revision: 1 }, payload: { number: doc.number, issues: xs.length } }, s);
    await notify(ctx.ws, await projectStaff(ctx.ws._id, p._id, s), { type: 'task', title: (prev ? 'Bổ sung danh sách sửa: ' : 'Danh sách sửa đã sẵn sàng: ') + d.title, body: i.summary, href: '/w/' + ctx.ws.slug + '/projects/' + p._id + '/verify/' + d._id, audience: 'internal', projectId: p._id, key: 'commit:' + doc._id }, { except: ctx.user._id, session: s });
    await activity(ctx, { projectId: p._id, type: 'feedback.committed', audience: 'internal', text: 'Chốt danh sách sửa: ' + d.title, ref: { type: 'deliverable', id: String(d._id) } }, s);
    await auditCtx(ctx, 'feedback.committed', i.deliverableId, { number: doc.number, amends: !!prev }, s);
    return { number: doc.number, amends: !!prev };
  });
}
export async function issues(ctx: Ctx, projectId: ObjectId, deliverableId?: ObjectId) {
  return (await col('feedbackIssues')).find({ workspaceId: ctx.ws._id, projectId, ...(deliverableId ? { deliverableId } : {}), ...(ctx.kind === 'member' ? {} : { status: { $nin: ['open', 'dropped'] } }) }).sort({ number: -1 }).limit(200).toArray();
}
export async function commits(ctx: MemberCtx, deliverableId: ObjectId) { return (await col('feedbackCommits')).find({ workspaceId: ctx.ws._id, deliverableId }).sort({ versionNumber: -1, number: -1 }).limit(40).toArray(); }
/** The client-safe packet: sources the viewer may still read, choices, advice, outcome. */
export async function packetView(ctx: Ctx, id: string) {
  const x = await loadIssue(ctx, id), ts = await (await col('threads')).find({ _id: { $in: x.members.map((m) => m.threadId) }, deletedAt: null, ...(ctx.kind === 'member' ? {} : { visibility: 'client' }) }).toArray();
  const d = await (await col('deliverables')).findOne({ _id: x.deliverableId }), v = await (await col('assetVersions')).findOne({ _id: x.versionId }), dec = x.decisionId ? await (await col('decisionRecords')).findOne({ _id: x.decisionId }) : null, a = ctx.kind === 'client' ? await clientAuthority(ctx, x.projectId, x.topic) : null;
  return { id: String(x._id), projectId: String(x.projectId), deliverableId: String(x.deliverableId), number: x.number, rev: x.rev, title: x.title, topic: x.topic, status: x.status, conflict: x.conflict === 'confirmed', question: x.question, options: x.options, recommendation: x.recommendation, dueAt: x.dueAt, deliverable: d?.title ?? '', kind: d?.kind ?? 'image', assetId: v?.publishedAt || ctx.kind === 'member' ? String(v?.assetId ?? '') : '', versionNumber: x.versionNumber,
    sources: x.members.filter((m) => ts.some((t) => eq(t._id, m.threadId))).map((m) => ({ id: String(m.threadId), author: m.author, excerpt: m.excerpt, version: m.versionNumber, anchor: m.anchor })), ballots: x.ballots.map((b) => ({ name: b.by.name, key: b.key, note: b.note })), canDecide: !!a?.ok && x.status === 'packet', why: a && !a.ok ? a.reason : '', decision: dec ? { number: dec.number, selected: dec.selected, rationale: dec.rationale, by: dec.by.name, at: dec.createdAt, capability: dec.authority.capability } : null };
}
/** UXP-06. One reminder per packet per day, to the people who can decide, through the normal quiet hours. Silence is never a choice. */
export async function remindIssue(ctx: MemberCtx, i: { id: string }) {
  const x = await loadIssue(ctx, i.id); await loadProject(ctx, x.projectId, 'manage'); if (x.status !== 'packet') fail('CONFLICT');
  if (x.remindedAt && Date.now() - +x.remindedAt < 24 * 3_600_000) fail('RATE_LIMITED', 'Đã nhắc trong 24 giờ qua.'); await rateLimit('issue_remind', String(ctx.ws._id), 60, 86_400_000);
  const r = await (await col('feedbackIssues')).updateOne({ _id: x._id, status: 'packet', remindedAt: x.remindedAt ?? null } as any, { $set: { remindedAt: new Date() } }); if (!r.modifiedCount && x.remindedAt === undefined) await (await col('feedbackIssues')).updateOne({ _id: x._id, status: 'packet' }, { $set: { remindedAt: new Date() } });
  await notify(ctx.ws, await deciders(ctx, x), { type: 'review_requested', title: 'Nhắc: cần bạn chốt ' + x.title, body: x.question, href: '/p/' + ctx.ws.slug + '/projects/' + x.projectId + '/issues/' + x._id, audience: 'client', projectId: x.projectId, key: 'issue-rem:' + x._id + ':' + new Date().toISOString().slice(0, 10) });
}

// ── CNS-08 review session ───────────────────────────────────────────────────
export const sessionInput = z.object({ id: V.optId, projectId: V.id, title: V.str(120, 3), at: V.optDate, agenda: V.lines(20, 200), attendees: V.lines(20, 80) });
export async function saveSession(ctx: MemberCtx, i: z.output<typeof sessionInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'contribute'), S = await col('reviewSessions');
  const doc = { title: i.title, at: V.deadline(i.at, ctx.ws.timezone), agenda: i.agenda.map((label, n) => ({ key: 'a' + n, label, issueId: null, outcome: '', done: false })), attendees: i.attendees.map((n) => ({ name: n.replace(/^khách:\s*/i, ''), side: (/^khách:/i.test(n) ? 'client' : 'studio') as 'client' | 'studio', present: false })), updatedAt: new Date() };
  if (i.id) { const r = await S.updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id, projectId: p._id, status: 'planned' }, { $set: doc }); if (!r.matchedCount) fail('CONFLICT'); return i.id; }
  const x: ReviewSession = { _id: new ObjectId(), workspaceId: ctx.ws._id, projectId: p._id, minutes: '', status: 'planned', createdBy: ctx.user._id, createdAt: new Date(), ...doc }; await S.insertOne(x); return String(x._id);
}
export const closeSessionInput = z.object({ id: V.id, minutes: V.optStr(6000), present: V.list(40, 80), done: V.list(40, 10), outcomes: z.record(z.string(), z.string().max(500)).default({}) });
/** Attendance is what someone ticked. Being in the room, or in a tab, agrees to nothing. */
export async function closeSession(ctx: MemberCtx, i: z.output<typeof closeSessionInput>) {
  const S = await col('reviewSessions'), x = (await S.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND'); await loadProject(ctx, x.projectId, 'contribute');
  const r = await S.updateOne({ _id: x._id, status: 'planned' }, { $set: { status: 'closed', minutes: i.minutes, attendees: x.attendees.map((a) => ({ ...a, present: i.present.includes(a.name) })), agenda: x.agenda.map((a) => ({ ...a, done: i.done.includes(a.key), outcome: i.outcomes[a.key] ?? '' })), closedBy: authorOf(ctx), closedAt: new Date(), updatedAt: new Date() } });
  if (!r.modifiedCount) fail('CONFLICT'); await auditCtx(ctx, 'session.closed', i.id, {});
}
export async function sessions(ctx: Ctx, projectId: ObjectId) { return (await col('reviewSessions')).find({ workspaceId: ctx.ws._id, projectId, ...(ctx.kind === 'member' ? {} : { status: 'closed' }) }).sort({ createdAt: -1 }).limit(30).toArray(); }
