import { getT } from '@/lib/locale';
import Link from 'next/link';
import { CheckSquare, ChevronLeft, ChevronRight, Flag, FolderKanban, Layers } from 'lucide-react';
import { one, pageMember, type SP } from '@/lib/page';
import { calendarItems } from '@/modules/projects/service';
import { cx, LinkButton, PageHead } from '@/components/ui/display';
import { ActionButton, CopyButton } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { feedToken } from '@/modules/projects/feed';
import { calendarTokenAction } from '@/modules/auth/actions';
import { env } from '@/lib/env';
import { startOfDay, ymd } from '@/lib/time';

export const metadata = { title: 'Lịch' };
const IC = { task: CheckSquare, milestone: Flag, deliverable: Layers, project: FolderKanban } as const;
export default async function Calendar({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), tz = ctx.ws.timezone, today = ymd(new Date(), tz), raw = one((await searchParams).m), month = /^\d{4}-\d{2}$/.test(raw) ? raw : today.slice(0, 7);
  const [y, m] = month.split('-').map(Number), first = new Date(Date.UTC(y, m - 1, 1)), lead = (first.getUTCDay() + 6) % 7, start = new Date(first.getTime() - lead * 864e5), cells = Array.from({ length: 42 }, (_, i) => new Date(start.getTime() + i * 864e5).toISOString().slice(0, 10));
  const items = await calendarItems(ctx, startOfDay(cells[0], tz), startOfDay(new Date(Date.parse(cells[41]) + 864e5).toISOString().slice(0, 10), tz)), by = (d: string) => items.filter((x) => ymd(x.at, tz) === d), shift = (n: number) => new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7), hol = new Set(ctx.ws.policies.holidays), b = '/w/' + slug;
  for (const x of items) if (x.kind === 'project') x.title = tr(x.title);
  const href = (x: (typeof items)[number]) => b + '/projects/' + x.projectId + (x.kind === 'task' ? '/tasks?t=' + x.id : x.kind === 'deliverable' ? '/d/' + x.id : '');
  const Row = ({ x }: { x: (typeof items)[number] }) => { const I = IC[x.kind], late = !x.done && x.at < new Date(); return <Link href={href(x)} title={x.title + ' · ' + x.project} className={cx('flex items-center gap-1 truncate rounded px-1 py-0.5 text-xs hover:bg-sunken', x.done ? 'text-muted line-through' : late ? 'font-semibold text-bad' : '')}><I size={11} className="flex-none" aria-hidden /><span className="truncate">{late && tr('Trễ: ')}{x.title}</span></Link>; };
  const days = cells.slice(0, cells.findIndex((c, i) => i >= 28 && i % 7 === 0 && c.slice(0, 7) !== month) === -1 ? 42 : cells.findIndex((c, i) => i >= 28 && i % 7 === 0 && c.slice(0, 7) !== month));
  return (
    <>
      <PageHead title={tr('Tháng ') + m + ', ' + y} sub={tr('Giờ ') + tz.replace('_', ' ')} actions={<><LinkButton variant="soft" href={b + '/calendar?m=' + shift(-1)} aria-label={tr('Tháng trước')}><ChevronLeft size={17} /></LinkButton><LinkButton variant="soft" href={b + '/calendar'}>{tr('Hôm nay')}</LinkButton><LinkButton variant="soft" href={b + '/calendar?m=' + shift(1)} aria-label={tr('Tháng sau')}><ChevronRight size={17} /></LinkButton><DialogButton label={tr('Xuất ICS')} variant="soft" title={tr('Lịch cá nhân (ICS)')} sub={tr('Gồm mốc, sản phẩm và hạn dự án bạn được xem. Việc riêng không có trong lịch này.')}><div className="space-y-3">{ctx.user.calToken ? <div className="flex gap-2"><input readOnly aria-label={tr('Link lịch')} className="field num" value={env().APP_URL + '/api/calendar/' + feedToken(ctx.user) + '.ics?ws=' + slug} /><CopyButton text={env().APP_URL + '/api/calendar/' + feedToken(ctx.user) + '.ics?ws=' + slug}>{tr('Sao chép')}</CopyButton></div> : <p>{tr('Tạo link riêng để thêm vào Google Calendar hoặc Apple Calendar.')}</p>}<ActionButton action={calendarTokenAction} size="md">{ctx.user.calToken ? tr('Đổi link (link cũ ngừng hoạt động)') : tr('Tạo link')}</ActionButton></div></DialogButton></>} />
      <div className="hidden overflow-hidden rounded-lg border border-line bg-surface md:block"><div className="grid grid-cols-7 border-b border-line text-sm text-muted">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <div key={d} className="px-2 py-2">{d}</div>)}</div><div className="grid grid-cols-7">{days.map((d, i) => { const list = by(d), off = hol.has(d) || !ctx.ws.policies.workDays.includes(new Date(d + 'T00:00:00Z').getUTCDay()); return <div key={d} className={cx('min-h-28 border-line p-1.5', i % 7 < 6 && 'border-r', i < days.length - 7 && 'border-b', off && 'bg-canvas', d.slice(0, 7) !== month && 'bg-canvas')}><p className={cx('mb-1 text-sm', d === today ? 'pin inline-grid size-6 place-items-center bg-ink font-semibold text-on-ink' : 'text-muted')}>{Number(d.slice(8))}{d === today && <span className="sr-only">{' '}{tr('(hôm nay)')}</span>}{hol.has(d) && <span className="ml-1 text-xs">{tr('Nghỉ')}</span>}</p>{list.slice(0, 4).map((x) => <Row key={x.kind + x.id} x={x} />)}{list.length > 4 && <details><summary className="cursor-pointer text-xs text-muted">+{list.length - 4}</summary>{list.slice(4).map((x) => <Row key={x.kind + x.id} x={x} />)}</details>}</div>; })}</div></div>
      <ol className="space-y-4 md:hidden">{days.filter((d) => d.slice(0, 7) === month && by(d).length).map((d) => <li key={d}><h2 className={cx('mb-1 text-base font-semibold', d === today && 'text-mark')}>{Number(d.slice(8))}/{m}{d === today && tr(' · hôm nay')}</h2><div className="rounded-lg border border-line bg-surface p-2">{by(d).map((x) => <div key={x.kind + x.id} className="[&_a]:min-h-10 [&_a]:text-base"><Row x={x} /></div>)}</div></li>)}{!items.length && <li className="text-muted">{tr('Không có mục nào trong tháng này.')}</li>}</ol>
    </>
  );
}
