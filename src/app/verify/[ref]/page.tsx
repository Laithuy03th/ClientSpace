import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { BadgeCheck, ShieldX } from 'lucide-react';
import { clientIp } from '@/lib/session';
import { rateLimit } from '@/lib/guard';
import { fmtDateTime } from '@/lib/time';
import { getT } from '@/lib/locale';
import { Logo } from '@/components/ui/display';
import { verifyDecision } from '@/modules/growth/verify';

export const metadata: Metadata = { title: 'Xác minh biên bản', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Verify({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params, t = await getT(); await headers();
  let limited = false; try { await rateLimit('verify', await clientIp(), 60, 600_000); } catch { limited = true; }
  const v = limited ? null : await verifyDecision(ref);
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md"><Link href="/" className="mb-6 inline-flex"><Logo size={24} /></Link>
        {limited ? <section className="rounded-xl border border-line bg-surface p-8"><h1 className="text-2xl">{t('Bạn thao tác quá nhanh. Chờ một lát rồi thử lại.')}</h1></section>
          : v ? <section className="overflow-hidden rounded-xl border border-line bg-surface"><div className="flex items-center gap-3 bg-ok-soft px-6 py-5 text-ok"><BadgeCheck size={34} /><h1 className="text-2xl text-ink">{t('Biên bản hợp lệ')}</h1></div><dl className="divide-y divide-line px-6">{([[t('Quyết định'), v.decision === 'approve' ? t('Duyệt') : t('Yêu cầu sửa')], [t('Phiên bản'), 'v' + v.version], ['Studio', v.studio], [t('Người quyết định'), v.by], [t('Thời điểm'), fmtDateTime(v.at) + ' (GMT+7)'], [t('Mã tệp'), v.checksum ? v.checksum + '…' : '—'], [t('Điều khoản'), v.terms]] as const).map(([k, x]) => <div key={k} className="flex justify-between gap-4 py-3"><dt className="text-muted">{k}</dt><dd className="num text-right">{x}</dd></div>)}</dl><p className="border-t border-line px-6 py-4 text-sm text-muted">{t('Trang này chỉ xác nhận bản ghi chưa bị sửa kể từ lúc quyết định. Không phải chữ ký số, không hiện nội dung sản phẩm.')}</p></section>
          : <section className="rounded-xl border border-bad/50 bg-surface p-8"><ShieldX size={34} className="text-bad" /><h1 className="mt-3 text-2xl">{t('Không xác minh được')}</h1><p className="mt-2 text-muted">{t('Mã sai, bản ghi không tồn tại, hoặc nội dung đã bị thay đổi sau khi in.')}</p></section>}
      </div>
    </main>
  );
}
