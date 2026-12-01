import { getT } from '@/lib/locale';
import type { Metadata } from 'next';
import { Eye, PenTool } from 'lucide-react';
import { Wrap } from '@/components/marketing/parts';
import { DemoButtons } from '@/components/marketing/demo-buttons';
import { getAuth } from '@/lib/session';
import { Notice } from '@/components/ui/display';
export const metadata: Metadata = { title: 'Demo', description: 'Khám phá ClientSpace bằng dữ liệu tổng hợp, không cần đăng ký.', alternates: { canonical: '/demo' } };
export default async function Demo() { const tr = await getT();
  const a = await getAuth(), inDemo = !!a?.user.isDemo;
  return <Wrap className="relative pt-14"><h1 className="relative max-w-[18ch] text-5xl">{tr('Vào một studio đang làm việc thật sự.')}</h1><p className="mt-5 max-w-[60ch] text-xl text-ink-2">{tr('Bạn nhận một bản sao riêng với ba dự án đang chạy: góp ý, vòng duyệt, báo giá, thanh toán. Dữ liệu tổng hợp, không ai khác thấy, tự xoá sau 4 giờ.')}</p>{a && !inDemo && <div className="mt-6 max-w-2xl"><Notice tone="warn" title={tr('Bạn đang đăng nhập')}>{tr('Mở demo sẽ chuyển trình duyệt này sang tài khoản demo. Đăng nhập lại để quay về tài khoản của bạn.')}</Notice></div>}<DemoButtons inDemo={inDemo} icons={[<PenTool key="s" size={26} />, <Eye key="c" size={26} />]} /><p className="mt-8 max-w-[60ch] text-base text-muted">{tr('Bản demo không nhận tệp tải lên, không gửi email và không đặt gói. Mọi thứ khác hoạt động như thật: thử ghim góp ý, duyệt một bản, chấp thuận phát sinh.')}</p></Wrap>;
}
