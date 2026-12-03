import { getT } from '@/lib/locale';
import { pageMember, safe } from '@/lib/page';
import { has } from '@/lib/context';
import { col } from '@/lib/db';
import { serverT } from '@/lib/i18n.server';
import { loadQuote, quoteState } from '@/modules/quotes/service';
import { Card, CardHead, DL, LinkButton, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionButton, ActionForm, Input, Select, Submit } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { PriceTable } from '@/components/money-doc';
import { quoteConvertAction, quoteSendAction, quoteTemplateAction } from '@/app/w/actions';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtDateTime } from '@/lib/time';
import Link from 'next/link';
export const metadata = { title: 'Báo giá' };
export default async function QuotePage({ params }: { params: Promise<{ slug: string; id: string }> }) { const tr = await getT();
  const { slug, id } = await params, ctx = await pageMember(slug), q = await safe(() => loadQuote(ctx, id)), st = quoteState(q), org = await (await col('clientOrgs')).findOne({ _id: q.orgId }), vs = await (await col('quotes')).find({ workspaceId: ctx.ws._id, rootId: q.rootId }).sort({ version: -1 }).toArray(), tpls = await (await col('quoteTemplates')).find({ workspaceId: ctx.ws._id, current: true }).toArray(), w = has(ctx, 'finance.write') && ctx.ws.status === 'active', b = '/w/' + slug;
  return (
    <><PageHead back={{ href: b + '/quotes', label: tr('Báo giá') }} title={q.title} meta={<Status s={st} />} sub={'BG-' + q.number + ' v' + q.version + ' · ' + (org?.name ?? '')} actions={w ? <>{q.status === 'draft' && <><ActionButton action={quoteSendAction.bind(null, slug)} data={{ id }} size="md" variant="primary">{tr('Gửi khách')}</ActionButton><LinkButton variant="soft" href={b + '/quotes/new?id=' + id}>{tr('Sửa')}</LinkButton></>}{['sent', 'rejected', 'expired'].includes(st) && <LinkButton variant="soft" href={b + '/quotes/new?id=' + id}>{tr('Tạo phiên bản mới')}</LinkButton>}{q.status === 'accepted' && (q.projectId ? <LinkButton href={b + '/projects/' + q.projectId}>{tr('Mở dự án')}</LinkButton> : <ActionButton action={quoteConvertAction.bind(null, slug)} data={{ id }} size="md" variant="primary">{tr('Tạo dự án và đợt thanh toán')}</ActionButton>)}{has(ctx, 'template.manage') && <DialogButton label={tr('Lưu thành mẫu')} variant="ghost" title={tr('Mẫu báo giá')}><ActionForm action={quoteTemplateAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="quoteId" value={id} /><Input label={tr('Tên mẫu')} name="name" defaultValue={q.title} /><Select label={tr('Cập nhật mẫu có sẵn')} name="rootId" options={[{ value: '', label: tr('Mẫu mới') }, ...tpls.map((t) => ({ value: String(t.rootId), label: t.name + ' v' + t.version }))]} /><Submit>{tr('Lưu mẫu')}</Submit></ActionForm></DialogButton>}</> : undefined} />
      {q.decision && <div className="mb-4"><Notice tone={q.status === 'accepted' ? 'ok' : 'bad'} title={q.decision.by.name + (q.status === 'accepted' ? tr(' đã chấp thuận') : tr(' đã từ chối'))}>{fmtDateTime(q.decision.at, ctx.user.timezone, ctx.user.locale)}{q.decision.note && ' · “' + q.decision.note + '”'}{tr('. Nội dung lúc chấp thuận được lưu riêng và không đổi theo mẫu. Đây là xác nhận nghiệp vụ, không phải chữ ký số.')}</Notice></div>}
      <div className="grid gap-6 xl:grid-cols-[1.7fr_1fr]"><Card className="space-y-6 p-6"><PriceTable p={q} t={serverT('vi')} /><D t={tr('Phạm vi công việc')} x={q.scope} /><D t={tr('Tiến độ')} x={q.timeline} /><D t={tr('Điều khoản')} x={q.terms} /></Card><div className="space-y-6"><Card><CardHead title={tr('Các đợt thanh toán')} /><ul className="px-5 py-2">{q.schedule.map((s, i) => <li key={i} className="flex justify-between border-t border-line py-2 first:border-0"><span>{s.label} <span className="text-muted">{s.percentBp / 100}% · {s.dueDays}{' '}{tr('ngày')}</span></span><span className="num">{formatMoney(s.amountMinor, q.currency)}</span></li>)}</ul></Card><Card className="p-5"><DL rows={[[tr('Hiệu lực đến'), fmtDate(q.validUntil, ctx.ws.timezone, ctx.user.locale)], [tr('Vòng sửa'), q.revisionCap], [tr('Gửi lúc'), fmtDateTime(q.sentAt, ctx.user.timezone, ctx.user.locale)]]} /></Card><Card><CardHead title={tr('Phiên bản')} /><ul className="px-5 py-2">{vs.map((x) => <li key={String(x._id)} className="flex items-center justify-between py-1.5"><Link className={x._id.equals(q._id) ? 'font-semibold' : 'underline'} href={b + '/quotes/' + x._id}>v{x.version} · {formatMoney(x.totals.totalMinor, x.currency)}</Link><Status s={quoteState(x)} /></li>)}</ul></Card></div></div></>
  );
}

const D = ({ t, x }: { t: string; x: string }) => (x ? <div><h3 className="mb-1 font-semibold">{t}</h3><p className="max-w-[70ch] whitespace-pre-line">{x}</p></div> : null);
