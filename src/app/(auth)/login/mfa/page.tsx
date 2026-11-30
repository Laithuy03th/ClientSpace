import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { ActionForm, Input, Submit } from '@/components/ui/form';
import { btn } from '@/components/ui/display';
import { getRawAuth } from '@/lib/session';
import { one, type SP } from '@/lib/page';
import { safeNext } from '@/modules/auth/service';
import { logoutAction, mfaAction } from '@/modules/auth/actions';

export const metadata = { title: 'Xác thực hai bước' };
export default async function Mfa({ searchParams }: { searchParams: SP }) {
  const a = await getRawAuth(), next = safeNext(one((await searchParams).next)) || '/app';
  if (!a) redirect('/login');
  if (!a.session.mfaPending) redirect(next);
  return <AuthShell title="Xác thực hai bước" sub="Nhập mã 6 số trong ứng dụng xác thực, hoặc một mã khôi phục." foot={<form action={logoutAction}>Mất thiết bị và hết mã khôi phục? Liên hệ hỗ trợ để xác minh danh tính. <button className={btn('link')}>Đăng xuất</button></form>}><ActionForm action={mfaAction} className="space-y-4"><input type="hidden" name="next" value={next} /><Input label="Mã" name="code" inputMode="text" autoComplete="one-time-code" autoFocus /><Submit size="lg" className="w-full">Tiếp tục</Submit></ActionForm></AuthShell>;
}
