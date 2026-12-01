import 'server-only';
import { randomToken, sha256 } from '@/lib/crypto';
import { col, isOid, ObjectId, oid, type Tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import { need, type Ctx, type MemberCtx } from '@/lib/context';
import type { DomainEvent, Projection } from '@/lib/schema.v2';
import { enqueue } from '@/modules/ops/jobs';

/**
 * Business journal. State collections stay the source of truth; the journal says what was decided, in which revision, by
 * whom. It is written in the same transaction as the state. Payload keys are allow-listed: no text, names or money beyond
 * what is listed here ever enters an event.
 */
const ALLOWED: Record<string, string[]> = {
  'requirement.saved': ['number', 'status'], 'baseline.sent': ['revision'], 'baseline.accepted': ['revision', 'origin'], 'baseline.declined': ['revision'], 'baseline.imported': ['revision'],
  'scope.offer.sent': ['baseRevision', 'options'], 'scope.option.accepted': ['optionKey', 'baseRevision', 'newRevision', 'acceptanceDigest'], 'scope.offer.declined': [], 'scope.offer.stale': ['reason'],
  'decision.recorded': ['number', 'topic'], 'decision.superseded': ['by'], 'issue.packet': ['number'], 'issue.decided': ['number', 'key'], 'feedback.committed': ['number', 'issues'], 'evidence.confirmed': ['result', 'method'], 'evidence.reopened': ['reason'],
  'release.published': ['number', 'digest'], 'release.superseded': ['by'], 'release.acknowledged': [], 'rule.confirmed': ['version'], 'rule.retired': ['version'], 'campaign.impact': ['component', 'cells'], 'grant.given': ['topic', 'kind'], 'grant.revoked': ['topic'], 'scenario.applied': [],
};
export interface EmitInput { type: keyof typeof ALLOWED | string; projectId: ObjectId | null; aggregate: { type: string; id: ObjectId; revision: number }; payload?: Record<string, unknown>; causationId?: string | null; imported?: boolean }
export async function emit(ctx: Ctx | { ws: { _id: ObjectId }; requestId?: string; system: true }, e: EmitInput, s: Tx): Promise<string> {
  const allow = ALLOWED[e.type] ?? fail('INTERNAL', 'Unknown event ' + e.type);
  const payload = Object.fromEntries(Object.entries(e.payload ?? {}).filter(([k]) => allow.includes(k)));
  const sys = 'system' in ctx, eventId = randomToken(16);
  const doc: DomainEvent = { _id: new ObjectId(), eventId, schemaVersion: 1, type: e.type, workspaceId: ctx.ws._id, projectId: e.projectId, aggregateType: e.aggregate.type, aggregateId: e.aggregate.id, aggregateRevision: e.aggregate.revision, actorId: sys || ctx.kind === 'guest' ? null : ctx.user._id, actorKind: e.imported ? 'import' : sys ? 'system' : ctx.kind === 'guest' ? 'system' : ctx.kind, occurredAt: new Date(), correlationId: ctx.requestId ?? randomToken(9), causationId: e.causationId ?? null, payload, ...(e.imported ? { imported: true } : {}) };
  await (await col('domainEvents')).insertOne(doc, { session: s });
  // The job is the outbox row: it commits or rolls back with the event, and the projector may run it any number of times.
  if (e.projectId) await enqueue('event.project', { eventId }, { workspaceId: ctx.ws._id, dedupeKey: 'evt:' + eventId, session: s });
  return eventId;
}

// ── Read model ──────────────────────────────────────────────────────────────
interface State { baselineRevision: number; baseline: string | null; offers: Record<string, string>; issues: Record<string, string>; decisions: Record<string, string>; releases: Record<string, string>; evidence: Record<string, string> }
const empty = (): State => ({ baselineRevision: 0, baseline: null, offers: {}, issues: {}, decisions: {}, releases: {}, evidence: {} });
const ORDER = (a: DomainEvent, b: DomainEvent) => +a.occurredAt - +b.occurredAt || String(a._id).localeCompare(String(b._id));
/** Pure and idempotent: an event already applied, or older than what was applied for its aggregate, changes nothing. */
export function reduce(state: State, applied: Record<string, number>, e: DomainEvent): boolean {
  const id = String(e.aggregateId), key = id + ':' + e.type;
  if ((applied[key] ?? -1) >= e.aggregateRevision) return false;
  const newest = Math.max(-1, ...Object.entries(applied).filter(([k]) => k.startsWith(id + ':')).map(([, v]) => v));
  applied[key] = e.aggregateRevision;
  if (e.aggregateRevision < newest) return true; // out of order: remembered, but it must not lower a newer state
  const set = (m: Record<string, string>, v: string) => { m[id] = v; };
  switch (e.type) {
    case 'baseline.accepted': { const n = Number(e.payload.revision ?? 0); if (n > state.baselineRevision) { state.baselineRevision = n; state.baseline = id; } break; }
    case 'scope.offer.sent': set(state.offers, 'sent'); break;
    case 'scope.option.accepted': { set(state.offers, 'accepted'); const n = Number(e.payload.newRevision ?? 0); if (n > state.baselineRevision) state.baselineRevision = n; break; }
    case 'scope.offer.declined': set(state.offers, 'declined'); break;
    case 'scope.offer.stale': set(state.offers, 'stale'); break;
    case 'decision.recorded': set(state.decisions, 'binding'); break;
    case 'decision.superseded': set(state.decisions, 'superseded'); break;
    case 'issue.packet': set(state.issues, 'packet'); break;
    case 'issue.decided': set(state.issues, 'decided'); break;
    case 'evidence.confirmed': set(state.evidence, String(e.payload.result ?? 'not_checked')); break;
    case 'evidence.reopened': set(state.evidence, 'not_checked'); break;
    case 'release.published': set(state.releases, 'published'); break;
    case 'release.superseded': set(state.releases, 'superseded'); break;
  }
  return true;
}
export async function project(eventId: string) {
  const e = await (await col('domainEvents')).findOne({ eventId });
  if (!e?.projectId) return;
  const P = await col('projections'), _id = 'decisions:' + String(e.projectId);
  for (let n = 0; n < 6; n++) {
    const cur = await P.findOne({ _id }), state = { ...empty(), ...((cur?.state ?? {}) as unknown as State) }, applied = { ...(cur?.applied ?? {}) };
    const changed = reduce(state, applied, e);
    if (!changed) return;
    const doc: Projection = { _id, workspaceId: e.workspaceId, projectId: e.projectId, kind: 'decisions', state: state as unknown as Record<string, unknown>, applied, events: (cur?.events ?? 0) + 1, updatedAt: new Date() };
    if (!cur) { try { await P.insertOne(doc); return; } catch (x) { if (!isDup(x)) throw x; continue; } }
    const r = await P.replaceOne({ _id, updatedAt: cur.updatedAt, events: cur.events }, doc);
    if (r.modifiedCount) return;
  }
  throw new Error('projection contention');
}
const digest = (s: unknown) => sha256(JSON.stringify(s, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => a.localeCompare(b))) : v))).slice(0, 24);
async function replay(workspaceId: ObjectId, projectId: ObjectId, max = 5000) {
  const es = (await (await col('domainEvents')).find({ workspaceId, projectId }).sort({ occurredAt: 1, _id: 1 }).limit(max + 1).toArray()), state = empty(), applied: Record<string, number> = {};
  for (const e of es.slice(0, max).sort(ORDER)) reduce(state, applied, e);
  return { state, applied, events: Math.min(es.length, max), partial: es.length > max };
}
/** Rebuilds in memory only, from the journal, and compares. Nothing is sent, charged, deleted or released: the reducer has no side effects. */
export async function replayCheck(ctx: MemberCtx, i: { projectId: string; apply?: boolean }) {
  need(ctx, 'audit.read');
  if (!isOid(i.projectId)) fail('NOT_FOUND');
  const p = (await (await col('projects')).findOne({ _id: oid(i.projectId), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  const r = await replay(ctx.ws._id, p._id), P = await col('projections'), _id = 'decisions:' + String(p._id), cur = await P.findOne({ _id });
  const active = await (await col('scopeBaselines')).findOne({ workspaceId: ctx.ws._id, projectId: p._id, status: 'active' });
  const same = digest(r.state) === digest({ ...empty(), ...(cur?.state ?? {}) }), matchesState = (active?.revision ?? 0) === r.state.baselineRevision || (!!active?.unconfirmed && r.state.baselineRevision === 0);
  if (i.apply && !r.partial) await P.replaceOne({ _id }, { workspaceId: ctx.ws._id, projectId: p._id, kind: 'decisions', state: r.state as unknown as Record<string, unknown>, applied: r.applied, events: r.events, updatedAt: new Date() }, { upsert: true });
  return { events: r.events, partial: r.partial, same, matchesState, rebuilt: digest(r.state), stored: cur ? digest({ ...empty(), ...cur.state }) : null, baselineRevision: r.state.baselineRevision };
}
/** Support trace by operation id: types, revisions and job states. No payload beyond the allow-list, no content. */
export async function trace(ctx: MemberCtx, i: { operationId: string }) {
  need(ctx, 'audit.read');
  const id = i.operationId.trim().slice(0, 60); if (id.length < 6) fail('VALIDATION_ERROR', undefined, { operationId: 'Nhập mã thao tác đầy đủ.' });
  const w = { workspaceId: ctx.ws._id }, es = await (await col('domainEvents')).find({ ...w, correlationId: id }).sort({ occurredAt: 1 }).limit(50).toArray();
  const jobs = await (await col('jobs')).find({ ...w, dedupeKey: { $in: es.map((e) => 'evt:' + e.eventId) } }).toArray(), au = await (await col('auditEvents')).find({ ...w, requestId: id }, { projection: { action: 1, actorName: 1, createdAt: 1 } }).sort({ createdAt: 1 }).limit(50).toArray();
  return { events: es.map((e) => ({ type: e.type, aggregate: e.aggregateType, revision: e.aggregateRevision, at: e.occurredAt, projected: jobs.find((j) => j.dedupeKey === 'evt:' + e.eventId)?.status ?? 'none' })), audit: au.map((a) => ({ action: a.action, by: a.actorName, at: a.createdAt })) };
}
export async function journal(ctx: MemberCtx, projectId: ObjectId, limit = 40) { return (await col('domainEvents')).find({ workspaceId: ctx.ws._id, projectId }).sort({ occurredAt: -1, _id: -1 }).limit(limit).toArray(); }
