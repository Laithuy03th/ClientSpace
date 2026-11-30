import Link from 'next/link';
import { Inbox } from 'lucide-react';
import { one, pageClient, type SP } from '@/lib/page';
import { getT } from '@/lib/locale';
import { listRequests } from '@/modules/requests/service';
import { Card, CardHead, Empty, LinkButton, Pager, Status } from '@/components/ui/display';
import { QueueList } from '@/components/queue-list';
import { reorderAction } from '@/app/p/actions';
import { relative } from '@/lib/time';
export default async function Requests({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params, ctx = await pageClient(slug), t = await getT(), b = '/p/' + slug + '/requests', { rows, next } = await listRequests(ctx, { cursor: one((await searchParams).cursor) }), active = (await listRequests(ctx, { sort: 'queue' })).rows;
  return <><div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl">{t('Yêu cầu của bạn')}</h1><LinkButton variant="brand" href={b + '/new'}>{t('Gửi yêu cầu')}</LinkButton></div>{active.length > 1 && <Card className="mb-6"><CardHead title={t('Thứ tự đang xử lý')} sub={ctx.ws.policies.clientCanReorder ? t('Bạn có thể đổi thứ tự.') : t('Studio sắp xếp thứ tự này.')} /><div className="p-4"><QueueList action={reorderAction.bind(null, slug)} canMove={ctx.ws.policies.clientCanReorder && ctx.ws.status === 'active'} items={active.map((r) => ({ id: String(r._id), title: r.title, href: b + '/' + r._id, status: r.status }))} /></div></Card>}<Card>{rows.length ? <><ul className="divide-y divide-line">{rows.map((r) => <li key={String(r._id)}><Link href={r.status === 'draft' ? b + '/new?id=' + r._id : b + '/' + r._id} className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-canvas"><span><span className="num text-sm text-muted">#{r.number}</span> <span className="font-semibold">{r.title}</span><span className="block text-sm text-muted">{relative(r.updatedAt, ctx.user.locale)}</span></span><Status s={r.status} t={t} /></Link></li>)}</ul><Pager next={next} base={b} /></> : <Empty icon={<Inbox size={20} />} title={t('Bạn chưa gửi yêu cầu nào')} body={t('Cần một sản phẩm mới? Gửi brief ngắn, studio sẽ xác nhận phạm vi.')} action={<LinkButton variant="brand" href={b + '/new'}>{t('Gửi yêu cầu')}</LinkButton>} />}</Card></>;
}
