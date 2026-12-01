import 'server-only';
import { hash, verify } from '@node-rs/argon2';
import { Secret, TOTP } from 'otpauth';
import { col, ObjectId, tx } from '@/lib/db';
import { capabilities, env } from '@/lib/env';
import { fail, isDup } from '@/lib/errors';
import { decrypt, encrypt, randomToken, safeEqual, sha256, shortCode } from '@/lib/crypto';
import { rateLimit, refundRate, securityEvent } from '@/lib/guard';
import type { AuthToken, PlatformRole, User } from '@/lib/schema';
import { DEFAULT_TZ } from '@/lib/time';
import { audit, stamp, track } from '@/modules/ops/events';
import { deliver } from '@/modules/notifications/email';
import { enqueue } from '@/modules/ops/jobs';

export const TERMS_VERSION = '2026-11-draft';
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const hashPassword = (p: string) => hash(p, ARGON);
// Verifying against a throwaway hash keeps "no such account" as slow as "wrong password".
let dummy: Promise<string> | null = null;
const dummyHash = () => (dummy ??= hash(randomToken(12), ARGON));
export function assertPassword(p: string) {
  if (p.length < 10) fail('VALIDATION_ERROR', undefined, { password: 'Cần ít nhất 10 ký tự.' });
  if (p.length > 200 || /^(.)\1+$/.test(p) || /^(password|matkhau|1234567890|qwertyuiop)/i.test(p)) fail('VALIDATION_ERROR', undefined, { password: 'Mật khẩu này quá dễ đoán.' });
}

export async function createUser(o: { email: string; name: string; verified: boolean; passwordHash?: string | null; locale?: 'vi' | 'en'; timezone?: string; utm?: Record<string, string>; ref?: string; isDemo?: boolean; consent?: boolean; platformRoles?: PlatformRole[] }, session?: any): Promise<User> {
  const now = new Date();
  const u: User = { _id: new ObjectId(), email: o.email.toLowerCase(), emailVerifiedAt: o.verified ? now : null, name: o.name.trim().slice(0, 80) || o.email.split('@')[0], locale: o.locale ?? 'vi', timezone: o.timezone ?? DEFAULT_TZ, theme: 'system', status: 'active', passwordHash: o.passwordHash ?? null, mfa: null, platformRoles: o.platformRoles ?? [], isDemo: !!o.isDemo, referralCode: shortCode(8), consents: o.consent ? [{ doc: 'terms', version: TERMS_VERSION, at: now }] : [], utm: o.utm, ...stamp() };
  await (await col('users')).insertOne(u, { session });
  if (!o.isDemo) {
    if (o.ref) await registerReferral(u, o.ref);
    await track('signup', { userId: u._id, once: true, props: o.utm });
  }
  return u;
}
/** A referral is only recorded here; the reward waits for a confirmed payment (modules/billing). */
async function registerReferral(u: User, code: string) {
  const ref = await (await col('users')).findOne({ referralCode: code.toUpperCase(), isDemo: { $ne: true } });
  if (!ref || ref.email === u.email) return;
  try { await (await col('referrals')).insertOne({ referrerId: ref._id, referredId: u._id, status: 'signed_up', ...stamp() } as any); await (await col('users')).updateOne({ _id: u._id }, { $set: { referredBy: ref._id } }); } catch (e) { if (!isDup(e)) throw e; }
}

// ── One-time tokens (hash at rest, expiry checked on use, single use) ───────
export async function issueToken(type: AuthToken['type'], email: string, ttlMs: number, o: { userId?: ObjectId; data?: Record<string, unknown> } = {}) {
  const token = randomToken(32), now = new Date();
  await (await col('authTokens')).insertOne({ _id: sha256(token), type, email, userId: o.userId, data: o.data, createdAt: now, usedAt: null, expiresAt: new Date(now.getTime() + ttlMs) });
  return token;
}
export async function consumeToken(type: AuthToken['type'], token: string) {
  const t = await (await col('authTokens')).findOneAndUpdate({ _id: sha256(String(token)), type, usedAt: null, expiresAt: { $gt: new Date() } }, { $set: { usedAt: new Date() } }, { returnDocument: 'after' });
  return t ?? fail('VALIDATION_ERROR', 'Link đã hết hạn hoặc đã được dùng. Hãy yêu cầu link mới.');
}
const link = (path: string) => env().APP_URL.replace(/\/$/, '') + path;
const safeNext = (n?: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : '');
export { safeNext };

