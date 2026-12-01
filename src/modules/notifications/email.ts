import 'server-only';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { col, ObjectId } from '@/lib/db';
import { capabilities, env } from '@/lib/env';
import { AppError, isDup } from '@/lib/errors';
import { randomToken } from '@/lib/crypto';
import { log } from '@/lib/log';
import type { Workspace } from '@/lib/schema';
import { computeEntitlements } from '@/modules/billing/entitlements';
import { sendSmtp } from './smtp';

export interface MailBrand { name: string; accent: string; hideBranding: boolean }
/** What the studio may put on its mail today. A downgrade takes effect here too, not only on the portal. */
export async function brandFor(ws: { _id: ObjectId; branding: Workspace['branding'] }): Promise<MailBrand> {
  const f = (await computeEntitlements(ws._id)).features;
  return { name: ws.branding.portalName, accent: f.has('branding') ? ws.branding.accent : '#17181a', hideBranding: ws.branding.hideBranding && f.has('white_label') };
}
export interface Mail { subject: string; heading: string; body: string[]; cta?: { label: string; url: string }; footer?: string }
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Links must be absolute and on our own origin; media URLs are never put in an email. */
export const absolute = (href: string) => new URL(href.startsWith('/') && !href.startsWith('//') ? href : '/', env().APP_URL).toString();

