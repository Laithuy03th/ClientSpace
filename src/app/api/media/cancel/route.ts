import { z } from 'zod';
import { readJson, route } from '@/lib/api';
import { clientCtx, memberCtx } from '@/lib/context';
import { id, parse } from '@/lib/validate';
import { cancelIntent } from '@/modules/media/service';

export const POST = route(async (req) => {
  const i = parse(z.object({ intentId: id, door: z.enum(['w', 'p']), slug: z.string().max(40) }), await readJson(req));
  await cancelIntent(i.door === 'w' ? await memberCtx(i.slug) : await clientCtx(i.slug), i);
});