function needEmail() { if (!capabilities().email) fail('PROVIDER_UNAVAILABLE', 'Máy chủ chưa cấu hình gửi email nên chưa thể dùng cách này. Hãy đăng nhập bằng nhà cung cấp khác.'); }

export async function signUp(i: { email: string; name: string; password: string; ref?: string; utm?: Record<string, string>; next?: string }, ip: string) {
  if (!capabilities().password) fail('FEATURE_UNAVAILABLE', 'Đăng ký bằng mật khẩu đang tắt.');
  needEmail(); assertPassword(i.password);
  await rateLimit('signup', ip, 8, 3_600_000);
  const existing = await (await col('users')).findOne({ email: i.email });
  if (existing) {
    await hashPassword(i.password);
    await rateLimit('signup_mail', i.email, 3, 3_600_000);
    if (existing.emailVerifiedAt) await deliver({ to: i.email, template: 'account_exists', data: { url: link('/login') } });
    else await sendVerification(existing, i.next);
    return;
  }
  const passwordHash = await hashPassword(i.password);
  let u: User;
  try { u = await createUser({ email: i.email, name: i.name, verified: false, passwordHash, consent: true, ref: i.ref, utm: i.utm }); }
  catch (e) { if (isDup(e)) return; throw e; }
  await sendVerification(u, i.next);
}
export async function sendVerification(u: User, next?: string) {
  needEmail();
  await rateLimit('verify_mail', u.email, 4, 3_600_000);
  const t = await issueToken('verify_email', u.email, 24 * 3_600_000, { userId: u._id });
  await deliver({ to: u.email, template: 'verify_email', locale: u.locale, data: { email: u.email, url: link('/verify-email?token=' + t + (safeNext(next) ? '&next=' + encodeURIComponent(safeNext(next)) : '')) } });
}
export async function verifyEmail(token: string) {
  const t = await consumeToken('verify_email', token);
  const r = await (await col('users')).findOneAndUpdate({ _id: t.userId, email: t.email }, { $set: { emailVerifiedAt: new Date(), updatedAt: new Date() } }, { returnDocument: 'after' });
  return r ?? fail('NOT_FOUND');
}
export async function passwordLogin(i: { email: string; password: string }, ip: string) {
  if (!capabilities().password) fail('FEATURE_UNAVAILABLE', 'Đăng nhập bằng mật khẩu đang tắt.');
  await rateLimit('login_ip', ip, 40, 900_000);
  await rateLimit('login_email', i.email, 10, 900_000);
  const u = await (await col('users')).findOne({ email: i.email, status: { $ne: 'anonymized' } });
  const ok = await verify(u?.passwordHash || (await dummyHash()), i.password).catch(() => false);
  if (!u || !u.passwordHash || !ok) {
    await securityEvent('login_failed', sha256(i.email).slice(0, 16), {}, { userId: u?._id });
    fail('VALIDATION_ERROR', 'Email hoặc mật khẩu chưa đúng.');
  }
  if (!u!.emailVerifiedAt) {
    if (capabilities().email) await sendVerification(u!).catch(() => {});
    fail('VALIDATION_ERROR', 'Email chưa được xác minh. Chúng tôi đã gửi lại thư xác minh, hãy kiểm tra hộp thư.');
  }
  await refundRate('login_email', i.email, 900_000); await refundRate('login_ip', ip, 900_000);
  return u!;
}
export async function requestReset(email: string, ip: string) {
  needEmail();
  await rateLimit('reset_ip', ip, 10, 3_600_000); await rateLimit('reset', email, 3, 3_600_000);
  const u = await (await col('users')).findOne({ email, status: 'active' });
  // Same response either way: never confirm whether the address has an account.
  if (u) { const t = await issueToken('reset', email, 30 * 60_000, { userId: u._id }); await deliver({ to: email, template: 'reset', locale: u.locale, data: { url: link('/reset-password?token=' + t) } }); }
}
export async function resetPassword(token: string, password: string) {
  assertPassword(password);
  const t = await consumeToken('reset', token), passwordHash = await hashPassword(password);
  const u = (await (await col('users')).findOneAndUpdate({ _id: t.userId, email: t.email }, { $set: { passwordHash, emailVerifiedAt: new Date(), updatedAt: new Date() } }, { returnDocument: 'after' })) ?? fail('NOT_FOUND');
  await (await col('sessions')).deleteMany({ userId: u._id });
  await audit({ scope: 'user', actorId: u._id, actorName: u.name, action: 'auth.password_reset', target: String(u._id) });
  return u;
}
export async function requestMagic(email: string, ip: string, next?: string) {
  needEmail();
  await rateLimit('magic_ip', ip, 10, 3_600_000); await rateLimit('magic', email, 4, 3_600_000);
  const u = await (await col('users')).findOne({ email, status: 'active' });
  if (!u) return;
  const t = await issueToken('magic', email, 15 * 60_000, { userId: u._id });
  await deliver({ to: email, template: 'magic', locale: u.locale, data: { url: link('/magic?token=' + t + (safeNext(next) ? '&next=' + encodeURIComponent(safeNext(next)) : '')) } });
}
export async function consumeMagic(token: string) {
  const t = await consumeToken('magic', token);
  // Clicking a link sent to the address proves control of it.
  return (await (await col('users')).findOneAndUpdate({ _id: t.userId, email: t.email, status: 'active' }, { $set: { emailVerifiedAt: new Date() } }, { returnDocument: 'after' })) ?? fail('NOT_FOUND');
}