const T = {
  vi: {
    verify_email: (d: Record<string, string>): Mail => ({ subject: 'Xác minh email của bạn', heading: 'Xác minh email', body: ['Bấm nút dưới đây để xác minh ' + d.email + '. Link dùng một lần và hết hạn sau 24 giờ.'], cta: { label: 'Xác minh email', url: d.url } }),
    account_exists: (d): Mail => ({ subject: 'Bạn đã có tài khoản ClientSpace', heading: 'Email này đã có tài khoản', body: ['Có người vừa thử đăng ký bằng email này. Nếu là bạn, hãy đăng nhập hoặc đặt lại mật khẩu.'], cta: { label: 'Đăng nhập', url: d.url } }),
    reset: (d): Mail => ({ subject: 'Đặt lại mật khẩu', heading: 'Đặt lại mật khẩu', body: ['Link dùng một lần và hết hạn sau 30 phút. Nếu bạn không yêu cầu, hãy bỏ qua thư này.'], cta: { label: 'Đặt mật khẩu mới', url: d.url } }),
    magic: (d): Mail => ({ subject: 'Link đăng nhập ClientSpace', heading: 'Đăng nhập', body: ['Link dùng một lần và hết hạn sau 15 phút.'], cta: { label: 'Đăng nhập', url: d.url } }),
    change_email: (d): Mail => ({ subject: 'Xác nhận email mới', heading: 'Xác nhận email mới', body: ['Xác nhận để dùng ' + d.email + ' cho tài khoản của bạn. Link hết hạn sau 1 giờ.'], cta: { label: 'Xác nhận', url: d.url } }),
    guest_otp: (d): Mail => ({ subject: 'Mã xem: ' + d.code, heading: 'Mã xem của bạn', body: ['Nhập mã ' + d.code + ' để mở nội dung được chia sẻ. Mã hết hạn sau 10 phút.'] }),
    invite: (d): Mail => ({ subject: d.inviter + ' mời bạn vào ' + d.workspace, heading: 'Lời mời tham gia ' + d.workspace, body: [d.inviter + (d.kind === 'client' ? ' mời bạn xem, góp ý và duyệt sản phẩm.' : ' mời bạn làm việc trong nhóm.'), 'Hãy đăng nhập bằng đúng địa chỉ ' + d.email + ' để nhận lời mời. Link hết hạn ngày ' + d.expires + '.'], cta: { label: 'Mở lời mời', url: d.url } }),
    notify: (d): Mail => ({ subject: d.title, heading: d.title, body: d.body ? [d.body] : [], cta: { label: 'Mở trong ' + (d.portal || 'ClientSpace'), url: d.url } }),
    digest: (d): Mail => ({ subject: 'Tóm tắt: ' + d.count + ' cập nhật', heading: d.count + ' cập nhật gần đây', body: d.items.split('\n'), cta: { label: 'Xem tất cả', url: d.url } }),
    report: (d): Mail => ({ subject: d.title, heading: d.title, body: d.body.split('\n'), cta: { label: 'Mở báo cáo', url: d.url } }),
  } as Record<string, (d: Record<string, string>) => Mail>,
  en: {
    verify_email: (d: Record<string, string>): Mail => ({ subject: 'Verify your email', heading: 'Verify your email', body: ['Confirm ' + d.email + '. This one-time link expires in 24 hours.'], cta: { label: 'Verify email', url: d.url } }),
    account_exists: (d): Mail => ({ subject: 'You already have a ClientSpace account', heading: 'This email already has an account', body: ['Someone just tried to sign up with this email. If it was you, sign in or reset your password.'], cta: { label: 'Sign in', url: d.url } }),
    reset: (d): Mail => ({ subject: 'Reset your password', heading: 'Reset your password', body: ['This one-time link expires in 30 minutes. If you did not ask for it, ignore this email.'], cta: { label: 'Choose a new password', url: d.url } }),
    magic: (d): Mail => ({ subject: 'Your ClientSpace sign-in link', heading: 'Sign in', body: ['This one-time link expires in 15 minutes.'], cta: { label: 'Sign in', url: d.url } }),
    change_email: (d): Mail => ({ subject: 'Confirm your new email', heading: 'Confirm your new email', body: ['Confirm to use ' + d.email + ' for your account. The link expires in 1 hour.'], cta: { label: 'Confirm', url: d.url } }),
    guest_otp: (d): Mail => ({ subject: 'Your code: ' + d.code, heading: 'Your viewing code', body: ['Enter ' + d.code + ' to open the shared work. It expires in 10 minutes.'] }),
    invite: (d): Mail => ({ subject: d.inviter + ' invited you to ' + d.workspace, heading: 'Join ' + d.workspace, body: [d.inviter + (d.kind === 'client' ? ' invited you to review and approve work.' : ' invited you to the team.'), 'Sign in as ' + d.email + ' to accept. The link expires on ' + d.expires + '.'], cta: { label: 'Open invitation', url: d.url } }),
    notify: (d): Mail => ({ subject: d.title, heading: d.title, body: d.body ? [d.body] : [], cta: { label: 'Open in ' + (d.portal || 'ClientSpace'), url: d.url } }),
    digest: (d): Mail => ({ subject: 'Digest: ' + d.count + ' updates', heading: d.count + ' recent updates', body: d.items.split('\n'), cta: { label: 'See everything', url: d.url } }),
    report: (d): Mail => ({ subject: d.title, heading: d.title, body: d.body.split('\n'), cta: { label: 'Open report', url: d.url } }),
  } as Record<string, (d: Record<string, string>) => Mail>,
};
export const TEMPLATES = Object.keys(T.vi);

export function render(template: string, locale: string, data: Record<string, string>, brand?: MailBrand | null) {
  const set = locale === 'en' ? T.en : T.vi;
  const m = (set[template] ?? T.vi[template])(data);
  const accent = brand && /^#[0-9a-f]{6}$/i.test(brand.accent) ? brand.accent : '#17181a';
  const name = brand?.name || 'ClientSpace';
  const foot = brand?.hideBranding ? '' : '<p style="margin:24px 0 0;color:#6b7075;font-size:12px">' + (locale === 'en' ? 'Sent with ClientSpace' : 'Gửi bằng ClientSpace') + '</p>';
  const html = '<!doctype html><html lang="' + (locale === 'en' ? 'en' : 'vi') + '"><meta charset="utf-8"><body style="margin:0;background:#eeeff0;font-family:Arial,sans-serif;color:#17181a"><div style="max-width:520px;margin:0 auto;padding:32px 20px"><p style="font-weight:700;margin:0 0 16px">' + esc(name) + '</p><div style="background:#fff;border-radius:12px;padding:28px;border-top:4px solid ' + accent + '"><h1 style="font-size:20px;margin:0 0 12px">' + esc(m.heading) + '</h1>' + m.body.map((p) => '<p style="line-height:1.6;margin:0 0 12px">' + esc(p) + '</p>').join('') + (m.cta ? '<p style="margin:20px 0 0"><a href="' + esc(m.cta.url) + '" style="display:inline-block;background:' + accent + ';color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">' + esc(m.cta.label) + '</a></p>' : '') + '</div>' + foot + '</div></body></html>';
  const text = [m.heading, '', ...m.body, ...(m.cta ? ['', m.cta.label + ': ' + m.cta.url] : [])].join('\n');
  return { subject: m.subject, html, text };
}

