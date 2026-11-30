import { SquarePen } from 'lucide-react';
import { pageClient, safe } from '@/lib/page';
import { loadProject } from '@/lib/context';
import { getT } from '@/lib/locale';
import { canDecideCr, listCrs } from '@/modules/quotes/service';
import { Card, Empty, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionForm, Check, Submit, Textarea } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { crDecideAction } from '@/app/p/actions';
import { formatMoney } from '@/lib/money';
import { fmtDateTime } from '@/lib/time';

export default async function PortalChanges({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageClient(slug), p = await safe(() => loadProject(ctx, id)), t = await getT(), l = ctx.user.locale, rows = await listCrs(ctx, p._id);
  return (
    <><PageHead back={{ href: '/p/' + slug + '/projects/' + id, label: p.name }} title={t('Phát sinh ngoài phạm vi')} sub={t('Phần việc thêm chỉ bắt đầu khi bạn chấp thuận. Không có khoản nào tự tính tiền.')} />
      {rows.length ? <ul className="space-y-4">{rows.map((c) => { const ok = canDecideCr(ctx, c); return <li key={String(c._id)}><Card className="p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><h2 className="text-xl">{c.title}</h2><Status s={c.status} t={t} /></div><p className="mt-2 max-w-[68ch] whitespace-pre-line">{c.description}</p><dl className="mt-4 grid gap-4 rounded-lg bg-sunken p-4 sm:grid-cols-3"><div><dt className="text-sm text-muted">{t('Chi phí thêm')}</dt><dd className="font-display text-2xl font-semibold">{c.amountMinor ? formatMoney(c.amountMinor, c.currency, l) : t('Không')}</dd></div><div><dt className="text-sm text-muted">{t('Thời gian thêm')}</dt><dd className="font-display text-2xl font-semibold">{c.deadlineDays ? t('{n} ngày', { n: c.deadlineDays }) : t('Không')}</dd></div><div><dt className="text-sm text-muted">{t('Vòng sửa thêm')}</dt><dd className="font-display text-2xl font-semibold">{c.extraRevisions || t('Không')}</dd></div></dl>
        {c.decision && <p className="mt-3 text-base text-muted">{c.decision.by.name} · {fmtDateTime(c.decision.at, ctx.user.timezone, l)}{c.decision.note && ' · “' + c.decision.note + '”'}</p>}
        {c.status === 'sent' && (ok ? <div className="mt-5 flex flex-wrap gap-2">{([true, false] as const).map((yes) => <DialogButton key={String(yes)} label={yes ? t('Chấp thuận') : t('Từ chối')} variant={yes ? 'ok' : 'soft'} size="lg" title={(yes ? t('Chấp thuận phát sinh') : t('Từ chối phát sinh'))} sub={c.title}><ActionForm action={crDecideAction.bind(null, slug)} opKey className="space-y-4"><input type="hidden" name="id" value={String(c._id)} /><input type="hidden" name="accept" value={String(yes)} />{yes && <Check name="confirm" label={t('Tôi đồng ý phạm vi, chi phí {m} và thời gian thêm {n} ngày', { m: formatMoney(c.amountMinor, c.currency, l), n: c.deadlineDays })} />}<Textarea label={t('Lời nhắn')} name="note" optional rows={2} /><Submit variant={yes ? 'ok' : 'primary'} size="lg" className="w-full">{yes ? t('Chấp thuận') : t('Từ chối')}</Submit></ActionForm></DialogButton>)}</div> : <div className="mt-4"><Notice>{c.amountMinor ? t('Cần người phụ trách thanh toán phía bạn chấp thuận.') : t('Cần người có quyền duyệt phía bạn chấp thuận.')}</Notice></div>)}</Card></li>; })}</ul> : <Card><Empty icon={<SquarePen size={20} />} title={t('Chưa có phát sinh nào')} /></Card>}</>
  );
}