// ── OAuth / OIDC identities ────────────────────────────────────────────────
export interface ProviderIdentity { provider: string; subject: string; email: string; emailVerified: boolean; name: string }
export type OAuthOutcome = { user: User; isNew: boolean };
/**
 * Linking policy (AUTH-07): a known (provider, subject) signs in. An unknown one never attaches itself to an
 * existing account because the e-mail matches; the owner must sign in first and link from account settings.
 */
export async function resolveIdentity(p: ProviderIdentity, o: { linkTo?: ObjectId | null; ref?: string; utm?: Record<string, string> } = {}): Promise<OAuthOutcome> {
  const accounts = await col('authAccounts'), users = await col('users');
  const acc = await accounts.findOne({ provider: p.provider, subject: p.subject });
  if (o.linkTo) {
    if (acc && String(acc.userId) !== String(o.linkTo)) fail('CONFLICT', 'Tài khoản này đã liên kết với người dùng khác.');
    if (!acc) await accounts.insertOne({ userId: o.linkTo, provider: p.provider, subject: p.subject, email: p.email, emailVerified: p.emailVerified, ...stamp() } as any);
    const user = (await users.findOne({ _id: o.linkTo })) ?? fail('NOT_FOUND');
    await audit({ scope: 'user', actorId: user._id, actorName: user.name, action: 'auth.provider_linked', target: p.provider });
    return { user, isNew: false };
  }
  if (acc) return { user: (await users.findOne({ _id: acc.userId, status: { $ne: 'anonymized' } })) ?? fail('NOT_FOUND'), isNew: false };
  if (!p.emailVerified) fail('FORBIDDEN', 'Nhà cung cấp chưa xác minh email của bạn. Hãy xác minh ở đó rồi đăng nhập lại.');
  if (await users.findOne({ email: p.email })) {
    await securityEvent('link_blocked', p.provider);
    fail('CONFLICT', 'Email này đã có tài khoản. Đăng nhập bằng cách bạn đã dùng trước đây, rồi liên kết thêm ở trang Tài khoản.');
  }
  const user = await createUser({ email: p.email, name: p.name, verified: true, consent: true, ref: o.ref, utm: o.utm });
  await accounts.insertOne({ userId: user._id, provider: p.provider, subject: p.subject, email: p.email, emailVerified: true, ...stamp() } as any);
  return { user, isNew: true };
}

