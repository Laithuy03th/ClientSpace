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
export default async function Requests({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params, sp = await searchParams, ctx = await pageMember(slug), b = '/w/' + slug + '/requests', queue = one(sp.tab) === 'queue';
  const q = { status: one(sp.status), org: one(sp.org), service: one(sp.service), assignee: one(sp.assignee), priority: one(sp.priority), q: one(sp.q), cursor: one(sp.cursor), sort: queue ? 'queue' : '' };
  const [{ rows, next }, orgs, members, services] = [await listRequests(ctx, q), await listOrgs(ctx), await activeMembers(ctx), await (await col('services')).find({ workspaceId: ctx.ws._id }).toArray()];
  const on = (id: unknown) => orgs.find((o) => o.id === String(id))?.name ?? '', filtered = Object.entries(q).some(([k, v]) => v && !['cursor', 'sort'].includes(k)), qs = new URLSearchParams(Object.entries(q).filter(([k, v]) => v && k !== 'cursor' && k !== 'sort') as [string, string][]).toString();
  return (
    <>
      <PageHead title="Yêu cầu" sub="Khách gửi từ cổng, qua API, hoặc bạn nhập thay." actions={has(ctx, 'request.manage') ? <LinkButton href={b + '/new'}>Nhập thay khách</LinkButton> : undefined} />
      <TabLinks label="Cách xem" current={queue ? 'queue' : 'inbox'} items={[{ key: 'inbox', label: 'Hộp thư đến', href: b }, { key: 'queue', label: 'Hàng đợi theo khách', href: b + '?tab=queue' }]} />
      {queue ? (rows.length ? <div className="grid gap-4 lg:grid-cols-2">{[...new Set(rows.map((r) => String(r.orgId)))].map((o) => <Card key={o} className="p-4"><h2 className="mb-3 text-lg font-semibold">{on(o)}</h2><QueueList action={reqReorderAction.bind(null, slug)} items={rows.filter((r) => String(r.orgId) === o).map((r) => ({ id: String(r._id), title: r.title, href: b + '/' + r._id, status: r.status }))} /></Card>)}</div> : <Card><Empty icon={<Inbox size={20} />} title="Hàng đợi trống" /></Card>) : <>
        <div className="mb-4 flex flex-wrap gap-2"><FilterSearch placeholder="Tìm yêu cầu" value={q.q} /><FilterSelect name="status" label="Trạng thái" value={q.status} options={[{ value: '', label: 'Mọi trạng thái' }, { value: 'active', label: 'Đang xử lý' }, ...Object.entries(REQUEST_LABEL).map(([value, label]) => ({ value, label }))]} /><FilterSelect name="org" label="Khách" value={q.org} options={[{ value: '', label: 'Mọi khách' }, ...orgs.map((o) => ({ value: o.id, label: o.name }))]} /><FilterSelect name="service" label="Dịch vụ" value={q.service} options={[{ value: '', label: 'Mọi dịch vụ' }, ...services.map((s) => ({ value: String(s._id), label: s.name }))]} /><FilterSelect name="assignee" label="Phụ trách" value={q.assignee} options={[{ value: '', label: 'Mọi người' }, { value: 'me', label: 'Tôi' }, { value: 'none', label: 'Chưa giao' }, ...members.map((m) => ({ value: m.id, label: m.name }))]} /><FilterSelect name="priority" label="Ưu tiên" value={q.priority} options={[{ value: '', label: 'Mọi ưu tiên' }, ...Object.entries(PRIORITY).map(([value, label]) => ({ value, label }))]} /></div>
        <Card>{rows.length ? <><Table caption="Danh sách yêu cầu" head={['Yêu cầu', 'Khách', 'Trạng thái', 'Phụ trách', 'Ưu tiên', 'Hạn', 'Gửi']}>{rows.map((r) => <tr key={String(r._id)} className="hover:bg-canvas"><td><Link href={b + '/' + r._id} className="font-medium hover:underline"><span className="num text-sm text-muted">#{r.number}</span> {r.title}</Link></td><td data-label="Khách">{on(r.orgId)}</td><td data-label="Trạng thái"><Status s={r.status} /></td><td data-label="Phụ trách">{members.find((m) => m.id === String(r.assigneeId))?.name ?? 'Chưa giao'}</td><td data-label="Ưu tiên">{['high', 'urgent'].includes(r.priority) ? <Badge tone={r.priority === 'urgent' ? 'bad' : 'warn'}>{PRIORITY[r.priority]}</Badge> : PRIORITY[r.priority]}</td><td data-label="Hạn" className={isOverdue(r.dueAt) ? 'text-bad' : ''}>{r.dueAt ? fmtDate(r.dueAt, ctx.ws.timezone) : '—'}</td><td data-label="Gửi" className="text-muted">{r.submittedAt ? relative(r.submittedAt) : 'Nháp'}</td></tr>)}</Table><Pager next={next} base={b + (qs ? '?' + qs : '')} /></> : <Empty icon={<Inbox size={20} />} title={filtered ? 'Không có yêu cầu nào khớp' : 'Chưa có yêu cầu nào'} body={filtered ? undefined : 'Khách gửi yêu cầu từ cổng của họ. Bạn cũng có thể nhập thay.'} action={filtered ? <LinkButton variant="soft" href={b}>Bỏ lọc</LinkButton> : undefined} />}</Card></>}
    </>
  );
}
