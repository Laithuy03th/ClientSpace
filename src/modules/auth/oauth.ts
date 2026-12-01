import 'server-only';
import * as oidc from 'openid-client';
import { cookies } from 'next/headers';
import { capabilities, env, isHttps } from '@/lib/env';
import { AppError, fail } from '@/lib/errors';
import { hmac, safeEqual } from '@/lib/crypto';
import type { ProviderIdentity } from './service';

export type ProviderId = 'google' | 'oidc';
const COOKIE = 'cs_oauth';
export interface FlowState { p: ProviderId; v: string; s: string; n: string; mode: 'login' | 'link' | 'reauth'; next: string; uid?: string; ref?: string; exp: number }

const configs = new Map<string, Promise<oidc.Configuration>>();
function config(p: ProviderId) {
  const e = env(), cap = capabilities();
  if (!cap[p]) fail('FEATURE_UNAVAILABLE', 'Cách đăng nhập này chưa được cấu hình.');
  let c = configs.get(p);
  if (!c) {
    const issuer = new URL(p === 'google' ? 'https://accounts.google.com' : e.OIDC_ISSUER!);
    const insecure = issuer.protocol === 'http:' && e.APP_ENV === 'local';
    c = oidc.discovery(issuer, (p === 'google' ? e.GOOGLE_CLIENT_ID : e.OIDC_CLIENT_ID)!, (p === 'google' ? e.GOOGLE_CLIENT_SECRET : e.OIDC_CLIENT_SECRET), undefined, insecure ? { execute: [oidc.allowInsecureRequests] } : undefined);
    c.catch(() => configs.delete(p));
    configs.set(p, c);
  }
  return c;
}
const redirectUri = (p: ProviderId) => env().APP_URL.replace(/\/$/, '') + '/api/auth/' + p + '/callback';
const seal = (f: FlowState) => { const b = Buffer.from(JSON.stringify(f)).toString('base64url'); return b + '.' + hmac('oauth-flow', b); };
function unseal(s: string | undefined): FlowState | null {
  if (!s) return null;
  const [b, sig] = s.split('.');
  if (!b || !sig || !safeEqual(sig, hmac('oauth-flow', b))) return null;
  const f = JSON.parse(Buffer.from(b, 'base64url').toString()) as FlowState;
  return f.exp > Date.now() ? f : null;
}
export async function begin(p: ProviderId, o: { mode: FlowState['mode']; next: string; uid?: string; ref?: string }): Promise<URL> {
  let cfg: oidc.Configuration;
  try { cfg = await config(p); } catch (e) { throw e instanceof AppError ? e : new AppError('PROVIDER_UNAVAILABLE', 'Không kết nối được nhà cung cấp đăng nhập.'); }
  const v = oidc.randomPKCECodeVerifier(), s = oidc.randomState(), n = oidc.randomNonce();
  const f: FlowState = { p, v, s, n, exp: Date.now() + 10 * 60_000, ...o };
  (await cookies()).set(COOKIE, seal(f), { httpOnly: true, sameSite: 'lax', secure: isHttps(), path: '/api/auth', maxAge: 600 });
  return oidc.buildAuthorizationUrl(cfg, { redirect_uri: redirectUri(p), scope: 'openid email profile', code_challenge: await oidc.calculatePKCECodeChallenge(v), code_challenge_method: 'S256', state: s, nonce: n, ...(o.mode === 'reauth' && p !== 'google' ? { prompt: 'login', max_age: '0' } : p === 'google' ? { prompt: 'select_account' } : {}) });
}
/** State, PKCE and nonce are all checked by openid-client; the flow cookie is single use. */
export async function finish(p: ProviderId, url: URL): Promise<{ flow: FlowState; identity: ProviderIdentity }> {
  const jar = await cookies(), flow = unseal(jar.get(COOKIE)?.value);
  jar.set(COOKIE, '', { path: '/api/auth', maxAge: 0 });
  if (!flow || flow.p !== p) fail('VALIDATION_ERROR', 'Phiên đăng nhập đã hết hạn. Hãy thử lại.');
  if (url.searchParams.get('error')) fail('VALIDATION_ERROR', 'Bạn đã huỷ đăng nhập.');
  const cfg = await config(p);
  // Rebuild on our public origin: behind a proxy req.url carries the internal host.
  const current = new URL(redirectUri(p)); current.search = url.search;
  let claims: oidc.IDToken | undefined;
  try {
    const t = await oidc.authorizationCodeGrant(cfg, current, { pkceCodeVerifier: flow!.v, expectedState: flow!.s, expectedNonce: flow!.n, idTokenExpected: true });
    claims = t.claims();
  } catch { fail('VALIDATION_ERROR', 'Không xác minh được phản hồi từ nhà cung cấp. Hãy thử lại.'); }
  const c = claims!;
  return { flow: flow!, identity: { provider: p, subject: String(c.sub), email: String(c.email ?? '').toLowerCase(), emailVerified: c.email_verified === true && !!c.email, name: String(c.name ?? c.email ?? 'Người dùng') } };
}
