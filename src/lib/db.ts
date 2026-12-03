import 'server-only';
import { MongoClient, ObjectId, type ClientSession, type Collection, type Db } from 'mongodb';
import { attachDatabasePool } from '@vercel/functions';
import { env } from './env';
import type { Schema } from './schema';

const g = globalThis as unknown as { __mongo?: Promise<MongoClient> };
export function mongo(): Promise<MongoClient> {
  if (!g.__mongo) {
    const e = env();
    const client = new MongoClient(e.MONGODB_URI, {
      maxPoolSize: e.MONGODB_MAX_POOL, minPoolSize: 0, serverSelectionTimeoutMS: 6000, connectTimeoutMS: 6000,
      socketTimeoutMS: 45000, retryWrites: true, ignoreUndefined: true, appName: 'clientspace',
      // Serverless (Vercel Fluid): idle sockets close quickly, and the instance waits for that before it is suspended.
      ...(process.env.VERCEL ? { maxIdleTimeMS: 10_000 } : {}),
    });
    if (process.env.VERCEL) attachDatabasePool(client);
    g.__mongo = client.connect().catch((err) => { g.__mongo = undefined; throw err; });
  }
  return g.__mongo;
}
export const db = async (): Promise<Db> => (await mongo()).db(env().MONGODB_DB_NAME);
export async function col<K extends keyof Schema>(name: K): Promise<Collection<Schema[K]>> {
  return (await db()).collection<Schema[K]>(name as string);
}
export type Tx = ClientSession | undefined;
/** Multi-document transaction (replica set / Atlas). External side effects must never run inside `fn`. */
export async function tx<T>(fn: (s: ClientSession) => Promise<T>): Promise<T> {
  const client = await mongo();
  return client.withSession((s) => s.withTransaction(() => fn(s), { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })) as Promise<T>;
}
export async function closeDb() { if (g.__mongo) { const c = await g.__mongo; g.__mongo = undefined; await c.close(); } }
export const oid = (s: string | ObjectId) => (typeof s === 'string' ? new ObjectId(s) : s);
export const isOid = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{24}$/i.test(s);
export const eq = (a?: ObjectId | string | null, b?: ObjectId | string | null) => !!a && !!b && String(a) === String(b);
export { ObjectId };
export type { ClientSession };
