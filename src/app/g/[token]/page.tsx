import { AuthShell } from '@/components/auth-shell';
import { getT } from '@/lib/locale';
import { ActionButton, ActionForm, Input, Submit } from '@/components/ui/form';
import { LinkButton } from '@/components/ui/display';
import { peekGuestLink } from '@/modules/proofing/guests';
import { enterGuestAction, guestOtpAction } from '@/modules/proofing/actions';
import { maskEmail } from '@/modules/workspaces/service';
export const metadata = { title: 'Được mời góp ý', referrer: 'no-referrer' as const, robots: { index: false } };
export default async function GuestDoor({ params }: { params: Promise<{ token: string }> }) {
  const t = await getT(), { token } = await params, g = await peekGuestLink(token);
  if (!g || g.dead) return <AuthShell title={t('Link không còn hiệu lực')} sub={t('Link đã hết hạn hoặc studio đã thu hồi. Hãy nhờ họ gửi link mới.')}><LinkButton href="/">{t('Về trang chủ')}</LinkButton></AuthShell>;
  return <AuthShell title={g.d.title} sub={t(g.l.roles.includes('comment') ? '{w} mời bạn xem và góp ý. Không cần tạo tài khoản.' : '{w} mời bạn xem. Không cần tạo tài khoản.', { w: g.ws.branding.portalName })}>{g.l.requireEmail && <div className="mb-4 rounded-lg bg-sunken p-4"><p className="mb-2">{t('Link này dành riêng cho {e}.', { e: maskEmail(g.l.email!) })}</p><ActionButton action={guestOtpAction} data={{ token }} size="md">{t('Gửi mã tới email')}</ActionButton></div>}<ActionForm action={enterGuestAction} className="space-y-4"><input type="hidden" name="token" value={token} /><Input label={t('Tên của bạn')} name="name" autoComplete="name" hint={t('Hiện bên cạnh góp ý của bạn.')} />{g.l.requireEmail && <Input label={t('Mã 6 số')} name="code" inputMode="numeric" autoComplete="one-time-code" />}<Submit size="lg" className="w-full">{t('Mở sản phẩm')}</Submit></ActionForm></AuthShell>;
}