// ── MFA ─────────────────────────────────────────────────────────────────────
const totp = (secret: string, email: string) => new TOTP({ issuer: 'ClientSpace', label: email, secret: Secret.fromBase32(secret), digits: 6, period: 30 });
export async function startMfa(u: User) {
  if (u.mfa?.enabledAt) fail('CONFLICT', 'Xác thực hai bước đang bật.');
  const secret = new Secret({ size: 20 }).base32;
  await (await col('users')).updateOne({ _id: u._id }, { $set: { mfa: { secretEnc: encrypt(secret), enabledAt: null } } });
  return { secret, uri: totp(secret, u.email).toString() };
}
async function checkTotp(u: User, code: string) {
  if (!u.mfa) return false;
  const secret = decrypt(u.mfa.secretEnc), step = Math.floor(Date.now() / 30_000);
  const delta = totp(secret, u.email).validate({ token: code.replace(/\s/g, ''), window: 1 });
  if (delta === null) return false;
  // A code can be spent once, even inside its validity window.
  const r = await (await col('users')).updateOne({ _id: u._id, $or: [{ 'mfa.lastStep': { $exists: false } }, { 'mfa.lastStep': { $lt: step + delta } }] }, { $set: { 'mfa.lastStep': step + delta } });
  return r.modifiedCount === 1;
}
export async function enableMfa(u: User, code: string) {
  await rateLimit('mfa', String(u._id), 10, 900_000);
  if (!(await checkTotp(u, code))) fail('VALIDATION_ERROR', undefined, { code: 'Mã chưa đúng.' });
  await (await col('users')).updateOne({ _id: u._id }, { $set: { 'mfa.enabledAt': new Date() } });
  await audit({ scope: 'user', actorId: u._id, actorName: u.name, action: 'auth.mfa_enabled', target: String(u._id) });
  return newRecoveryCodes(u);
}
export async function newRecoveryCodes(u: User) {
  const codes = Array.from({ length: 10 }, () => shortCode(5) + '-' + shortCode(5)), c = await col('recoveryCodes');
  await tx(async (s) => { await c.deleteMany({ userId: u._id }, { session: s }); await c.insertMany(codes.map((x) => ({ _id: new ObjectId(), userId: u._id, hash: sha256(x), usedAt: null, ...stamp() })), { session: s }); });
  return codes;
}
export async function disableMfa(u: User) {
  await (await col('users')).updateOne({ _id: u._id }, { $set: { mfa: null } });
  await (await col('recoveryCodes')).deleteMany({ userId: u._id });
  await audit({ scope: 'user', actorId: u._id, actorName: u.name, action: 'auth.mfa_disabled', target: String(u._id) });
}
export async function verifyMfa(u: User, code: string) {
  await rateLimit('mfa', String(u._id), 10, 900_000);
  const clean = code.trim().toUpperCase();
  if (/^\d{6}$/.test(clean.replace(/\s/g, ''))) { if (await checkTotp(u, clean)) return 'totp' as const; }
  else {
    const r = await (await col('recoveryCodes')).updateOne({ userId: u._id, hash: sha256(clean), usedAt: null }, { $set: { usedAt: new Date() } });
    if (r.modifiedCount) { await audit({ scope: 'user', actorId: u._id, actorName: u.name, action: 'auth.recovery_code_used', target: String(u._id) }); return 'recovery' as const; }
  }
  await securityEvent('mfa_failed', String(u._id), {}, { userId: u._id });
  return fail('VALIDATION_ERROR', undefined, { code: 'Mã chưa đúng hoặc đã dùng.' });
}
export async function passwordMatches(u: User, p: string) {
  await rateLimit('reauth', String(u._id), 8, 900_000);
  return !!u.passwordHash && verify(u.passwordHash, p).catch(() => false);
}

