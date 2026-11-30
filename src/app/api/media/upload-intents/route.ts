import { z } from 'zod';
import { readJson, route } from '@/lib/api';
import { assertWritable, clientCtx, memberCtx } from '@/lib/context';
import { parse } from '@/lib/validate';
import { createIntent, intentInput } from '@/modules/media/service';

const body = intentInput.extend({ door: z.enum(['w', 'p']), slug: z.string().max(40) });
export const POST = route(async (req) => {
  const i = parse(body, await readJson(req));
  const ctx = i.door === 'w' ? await memberCtx(i.slug) : await clientCtx(i.slug);
  assertWritable(ctx);
  return createIntent(ctx, i);
});
