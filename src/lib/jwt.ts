import 'server-only';
import { hkdfSync } from 'node:crypto';
import { CompactEncrypt, compactDecrypt, jwtVerify, SignJWT } from 'jose';
import { env } from './env';

/**
 * Session token = a signed JWT (JWS, HS256) wrapped in an encrypted envelope (JWE, dir + A256GCM).
 * The browser holds only ciphertext: the claims cannot be read or changed outside this server.
 * A valid token is necessary but not sufficient: `sid` must still match a live row in `sessions`,
 * which is what makes sign-out and revocation immediate (lib/session.ts).
 */
export interface SessionClaims { sub: string; sid: string; exp: number }
const AUD = 'clientspace-session';
const derive = (secret: string, purpose: string) => new Uint8Array(hkdfSync('sha256', secret, 'clientspace', purpose, 32));
const ring = () => {
  const e = env();
  // First key signs; a previous key keeps existing sessions readable while rotating.
  return [e.JWT_SECRET ?? e.AUTH_SECRET, e.JWT_SECRET_PREVIOUS].filter((x): x is string => !!x).map((s) => ({ sign: derive(s, 'jwt-sign-v1'), enc: derive(s, 'jwt-encrypt-v1') }));
};
export async function sealSession(c: SessionClaims): Promise<string> {
  const [k] = ring();
  const jws = await new SignJWT({ sid: c.sid }).setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).setSubject(c.sub).setIssuer(env().APP_URL).setAudience(AUD).setIssuedAt().setNotBefore('0s').setExpirationTime(c.exp).sign(k.sign);
  return new CompactEncrypt(new TextEncoder().encode(jws)).setProtectedHeader({ alg: 'dir', enc: 'A256GCM', cty: 'JWT' }).encrypt(k.enc);
}
/** null for anything that is not exactly one of our tokens. Algorithms are pinned; `alg: none` and key confusion cannot match. */
export async function openSession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token || token.length > 2048 || token.split('.').length !== 5) return null;
  for (const k of ring()) {
    try {
      const { plaintext } = await compactDecrypt(token, k.enc, { keyManagementAlgorithms: ['dir'], contentEncryptionAlgorithms: ['A256GCM'] });
      const { payload } = await jwtVerify(new TextDecoder().decode(plaintext), k.sign, { algorithms: ['HS256'], issuer: env().APP_URL, audience: AUD, requiredClaims: ['sub', 'sid', 'exp', 'iat'], clockTolerance: 5 });
      if (typeof payload.sid !== 'string' || typeof payload.sub !== 'string') return null;
      return { sub: payload.sub, sid: payload.sid, exp: payload.exp! };
    } catch { /* wrong key, tampered or expired: try the next key, then give up */ }
  }
  return null;
}
