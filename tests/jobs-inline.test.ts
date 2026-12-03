import { describe, it, expect, vi, beforeAll } from 'vitest';
import { ObjectId } from 'mongodb';

// `after` runs its callback once the response is sent; here it runs straight away and the test waits for it.
const h = vi.hoisted(() => { process.env.JOBS_INLINE = 'true'; return { runs: [] as Promise<unknown>[] }; });
vi.mock('next/server', () => ({ after: (fn: () => unknown) => { h.runs.push(Promise.resolve().then(fn)); } }));

import { col } from '@/lib/db';
import { enqueue } from '@/modules/ops/jobs';
import { inlineJobs, kickJobs } from '@/modules/ops/kick';
import { boot } from './helpers';

const settle = async () => { while (h.runs.length) await h.runs.shift(); };
beforeAll(boot);

describe('jobs on a host with no worker process (Vercel)', () => {
  it('the request that queues a job runs it after responding, and the hourly sweep is queued on the first kick', async () => {
    expect(inlineJobs()).toBe(true);
    const J = await col('jobs'); await J.deleteMany({});
    await enqueue('invite.expire', { id: String(new ObjectId()) }, { dedupeKey: 'inline-now' });
    expect(h.runs.length).toBe(1);
    await settle();
    expect((await J.findOne({ dedupeKey: 'inline-now' }))!.status).toBe('succeeded');
    expect(await J.countDocuments({ type: 'sweep' })).toBe(1);
  });
  it('a job for later is left for later, and page views only run the clock every few minutes', async () => {
    const J = await col('jobs');
    await enqueue('invite.expire', { id: String(new ObjectId()) }, { dedupeKey: 'inline-later', runAt: new Date(Date.now() + 3_600_000) });
    expect(h.runs.length).toBe(0);
    expect((await J.findOne({ dedupeKey: 'inline-later' }))!.status).toBe('pending');
    kickJobs({ periodic: true });
    expect(h.runs.length).toBe(0);
  });
});
