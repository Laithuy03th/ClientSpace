import { route } from '@/lib/api';
import { env } from '@/lib/env';
import { anyCtx } from '@/lib/context';
import { rateLimit } from '@/lib/guard';
import { fail } from '@/lib/errors';
import { hmac } from '@/lib/crypto';
import { authorizeAsset, loadAsset } from '@/modules/media/service';
import { providerOf, watermark, type Rendition } from '@/modules/media/provider';

/**
 * The only way to read private media. Every request (including each video Range request that comes back here) re-checks
 * the session and the project right. Previews are proxied; originals and streams are redirected to a short-lived
 * provider URL, or proxied when MEDIA_DELIVERY=proxy.
 */
export const GET = route<{ id: string }>(async (req, { params }) => {
  const q = req.nextUrl.searchParams, r = (q.get('r') ?? 'preview') as Rendition, dl = q.get('dl') === '1';
  if (!['thumb', 'preview', 'stream', 'original'].includes(r)) fail('VALIDATION_ERROR');
  const a = await loadAsset(params.id), as = q.get('as');
  const ctx = await anyCtx(a.workspaceId, as === 'client' ? 'client' : as === 'guest' ? 'guest' : undefined);
  const acc = await authorizeAsset(ctx, a, r, dl);
  const who = ctx.kind === 'guest' ? ctx.guest._id : String(ctx.user._id);
  if (r === 'original' || dl) await rateLimit('download', who, 120, 3_600_000);
  const p = providerOf(a.provider), range = req.headers.get('range');
  const want: Rendition = dl ? 'original' : r === 'stream' && a.kind === 'image' ? 'preview' : r;
  if (want === 'thumb' || want === 'preview') {
    const tag = '"' + hmac('etag', [a._id, a.providerVersion ?? '', want, acc.watermark].join(':')).slice(0, 22) + '"';
    const head = { 'Cache-Control': 'private, no-cache', ETag: tag, 'X-Content-Type-Options': 'nosniff' };
    if (req.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers: head });
    const res = acc.watermark ? await watermark(() => p.stream(a, want), ctx.ws.branding.portalName + ' · bản xem trước', [a._id, a.providerVersion ?? '', want].join(':')) : await p.stream(a, want);
    for (const [k, v] of Object.entries(head)) res.headers.set(k, v);
    return res;
  }
  // Locked payment gate: stream the degraded rendition through us where the provider can make one.
  const proxy = env().MEDIA_DELIVERY === 'proxy' || (acc.degraded && a.provider === 'cloudinary') || (a.kind === 'raw' && !dl) || a.purpose === 'voice';
  const url = proxy ? null : p.expiringUrl(a, want, Date.now() + env().MEDIA_GRANT_TTL_SECONDS * 1000, dl ? a.name : undefined);
  if (url) return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store' } });
  const res = await p.stream(a, acc.degraded ? 'stream' : want, range);
  if (dl) res.headers.set('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(a.name));
  return res;
});
