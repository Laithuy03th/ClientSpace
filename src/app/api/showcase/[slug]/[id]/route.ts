import { route } from '@/lib/api';
import { rateLimit } from '@/lib/guard';
import { clientIp } from '@/lib/session';
import { publicPiece } from '@/modules/growth/showcase';
import { providerOf } from '@/modules/media/provider';

export const GET = route<{ slug: string; id: string }>(async (_req, { params }) => {
  await rateLimit('showcase', await clientIp(), 300, 600_000);
  const a = await publicPiece(params.slug, params.id), res = await providerOf(a.provider).stream(a, a.kind === 'video' ? 'thumb' : 'preview');
  // Short on purpose: withdrawing consent must not be outlived by a cache.
  res.headers.set('Cache-Control', 'public, max-age=120, s-maxage=120'); res.headers.set('X-Content-Type-Options', 'nosniff');
  return res;
});
