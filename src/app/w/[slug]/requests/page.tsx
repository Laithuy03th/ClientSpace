import { getT } from '@/lib/locale';
import Link from 'next/link';
import { Inbox } from 'lucide-react';
import { one, pageMember, type SP } from '@/lib/page';
import { has } from '@/lib/context';
import { listRequests, REQUEST_LABEL } from '@/modules/requests/service';
import { listOrgs } from '@/modules/clients/service';
import { activeMembers } from '@/modules/workspaces/service';
import { col } from '@/lib/db';
import { Badge, Card, Empty, LinkButton, PageHead, Pager, Status, Table, TabLinks } from '@/components/ui/display';
import { FilterSearch, FilterSelect } from '@/components/ui/form';
import { QueueList } from '@/components/queue-list';
import { reqReorderAction } from '@/app/w/actions';
import { fmtDate, relative, isOverdue } from '@/lib/time';
import { PRIORITY } from '@/modules/projects/service';

export const metadata = { title: 'Yêu cầu' };
export default async function Requests({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) { const tr = await getT();
  const { slug } = await params, sp = await searchParams, ctx = await pageMember(slug), b = '/w/' + slug + '/requests', queue = one(sp.tab) === 'queue';
  const q = { status: one(sp.status), org: one(sp.org), service: one(sp.service), assignee: one(sp.assignee), priority: one(sp.priority), q: one(sp.q), cursor: one(sp.cursor), sort: queue ? 'queue' : '' };
  const [{ rows, next }, orgs, members, services] = [await listRequests(ctx, q), await listOrgs(ctx), await activeMembers(ctx), await (await col('services')).find({ workspaceId: ctx.ws._id }).toArray()];
  const on = (id: unknown) => orgs.find((o) => o.id === String(id))?.name ?? '', filtered = Object.entries(q).some(([k, v]) => v && !['cursor', 'sort'].includes(k)), qs = new URLSearchParams(Object.entries(q).filter(([k, v]) => v && k !== 'cursor' && k !== 'sort') as [string, string][]).toString();
  return (
    <>
      <PageHead title={tr('Yêu cầu')} sub={tr('Khách gửi từ cổng, qua API, hoặc bạn nhập thay.')} actions={has(ctx, 'request.manage') ? <LinkButton href={b + '/new'}>{tr('Nhập thay khách')}</LinkButton> : undefined} />
      <TabLinks label={tr('Cách xem')} current={queue ? 'queue' : 'inbox'} items={[{ key: 'inbox', label: tr('Hộp thư đến'), href: b }, { key: 'queue', label: tr('Hàng đợi theo khách'), href: b + '?tab=queue' }]} />
      {queue ? (rows.length ? <div className="grid gap-4 lg:grid-cols-2">{[...new Set(rows.map((r) => String(r.orgId)))].map((o) => <Card key={o} className="p-4"><h2 className="mb-3 text-lg font-semibold">{on(o)}</h2><QueueList action={reqReorderAction.bind(null, slug)} items={rows.filter((r) => String(r.orgId) === o).map((r) => ({ id: String(r._id), title: r.title, href: b + '/' + r._id, status: r.status }))} /></Card>)}</div> : <Card><Empty icon={<Inbox size={20} />} title={tr('Hàng đợi trống')} /></Card>) : <>
        <div className="mb-4 flex flex-wrap gap-2"><FilterSearch placeholder={tr('Tìm yêu cầu')} value={q.q} /><FilterSelect name="status" label={tr('Trạng thái')} value={q.status} options={[{ value: '', label: tr('Mọi trạng thái') }, { value: 'active', label: tr('Đang xử lý') }, ...Object.entries(REQUEST_LABEL).map(([value, label]) => ({ value, label: tr(label) }))]} /><FilterSelect name="org" label={tr('Khách')} value={q.org} options={[{ value: '', label: tr('Mọi khách') }, ...orgs.map((o) => ({ value: o.id, label: o.name }))]} /><FilterSelect name="service" label={tr('Dịch vụ')} value={q.service} options={[{ value: '', label: tr('Mọi dịch vụ') }, ...services.map((s) => ({ value: String(s._id), label: s.name }))]} /><FilterSelect name="assignee" label={tr('Phụ trách')} value={q.assignee} options={[{ value: '', label: tr('Mọi người') }, { value: 'me', label: tr('Tôi') }, { value: 'none', label: tr('Chưa giao') }, ...members.map((m) => ({ value: m.id, label: m.name }))]} /><FilterSelect name="priority" label={tr('Ưu tiên')} value={q.priority} options={[{ value: '', label: tr('Mọi ưu tiên') }, ...Object.entries(PRIORITY).map(([value, label]) => ({ value, label: tr(label) }))]} /></div>
        <Card>{rows.length ? <><Table caption={tr('Danh sách yêu cầu')} head={[tr('Yêu cầu'), tr('Khách'), tr('Trạng thái'), tr('Phụ trách'), tr('Ưu tiên'), tr('Hạn'), tr('Gửi')]}>{rows.map((r) => <tr key={String(r._id)} className="hover:bg-canvas"><td><Link href={b + '/' + r._id} className="font-medium hover:underline"><span className="num text-sm text-muted">#{r.number}</span> {r.title}</Link></td><td data-label={tr('Khách')}>{on(r.orgId)}</td><td data-label={tr('Trạng thái')}><Status s={r.status} /></td><td data-label={tr('Phụ trách')}>{members.find((m) => m.id === String(r.assigneeId))?.name ?? tr('Chưa giao')}</td><td data-label={tr('Ưu tiên')}>{['high', 'urgent'].includes(r.priority) ? <Badge tone={r.priority === 'urgent' ? 'bad' : 'warn'}>{tr(PRIORITY[r.priority])}</Badge> : tr(PRIORITY[r.priority])}</td><td data-label={tr('Hạn')} className={isOverdue(r.dueAt) ? 'text-bad' : ''}>{r.dueAt ? fmtDate(r.dueAt, ctx.ws.timezone, ctx.user.locale) : '—'}</td><td data-label={tr('Gửi')} className="text-muted">{r.submittedAt ? relative(r.submittedAt, ctx.user.locale) : tr('Nháp')}</td></tr>)}</Table><Pager next={next} base={b + (qs ? '?' + qs : '')} /></> : <Empty icon={<Inbox size={20} />} title={filtered ? tr('Không có yêu cầu nào khớp') : tr('Chưa có yêu cầu nào')} body={filtered ? undefined : tr('Khách gửi yêu cầu từ cổng của họ. Bạn cũng có thể nhập thay.')} action={filtered ? <LinkButton variant="soft" href={b}>{tr('Bỏ lọc')}</LinkButton> : undefined} />}</Card></>}
    </>
  );
}
