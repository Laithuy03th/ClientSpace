import { Clock } from 'lucide-react';
import { pageClient, safe } from '@/lib/page';
import { getT } from '@/lib/locale';
import { col } from '@/lib/db';
import { capabilities } from '@/lib/env';
import { balance, invState, loadInvoice } from '@/modules/invoices/service';
import { Card, Notice, PageHead, Status } from '@/components/ui/display';
import { CopyButton } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { PriceTable } from '@/components/money-doc';
import { PrintButton } from '@/components/print-button';
import { ClaimForm } from '@/components/claim-form';
import { payAction } from '@/app/p/actions';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtDateTime } from '@/lib/time';
export default async function PortalInvoice({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageClient(slug), v = await safe(() => loadInvoice(ctx, id)), t = await getT(), l = ctx.user.locale, s = v.snapshot!, pays = await (await col('studioPayments')).find({ workspaceId: ctx.ws._id, invoiceId: v._id }).sort({ createdAt: -1 }).toArray(), pend = pays.filter((p) => p.status === 'pending_verification'), left = balance(v), open = v.status === 'issued' && left > 0 && ctx.ws.status === 'active';
  const line = (k: string, x: string, copy = true) => <div className="flex items-center justify-between gap-3 border-t border-line py-2.5 first:border-0"><span><span className="block text-sm text-muted">{k}</span><span className="num font-semibold break-all">{x}</span></span>{copy && <CopyButton text={x.replace(/[^\w-]/g, (c) => (/\d|\w/.test(c) ? c : ''))}>{t('Sao chép')}</CopyButton>}</div>;
  return (
    <><PageHead back={{ href: '/p/' + slug + '/invoices', label: t('Thanh toán') }} title={v.title} meta={<Status s={invState(v)} t={t} />} sub={v.number + ' · ' + t('hạn') + ' ' + fmtDate(v.dueAt, ctx.user.timezone, l)} actions={<PrintButton label={t('In / PDF')} />} />
      {pend.length > 0 && <div className="mb-4"><Notice tone="info" title={t('Studio đang đối soát')}>{t('Bạn đã báo chuyển {m}. Trạng thái đổi khi studio thấy tiền trong sao kê.', { m: formatMoney(pend.reduce((a, p) => a + p.amountMinor, 0), v.currency, l) })}</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]"><Card className="p-6" data-print><PriceTable p={v} t={t} locale={l} />{v.paidMinor > 0 && <p className="mt-2 flex justify-between text-ok"><span>{t('Đã thanh toán')}</span><span className="num">{formatMoney(v.paidMinor, v.currency, l)}</span></p>}{v.creditedMinor > 0 && <p className="flex justify-between"><span>{t('Được giảm')}</span><span className="num">{formatMoney(v.creditedMinor, v.currency, l)}</span></p>}{v.notes && <p className="mt-4 whitespace-pre-line">{v.notes}</p>}<p className="mt-6 text-sm text-muted">{s.client.legalName || s.client.name}{s.client.taxCode && ' · MST ' + s.client.taxCode}</p><p className="text-xs text-muted">{t('Chứng từ thương mại, không thay thế hoá đơn điện tử theo quy định thuế.')}</p></Card>
        <div className="space-y-6"><Card className="p-6 no-print"><p className="text-muted">{t('Còn phải trả')}</p><p className="font-display text-4xl font-semibold">{formatMoney(v.status === 'issued' ? Math.max(0, left) : 0, v.currency, l)}</p>{open && (s.studio.account ? <><h2 className="mt-6 mb-1 text-xl">{t('Chuyển khoản')}</h2>{line(t('Ngân hàng'), s.studio.bank, false)}{line(t('Số tài khoản'), s.studio.account)}{line(t('Chủ tài khoản'), s.studio.holder, false)}{line(t('Nội dung bắt buộc'), v.reference)}{s.studio.note && <p className="mt-2 text-sm text-muted">{s.studio.note}</p>}<div className="mt-5"><DialogButton label={t('Tôi đã chuyển khoản')} variant="brand" size="lg" className="w-full" title={t('Báo đã chuyển khoản')} sub={t('Studio đối chiếu ngân hàng rồi mới xác nhận.')}><ClaimForm action={payAction.bind(null, slug)} invoiceId={id} slug={slug} amount={v.currency === 'VND' ? String(left) : (left / 100).toFixed(2)} media={capabilities().media && !ctx.ws.isDemo} /></DialogButton></div></> : <div className="mt-4"><Notice tone="warn">{t('Studio chưa đặt tài khoản nhận tiền. Hãy nhắn họ trước khi chuyển.')}</Notice></div>)}</Card>
          {pays.length > 0 && <Card className="p-5 no-print"><h2 className="mb-2 text-lg font-semibold">{t('Lịch sử')}</h2><ul className="space-y-2 text-base">{pays.map((p) => <li key={String(p._id)} className="flex flex-wrap items-center justify-between gap-2"><span className="num">{formatMoney(p.amountMinor, p.currency, l)}</span><Status s={p.status} t={t} /><span className="w-full text-sm text-muted"><Clock size={12} className="inline" /> {fmtDateTime(p.createdAt, ctx.user.timezone, l)}{p.status === 'rejected' && p.reason && ' · ' + p.reason}</span></li>)}</ul></Card>}</div></div></>
  );
}
