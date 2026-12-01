'use server';
import { z } from 'zod';
import { cookies } from 'next/headers';
import * as V from '@/lib/validate';
import { publicAction, userAction } from '@/lib/action';
import { createSession, getAuth, setSessionCookie } from '@/lib/session';
import { acceptInvite } from '@/modules/workspaces/service';
import * as A from '@/modules/admin/service';
import * as SH from '@/modules/growth/showcase';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';

export const contactAction = publicAction(A.contactInput, async function contact(i, m) { await A.submitContact(i, m.ip); return { message: 'Đã nhận. Chúng tôi sẽ liên hệ lại qua email.' }; });
export const enquiryAction = publicAction(SH.enquiryInput, async function enquiry(i, m) { await SH.enquire(i, m.ip); return { message: 'Đã gửi cho studio' }; }, { noRevalidate: true });
export const abuseReportAction = publicAction(A.abuseInput, async function abuseReport(i, m) { await A.reportAbuse(i, m.ip, (await getAuth())?.user); return { message: 'Đã nhận báo cáo' }; });
export const acceptInviteAction = userAction(z.object({ token: V.str(80) }), async function accept(a, i) { if (a.user.isDemo) fail('FORBIDDEN', 'Phiên demo không nhận lời mời thật. Đăng xuất rồi đăng nhập tài khoản của bạn.'); const r = await acceptInvite(a.user, i.token); return { message: 'Đã tham gia', redirectTo: r.href }; });
export const ticketAction = userAction(A.ticketInput, async function ticket(a, i) { await A.openTicket(a.user, i); return { message: 'Đã gửi yêu cầu hỗ trợ' }; });
export const ticketUserReplyAction = userAction(A.ticketReplyInput, async function ticketUserReply(a, i) { await A.replyTicket(a.user, i, false); return { message: 'Đã gửi' }; });
/** A throwaway, fully isolated workspace per visitor. Demo users have no credentials and expire by themselves. */
export const demoAction = publicAction(z.object({ as: z.enum(['studio', 'client']) }), async function demo(i, m) {
  await rateLimit('demo', m.ip, 12, 3_600_000);
  const { startDemo } = await import('@/modules/demo/service');
  const d = await startDemo(i.as, (await getAuth())?.user ?? null);
  const { token, session } = await createSession(d.user._id, { ua: m.ua, demo: true, ttlMs: 4 * 3_600_000 });
  await setSessionCookie(token, session.expiresAt);
  return { redirectTo: d.href };
}, { noRevalidate: true });
export const consentUtmAction = publicAction(z.object({ q: V.optStr(400), ref: V.optStr(20) }), async function consentUtm(i) {
  const jar = await cookies(), utm = A.cleanUtm(i.q);
  if (Object.keys(utm).length) jar.set('cs_utm', JSON.stringify(utm), { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 30 * 86400 });
  if (/^[A-Z0-9]{8}$/.test(i.ref)) jar.set('cs_ref', i.ref, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 30 * 86400 });
}, { noRevalidate: true });
export const resetDemoAction = userAction(z.object({}), async function resetDemo(a) { const D = await import('@/modules/demo/service'); await D.resetDemo(a.user); const { clearSessionCookie } = await import('@/lib/session'); await clearSessionCookie(); }, { noRevalidate: true });
