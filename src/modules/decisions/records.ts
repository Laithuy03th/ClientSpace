import 'server-only';
import { z } from 'zod';
import { col, isOid, ObjectId, oid, tx, type Tx } from '@/lib/db';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import { authorOf, loadProject, type Ctx, type MemberCtx } from '@/lib/context';
import type { DecisionRecord } from '@/lib/schema.v2';
import { nextNumber } from '@/modules/workspaces/service';
import { activity, auditCtx, stamp } from '@/modules/ops/events';
import { emit } from './journal';
import { link } from './graph';
import { TOPIC } from './authority';

/** A decision is never edited. Changing one's mind is a new record that supersedes the old one and says why. */
export async function record(ctx: Ctx, d: Omit<DecisionRecord, '_id' | 'workspaceId' | 'createdAt' | 'updatedAt' | 'number' | 'status' | 'by' | 'supersededBy'>, s: Tx): Promise<DecisionRecord> {
  const doc: DecisionRecord = { ...d, _id: new ObjectId(), workspaceId: ctx.ws._id, number: await nextNumber(ctx.ws._id, 'decision:' + d.projectId, s), status: 'binding', by: authorOf(ctx), supersededBy: null, ...stamp() };
  await (await col('decisionRecords')).insertOne(doc, { session: s });
  await emit(ctx, { type: 'decision.recorded', projectId: d.projectId, aggregate: { type: 'decision', id: doc._id, revision: 1 }, payload: { number: doc.number, topic: doc.topic } }, s);
  if (d.supersedes) {
    const r = await (await col('decisionRecords')).updateOne({ _id: d.supersedes, workspaceId: ctx.ws._id, projectId: d.projectId, status: 'binding' }, { $set: { status: 'superseded', supersededBy: doc._id, updatedAt: new Date() } }, { session: s });
    if (!r.modifiedCount) fail('CONFLICT', 'Quyết định cũ vừa được thay bằng một quyết định khác.');
    await emit(ctx, { type: 'decision.superseded', projectId: d.projectId, aggregate: { type: 'decision', id: d.supersedes, revision: 2 }, payload: { by: String(doc._id) } }, s);
    await link(ctx, { projectId: d.projectId, from: { type: 'decision', id: doc._id }, rel: 'supersedes', to: { type: 'decision', id: d.supersedes }, visibility: d.visibility }, s);
  }
  return doc;
}
export const decisionInput = z.object({ projectId: V.id, topic: TOPIC, question: V.str(300, 5), options: V.lines(8, 160), selected: V.str(160), rationale: V.str(2000, 5), supersedes: V.optId, opKey: V.opKey });
/** A studio-side decision. It is labelled as the studio's and never as something the client agreed to. */
export async function recordInternal(ctx: MemberCtx, i: z.output<typeof decisionInput>): Promise<string> {
  const p = await loadProject(ctx, i.projectId, 'manage'), labels = i.options.length ? i.options : [i.selected];
  if (!labels.includes(i.selected)) fail('VALIDATION_ERROR', undefined, { selected: 'Chọn một phương án trong danh sách.' });
  const D = await col('decisionRecords'), dup = await D.findOne({ workspaceId: ctx.ws._id, opKey: i.opKey });
  if (dup) return String(dup._id);
  const old = i.supersedes ? (isOid(i.supersedes) ? await D.findOne({ _id: oid(i.supersedes), workspaceId: ctx.ws._id, projectId: p._id }) : null) ?? fail('NOT_FOUND') : null;
  if (old && old.authority.kind === 'client') fail('FORBIDDEN', 'Quyết định của khách chỉ khách thay được.');
  return tx(async (s) => {
    const d = await record(ctx, { projectId: p._id, topic: i.topic, question: i.question, options: labels.map((label, n) => ({ key: String.fromCharCode(65 + n), label })), selected: i.selected, rationale: i.rationale, authority: { kind: 'member', capability: 'project.manage' }, sources: [], scope: 'project', visibility: 'internal', supersedes: old?._id ?? null, opKey: i.opKey }, s);
    await activity(ctx, { projectId: p._id, type: 'decision.recorded', audience: 'internal', text: 'Ghi quyết định QĐ-' + d.number }, s);
    await auditCtx(ctx, 'decision.recorded', String(d._id), { number: d.number, supersedes: i.supersedes }, s);
    return String(d._id);
  });
}
export async function decisions(ctx: Ctx, projectId: ObjectId, q: { topic?: string } = {}) {
  return (await col('decisionRecords')).find({ workspaceId: ctx.ws._id, projectId, ...(ctx.kind === 'member' ? {} : { visibility: 'client' }), ...(q.topic ? { topic: q.topic } : {}) }).sort({ createdAt: -1 }).limit(200).toArray();
}
