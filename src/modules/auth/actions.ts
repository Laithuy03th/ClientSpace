'use server';
import { z } from 'zod';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { col, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import { publicAction, userAction, type ActionResult } from '@/lib/action';
import * as V from '@/lib/validate';
import { isHttps } from '@/lib/env';
import { assertFresh, clearSessionCookie, createSession, getRawAuth, requestMeta, revokeAllSessions, revokeSession, setSessionCookie } from '@/lib/session';
import { NOTIFY_TYPES, ESSENTIAL, type NotifyType } from '@/modules/ops/notify-types';
import { audit } from '@/modules/ops/events';
import { randomToken } from '@/lib/crypto';
import * as A from './service';
import type { User } from '@/lib/schema';
import { assertOrigin, rateLimit } from '@/lib/guard';
import { dropPush, pushInput, pushOffInput, savePush } from '@/modules/notifications/push';
import { headers } from 'next/headers';

async function signIn(u: User, ua: string, next?: string): Promise<string> {
  const mfa = !!u.mfa?.enabledAt;
  const { token, session } = await createSession(u._id, { ua, mfaPending: mfa });
  await setSessionCookie(token, session.expiresAt);
  const to = A.safeNext(next) || '/app';
  return mfa ? '/login/mfa?next=' + encodeURIComponent(to) : to;
}
const creds = { email: V.email, password: z.string().min(1, 'Nhập mật khẩu.').max(200) };
export const loginAction = publicAction(z.object({ ...creds, next: V.optStr(300) }), async function login(i, m) {
  return { redirectTo: await signIn(await A.passwordLogin(i, m.ip), m.ua, i.next) };
});
export const signupAction = publicAction(z.object({ ...creds, name: V.str(80, 2), terms: V.bool.refine((v) => v, 'Cần đồng ý điều khoản để tạo tài khoản.'), next: V.optStr(300), ref: V.optStr(20) }), async function signup(i, m) {
  const utm = JSON.parse((await cookies()).get('cs_utm')?.value ?? '{}');
  const { cleanUtm } = await import('@/modules/admin/service');
  await A.signUp({ ...i, ref: i.ref || (await cookies()).get('cs_ref')?.value, utm: cleanUtm(new URLSearchParams(utm).toString()) }, m.ip);
  return { redirectTo: '/signup/check-email' };
});
export const verifyEmailAction = publicAction(z.object({ token: V.str(80), next: V.optStr(300), change: V.optStr(2) }), async function verifyEmail(i, m) {
  if (i.change) { await A.confirmEmailChange(i.token); return { message: 'Đã đổi email', redirectTo: '/account' }; }
  const u = await A.verifyEmail(i.token);
  return { message: 'Email đã được xác minh', redirectTo: await signIn(u, m.ua, i.next) };
});
export const forgotAction = publicAction(z.object({ email: V.email }), async function forgot(i, m) { await A.requestReset(i.email, m.ip); return { message: 'Nếu email có tài khoản, thư đặt lại mật khẩu đang được gửi.' }; });
export const resetAction = publicAction(z.object({ token: V.str(80), password: creds.password }), async function reset(i) { await A.resetPassword(i.token, i.password); return { message: 'Đã đặt mật khẩu mới. Mọi phiên cũ đã đăng xuất.', redirectTo: '/login' }; });
export const magicRequestAction = publicAction(z.object({ email: V.email, next: V.optStr(300) }), async function magicRequest(i, m) { await A.requestMagic(i.email, m.ip, i.next); return { message: 'Nếu email có tài khoản, link đăng nhập đang được gửi.' }; });
export const magicUseAction = publicAction(z.object({ token: V.str(80), next: V.optStr(300) }), async function magicUse(i, m) { return { redirectTo: await signIn(await A.consumeMagic(i.token), m.ua, i.next) }; });
export const mfaAction = publicAction(z.object({ code: V.str(20, 6), next: V.optStr(300) }), async function mfa(i) {
  const a = (await getRawAuth()) ?? fail('UNAUTHENTICATED');
  await A.verifyMfa(a.user, i.code);
  await (await col('sessions')).updateOne({ _id: a.session._id }, { $set: { mfaPending: false, authAt: new Date() } });
  return { redirectTo: A.safeNext(i.next) || '/app' };
});
export async function logoutAction() {
  const a = await getRawAuth();
  if (a) await revokeSession(a.user._id, a.session.pid);
  await clearSessionCookie();
  redirect('/login');
}
export const revokeSessionAction = userAction(z.object({ pid: V.str(40) }), async function revoke(a, i) { await revokeSession(a.user._id, i.pid); return { message: 'Đã đăng xuất phiên đó' }; });
export const revokeOthersAction = userAction(z.object({}), async function revokeOthers(a) { await revokeAllSessions(a.user._id, a.session._id); return { message: 'Đã đăng xuất mọi phiên khác' }; });
export const reauthAction = userAction(z.object({ password: V.optStr(200), code: V.optStr(20) }), async function reauth(a, i) {
  if (a.user.isDemo) { /* demo identities have no credentials and hold no real data */ }
  else if (i.code && a.user.mfa?.enabledAt) await A.verifyMfa(a.user, i.code);
  else if (!i.password || !(await A.passwordMatches(a.user, i.password))) fail('VALIDATION_ERROR', undefined, { password: 'Chưa đúng. Thử lại.' });
  await (await col('sessions')).updateOne({ _id: a.session._id }, { $set: { authAt: new Date() } });
});
const prefHour = V.optInt(0, 23);
export const profileAction = userAction(z.object({ name: V.str(80, 2), locale: z.enum(['vi', 'en']), timezone: V.tz, theme: z.enum(['light', 'dark', 'system']), avatarAssetId: V.optId }), async function profile(a, i) {
  let avatarAssetId = a.user.avatarAssetId ?? null;
  if (i.avatarAssetId) avatarAssetId = (await (await col('mediaAssets')).findOne({ _id: oid(i.avatarAssetId), ownerId: a.user._id, purpose: 'avatar', status: 'ready' }))?._id ?? avatarAssetId;
  await (await col('users')).updateOne({ _id: a.user._id }, { $set: { name: i.name, locale: i.locale, timezone: i.timezone, theme: i.theme, avatarAssetId, updatedAt: new Date() } });
  return { message: 'Đã lưu hồ sơ' };
});
export const prefsAction = userAction(z.object({ app: V.list(30), email: V.list(30), digest: z.enum(['off', 'daily', 'weekly']), quietFrom: prefHour, quietTo: prefHour }), async function prefs(a, i) {
  const pick = (on: string[]) => Object.fromEntries((Object.keys(NOTIFY_TYPES) as NotifyType[]).filter((t) => !ESSENTIAL.includes(t)).map((t) => [t, on.includes(t)]));
  await (await col('users')).updateOne({ _id: a.user._id }, { $set: { prefs: { app: pick(i.app), email: pick(i.email), digest: i.digest, quietFrom: i.quietFrom, quietTo: i.quietTo } } });
  return { message: 'Đã lưu tuỳ chọn thông báo' };
});
export const changeEmailAction = userAction(z.object({ email: V.email }), async function changeEmail(a, i) { await A.requestEmailChange(a.user, i.email); return { message: 'Nếu email dùng được, thư xác nhận đang được gửi tới địa chỉ mới.' }; }, { fresh: true });
export const setPasswordAction = userAction(z.object({ password: creds.password }), async function setPassword(a, i) {
  A.assertPassword(i.password);
  await (await col('users')).updateOne({ _id: a.user._id }, { $set: { passwordHash: await A.hashPassword(i.password) } });
  await revokeAllSessions(a.user._id, a.session._id);
  await audit({ scope: 'user', actorId: a.user._id, actorName: a.user.name, action: 'auth.password_changed', target: String(a.user._id) });
  return { message: 'Đã đổi mật khẩu và đăng xuất các phiên khác' };
}, { fresh: true });
export const mfaStartAction = userAction(z.object({}), async function mfaStart(a) { const r = await A.startMfa(a.user); const QR = await import('qrcode'); return { data: { secret: r.secret, qr: await QR.toDataURL(r.uri, { margin: 1, width: 220 }) } }; }, { fresh: true, noRevalidate: true });
export const mfaEnableAction = userAction(z.object({ code: V.str(10, 6) }), async function mfaEnable(a, i) { return { message: 'Đã bật xác thực hai bước', data: { codes: await A.enableMfa(a.user, i.code) } }; }, { fresh: true });
export const mfaDisableAction = userAction(z.object({}), async function mfaDisable(a) { await A.disableMfa(a.user); return { message: 'Đã tắt xác thực hai bước' }; }, { fresh: true });
export const recoveryAction = userAction(z.object({}), async function recovery(a) { return { data: { codes: await A.newRecoveryCodes(a.user) } }; }, { fresh: true, noRevalidate: true });
export const unlinkAction = userAction(z.object({ id: V.id }), async function unlink(a, i) {
  const n = await (await col('authAccounts')).countDocuments({ userId: a.user._id });
  if (n <= 1 && !a.user.passwordHash) fail('CONFLICT', 'Đây là cách đăng nhập duy nhất. Đặt mật khẩu hoặc liên kết cách khác trước.');
  await (await col('authAccounts')).deleteOne({ _id: oid(i.id), userId: a.user._id });
  return { message: 'Đã gỡ liên kết' };
}, { fresh: true });
export const deletionAction = userAction(z.object({ cancel: V.bool }), async function deletion(a, i) {
  if (i.cancel) { await A.cancelDeletion(a.user); return { message: 'Đã huỷ yêu cầu xoá' }; }
  assertFresh(a);
  await A.requestDeletion(a.user);
  return { message: 'Đã ghi nhận. Tài khoản bị xoá sau 14 ngày nếu bạn không huỷ.' };
});
export const exportMeAction = userAction(z.object({}), async function exportMe(a) { return { data: await A.personalExport(a.user) }; }, { fresh: true, limit: [5, 3_600_000], noRevalidate: true });
export const calendarTokenAction = userAction(z.object({}), async function calendarToken(a) { await (await col('users')).updateOne({ _id: a.user._id }, { $set: { calToken: randomToken(24) } }); return { message: 'Đã tạo link lịch mới. Link cũ ngừng hoạt động.' }; });
export const readAction = userAction(z.object({ id: V.optId }), async function read(a, i) { await (await col('notifications')).updateMany({ userId: a.user._id, readAt: null, ...(i.id ? { _id: oid(i.id) } : {}) }, { $set: { readAt: new Date() } }); }, { noRevalidate: true });
export const pushOnAction = userAction(pushInput, async function pushOn(a, i) { await savePush(a.user, i); }, { noRevalidate: true });
export const pushOffAction = userAction(pushOffInput, async function pushOff(a, i) { await dropPush(a.user._id, i.endpoint); }, { noRevalidate: true });
export async function setPrefCookie(kind: 'locale' | 'theme', value: string): Promise<ActionResult> {
  assertOrigin(await headers());
  const m = await requestMeta();
  await rateLimit('pref', m.ip, 30, 60_000);
  if (!(kind === 'locale' ? ['vi', 'en'] : ['light', 'dark', 'system']).includes(value)) return { ok: false, code: 'VALIDATION_ERROR', message: '', requestId: '', ts: 0 };
  (await cookies()).set(kind === 'locale' ? 'cs_locale' : 'cs_theme', value, { sameSite: 'lax', secure: isHttps(), path: '/', maxAge: 31_536_000 });
  const a = await getRawAuth();
  if (a) await (await col('users')).updateOne({ _id: a.user._id }, { $set: { [kind]: value } as any });
  return { ok: true, ts: Date.now() };
}
