import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { getT } from '@/lib/locale';
import { Or, ProviderButtons } from '@/components/auth-buttons';
import { ActionForm, Check, Input, Submit } from '@/components/ui/form';
import { Notice } from '@/components/ui/display';
import { capabilities, env } from '@/lib/env';
import { one, type SP } from '@/lib/page';
import { safeNext } from '@/modules/auth/service';
import { signupAction } from '@/modules/auth/actions';

export const metadata = { title: 'Tạo tài khoản' };
export default async function Signup({ searchParams }: { searchParams: SP }) {
  const t = await getT(), sp = await searchParams, next = safeNext(one(sp.next)) || '/app', ref = one(sp.ref), c = capabilities();
  return (
    <AuthShell title={t('Tạo tài khoản')} sub={t('Miễn phí để bắt đầu. Không cần thẻ.')} foot={<>{t('Đã có tài khoản?')} <Link className="font-semibold text-ink underline underline-offset-4" href={'/login?next=' + encodeURIComponent(next)}>{t('Đăng nhập')}</Link></>}>
      <ProviderButtons t={t} googleSetup={env().APP_ENV !== 'production'} google={c.google} oidc={c.oidc} oidcLabel={c.oidcLabel} next={next} refCode={ref} />
      {(c.google || c.oidc || env().APP_ENV !== 'production') && c.password && <Or label={t('hoặc')} />}
      {c.password && (c.email ? <ActionForm action={signupAction} className="space-y-4"><input type="hidden" name="next" value={next} /><input type="hidden" name="ref" value={ref} /><Input label={t('Tên của bạn')} name="name" autoComplete="name" /><Input label="Email" name="email" type="email" autoComplete="username" /><Input label={t('Mật khẩu')} name="password" type="password" autoComplete="new-password" hint={t('Ít nhất 10 ký tự.')} /><Check name="terms" label={<>{t('Tôi đồng ý với')} <Link className="underline" href="/legal/terms">{t('điều khoản')}</Link> {t('và')} <Link className="underline" href="/legal/privacy">{t('quyền riêng tư')}</Link> {t('(bản nháp)')}</>} /><Submit size="lg" className="w-full">{t('Tạo tài khoản')}</Submit></ActionForm> : <Notice tone="warn" title={t('Chưa mở đăng ký bằng mật khẩu')}>{t('Hệ thống chưa cấu hình gửi email xác minh. Hãy dùng Google, hoặc xem bản demo.')}</Notice>)}
      {(c.google || c.oidc) && <p className="mt-4 text-sm text-muted">{t('Tiếp tục nghĩa là bạn đồng ý với')} <Link className="underline" href="/legal/terms">{t('điều khoản')}</Link> {t('và')} <Link className="underline" href="/legal/privacy">{t('quyền riêng tư')}</Link>.</p>}
    </AuthShell>
  );
}
