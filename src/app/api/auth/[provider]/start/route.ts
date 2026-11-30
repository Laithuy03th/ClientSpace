import { route } from '@/lib/api';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { assertFresh, clientIp, getAuth } from '@/lib/session';
import { begin, type ProviderId } from '@/modules/auth/oauth';
import { safeNext } from '@/modules/auth/service';

export const GET = route<{ provider: string }>(async (req, { params }) => {
  const p = params.provider as ProviderId;
  if (p !== 'google' && p !== 'oidc') fail('NOT_FOUND');
  await rateLimit('oauth', await clientIp(), 30, 600_000);
  const q = req.nextUrl.searchParams, mode = q.get('mode') === 'link' ? 'link' : q.get('mode') === 'reauth' ? 'reauth' : 'login';
  const a = mode === 'login' ? null : await getAuth();
  if (mode !== 'login' && !a) fail('UNAUTHENTICATED');
  if (mode === 'link') assertFresh(a!);
  const url = await begin(p, { mode, next: safeNext(q.get('next')) || '/app', uid: a ? String(a.user._id) : undefined, ref: q.get('ref')?.slice(0, 20) });
  return new Response(null, { status: 302, headers: { Location: url.toString() } });
});
