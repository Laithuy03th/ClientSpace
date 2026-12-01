import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import { authorOf, loadProject, need, scopedProjectIds, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { BrandRule, RuleImpact, Source } from '@/lib/schema.v2';
import { loadOrg } from '@/modules/clients/service';
import { auditCtx, notify, projectStaff, stamp } from '@/modules/ops/events';
import { clientAuthority } from './authority';
import { emit } from './journal';

/**
 * Brand memory. A preference becomes a rule only when the right person on the client side confirms that exact wording for
 * that exact scope. Nothing is learned from comments on its own and nothing crosses a workspace.
 */
export const SCOPE_LABEL = { brand: 'Toàn thương hiệu', project: 'Riêng dự án', contact: 'Sở thích cá nhân' } as const;
export const RULE_STATUS = { draft: 'Chờ xác nhận', confirmed: 'Đang áp dụng', deprecated: 'Ngừng áp dụng', forgotten: 'Đã quên' } as const;
export const ruleInput = z.object({ rootId: V.optId, orgId: V.id, scope: z.enum(['brand', 'project', 'contact']), projectId: V.optId, contactId: V.optId, text: V.str(500, 5), check: V.optStr(300), topic: z.string().trim().max(40).default('chung'), threadId: V.optId, decisionId: V.optId, effectiveAt: V.optDate, expiresAt: V.optDate, exceptionOf: V.optId, reason: V.optStr(300) });
async function build(ctx: MemberCtx | ClientCtx, i: z.output<typeof ruleInput>): Promise<string> {
  const R = await col('brandRules'), prev = i.rootId ? (await R.findOne({ workspaceId: ctx.ws._id, rootId: oid(i.rootId), orgId: oid(i.orgId) }, { sort: { version: -1 } })) ?? fail('NOT_FOUND') : null;
  if (i.scope === 'project') { if (!i.projectId) fail('VALIDATION_ERROR', undefined, { projectId: 'Chọn dự án.' }); const p = await loadProject(ctx, i.projectId!); if (!eq(p.orgId, i.orgId)) fail('NOT_FOUND'); }
  if (i.scope === 'contact') { const c = i.contactId ? await (await col('clientContacts')).findOne({ _id: oid(i.contactId), workspaceId: ctx.ws._id, orgId: oid(i.orgId) }) : null; if (!c) fail('VALIDATION_ERROR', undefined, { contactId: 'Chọn người.' }); }
  if (i.exceptionOf) { if (i.scope !== 'project' || !i.expiresAt) fail('VALIDATION_ERROR', undefined, { expiresAt: 'Ngoại lệ chỉ dành cho một dự án và phải có ngày hết hạn.' }); if (!(await R.findOne({ _id: oid(i.exceptionOf), workspaceId: ctx.ws._id, orgId: oid(i.orgId), status: 'confirmed' }))) fail('NOT_FOUND'); }
  let source: Source = { kind: 'manual', id: null, excerpt: i.reason, version: null, level: 'imported' };
  if (i.threadId) { const t = await (await col('threads')).findOne({ _id: oid(i.threadId), workspaceId: ctx.ws._id, visibility: 'client', deletedAt: null }), c = t && (await (await col('comments')).findOne({ threadId: t._id }, { sort: { createdAt: 1 } })); if (!t || !c) fail('NOT_FOUND'); await loadProject(ctx, t!.projectId); source = { kind: 'thread', id: t!._id, excerpt: c!.body.slice(0, 300), version: t!.versionNumber ?? null, level: 'imported' }; }
  if (i.decisionId) { const d = await (await col('decisionRecords')).findOne({ _id: oid(i.decisionId), workspaceId: ctx.ws._id, visibility: 'client' }); if (!d) fail('NOT_FOUND'); await loadProject(ctx, d!.projectId); source = { kind: 'decision', id: d!._id, excerpt: d!.question + ' → ' + d!.selected, version: null, level: d!.authority.kind === 'client' ? 'agreed' : 'author_confirmed' }; }
  if (prev && (await R.findOne({ workspaceId: ctx.ws._id, rootId: prev.rootId, status: 'draft' }))) fail('CONFLICT', 'Quy tắc này đang có một bản chờ xác nhận.');
  const id = new ObjectId(), doc: BrandRule = { _id: id, workspaceId: ctx.ws._id, orgId: oid(i.orgId), projectId: i.scope === 'project' ? oid(i.projectId!) : null, contactId: i.scope === 'contact' ? oid(i.contactId!) : null, scope: i.scope, rootId: prev?.rootId ?? id, version: (prev?.version ?? 0) + 1, current: false, text: i.text, check: i.check, topic: i.topic || 'chung', source, decisionId: i.decisionId ? oid(i.decisionId) : null, status: 'draft', proposedBy: authorOf(ctx), confirmedBy: null, confirmedAt: null, effectiveAt: V.deadline(i.effectiveAt, ctx.ws.timezone), expiresAt: V.deadline(i.expiresAt, ctx.ws.timezone), exceptionOf: i.exceptionOf ? oid(i.exceptionOf) : null, reason: i.reason, ...stamp() };
  await R.insertOne(doc); await auditCtx(ctx, 'rule.proposed', String(id), { scope: i.scope, version: doc.version });
  const contacts = await (await col('clientContacts')).find({ workspaceId: ctx.ws._id, orgId: doc.orgId, status: 'active' }).toArray();
  if (ctx.kind === 'member') await notify(ctx.ws, contacts.map((c) => c.userId), { type: 'system', title: 'Cần bạn xác nhận một tiêu chuẩn thương hiệu', body: doc.text.slice(0, 160), href: '/p/' + ctx.ws.slug + '/rules', audience: 'client', key: 'rule:' + id });
  return String(id);
}
export async function proposeRule(ctx: MemberCtx, i: z.output<typeof ruleInput>) { need(ctx, 'client.manage'); await loadOrg(ctx, i.orgId); return build(ctx, i); }
export async function proposeOwn(ctx: ClientCtx, i: z.output<typeof ruleInput>) { if (!ctx.orgIds.some((o) => eq(o, i.orgId))) fail('NOT_FOUND'); return build(ctx, i); }
/** Brand-wide and project rules need authority; a personal preference can be confirmed only by that person, and stays personal. */
async function mayConfirm(ctx: ClientCtx, r: BrandRule): Promise<{ ok: boolean; why: string }> {
  if (!ctx.orgIds.some((o) => eq(o, r.orgId))) return { ok: false, why: 'Không thuộc công ty của bạn.' };
  if (r.scope === 'contact') return ctx.contacts.some((c) => eq(c._id, r.contactId)) ? { ok: true, why: '' } : { ok: false, why: 'Sở thích của người khác.' };
  if (r.scope === 'project') { const a = await clientAuthority(ctx, r.projectId!, 'brand'); return { ok: a.ok, why: a.reason }; }
  // The whole brand: approver in some project of that company, and the named owner when one exists for topic "brand".
  const ps = await (await col('projects')).find({ workspaceId: ctx.ws._id, orgId: r.orgId }, { projection: { _id: 1 } }).toArray(), mine = ps.filter((p) => ctx.access.get(String(p._id))?.roles.has('approve'));
  const named = await (await col('decisionGrants')).find({ workspaceId: ctx.ws._id, projectId: { $in: ps.map((p) => p._id) }, topic: { $in: ['brand', '*'] }, revokedAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).toArray();
  if (named.length) return named.some((g) => ctx.contacts.some((c) => eq(c._id, g.contactId))) ? { ok: true, why: '' } : { ok: false, why: 'Chủ đề thương hiệu đã có người chốt.' };
  return mine.length ? { ok: true, why: '' } : { ok: false, why: 'Cần người có quyền duyệt.' };
}
export const confirmRuleInput = z.object({ id: V.id, text: V.optStr(500), decision: z.enum(['confirm', 'reject', 'retire']), reason: V.optStr(300) });
export async function decideRule(ctx: ClientCtx, i: z.output<typeof confirmRuleInput>) {
  const R = await col('brandRules'), r = (isOid(i.id) ? await R.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND'), m = await mayConfirm(ctx, r); if (!m.ok) fail(ctx.orgIds.some((o) => eq(o, r.orgId)) ? 'FORBIDDEN' : 'NOT_FOUND', m.why);
  await tx(async (s) => {
    if (i.decision === 'confirm') {
      if (r.status !== 'draft') fail('CONFLICT');
      const u = await R.updateOne({ _id: r._id, status: 'draft' }, { $set: { status: 'confirmed', current: true, text: i.text || r.text, confirmedBy: authorOf(ctx), confirmedAt: new Date(), effectiveAt: r.effectiveAt ?? new Date(), 'source.level': 'agreed', updatedAt: new Date() } }, { session: s }); if (!u.modifiedCount) fail('CONFLICT');
      // The previous wording stays readable; it just stops being current.
      await R.updateMany({ workspaceId: ctx.ws._id, rootId: r.rootId, _id: { $ne: r._id }, current: true }, { $set: { current: false, status: 'deprecated', updatedAt: new Date() } }, { session: s });
      await emit(ctx, { type: 'rule.confirmed', projectId: r.projectId, aggregate: { type: 'rule', id: r._id, revision: r.version }, payload: { version: r.version } }, s);
    } else {
      const u = await R.updateOne({ _id: r._id, status: i.decision === 'reject' ? 'draft' : 'confirmed' }, { $set: { status: 'deprecated', current: false, reason: i.reason || r.reason, updatedAt: new Date() } }, { session: s }); if (!u.modifiedCount) fail('CONFLICT');
      await emit(ctx, { type: 'rule.retired', projectId: r.projectId, aggregate: { type: 'rule', id: r._id, revision: r.version + 1000 }, payload: { version: r.version } }, s);
    }
    await auditCtx(ctx, 'rule.' + i.decision, i.id, { version: r.version, scope: r.scope }, s);
  });
  const ps = r.projectId ? [r.projectId] : (await (await col('projects')).find({ workspaceId: ctx.ws._id, orgId: r.orgId, status: { $in: ['active', 'waiting_client'] } }, { projection: { _id: 1 } }).limit(20).toArray()).map((p) => p._id), staff = [...new Map((await Promise.all(ps.map((p) => projectStaff(ctx.ws._id, p)))).flat().map((u) => [String(u), u])).values()];
  await notify(ctx.ws, staff, { type: 'system', title: (i.decision === 'confirm' ? 'Khách xác nhận tiêu chuẩn: ' : 'Khách bỏ tiêu chuẩn: ') + r.text.slice(0, 90), body: '', href: '/w/' + ctx.ws.slug + '/clients/' + r.orgId + '/rules', audience: 'internal', key: 'ruled:' + r._id + ':' + i.decision });
}
/** MEM-07. The text is erased from the rule, its versions and its source excerpt; only that a rule existed and was forgotten remains. */
export async function forgetRule(ctx: ClientCtx, i: { id: string }) {
  const R = await col('brandRules'), r = (isOid(i.id) ? await R.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND'), m = await mayConfirm(ctx, r); if (!m.ok) fail('NOT_FOUND');
  await R.updateMany({ workspaceId: ctx.ws._id, rootId: r.rootId }, { $set: { text: '—', check: '', reason: '', 'source.excerpt': '', status: 'forgotten', current: false, updatedAt: new Date() } }); await auditCtx(ctx, 'rule.forgotten', String(r.rootId), {});
}
/** MEM-03. Live project exception, then project, then contact preference (advice), then brand. Two rules of equal rank on one topic are a conflict to settle, not to guess. */
export async function effective(ctx: Ctx, orgId: ObjectId, projectId: ObjectId | null, now = new Date()) {
  const rs = await (await col('brandRules')).find({ workspaceId: ctx.ws._id, orgId, status: 'confirmed', current: true, $and: [{ $or: [{ effectiveAt: null }, { effectiveAt: { $lte: now } }] }, { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }] }).toArray();
  const mine = rs.filter((r) => r.scope === 'brand' || (r.scope === 'project' && eq(r.projectId, projectId)) || r.scope === 'contact'), ex = mine.filter((r) => r.exceptionOf).map((r) => String(r.exceptionOf)), roots = new Map(rs.map((r) => [String(r._id), String(r.rootId)])), exRoots = new Set(ex.map((id) => roots.get(id) ?? id));
  const rank = (r: BrandRule) => (r.exceptionOf ? 3 : r.scope === 'project' ? 2 : r.scope === 'brand' ? 1 : 0), applied = mine.filter((r) => r.exceptionOf || !exRoots.has(String(r.rootId))).sort((a, b) => rank(b) - rank(a) || a.topic.localeCompare(b.topic));
  const conflicts = [...new Set(applied.filter((r) => r.scope !== 'contact').map((r) => r.topic))].map((topic) => ({ topic, rules: applied.filter((r) => r.topic === topic && r.scope !== 'contact') })).filter((g) => g.topic !== 'chung' && g.rules.length > 1 && g.rules[0] && rank(g.rules[0]) === rank(g.rules[1]));
  return { applied, overridden: mine.filter((r) => !r.exceptionOf && exRoots.has(String(r.rootId))), conflicts: conflicts.map((c) => ({ topic: c.topic, ids: c.rules.map((r) => String(r._id)) })) };
}
export async function rules(ctx: Ctx, orgId: ObjectId) {
  if (ctx.kind === 'client' && !ctx.orgIds.some((o) => eq(o, orgId))) fail('NOT_FOUND');
  const rs = await (await col('brandRules')).find({ workspaceId: ctx.ws._id, orgId, status: { $ne: 'forgotten' } }).sort({ status: 1, createdAt: -1 }).limit(200).toArray();
  // Someone else's personal preference is not for the rest of the company to read.
  return ctx.kind === 'client' ? rs.filter((r) => r.scope !== 'contact' || ctx.contacts.some((c) => eq(c._id, r.contactId))).filter((r) => r.scope !== 'project' || ctx.access.has(String(r.projectId))) : rs;
}
/** MEM-05. A checklist with the rule version on each line. Unknown until someone answers. */
export async function ruleChecklist(ctx: Ctx, projectId: string) {
  const p = await loadProject(ctx, projectId); if (!p.orgId) return []; const e = await effective(ctx, p.orgId, p._id);
  return e.applied.filter((r) => r.scope !== 'contact').map((r) => ({ id: String(r._id), text: r.text, check: r.check || 'Xem trực tiếp trên bản thiết kế.', version: r.version, scope: r.scope, exception: !!r.exceptionOf, state: 'unknown' as const }));
}
/** MEM-06. Which running work a rule touches. A draft list for a person: no file, approval or release changes. */
export async function previewImpact(ctx: MemberCtx, i: { id: string }) {
  need(ctx, 'client.manage'); const r = (isOid(i.id) ? await (await col('brandRules')).findOne({ _id: oid(i.id), workspaceId: ctx.ws._id }) : null) ?? fail('NOT_FOUND'), ids = await scopedProjectIds(ctx);
  const ps = await (await col('projects')).find({ workspaceId: ctx.ws._id, orgId: r.orgId, _id: { $in: r.projectId ? [r.projectId] : ids }, status: { $in: ['planned', 'active', 'waiting_client', 'on_hold', 'completed'] } }, { projection: { status: 1 } }).toArray(), ds = await (await col('deliverables')).find({ workspaceId: ctx.ws._id, projectId: { $in: ps.map((p) => p._id) }, deletedAt: null }).limit(300).toArray(), rel = await (await col('releaseBundles')).find({ workspaceId: ctx.ws._id, projectId: { $in: ps.map((p) => p._id) }, status: { $in: ['published', 'superseded'] } }, { projection: { 'lines.deliverableId': 1 } }).toArray();
  const rows = ds.map((d) => { const released = rel.some((b) => b.lines.some((l) => eq(l.deliverableId, d._id))) || ps.find((p) => eq(p._id, d.projectId))?.status === 'completed'; return { deliverableId: d._id, projectId: d.projectId, title: d.title, state: released ? ('released' as const) : ('active' as const), include: !released }; });
  const I = await col('ruleImpacts'), doc: RuleImpact = { _id: new ObjectId(), workspaceId: ctx.ws._id, orgId: r.orgId, ruleId: r._id, ruleVersion: r.version, status: 'draft', rows, createdBy: ctx.user._id, ...stamp() }; await I.updateMany({ ruleId: r._id, status: 'draft' }, { $set: { status: 'dismissed' } }); await I.insertOne(doc); return { id: String(doc._id), rows };
}
export const applyImpactInput = z.object({ id: V.id, deliverableIds: V.ids, dismiss: V.bool.optional() });
/** Creates one review task per chosen deliverable that is still running. Delivered work is listed but never touched. */
export async function applyImpact(ctx: MemberCtx, i: z.output<typeof applyImpactInput>): Promise<number> {
  need(ctx, 'client.manage'); const I = await col('ruleImpacts'), x = (isOid(i.id) ? await I.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id, status: 'draft' }) : null) ?? fail('CONFLICT'), r = (await (await col('brandRules')).findOne({ _id: x.ruleId }))!, pick = x.rows.filter((q) => q.state === 'active' && i.deliverableIds.includes(String(q.deliverableId)));
  const u = await I.updateOne({ _id: x._id, status: 'draft' }, { $set: { status: i.dismiss ? 'dismissed' : 'applied', rows: x.rows.map((q) => ({ ...q, include: pick.some((y) => eq(y.deliverableId, q.deliverableId)) })), updatedAt: new Date() } }); if (!u.modifiedCount) fail('CONFLICT'); if (i.dismiss) return 0; let n = 0;
  for (const q of pick) { const k = await (await col('tasks')).updateOne({ workspaceId: ctx.ws._id, opKey: 'rule:' + x._id + ':' + q.deliverableId }, { $setOnInsert: { _id: new ObjectId(), projectId: q.projectId, title: 'Rà lại ' + q.title + ' theo quy tắc mới', description: r.text, status: 'todo', assigneeId: null, priority: 'normal', startAt: null, dueAt: null, labels: ['quy-tac'], checklist: [], attachments: [], order: Date.now() + n, milestoneId: null, estimateMinutes: null, blockedBy: [], custom: {}, source: null, createdBy: ctx.user._id, revision: 0, ...stamp() } }, { upsert: true }); n += k.upsertedCount; }
  await auditCtx(ctx, 'rule.impact_applied', i.id, { tasks: n }); return n;
}
export async function impacts(ctx: MemberCtx, orgId: ObjectId) { return (await col('ruleImpacts')).find({ workspaceId: ctx.ws._id, orgId, status: 'draft' }).sort({ createdAt: -1 }).limit(5).toArray(); }
/** MEM-04 without any provider: past client decisions in readable projects of the same client, matched by words, each with its source. */
export async function similarDecisions(ctx: Ctx, orgId: ObjectId, q: string) {
  const ps = (await (await col('projects')).find({ workspaceId: ctx.ws._id, orgId, _id: { $in: await scopedProjectIds(ctx) } }, { projection: { name: 1 } }).toArray()), words = [...new Set(q.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2))].slice(0, 8); if (!words.length) return [];
  const ds = await (await col('decisionRecords')).find({ workspaceId: ctx.ws._id, projectId: { $in: ps.map((p) => p._id) }, status: 'binding', ...(ctx.kind === 'member' ? {} : { visibility: 'client' }) }).sort({ createdAt: -1 }).limit(400).toArray();
  return ds.map((d) => ({ d, n: words.filter((w) => (d.question + ' ' + d.rationale + ' ' + d.topic).toLowerCase().includes(w)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 8).map(({ d, n }) => ({ id: String(d._id), number: d.number, projectId: String(d.projectId), project: ps.find((p) => eq(p._id, d.projectId))!.name, question: d.question, selected: d.options.find((o) => o.key === d.selected)?.label ?? d.selected, by: d.by.name, at: d.createdAt, matched: n, of: words.length }));
}
