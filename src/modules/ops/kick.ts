import 'server-only';
import { after } from 'next/server';
import { env } from '@/lib/env';
import { log } from '@/lib/log';

/**
 * A serverless host (Vercel) keeps no process alive between requests, so nothing would ever pick up a queued job.
 * Here the request that queued work runs the queue right after its response has been sent (`after`), and signed-in
 * page views run the time-based part (reminders, overdue reviews, expiries, the hourly sweep) at most every few
 * minutes per instance. Claims hold leases, so two instances never run the same job. The daily cron in vercel.json
 * and POST /api/jobs/run remain the backstop. On by default on Vercel; JOBS_INLINE=true|false overrides it.
 * Outside a request (scripts, tests) `after` throws and nothing happens here.
 */
const PERIOD = 5 * 60_000, BUDGET = { max: 25, budgetMs: 8_000 };
let busy = false, lastTick = 0;
export const inlineJobs = () => (env().JOBS_INLINE ? env().JOBS_INLINE === 'true' : !!process.env.VERCEL);
export function kickJobs(o: { periodic?: boolean } = {}) {
  if (!inlineJobs()) return;
  const due = Date.now() - lastTick > PERIOD;
  if (o.periodic && !due) return;
  try {
    after(async () => {
      if (busy) return;
      busy = true;
      try {
        const { HANDLERS, tick } = await import('./handlers'), { runJobs } = await import('./jobs');
        if (Date.now() - lastTick > PERIOD) { lastTick = Date.now(); await tick(BUDGET); } else await runJobs(HANDLERS, BUDGET);
      } catch (e) { log.error('jobs_inline_failed', { error: e as Error }); } finally { busy = false; }
    });
  } catch { /* not inside a request */ }
}
