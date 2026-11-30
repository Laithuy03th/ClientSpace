import { pageClient, safe } from '@/lib/page';
import { getT } from '@/lib/locale';
import { loadQuote, quoteState } from '@/modules/quotes/service';
import { Card, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionForm, Check, Submit, Textarea } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { PriceTable } from '@/components/money-doc';
import { PrintButton } from '@/components/print-button';
import { quoteDecideAction } from '@/app/p/actions';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtDateTime } from '@/lib/time';
export default async function PortalQuote({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageClient(slug), q = await safe(() => loadQuote(ctx, id)), t = await getT(), l = ctx.user.locale, st = quoteState(q);
  return (
    <><PageHead back={{ href: '/p/' + slug + '/invoices', label: t('Thanh toán') }} title={q.title} meta={<Status s={st} t={t} />} sub={t('Báo giá') + ' #' + q.number + ' v' + q.version + (q.validUntil ? ' · ' + t('hiệu lực đến') + ' ' + fmtDate(q.validUntil, ctx.user.timezone, l) : '')} actions={<PrintButton label={t('In / PDF')} />} />
      {st === 'superseded' && <div className="mb-4"><Notice tone="warn">{t('Báo giá này đã được thay bằng phiên bản mới hơn.')}</Notice></div>}{st === 'expired' && <div className="mb-4"><Notice tone="warn">{t('Báo giá đã hết hiệu lực. Nhắn studio để nhận bản mới.')}</Notice></div>}{q.decision && <div className="mb-4"><Notice tone={q.status === 'accepted' ? 'ok' : 'info'} title={q.decision.by.name + ' ' + (q.status === 'accepted' ? t('đã chấp thuận') : t('đã từ chối'))}>{fmtDateTime(q.decision.at, ctx.user.timezone, l)}</Notice></div>}
      <Card className="space-y-8 p-6 sm:p-8" data-print><PriceTable p={q} t={t} locale={l} /><D h={t('Phạm vi công việc')} x={q.scope} /><D h={t('Tiến độ')} x={q.timeline} /><div><h2 className="mb-1 text-xl">{t('Các đợt thanh toán')}</h2><ul>{q.schedule.map((s, i) => <li key={i} className="flex justify-between border-t border-line py-2 first:border-0"><span>{s.label} ({s.percentBp / 100}%)</span><span className="num">{formatMoney(s.amountMinor, q.currency, l)}</span></li>)}</ul></div><D h={t('Điều khoản')} x={q.terms} /><p className="text-muted">{t('Gồm {n} vòng sửa mỗi sản phẩm.', { n: q.revisionCap })}</p></Card>
      {st === 'sent' && ctx.ws.status === 'active' && <div className="sticky bottom-20 mt-6 flex flex-wrap gap-2 rounded-lg border border-line bg-surface p-4 shadow-pop md:bottom-4 no-print">{([true, false] as const).map((yes) => <DialogButton key={String(yes)} label={yes ? t('Chấp thuận báo giá') : t('Từ chối')} variant={yes ? 'ok' : 'soft'} size="lg" className={yes ? 'flex-1 sm:flex-none' : ''} title={yes ? t('Chấp thuận báo giá') : t('Từ chối báo giá')} sub={q.title + ' · ' + formatMoney(q.totals.totalMinor, q.currency, l)}><ActionForm action={quoteDecideAction.bind(null, slug)} opKey className="space-y-4"><input type="hidden" name="id" value={id} /><input type="hidden" name="accept" value={String(yes)} />{yes && <Check name="confirm" label={t('Tôi đồng ý phạm vi, chi phí và điều khoản của báo giá v{n}', { n: q.version })} hint={t('Chưa có khoản nào bị thu khi bạn chấp thuận.')} />}<Textarea label={t('Lời nhắn')} name="note" optional rows={2} /><Submit variant={yes ? 'ok' : 'primary'} size="lg" className="w-full">{yes ? t('Chấp thuận') : t('Gửi từ chối')}</Submit></ActionForm></DialogButton>)}</div>}</>
  );
}

const D = ({ h, x }: { h: string; x: string }) => (x ? <div><h2 className="mb-1 text-xl">{h}</h2><p className="max-w-[68ch] whitespace-pre-line">{x}</p></div> : null);
