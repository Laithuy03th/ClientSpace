import { getT } from '@/lib/locale';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import { one, pageMember, safe, type SP } from '@/lib/page';
import { has } from '@/lib/context';
import { listQuotes, QUOTE_LABEL, quoteState } from '@/modules/quotes/service';
import { listOrgs } from '@/modules/clients/service';
import { Card, Empty, LinkButton, PageHead, QuotaState, Status, Table } from '@/components/ui/display';
import { FilterSelect } from '@/components/ui/form';
import { formatMoney } from '@/lib/money';
import { fmtDate } from '@/lib/time';
export const metadata = { title: 'Báo giá' };
export default async function Quotes({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), st = one((await searchParams).status), rows = await safe(() => listQuotes(ctx, { status: st })), orgs = await listOrgs(ctx), b = '/w/' + slug + '/quotes', ok = ctx.ent.features.has('quotes');
  return <><PageHead title={tr('Báo giá')} actions={has(ctx, 'finance.write') && ok ? <LinkButton href={b + '/new'}>{tr('Tạo báo giá')}</LinkButton> : undefined} />{!ok && <div className="mb-4"><QuotaState title={tr('Báo giá có trong gói Solo trở lên')} body={tr('Báo giá cũ vẫn xem được.')} href={'/w/' + slug + '/settings/billing'} /></div>}<div className="mb-4"><FilterSelect name="status" label={tr('Trạng thái')} value={st} options={[{ value: '', label: tr('Mọi trạng thái') }, ...Object.entries(QUOTE_LABEL).filter(([k]) => k !== 'expired').map(([value, label]) => ({ value, label: tr(label) }))]} /></div><Card>{rows.length ? <Table caption={tr('Báo giá')} head={[tr('Báo giá'), tr('Khách'), tr('Trạng thái'), tr('Hiệu lực'), tr('Tổng')]}>{rows.map((q) => <tr key={String(q._id)} className="hover:bg-canvas"><td><Link className="font-medium hover:underline" href={b + '/' + q._id}>{q.title}</Link><span className="num block text-sm text-muted">BG-{q.number} v{q.version}</span></td><td data-label={tr('Khách')}>{orgs.find((o) => o.id === String(q.orgId))?.name ?? '—'}</td><td data-label={tr('Trạng thái')}><Status s={quoteState(q)} /></td><td data-label={tr('Hiệu lực')}>{fmtDate(q.validUntil, ctx.ws.timezone, ctx.user.locale)}</td><td data-label={tr('Tổng')} className="num text-right">{formatMoney(q.totals.totalMinor, q.currency)}</td></tr>)}</Table> : <Empty icon={<FileText size={20} />} title={st ? tr('Không có báo giá nào khớp') : tr('Chưa có báo giá')} body={st ? undefined : tr('Khách chấp thuận báo giá trong cổng, rồi bạn chuyển thành dự án và các đợt thanh toán.')} action={has(ctx, 'finance.write') && ok && !st ? <LinkButton href={b + '/new'}>{tr('Tạo báo giá')}</LinkButton> : undefined} />}</Card></>;
}
