import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SMTPServer } from 'smtp-server';
import { CompactEncrypt, SignJWT, UnsecuredJWT } from 'jose';
import { hkdfSync } from 'node:crypto';
import { boot, code, col, key, mkUser, userOf } from './helpers';
import { authFromToken, createSession, revokeAllSessions, revokeSession } from '@/lib/session';
import { openSession, sealSession } from '@/lib/jwt';
import { env } from '@/lib/env';
import { sha256 } from '@/lib/crypto';
import { redact } from '@/lib/log';
import * as A from '@/modules/auth/service';
import { deliver } from '@/modules/notifications/email';
import { closeSmtp, sendSmtp, verifySmtp } from '@/modules/notifications/smtp';

// A real SMTP conversation against a local server. It proves our client side, not any provider's deliverability.
const box: { from: string; to: string[]; raw: string }[] = [];
let smtp: SMTPServer;
beforeAll(async () => {
  smtp = new SMTPServer({
    authOptional: false, allowInsecureAuth: true, disabledCommands: ['STARTTLS'],
    onAuth: (a, _s, cb) => (a.username === 'mailer' && a.password === 'mail-pass-test' ? cb(null, { user: 'mailer' }) : cb(Object.assign(new Error('Invalid login'), { responseCode: 535 }))),
    onRcptTo: (a, _s, cb) => (a.address.startsWith('bounce') ? cb(Object.assign(new Error('5.1.1 No such user here'), { responseCode: 550 })) : a.address.startsWith('busy') ? cb(Object.assign(new Error('4.3.2 try later'), { responseCode: 451 })) : cb()),
    onData: (st, s, cb) => { let raw = ''; st.on('data', (c) => (raw += c)); st.on('end', () => { box.push({ from: (s.envelope.mailFrom as any).address, to: s.envelope.rcptTo.map((r) => r.address), raw }); cb(); }); },
  });
  await new Promise<void>((ok) => smtp.listen(0, '127.0.0.1', ok));
  Object.assign(env(), { EMAIL_PROVIDER: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: (smtp.server.address() as any).port, SMTP_USER: 'mailer', SMTP_PASS: 'mail-pass-test', SMTP_SECURE: false, EMAIL_FROM: 'ClientSpace <no-reply@clientspace.test>' });
  await boot();
});
afterAll(async () => { closeSmtp(); await new Promise<void>((ok) => smtp.close(() => ok())); });
const body = (raw: string) => Buffer.from(raw.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_m, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');
const decoded = (raw: string) => body(raw) + raw.split(/\r?\n\r?\n/).map((p) => { try { return Buffer.from(p.replace(/\s/g, ''), 'base64').toString('utf8'); } catch { return ''; } }).join('');
const linkIn = (raw: string) => /https?:\/\/[^\s"<]+/.exec(decoded(raw).replace(/&amp;/g, '&'))![0];

describe('encrypted JWT session', () => {
  it('is a JWE whose claims are unreadable, tied to a live session row', async () => {
    const u = await mkUser(), { token, session } = await createSession(u._id, { ua: 'Edge' });
    expect(token.split('.')).toHaveLength(5); // JWE, not a readable 3-part JWT
    const head = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString()); expect(head).toEqual({ alg: 'dir', enc: 'A256GCM', cty: 'JWT' });
    for (const part of token.split('.')) expect(Buffer.from(part, 'base64url').toString('latin1')).not.toContain(String(u._id));
    expect(String((await authFromToken(token))!.user._id)).toBe(String(u._id));
    const c = (await openSession(token))!; expect(session._id).toBe(sha256(c.sid)); expect(JSON.stringify(await (await col('sessions')).findOne({ _id: session._id }))).not.toContain(c.sid);
    expect(redact('cookie ' + token)).not.toContain(token.slice(40, 80));
  });
  it('rejects tampering, forged, unsigned, plain-signed, wrong-audience and expired tokens', async () => {
    const u = await mkUser(), { token } = await createSession(u._id), p = token.split('.');
    for (let i = 0; i < 5; i++) { const q = [...p]; q[i] = q[i] ? (q[i][0] === 'A' ? 'B' : 'A') + q[i].slice(1) : 'AAAA'; expect(await authFromToken(q.join('.'))).toBeNull(); }
    const claims = { sid: 'x'.repeat(43) }, now = Math.floor(Date.now() / 1000), k = (pur: string, s: string) => new Uint8Array(hkdfSync('sha256', s, 'clientspace', pur, 32)), secret = env().JWT_SECRET ?? env().AUTH_SECRET;
    expect(await authFromToken(new UnsecuredJWT(claims).setSubject(String(u._id)).setExpirationTime(now + 999).encode())).toBeNull();
    const sign = (s: string, aud: string, exp: number) => new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setSubject(String(u._id)).setIssuer(env().APP_URL).setAudience(aud).setIssuedAt(exp - 100).setExpirationTime(exp).sign(k('jwt-sign-v1', s)), wrap = async (jws: string, s: string) => new CompactEncrypt(new TextEncoder().encode(jws)).setProtectedHeader({ alg: 'dir', enc: 'A256GCM' }).encrypt(k('jwt-encrypt-v1', s));
    expect(await openSession(await wrap(await sign(secret, 'clientspace-session', now + 500), secret))).not.toBeNull(); // the helper itself is right
    expect(await openSession(await sign(secret, 'clientspace-session', now + 500))).toBeNull();
    expect(await openSession(await wrap(await sign('attacker-secret-attacker-secret-00', 'clientspace-session', now + 500), 'attacker-secret-attacker-secret-00'))).toBeNull();
    expect(await openSession(await wrap(await sign(secret, 'other', now + 500), secret))).toBeNull();
    expect(await openSession(await wrap(await sign(secret, 'clientspace-session', now - 60), secret))).toBeNull();
    // Correctly encrypted and signed, but for a session that does not exist: still nobody.
    expect(await authFromToken(await sealSession({ sub: String(u._id), sid: 'never-issued', exp: now + 500 }))).toBeNull();
    for (const x of [undefined, '', 'a', 'a.b.c', 'x'.repeat(5000)]) expect(await authFromToken(x)).toBeNull();
  });
  it('a token cannot be re-pointed at another user; revocation and expiry are immediate', async () => {
    const a = await mkUser(), b = await mkUser(), s = await createSession(a._id), c = (await openSession(s.token))!;
    expect(await authFromToken(await sealSession({ ...c, sub: String(b._id) }))).toBeNull();
    const s2 = await createSession(a._id); await revokeSession(a._id, s2.session.pid); expect(await authFromToken(s2.token)).toBeNull(); expect(await openSession(s2.token)).not.toBeNull();
    await (await col('sessions')).updateOne({ _id: s.session._id }, { $set: { expiresAt: new Date(Date.now() - 1) } }); expect(await authFromToken(s.token)).toBeNull();
    const s3 = await createSession(a._id), s4 = await createSession(a._id); await revokeAllSessions(a._id, s4.session._id); expect(await authFromToken(s3.token)).toBeNull(); expect(await authFromToken(s4.token)).not.toBeNull();
  });
  it('keys rotate without signing everyone out, and an old key stops working once removed', async () => {
    const u = await mkUser(), e = env() as any, s = await createSession(u._id);
    Object.assign(e, { JWT_SECRET: 'new-jwt-secret-new-jwt-secret-0001', JWT_SECRET_PREVIOUS: e.AUTH_SECRET }); expect(await authFromToken(s.token)).not.toBeNull();
    const n = await createSession(u._id); e.JWT_SECRET_PREVIOUS = undefined; expect(await authFromToken(s.token)).toBeNull(); expect(await authFromToken(n.token)).not.toBeNull();
    e.JWT_SECRET = undefined;
  });
});

describe('register and sign in, e-mail over SMTP', () => {
  it('register → SMTP mail → verify → sign in; password stored only as argon2id', async () => {
    const email = 'dangky' + Date.now() + '@test.local', n = box.length;
    await A.signUp({ email, name: 'Người Đăng Ký', password: 'mot-mat-khau-dai-123' }, '1.2.3.4');
    const u = (await (await col('users')).findOne({ email }))!; expect(u.passwordHash).toMatch(/^\$argon2id\$/); expect(JSON.stringify(u)).not.toContain('mot-mat-khau-dai-123');
    const m = box.slice(n).find((x) => x.to.includes(email))!; expect(m.from).toBe('no-reply@clientspace.test'); expect(m.raw).toMatch(/Auto-Submitted: auto-generated/i); expect(m.raw).not.toContain('mot-mat-khau-dai-123');
    expect(await code(A.passwordLogin({ email, password: 'mot-mat-khau-dai-123' }, '1.2.3.4'))).toBe('VALIDATION_ERROR'); // not verified yet
    const url = new URL(linkIn(m.raw)); expect(url.origin).toBe(new URL(env().APP_URL).origin); const t = url.searchParams.get('token')!;
    expect(JSON.stringify(await (await col('authTokens')).find({ email }).toArray())).not.toContain(t); // hashed at rest
    await A.verifyEmail(t); expect(await code(A.verifyEmail(t))).not.toBe('OK');
    expect(await code(A.passwordLogin({ email, password: 'sai-mat-khau-0000' }, '1.2.3.4'))).toBe('VALIDATION_ERROR');
    const ok = await A.passwordLogin({ email, password: 'mot-mat-khau-dai-123' }, '1.2.3.4'), s = await createSession(ok._id); expect((await authFromToken(s.token))!.user.email).toBe(email);
    // Reset over SMTP revokes the running session.
    const k = box.length; await A.requestReset(email, '1.2.3.4'); const r = new URL(linkIn(box.slice(k).find((x) => x.to.includes(email))!.raw)).searchParams.get('token')!; await A.resetPassword(r, 'mat-khau-moi-456-xyz'); expect(await authFromToken(s.token)).toBeNull(); expect(await code(A.passwordLogin({ email, password: 'mat-khau-moi-456-xyz' }, '1.2.3.4'))).toBe('OK');
  });
  it('reports what the server really did: accepted, bounced, busy, bad credentials, unreachable, insecure', async () => {
    const send = (to: string, k = key()) => deliver({ to, template: 'notify', data: { title: 'Xin chào có dấu', body: 'Nội dung', url: 'http://localhost:3999/a', portal: '' }, dedupeKey: k });
    const k = key(), n = box.length; expect(await send('a@test.local', k)).toBe('sent'); expect(await send('a@test.local', k)).toBe('sent'); expect(box.length).toBe(n + 1);
    const row = (await (await col('emailDeliveries')).findOne({ dedupeKey: k }))!; expect(row.status).toBe('sent'); expect(row.providerId).toContain('@clientspace.test'); expect(decoded(box[n].raw)).toContain('Nội dung');
    expect(await send('bounce1@test.local')).toBe('suppressed'); expect(await (await col('emailSuppressions')).findOne({ _id: 'bounce1@test.local' })).toBeTruthy(); const before = box.length; expect(await send('bounce1@test.local')).toBe('suppressed'); expect(box.length).toBe(before);
    expect(await code(send('busy1@test.local'))).toBe('PROVIDER_UNAVAILABLE'); expect(await (await col('emailSuppressions')).findOne({ _id: 'busy1@test.local' })).toBeNull();
    const e = env() as any; expect((await verifySmtp()).ok).toBe(true);
    e.SMTP_PASS = 'sai'; expect(await verifySmtp()).toEqual({ ok: false, error: 'EAUTH' }); const bad = key(); expect(await code(send('c@test.local', bad))).toBe('PROVIDER_UNAVAILABLE'); const f = (await (await col('emailDeliveries')).findOne({ dedupeKey: bad }))!; expect([f.status, f.error]).toEqual(['failed', 'SMTP_AUTH']); expect(JSON.stringify(f)).not.toContain('mail-pass'); expect(await (await col('emailSuppressions')).findOne({ _id: 'c@test.local' })).toBeNull(); e.SMTP_PASS = 'mail-pass-test';
    const port = e.SMTP_PORT; e.SMTP_PORT = 1; expect((await sendSmtp({ to: 'd@test.local', subject: 's', text: 't', html: 'h', dedupeKey: key() })).ok).toBe(false); e.SMTP_PORT = port;
    // Outside a local environment a server without TLS is refused before the password is sent.
    e.APP_ENV = 'staging'; const r = await sendSmtp({ to: 'e@test.local', subject: 's', text: 't', html: 'h', dedupeKey: key() }); expect(r).toMatchObject({ ok: false, error: 'SMTP_TLS' }); e.APP_ENV = 'local';
    // Retrying a failed message later succeeds once.
    expect(await send('c@test.local', bad)).toBe('sent');
  });
  it('header injection through a subject or address cannot add recipients', async () => {
    const n = box.length; await sendSmtp({ to: 'ok@test.local', subject: 'Chào\r\nBcc: evil@test.local', text: 't', html: 'h', dedupeKey: key() });
    expect(box.length).toBe(n + 1); expect(box[n].to).toEqual(['ok@test.local']); expect(box[n].raw).not.toMatch(/^Bcc:/mi);
    expect(await (await userOf((await mkUser())._id)).email).toContain('@');
  });
});
