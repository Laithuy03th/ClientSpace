import 'server-only';
import { cache } from 'react';
import { col, ObjectId, tx, type Tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import type { CollectionName, Feature, Limits, PlanVersion, SaasSubscription } from '@/lib/schema';
import { FEATURE_LABEL, LIMIT_LABEL } from './plans';

export interface Entitlements { planCode: string; planVersion: number; planName: string; status: SaasSubscription['status']; features: Set<Feature>; limits: Limits; periodEnd: Date | null; graceUntil: Date | null; cancelAtPeriodEnd: boolean; overridden: boolean }

export async function plan(code: string, version?: number): Promise<PlanVersion | null> {
  const c = await col('planCatalogVersions');
  return version ? c.findOne({ code, version }) : c.find({ code, status: 'active' }).sort({ version: -1 }).limit(1).next();
}
/** Derived from the subscription and the clock on every call: a late job can never extend access. */
export function effectiveStatus(s: SaasSubscription | null, now: Date): SaasSubscription['status'] {
  if (!s) return 'free';
  if (s.status === 'free' || s.status === 'expired') return s.status;
  if (s.periodEnd && s.periodEnd <= now) {
    if (s.status === 'trialing' || s.cancelAtPeriodEnd) return 'expired';
    return s.graceUntil && s.graceUntil > now ? 'grace' : 'expired';
  }
  return s.cancelAtPeriodEnd ? 'canceled' : s.status;
}
export async function computeEntitlements(workspaceId: ObjectId, now = new Date(), session?: Tx): Promise<Entitlements> {
  const sub = await (await col('saasSubscriptions')).findOne({ workspaceId }, { session });
  const overrides = await (await col('entitlementOverrides')).find({ workspaceId, revokedAt: null, expiresAt: { $gt: now } }, { session }).toArray();
  const status = effectiveStatus(sub, now);
  const paid = sub && ['trialing', 'active', 'grace', 'canceled'].includes(status);
  let code = paid ? sub.planCode : 'free', ver: number | undefined = paid ? sub.planVersion : undefined;
  if (paid && sub.scheduled && sub.scheduled.at <= now) { code = sub.scheduled.planCode; ver = sub.scheduled.planVersion; }
  const p = (await plan(code, ver)) ?? (await plan('free')) ?? fail('INTERNAL', 'Chưa có danh mục gói. Chạy npm run db:migrate.');
  const features = new Set<Feature>(p.features);
  const limits: Limits = { ...p.limits };
  for (const o of overrides) {
    o.features.forEach((f) => features.add(f));
    for (const [k, v] of Object.entries(o.limits)) if (typeof v === 'number') limits[k as keyof Limits] = Math.max(limits[k as keyof Limits], v);
  }
  return { planCode: p.code, planVersion: p.version, planName: p.name, status, features, limits, periodEnd: sub?.periodEnd ?? null, graceUntil: sub?.graceUntil ?? null, cancelAtPeriodEnd: !!sub?.cancelAtPeriodEnd, overridden: overrides.length > 0 };
}
const cachedByHex = cache(async (hex: string) => computeEntitlements(new ObjectId(hex)));
export const getEntitlements = (workspaceId: ObjectId) => cachedByHex(String(workspaceId));

export function requireFeature(ctx: { ent: Entitlements }, f: Feature) {
  if (!ctx.ent.features.has(f)) fail('FEATURE_UNAVAILABLE', '“' + FEATURE_LABEL[f] + '” chưa có trong gói ' + ctx.ent.planName + '. Chủ workspace có thể nâng gói ở Cài đặt → Gói dịch vụ.');
}

// ── Atomic usage counters ───────────────────────────────────────────────────
export type CounterKey = 'seats' | 'projects' | 'storage' | 'activeRequests' | 'clients';
const LIMIT_OF: Record<CounterKey, keyof Limits> = { seats: 'seats', projects: 'projects', storage: 'storageBytes', activeRequests: 'activeRequests', clients: 'clients' };
const cid = (w: ObjectId | null, k: string) => (w ? String(w) : 'platform') + ':' + k;

async function ensureCounter(workspaceId: ObjectId | null, key: string) {
  try { await (await col('usageCounters')).updateOne({ _id: cid(workspaceId, key) }, { $setOnInsert: { workspaceId, key, used: 0, reserved: 0, updatedAt: new Date() } }, { upsert: true }); }
  catch (e) { if (!isDup(e)) throw e; }
}
/** used + reserved + n ≤ limit, checked and incremented in one conditional update. */
export async function bump(workspaceId: ObjectId | null, key: string, n: number, limit: number, field: 'used' | 'reserved', session?: Tx) {
  // Inside a transaction the row must already exist (workspace creation / migration 0003), or the snapshot misses it.
  if (!session) await ensureCounter(workspaceId, key);
  const r = await (await col('usageCounters')).updateOne(
    { _id: cid(workspaceId, key), $expr: { $lte: [{ $add: ['$used', '$reserved', n] }, limit] } },
    { $inc: { [field]: n } as any, $set: { updatedAt: new Date() } }, { session });
  return r.modifiedCount === 1;
}
export async function consume(workspaceId: ObjectId, key: CounterKey, n: number, session?: Tx, field: 'used' | 'reserved' = 'used') {
  // Entitlements are re-read here (not from ctx) so a downgrade that just happened is respected.
  const ent = await computeEntitlements(workspaceId, new Date(), session);
  const limit = ent.limits[LIMIT_OF[key]];
  if (!(await bump(workspaceId, key, n, limit, field, session))) fail('QUOTA_EXCEEDED', 'Gói ' + ent.planName + ' đã hết hạn mức “' + LIMIT_LABEL[LIMIT_OF[key]].toLowerCase() + '”. Dữ liệu hiện có vẫn giữ nguyên; nâng gói hoặc dọn bớt để thêm mới.');
}
export async function release(workspaceId: ObjectId | null, key: string, n: number, field: 'used' | 'reserved' = 'used', session?: Tx) {
  await (await col('usageCounters')).updateOne({ _id: cid(workspaceId, key) }, [{ $set: { [field]: { $max: [0, { $subtract: ['$' + field, n] }] }, updatedAt: '$$NOW' } }], { session });
}
export async function usage(workspaceId: ObjectId) {
  const rows = await (await col('usageCounters')).find({ workspaceId }).toArray();
  const g = (k: string) => { const r = rows.find((x) => x.key === k); return { used: r?.used ?? 0, reserved: r?.reserved ?? 0 }; };
  return { seats: g('seats'), projects: g('projects'), storage: g('storage'), activeRequests: g('activeRequests'), clients: g('clients') };
}
/** Recounts from the source collections; used by the reconcile job, seed and restore. */
export async function recount(workspaceId: ObjectId) {
  return tx(async (s) => {
    const w = { workspaceId }, now = new Date();
    const c = async (name: CollectionName, f: object) => (await col(name)).countDocuments(f as any, { session: s });
    const seats = await c('memberships', { ...w, status: 'active' });
    const invites = await c('invitations', { ...w, kind: 'member', status: 'pending', expiresAt: { $gt: now } });
    const projects = await c('projects', { ...w, status: { $ne: 'archived' } });
    const requests = await c('requests', { ...w, status: { $in: ['submitted', 'needs_info', 'accepted', 'in_progress'] } });
    const clients = await c('clientOrgs', { ...w, status: 'active' });
    const bytes = (await (await col('mediaAssets')).aggregate([{ $match: { ...w, provider: { $ne: 'bundled' }, status: { $in: ['ready', 'processing', 'deletion_pending'] } } }, { $group: { _id: null, n: { $sum: '$bytes' } } }], { session: s }).toArray())[0]?.n ?? 0;
    const held = (await (await col('quotaReservations')).aggregate([{ $match: { ...w, status: 'held' } }, { $group: { _id: null, n: { $sum: '$bytes' } } }], { session: s }).toArray())[0]?.n ?? 0;
    const set = async (key: string, used: number, reserved = 0) => (await col('usageCounters')).updateOne({ _id: cid(workspaceId, key) }, { $set: { workspaceId, key, used, reserved, updatedAt: now } }, { upsert: true, session: s });
    await set('seats', seats, invites); await set('projects', projects); await set('activeRequests', requests); await set('clients', clients); await set('storage', bytes, held);
    return { seats, invites, projects, requests, clients, bytes, held };
  });
}
