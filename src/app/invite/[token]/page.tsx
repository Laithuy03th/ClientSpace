import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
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
  const { token } = await params, p = await peekInvite(token), a = await getAuth();
  if (!p) return <AuthShell title="Lời mời không còn hiệu lực" sub="Link có thể đã được thay bằng link mới. Hãy nhờ người mời gửi lại."><LinkButton href="/login">Đăng nhập</LinkButton></AuthShell>;
  if (p.state !== 'pending') return <AuthShell title="Không dùng được lời mời này" sub={STATE[p.state] + ' Hãy nhờ người mời gửi link mới.'}><LinkButton href="/app">Về trang của tôi</LinkButton></AuthShell>;
  const here = '/invite/' + token, match = a && a.user.email === p.inv.email && a.user.emailVerifiedAt, masked = maskEmail(p.inv.email);
  return (
    <AuthShell title={p.ws.branding.portalName + ' mời bạn'} sub={p.inv.kind === 'client' ? p.inviterName + ' mời bạn xem, góp ý và duyệt sản phẩm.' : p.inviterName + ' mời bạn làm việc với vai trò ' + ROLE_LABEL[p.inv.role!] + '.'} foot={<>Link hết hạn ngày {fmtDate(p.inv.expiresAt, p.ws.timezone)}.</>}>
      {match ? <ActionForm action={acceptInviteAction}><input type="hidden" name="token" value={token} /><Submit size="lg" className="w-full">Nhận lời mời</Submit></ActionForm>
        : a ? <div className="space-y-4"><Notice tone="warn" title={'Lời mời dành cho ' + masked}>Bạn đang đăng nhập bằng {a.user.email}. Hãy chuyển sang đúng tài khoản (email đã xác minh).</Notice><form action={logoutAction}><button className={btn('soft', 'lg', 'w-full')}>Đăng xuất để đổi tài khoản</button></form></div>
        : <div className="space-y-3"><Notice>Đăng nhập bằng <b>{masked}</b> để tiếp tục.</Notice><LinkButton size="lg" className="w-full" href={'/login?next=' + encodeURIComponent(here)}>Đăng nhập</LinkButton><p className="text-center text-sm">Chưa có tài khoản? <Link className="font-semibold underline underline-offset-4" href={'/signup?next=' + encodeURIComponent(here)}>Tạo bằng email này</Link></p></div>}
    </AuthShell>
  );
}
