import { route } from '@/lib/api';
import { anyCtx } from '@/lib/context';
import { env } from '@/lib/env';
import { authorizeAsset, loadAsset } from '@/modules/media/service';

/** Tells the player whether it may (still) load, and how long one redirect stays valid. Never returns a provider URL. */
export const GET = route<{ id: string }>(async (req, { params }) => {
  const a = await loadAsset(params.id), as = req.nextUrl.searchParams.get('as');
  const ctx = await anyCtx(a.workspaceId, as === 'client' ? 'client' : as === 'guest' ? 'guest' : undefined);
  const acc = await authorizeAsset(ctx, a, 'stream', false);
  return { url: '/api/media/' + a._id + '/content?r=stream' + (as ? '&as=' + as : ''), expiresAt: new Date(Date.now() + env().MEDIA_GRANT_TTL_SECONDS * 1000), watermark: acc.watermark };
});
