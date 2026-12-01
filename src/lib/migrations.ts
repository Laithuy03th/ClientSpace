import 'server-only';
import type { Db } from 'mongodb';
import { INDEXES } from './indexes';
import { PLAN_FIXTURES } from '@/modules/billing/plans';

export interface Migration { id: string; destructive?: boolean; up: (db: Db, log: (s: string) => void) => Promise<void> }
export async function ensureIndexes(db: Db, log: (s: string) => void = () => {}) {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const [name, specs] of Object.entries(INDEXES)) {
    // The collection must exist before a transaction first writes to it.
    if (!existing.has(name)) await db.createCollection(name);
    if (specs!.length) await db.collection(name).createIndexes(specs!);
  }
  log(Object.keys(INDEXES).length + ' collections indexed');
}
export const MIGRATIONS: Migration[] = [
  { id: '0001_indexes', up: ensureIndexes },
  { id: '0002_plan_catalog_v1', up: async (db, log) => {
    const now = new Date();
    for (const p of PLAN_FIXTURES) await db.collection('planCatalogVersions').updateOne({ code: p.code, version: p.version }, { $setOnInsert: { ...p, createdAt: now, updatedAt: now } }, { upsert: true });
    log(PLAN_FIXTURES.length + ' plan versions');
  } },
  { id: '0003_platform_counters', up: async (db) => {
    await db.collection<{ _id: string }>('usageCounters').updateOne({ _id: 'platform:storage' }, { $setOnInsert: { workspaceId: null, key: 'storage', used: 0, reserved: 0, updatedAt: new Date() } }, { upsert: true });
  } },
  // V2 adds collections, indexes and optional fields only: the previous release keeps running on this database.
  { id: '0004_v2_decisions', up: ensureIndexes },
];
export async function migrate(db: Db, o: { dryRun?: boolean; allowDestructive?: boolean; log?: (s: string) => void } = {}) {
  const log = o.log ?? (() => {});
  const c = db.collection<{ _id: string; appliedAt: Date }>('migrations');
  const done = new Set((await c.find().toArray()).map((m) => m._id));
  const applied: string[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    if (m.destructive && !o.allowDestructive) throw new Error('Migration ' + m.id + ' is destructive: run a backup first, then pass --allow-destructive');
    log((o.dryRun ? '[dry-run] ' : '') + m.id);
    if (o.dryRun) continue;
    await m.up(db, log);
    await c.insertOne({ _id: m.id, appliedAt: new Date() });
    applied.push(m.id);
  }
  return applied;
}
