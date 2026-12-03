import 'server-only';
import { col, ObjectId, type Tx } from '@/lib/db';
import { isDup } from '@/lib/errors';
import { randomToken } from '@/lib/crypto';
import { log } from '@/lib/log';
import type { Job } from '@/lib/schema';
import { kickJobs } from './kick';

const LEASE = 60_000;
export type JobHandler = (job: Job) => Promise<void>;
export class PermanentJobError extends Error { constructor(public code: string) { super(code); } }

/** Enqueue inside the domain transaction (outbox): the job exists if and only if the business write committed. */
export async function enqueue(type: string, payload: Record<string, unknown>, o: { workspaceId?: ObjectId | null; runAt?: Date; dedupeKey?: string; maxAttempts?: number; session?: Tx } = {}) {
  const now = new Date();
  try {
    await (await col('jobs')).updateOne({ dedupeKey: o.dedupeKey ?? type + ':' + randomToken(12) }, { $setOnInsert: { type, payload, workspaceId: o.workspaceId ?? null, status: 'pending', runAt: o.runAt ?? now, attempt: 0, maxAttempts: o.maxAttempts ?? 6, lockedUntil: null, leaseOwner: null, createdAt: now, updatedAt: now } }, { upsert: true, session: o.session });
  } catch (e) { if (!isDup(e)) throw e; }
  // Due now: run it right after this request instead of waiting for a cron (serverless hosts have no worker).
  if (!o.runAt || o.runAt.getTime() <= now.getTime() + 1000) kickJobs();
}
export const backoff = (attempt: number) => Math.min(6 * 3_600_000, 15_000 * 2 ** (attempt - 1)) * (0.75 + Math.random() * 0.5);

/** Atomic claim. A running job whose lease expired (process died) is claimable again. */
export async function claim(owner: string, now = new Date(), only: Record<string, unknown> = {}): Promise<Job | null> {
  return (await col('jobs')).findOneAndUpdate(
    { ...only, $or: [{ status: { $in: ['pending', 'retry_wait'] }, runAt: { $lte: now } }, { status: 'running', lockedUntil: { $lte: now } }] },
    { $set: { status: 'running', lockedUntil: new Date(now.getTime() + LEASE), leaseOwner: owner, updatedAt: now }, $inc: { attempt: 1 } },
    { sort: { runAt: 1 }, returnDocument: 'after' });
}
/**
 * Claims only the job types this release can run. A job written by a newer release (after a rollback) stays pending
 * for the release that knows it, instead of being dead-lettered here.
 */
export async function runJobs(handlers: Record<string, JobHandler>, o: { max?: number; budgetMs?: number } = {}) {
  const known = { type: { $in: Object.keys(handlers) } }, owner = randomToken(6), until = Date.now() + (o.budgetMs ?? 20_000), out = { ran: 0, ok: 0, retry: 0, dead: 0 };
  while (out.ran < (o.max ?? 50) && Date.now() < until) {
    const job = await claim(owner, new Date(), known);
    if (!job) break;
    out.ran++;
    const jobs = await col('jobs'), mine = { _id: job._id, leaseOwner: owner, status: 'running' as const };
    if (job.attempt > job.maxAttempts) { await jobs.updateOne(mine, { $set: { status: 'dead_letter', lastErrorCode: 'LEASE_EXPIRED', lockedUntil: null, updatedAt: new Date() } }); out.dead++; continue; }
    try {
      const h = handlers[job.type];
      if (!h) throw new PermanentJobError('NO_HANDLER');
      await h(job);
      await jobs.updateOne(mine, { $set: { status: 'succeeded', finishedAt: new Date(), lockedUntil: null, updatedAt: new Date() } });
      out.ok++;
    } catch (e) {
      const dead = e instanceof PermanentJobError || job.attempt >= job.maxAttempts;
      const code = e instanceof PermanentJobError ? e.code : ((e as { code?: string })?.code?.toString() ?? 'ERROR');
      log.warn('job_failed', { jobId: String(job._id), type: job.type, attempt: job.attempt, dead, error: e as Error });
      await jobs.updateOne(mine, { $set: { status: dead ? 'dead_letter' : 'retry_wait', runAt: new Date(Date.now() + backoff(job.attempt)), lastErrorCode: String(code).slice(0, 60), lockedUntil: null, updatedAt: new Date() } });
      if (dead) out.dead++; else out.retry++;
    }
  }
  return out;
}
export async function replayJob(id: ObjectId) {
  const r = await (await col('jobs')).updateOne({ _id: id, status: { $in: ['dead_letter', 'retry_wait'] } }, { $set: { status: 'pending', runAt: new Date(), attempt: 0, updatedAt: new Date() } });
  return r.modifiedCount === 1;
}
