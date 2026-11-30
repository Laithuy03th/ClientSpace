import { AuthShell } from '@/components/auth-shell';
import { ActionForm, Input, Submit } from '@/components/ui/form';
import { Notice } from '@/components/ui/display';
import { capabilities } from '@/lib/env';
import { forgotAction } from '@/modules/auth/actions';
export const metadata = { title: 'Quên mật khẩu' };
export default function Forgot() {
  return <AuthShell title="Quên mật khẩu" sub="Nhập email, chúng tôi gửi link đặt lại dùng một lần.">{capabilities().email ? <ActionForm action={forgotAction} reset className="space-y-4"><Input label="Email" name="email" type="email" autoComplete="username" /><Submit size="lg" className="w-full">Gửi link</Submit></ActionForm> : <Notice tone="warn">Hệ thống chưa cấu hình gửi email nên chưa đặt lại được mật khẩu. Hãy đăng nhập bằng cách khác hoặc liên hệ hỗ trợ.</Notice>}</AuthShell>;
}
