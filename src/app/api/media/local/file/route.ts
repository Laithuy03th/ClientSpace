import { route } from '@/lib/api';
import { env } from '@/lib/env';
import { fail } from '@/lib/errors';
import { checkLocal, fileResponse, localPath, MIME, probe } from '@/modules/media/provider';

/** Development stand-in for an expiring provider URL: signature + expiry, Range support. */
export const GET = route(async (req) => {
  if (env().MEDIA_PROVIDER !== 'local') fail('NOT_FOUND');
  const q = req.nextUrl.searchParams, k = q.get('k') ?? '', e = Number(q.get('e')), n = q.get('n') ?? '';
  if (!checkLocal('dl|' + [k, e, n].join('|'), q.get('s') ?? '')) fail('FORBIDDEN');
  if (e < Date.now()) fail('FORBIDDEN', 'Link đã hết hạn.');
  const f = localPath(k), m = await probe(f).catch(() => null);
  if (!m) fail('NOT_FOUND');
  const res = await fileResponse(f, MIME[m!.format] ?? 'application/octet-stream', req.headers.get('range'));
  res.headers.set('X-Content-Type-Options', 'nosniff');
  if (n) res.headers.set('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(n));
  return res;
});
