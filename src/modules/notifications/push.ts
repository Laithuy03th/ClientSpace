import 'server-only';
import * as webpush from 'web-push';
import { z } from 'zod';
import { col, type ObjectId } from '@/lib/db';
import { capabilities, env } from '@/lib/env';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import type { User } from '@/lib/schema';

/** The browser hands us a URL we will later POST to, so only the real push services are accepted (SSRF). */
const HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[\w-]+\.notify\.windows\.com$/, /^web\.push\.apple\.com$/, /^[\w-]+\.push\.apple\.com$/];
export function pushHostOk(endpoint: string) {
  try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && !u.username && HOSTS.some((h) => h.test(u.hostname)); } catch { return false; }
}
export const pushInput = z.object({ endpoint: z.string().max(600), p256dh: z.string().regex(/^[\w-]{60,120}=*$/), auth: z.string().regex(/^[\w-]{16,40}=*$/) });
export async function savePush(u: User, i: z.output<typeof pushInput>) {
  if (!capabilities().push) fail('FEATURE_UNAVAILABLE', 'Thông báo đẩy chưa được cấu hình trên hệ thống này.');
  if (u.isDemo) fail('FEATURE_UNAVAILABLE', 'Bản demo không gửi thông báo đẩy.');
  if (!pushHostOk(i.endpoint)) fail('VALIDATION_ERROR', 'Trình duyệt này dùng dịch vụ đẩy chưa được hỗ trợ.');
  const U = await col('users');
  // A browser profile shared by two accounts must only notify the one that subscribed last.
  await U.updateMany({ 'push.endpoint': i.endpoint }, { $pull: { push: { endpoint: i.endpoint } } });
  await U.updateOne({ _id: u._id }, { $push: { push: { $each: [{ ...i, at: new Date() }], $slice: -5 } } });
}
export async function dropPush(userId: ObjectId, endpoint: string) { await (await col('users')).updateOne({ _id: userId }, { $pull: { push: { endpoint } } }); }
export const pushOffInput = z.object({ endpoint: z.string().max(600), all: V.bool });
/** Lock screens are public: the payload never carries a title, a name, an amount or a project. */
export const PUSH_TEXT = { vi: 'Bạn có thông báo mới. Mở ClientSpace để xem.', en: 'You have a new notification. Open ClientSpace to read it.' };
export type Send = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, body: string) => Promise<unknown>;
const real: Send = (sub, body) => webpush.sendNotification(sub, body, { TTL: 3600, timeout: 10_000, topic: 'cs', vapidDetails: { subject: env().VAPID_SUBJECT!, publicKey: env().VAPID_PUBLIC_KEY!, privateKey: env().VAPID_PRIVATE_KEY! } });
export async function sendPush(u: User, send: Send = real) {
  let sent = 0, failed = 0;
  for (const p of u.push ?? []) {
    if (!pushHostOk(p.endpoint)) { await dropPush(u._id, p.endpoint); continue; }
    try { await send({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } }, JSON.stringify({ title: 'ClientSpace', body: PUSH_TEXT[u.locale], url: '/account/notifications' })); sent++; }
    catch (e: any) { if ([404, 410].includes(e?.statusCode)) await dropPush(u._id, p.endpoint); else failed++; }
  }
  return { sent, failed };
}
