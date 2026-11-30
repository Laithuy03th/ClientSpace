import { AuthShell } from '@/components/auth-shell';
import { capabilities } from '@/lib/env';
import { Notice } from '@/components/ui/display';
export const metadata = { title: 'Kiểm tra hộp thư' };
export default function CheckEmail() {
  return <AuthShell title="Kiểm tra hộp thư" sub="Chúng tôi vừa gửi thư tới địa chỉ bạn nhập. Mở link trong thư để xác minh và đăng nhập.">{capabilities().emailProvider === 'dev_outbox' && <Notice tone="warn" title="Môi trường phát triển">Thư được ghi vào thư mục .data/outbox thay vì gửi thật.</Notice>}</AuthShell>;
}