/** Returns what the provider actually did. Never reports success for a message that was not accepted. */
export async function deliver(o: { to: string; template: string; locale?: string; data: Record<string, string>; brand?: MailBrand | null; workspaceId?: ObjectId | null; dedupeKey?: string; storeData?: boolean }): Promise<'sent' | 'skipped' | 'suppressed'> {
  const cap = capabilities(), c = await col('emailDeliveries'), now = new Date(), dedupeKey = o.dedupeKey ?? randomToken(12);
  const base = { workspaceId: o.workspaceId ?? null, to: o.to, template: o.template, locale: o.locale ?? 'vi', data: {}, attempts: 0, dedupeKey, createdAt: now, updatedAt: now };
  let rec = await c.findOne({ dedupeKey });
  if (rec?.status === 'sent') return 'sent';
  if (!rec) { try { const r = await c.insertOne({ ...base, status: 'queued' } as any); rec = { ...base, _id: r.insertedId, status: 'queued' } as any; } catch (e) { if (!isDup(e)) throw e; rec = await c.findOne({ dedupeKey }); } }
  const set = (s: object) => c.updateOne({ _id: rec!._id }, { $set: { ...s, updatedAt: new Date() }, $inc: { attempts: 1 } });
  if (await (await col('emailSuppressions')).findOne({ _id: o.to })) { await set({ status: 'suppressed' }); return 'suppressed'; }
  if (!cap.email) { await set({ status: 'skipped', error: 'EMAIL_DISABLED' }); return 'skipped'; }
  const m = render(o.template, o.locale ?? 'vi', o.data, o.brand);
  if (cap.emailProvider === 'dev_outbox') {
    const dir = path.resolve('.data/outbox');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, Date.now() + '-' + o.template + '-' + String(rec!._id) + '.json'), JSON.stringify({ to: o.to, subject: m.subject, text: m.text, html: m.html }, null, 1));
    await set({ status: 'sent', sentAt: new Date(), providerId: 'dev_outbox' });
    return 'sent';
  }
  if (cap.emailProvider === 'smtp') {
    const r = await sendSmtp({ to: o.to, subject: m.subject, text: m.text, html: m.html, dedupeKey });
    if (r.ok) { await set({ status: 'sent', sentAt: new Date(), providerId: r.id }); return 'sent'; }
    await set({ status: 'failed', error: r.error });
    log.warn('email_failed', { template: o.template, code: r.error, permanent: r.permanent });
    if (r.bounce) { await (await col('emailSuppressions')).updateOne({ _id: o.to }, { $setOnInsert: { reason: 'bounce ' + r.error, createdAt: now } }, { upsert: true }); await set({ status: 'suppressed' }); return 'suppressed'; }
    throw new AppError('PROVIDER_UNAVAILABLE', 'Chưa gửi được email. Hãy thử lại sau.');
  }
  try {
    const res = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { Authorization: 'Bearer ' + env().RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': dedupeKey }, body: JSON.stringify({ from: env().EMAIL_FROM, to: [o.to], subject: m.subject, html: m.html, text: m.text }) });
    if (!res.ok) throw new AppError('PROVIDER_UNAVAILABLE', 'Nhà cung cấp email từ chối (' + res.status + ').');
    const j = (await res.json()) as { id?: string };
    await set({ status: 'sent', sentAt: new Date(), providerId: j.id });
    return 'sent';
  } catch (e) {
    await set({ status: 'failed', error: (e as Error).message.slice(0, 120) });
    log.warn('email_failed', { template: o.template, error: e as Error });
    throw e instanceof AppError ? e : new AppError('PROVIDER_UNAVAILABLE');
  }
}
