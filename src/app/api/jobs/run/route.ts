import { route } from '@/lib/api';
import { env } from '@/lib/env';
import { safeEqual } from '@/lib/crypto';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { tick } from '@/modules/ops/handlers';

export const maxDuration = 60;
export const POST = route(async (req) => {
  const s = env().JOBS_RUNNER_SECRET;
  if (!s) fail('NOT_FOUND');
  if (!safeEqual(req.headers.get('authorization') ?? '', 'Bearer ' + s)) fail('FORBIDDEN');
  await rateLimit('jobs_run', 'global', 12, 60_000);
  return tick({ max: 60, budgetMs: 25_000 });
}, { csrf: false });
