import { route } from '@/lib/api';
import { clientCtx, memberCtx } from '@/lib/context';
import { rateLimit } from '@/lib/guard';
import { search } from '@/modules/projects/service';

export const GET = route(async (req) => {
  const q = req.nextUrl.searchParams, slug = q.get('ws') ?? '';
  const ctx = q.get('door') === 'p' ? await clientCtx(slug) : await memberCtx(slug);
  await rateLimit('search', String(ctx.user._id), 60, 60_000);
  return search(ctx, q.get('q') ?? '');
});
