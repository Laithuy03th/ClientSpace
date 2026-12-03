import { route } from '@/lib/api';
import { env } from '@/lib/env';
import { safeEqual } from '@/lib/crypto';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { tick } from '@/modules/ops/handlers';

export const maxDuration = 60;
const run = (secret: string | undefined) => route(async (req) => {
  if (!secret) fail('NOT_FOUND');
  if (!safeEqual(req.headers.get('authorization') ?? '', 'Bearer ' + secret)) fail('FORBIDDEN');
  await rateLimit('jobs_run', 'global', 12, 60_000);
  return tick({ max: 60, budgetMs: 25_000 });
}, { csrf: false });
/** Any scheduler: POST with `Authorization: Bearer $JOBS_RUNNER_SECRET`. */
export const POST = (req: Parameters<ReturnType<typeof run>>[0], c: Parameters<ReturnType<typeof run>>[1]) => run(env().JOBS_RUNNER_SECRET)(req, c);
/** Vercel Cron (vercel.json): GET with `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET it answers 404. */
export const GET = (req: Parameters<ReturnType<typeof run>>[0], c: Parameters<ReturnType<typeof run>>[1]) => run(env().CRON_SECRET)(req, c);
