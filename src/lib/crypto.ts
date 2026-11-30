import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from './env';
import { fail } from './errors';

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
/** Purpose-bound HMAC: a signature made for one purpose is useless for another. */
export const hmac = (purpose: string, s: string) => createHmac('sha256', purpose + ':' + env().AUTH_SECRET).update(s).digest('base64url');
export const hmacWith = (key: string, s: string) => createHmac('sha256', key).update(s).digest('hex');
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export const shortCode = (n = 8) => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(randomBytes(n), (b) => abc[b % abc.length]).join('');
};

function keys() {
  const raw = env().ENCRYPTION_KEYS;
  if (!raw) fail('PROVIDER_UNAVAILABLE', 'Máy chủ chưa cấu hình khoá mã hoá (ENCRYPTION_KEYS) nên tính năng này đang tắt.');
  return raw.split(',').map((p) => {
    const i = p.indexOf(':');
    return { v: p.slice(0, i).trim(), key: Buffer.from(p.slice(i + 1).trim(), 'base64url') };
  });
}
export function encrypt(plain: string) {
  const [k] = keys();
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k.key, iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [k.v, iv.toString('base64url'), c.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}
export function decrypt(box: string) {
  const [v, iv, tag, data] = box.split('.');
  const k = keys().find((x) => x.v === v) ?? fail('INTERNAL', 'Khoá mã hoá cũ không còn trong cấu hình.');
  const d = createDecipheriv('aes-256-gcm', k.key, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}
