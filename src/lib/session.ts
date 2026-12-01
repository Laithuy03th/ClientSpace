import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { col, ObjectId } from './db';
import { isHttps } from './env';
import { fail } from './errors';
import { randomToken, sha256 } from './crypto';
import { openSession, sealSession } from './jwt';
import type { Session, User } from './schema';

export const SESSION_COOKIE = () => (isHttps() ? '__Host-cs_session' : 'cs_session');
const TTL = 30 * 86_400_000, IDLE = 14 * 86_400_000;
export const REAUTH_WINDOW = 15 * 60_000;

export interface Auth { user: User; session: Session }

export async function createSession(userId: ObjectId, o: { ua?: string; mfaPending?: boolean; demo?: boolean; ttlMs?: number } = {}) {
  const sid = randomToken(32), now = new Date();
  const s: Session = { _id: sha256(sid), pid: randomToken(9), userId, createdAt: now, lastSeenAt: now, authAt: now, mfaPending: !!o.mfaPending, ua: (o.ua ?? '').slice(0, 200), demo: o.demo, expiresAt: new Date(now.getTime() + (o.ttlMs ?? TTL)) };
  await (await col('sessions')).insertOne(s);
  // The browser gets an encrypted JWT; the database keeps only a hash of `sid`, so neither one alone is a session.
  return { token: await sealSession({ sub: String(userId), sid, exp: Math.floor(s.expiresAt.getTime() / 1000) }), session: s };
}
export async function setSessionCookie(token: string, expires: Date) {
  (await cookies()).set(SESSION_COOKIE(), token, { httpOnly: true, sameSite: 'lax', secure: isHttps(), path: '/', expires });
}
export async function clearSessionCookie() { (await cookies()).set(SESSION_COOKIE(), '', { httpOnly: true, sameSite: 'lax', secure: isHttps(), path: '/', maxAge: 0 }); }

export async function authFromToken(token: string | undefined): Promise<Auth | null> {
  const claims = await openSession(token);
  if (!claims || !ObjectId.isValid(claims.sub)) return null;
  const sessions = await col('sessions'), now = new Date();
  // Expiry is checked here on every call: the TTL index only cleans up.
  const session = await sessions.findOne({ _id: sha256(claims.sid), userId: new ObjectId(claims.sub), expiresAt: { $gt: now }, lastSeenAt: { $gt: new Date(now.getTime() - IDLE) } });
  if (!session) return null;
  const user = await (await col('users')).findOne({ _id: session.userId, status: { $ne: 'anonymized' } });
  if (!user) return null;
  if (now.getTime() - session.lastSeenAt.getTime() > 10 * 60_000) await sessions.updateOne({ _id: session._id }, { $set: { lastSeenAt: now } });
  return { user, session };
}
/** Session including the MFA-pending state (used only by the MFA screens). */
export const getRawAuth = cache(async (): Promise<Auth | null> => authFromToken((await cookies()).get(SESSION_COOKIE())?.value));
export async function getAuth(): Promise<Auth | null> {
  const a = await getRawAuth();
  return a && !a.session.mfaPending ? a : null;
}
export async function requireAuth(): Promise<Auth> { return (await getAuth()) ?? fail('UNAUTHENTICATED'); }
export function assertFresh(a: Auth) {
  if (Date.now() - a.session.authAt.getTime() > REAUTH_WINDOW) fail('REAUTH_REQUIRED');
}
export const revokeSession = async (userId: ObjectId, pid: string) => (await col('sessions')).deleteOne({ userId, pid });
export const revokeAllSessions = async (userId: ObjectId, exceptId?: string) => (await col('sessions')).deleteMany({ userId, ...(exceptId ? { _id: { $ne: exceptId } } : {}) });

export async function clientIp() {
  const h = await headers();
  return (h.get('x-forwarded-for')?.split(',')[0] ?? h.get('x-real-ip') ?? 'local').trim().slice(0, 60);
}
export async function requestMeta() {
  const h = await headers();
  return { requestId: h.get('x-request-id')?.slice(0, 40) || randomToken(9), ip: await clientIp(), ua: h.get('user-agent') ?? '' };
}
