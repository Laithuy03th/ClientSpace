import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { getT } from '@/lib/locale';
import { ActionForm, Submit } from '@/components/ui/form';
import { btn, LinkButton, Notice } from '@/components/ui/display';
import { getAuth } from '@/lib/session';
import { fmtDate } from '@/lib/time';
import { ROLE_LABEL } from '@/lib/permissions';
import { maskEmail, peekInvite } from '@/modules/workspaces/service';
import { acceptInviteAction } from '@/app/actions';
import { logoutAction } from '@/modules/auth/actions';

export const metadata = { title: 'Lời mời', referrer: 'no-referrer' as const };
const STATE = { accepted: 'Lời mời này đã được dùng.', revoked: 'Lời mời đã bị thu hồi.', expired: 'Lời mời đã hết hạn.' };
export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const t = await getT(), { token } = await params, p = await peekInvite(token), a = await getAuth();
  if (!p) return <AuthShell title={t('Lời mời không còn hiệu lực')} sub={t('Link có thể đã được thay bằng link mới. Hãy nhờ người mời gửi lại.')}><LinkButton href="/login">{t('Đăng nhập')}</LinkButton></AuthShell>;
  if (p.state !== 'pending') return <AuthShell title={t('Không dùng được lời mời này')} sub={t(STATE[p.state]) + ' ' + t('Hãy nhờ người mời gửi link mới.')}><LinkButton href="/app">{t('Về trang của tôi')}</LinkButton></AuthShell>;
  const here = '/invite/' + token, match = a && a.user.email === p.inv.email && a.user.emailVerifiedAt, masked = maskEmail(p.inv.email);
  return (
    <AuthShell title={t('{w} mời bạn', { w: p.ws.branding.portalName })} sub={p.inv.kind === 'client' ? t('{n} mời bạn xem, góp ý và duyệt sản phẩm.', { n: p.inviterName }) : t('{n} mời bạn làm việc với vai trò {r}.', { n: p.inviterName, r: t(ROLE_LABEL[p.inv.role!]) })} foot={t('Link hết hạn ngày {d}.', { d: fmtDate(p.inv.expiresAt, p.ws.timezone) })}>
      {match ? <ActionForm action={acceptInviteAction}><input type="hidden" name="token" value={token} /><Submit size="lg" className="w-full">{t('Nhận lời mời')}</Submit></ActionForm>
        : a ? <div className="space-y-4"><Notice tone="warn" title={t('Lời mời dành cho {e}', { e: masked })}>{t('Bạn đang đăng nhập bằng {e}. Hãy chuyển sang đúng tài khoản (email đã xác minh).', { e: a.user.email })}</Notice><form action={logoutAction}><button className={btn('soft', 'lg', 'w-full')}>{t('Đăng xuất để đổi tài khoản')}</button></form></div>
        : <div className="space-y-3"><Notice>{t('Đăng nhập bằng {e} để tiếp tục.', { e: masked })}</Notice><LinkButton size="lg" className="w-full" href={'/login?next=' + encodeURIComponent(here)}>{t('Đăng nhập')}</LinkButton><p className="text-center text-sm">{t('Chưa có tài khoản?')} <Link className="font-semibold underline underline-offset-4" href={'/signup?next=' + encodeURIComponent(here)}>{t('Tạo bằng email này')}</Link></p></div>}
    </AuthShell>
  );
}
