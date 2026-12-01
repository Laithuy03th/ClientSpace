import { NextResponse, type NextRequest } from 'next/server';
import { sayer } from '@/lib/say';
import { col, oid } from '@/lib/db';
import { env } from '@/lib/env';
import { AppError, fail } from '@/lib/errors';
import { log } from '@/lib/log';
import { createSession, getAuth, setSessionCookie } from '@/lib/session';
import { finish, type ProviderId } from '@/modules/auth/oauth';
import { resolveIdentity } from '@/modules/auth/service';

const to = (path: string) => NextResponse.redirect(new URL(path, env().APP_URL), { status: 302, headers: { 'Cache-Control': 'no-store' } });
export async function GET(req: NextRequest, c: { params: Promise<{ provider: string }> }) {
  const p = (await c.params).provider as ProviderId;
  try {
    if (p !== 'google' && p !== 'oidc') fail('NOT_FOUND');
    const { flow, identity } = await finish(p, req.nextUrl);
    if (flow.mode !== 'login') {
      // Linking and re-auth need the same live session that started the flow.
      const a = await getAuth();
      if (!a || String(a.user._id) !== flow.uid) fail('UNAUTHENTICATED');
      if (flow.mode === 'link') { await resolveIdentity(identity, { linkTo: a!.user._id }); return to('/account/security?linked=1'); }
      const acc = await (await col('authAccounts')).findOne({ provider: identity.provider, subject: identity.subject, userId: oid(flow.uid!) });
      if (!acc) fail('FORBIDDEN', 'Tài khoản xác minh không khớp.');
      await (await col('sessions')).updateOne({ _id: a!.session._id }, { $set: { authAt: new Date() } });
      return to(flow.next);
    }
    const { user } = await resolveIdentity(identity, { ref: flow.ref ?? req.cookies.get('cs_ref')?.value });
    const mfa = !!user.mfa?.enabledAt;
    const { token, session } = await createSession(user._id, { ua: req.headers.get('user-agent') ?? '', mfaPending: mfa });
    await setSessionCookie(token, session.expiresAt);
    return to(mfa ? '/login/mfa?next=' + encodeURIComponent(flow.next) : flow.next);
  } catch (e) {
    if (!(e instanceof AppError)) log.error('oauth_callback', { provider: p, error: e as Error });
    return to('/login?error=' + encodeURIComponent((await sayer())(e instanceof AppError ? e.message : 'Đăng nhập không thành công. Hãy thử lại.')));
  }
}