// ── Account lifecycle ───────────────────────────────────────────────────────
export async function requestEmailChange(u: User, email: string) {
  needEmail();
  await rateLimit('change_email', String(u._id), 3, 3_600_000);
  if (await (await col('users')).findOne({ email })) return; // same answer as success: no enumeration
  const t = await issueToken('change_email', email, 3_600_000, { userId: u._id, data: { from: u.email } });
  await deliver({ to: email, template: 'change_email', locale: u.locale, data: { email, url: link('/verify-email?change=1&token=' + t) } });
}
export async function confirmEmailChange(token: string) {
  const t = await consumeToken('change_email', token);
  try {
    const u = (await (await col('users')).findOneAndUpdate({ _id: t.userId, email: String(t.data?.from) }, { $set: { email: t.email, emailVerifiedAt: new Date(), updatedAt: new Date() } }, { returnDocument: 'after' })) ?? fail('CONFLICT');
    await audit({ scope: 'user', actorId: u._id, actorName: u.name, action: 'auth.email_changed', target: String(u._id) });
    return u;
  } catch (e) { if (isDup(e)) fail('CONFLICT', 'Email này đang được dùng.'); throw e; }
}
export async function requestDeletion(u: User) {
  const owned = await (await col('workspaces')).countDocuments({ ownerId: u._id, status: { $nin: ['closed'] } });
  if (owned) fail('CONFLICT', 'Bạn đang sở hữu ' + owned + ' workspace. Hãy chuyển quyền sở hữu hoặc đóng workspace trước.');
  const at = new Date(Date.now() + 14 * 86_400_000);
  await (await col('users')).updateOne({ _id: u._id }, { $set: { status: 'deletion_requested', deletionAt: at } });
  await enqueue('user.anonymize', { userId: String(u._id) }, { runAt: at, dedupeKey: 'user.anonymize:' + String(u._id) + ':' + at.getTime() });
  await audit({ scope: 'user', actorId: u._id, actorName: u.name, action: 'user.deletion_requested', target: String(u._id) });
  return at;
}
/** Everything keyed to this person across workspaces, without other people's data and without any credential. */
export async function personalExport(u: User) {
  const w = { userId: u._id }, ws = async (ids: ObjectId[]) => new Map((await (await col('workspaces')).find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray()).map((x) => [String(x._id), x.name]));
  const members = await (await col('memberships')).find(w).toArray(), contacts = await (await col('clientContacts')).find(w).toArray(), names = await ws([...members, ...contacts].map((m) => m.workspaceId));
  const comments = await (await col('comments')).find({ 'author.userId': u._id }, { projection: { body: 1, createdAt: 1, workspaceId: 1 } }).sort({ createdAt: -1 }).limit(5000).toArray();
  const decisions = await (await col('reviewDecisions')).find(w, { projection: { decision: 1, note: 1, createdAt: 1 } }).limit(5000).toArray();
  const times = await (await col('timeEntries')).find(w, { projection: { startedAt: 1, endedAt: 1, note: 1 } }).limit(5000).toArray();
  await audit({ scope: 'user', actorId: u._id, actorName: u.name, action: 'user.data_exported', target: String(u._id) });
  return {
    schema: 1, at: new Date().toISOString(), profile: { name: u.name, email: u.email, locale: u.locale, timezone: u.timezone, createdAt: u.createdAt, consents: u.consents ?? [], preferences: u.prefs ?? null },
    signIn: (await (await col('authAccounts')).find(w).toArray()).map((a) => ({ provider: a.provider, email: a.email })), sessions: (await (await col('sessions')).find(w).toArray()).map((x) => ({ device: x.ua, createdAt: x.createdAt, lastSeenAt: x.lastSeenAt })),
    memberships: members.map((m) => ({ workspace: names.get(String(m.workspaceId)) ?? '', role: m.role, status: m.status })), clientOf: contacts.map((c) => ({ studio: names.get(String(c.workspaceId)) ?? '', name: c.name, email: c.email, phone: c.phone ?? '', status: c.status })),
    comments: comments.map((c) => ({ at: c.createdAt, text: c.body })), decisions: decisions.map((d) => ({ at: d.createdAt, decision: d.decision, note: d.note })), time: times.map((x: any) => ({ from: x.startedAt, to: x.endedAt, note: x.note })),
  };
}
export async function cancelDeletion(u: User) {
  await (await col('users')).updateOne({ _id: u._id, status: 'deletion_requested' }, { $set: { status: 'active', deletionAt: null } });
}
/** Keeps authored history readable (name → "Người dùng đã xoá") but removes identity and every way back in. */
export async function anonymize(userId: ObjectId) {
  const users = await col('users');
  const u = await users.findOne({ _id: userId, status: 'deletion_requested', deletionAt: { $lte: new Date() } });
  if (!u) return false;
  if (await (await col('workspaces')).countDocuments({ ownerId: userId, status: { $ne: 'closed' } })) return false;
  await tx(async (s) => {
    const o = { session: s };
    await users.updateOne({ _id: userId }, { $set: { email: 'deleted+' + String(userId) + '@invalid', name: 'Người dùng đã xoá', emailVerifiedAt: null, passwordHash: null, mfa: null, avatarAssetId: null, status: 'anonymized', consents: [], updatedAt: new Date() }, $unset: { push: '', utm: '', calToken: '', prefs: '' } }, o);
    await (await col('authAccounts')).deleteMany({ userId }, o);
    await (await col('sessions')).deleteMany({ userId }, o);
    await (await col('recoveryCodes')).deleteMany({ userId }, o);
    await (await col('memberships')).updateMany({ userId, status: { $ne: 'left' } }, { $set: { status: 'left' } }, o);
    await (await col('clientContacts')).updateMany({ userId }, { $set: { status: 'revoked', userId: null } }, o);
    await (await col('notifications')).deleteMany({ userId }, o);
  });
  return true;
}
export { safeEqual };
