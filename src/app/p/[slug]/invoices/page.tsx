import Link from 'next/link';
import { Receipt } from 'lucide-react';
import { notFound } from 'next/navigation';
import { pageClient } from '@/lib/page';
import { getT } from '@/lib/locale';
import { balance, invState, listInvoices } from '@/modules/invoices/service';
import { listQuotes, quoteState } from '@/modules/quotes/service';
import { listRetainers } from '@/modules/time/service';
import { Card, CardHead, Empty, Progress, Status } from '@/components/ui/display';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtMinutes } from '@/lib/time';
export default async function PortalInvoices({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, ctx = await pageClient(slug), t = await getT(), b = '/p/' + slug, l = ctx.user.locale, tz = ctx.user.timezone;
  if (!ctx.billingOrgIds.length) notFound();
  const [inv, quotes, rets] = [await listInvoices(ctx), await listQuotes(ctx), await listRetainers(ctx)], open = inv.filter((v) => v.status === 'issued' && balance(v) > 0), due: Record<string, number> = {};
  for (const v of open) due[v.currency] = (due[v.currency] ?? 0) + balance(v);
  return (
    <><h1 className="text-3xl">{t('Thanh toán')}</h1><p className="mt-1 mb-6 text-muted">{open.length ? t('Còn phải trả') + ': ' + Object.entries(due).map(([c, n]) => formatMoney(n, c, l)).join(' · ') : t('Bạn không còn khoản nào phải trả.')}</p>
      <Card className="mb-6"><CardHead title={t('Yêu cầu thanh toán')} />{inv.length ? <ul className="divide-y divide-line">{inv.map((v) => <li key={String(v._id)}><Link href={b + '/invoices/' + v._id} className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-canvas"><span className="min-w-0 flex-1 basis-48"><span className="block font-semibold">{v.title}</span><span className="text-sm text-muted"><span className="num">{v.number}</span> · {t('hạn')} {fmtDate(v.dueAt, tz, l)}</span></span><Status s={invState(v)} t={t} /><span className="num min-w-28 text-right font-semibold">{formatMoney(v.status === 'issued' ? balance(v) : v.totals.totalMinor, v.currency, l)}</span></Link></li>)}</ul> : <Empty icon={<Receipt size={20} />} title={t('Chưa có yêu cầu thanh toán')} />}</Card>
      <Card className="mb-6"><CardHead title={t('Báo giá')} />{quotes.length ? <ul className="divide-y divide-line">{quotes.map((q) => <li key={String(q._id)}><Link href={b + '/quotes/' + q._id} className="flex min-h-16 flex-wrap items-center gap-4 px-5 py-3 hover:bg-canvas"><span className="flex-1 basis-48 font-semibold">{q.title}</span><Status s={quoteState(q) === 'sent' ? 'sent' : quoteState(q)} t={t} /><span className="num min-w-28 text-right">{formatMoney(q.totals.totalMinor, q.currency, l)}</span></Link></li>)}</ul> : <p className="px-5 py-6 text-muted">{t('Chưa có báo giá.')}</p>}</Card>
      {rets.length > 0 && <Card><CardHead title={t('Gói theo kỳ')} /><ul className="divide-y divide-line">{rets.map((r) => { const f = (n: number) => (r.unit === 'minute' ? fmtMinutes(n) : n + ' credit'); return <li key={String(r._id)} className="px-5 py-4"><div className="mb-2 flex justify-between gap-3"><span className="font-semibold">{r.name}</span><span>{t('Còn')} {f(r.balance)} / {f(r.quota)}</span></div><Progress value={(Math.max(0, r.balance) / r.quota) * 100} label={r.name} /><p className="mt-1 text-sm text-muted">{t('Kỳ đến')} {fmtDate(r.periodEnd, tz, l)}</p></li>; })}</ul></Card>}</>
  );
}
