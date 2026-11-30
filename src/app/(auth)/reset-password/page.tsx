import { AuthShell } from '@/components/auth-shell';
import { ActionForm, Input, Submit } from '@/components/ui/form';
import { one, type SP } from '@/lib/page';
import { resetAction } from '@/modules/auth/actions';
export const metadata = { title: 'Đặt mật khẩu mới', referrer: 'no-referrer' as const };
export default async function Reset({ searchParams }: { searchParams: SP }) {
  return <AuthShell title="Đặt mật khẩu mới" sub="Mọi phiên đang đăng nhập sẽ bị đăng xuất."><ActionForm action={resetAction} className="space-y-4"><input type="hidden" name="token" value={one((await searchParams).token)} /><Input label="Mật khẩu mới" name="password" type="password" autoComplete="new-password" hint="Ít nhất 10 ký tự." /><Submit size="lg" className="w-full">Lưu mật khẩu</Submit></ActionForm></AuthShell>;
}
