import { z } from 'zod';
import { readJson, route } from '@/lib/api';
import { assertWritable, clientCtx, memberCtx } from '@/lib/context';
import { rateLimit } from '@/lib/guard';
import { parse } from '@/lib/validate';
import { finalize, finalizeInput } from '@/modules/media/service';

const body = finalizeInput.extend({ door: z.enum(['w', 'p']), slug: z.string().max(40) });
export const POST = route(async (req) => {
  const i = parse(body, await readJson(req));
  const ctx = i.door === 'w' ? await memberCtx(i.slug) : await clientCtx(i.slug);
  assertWritable(ctx);
  await rateLimit('finalize', String(ctx.user._id), 60, 600_000);
  return finalize(ctx, i);
});
