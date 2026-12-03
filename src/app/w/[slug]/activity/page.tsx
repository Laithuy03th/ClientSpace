import { sayEvent } from '@/lib/say';
import { getT } from '@/lib/locale';
import { one, pageMember, type SP } from '@/lib/page';
import { feed } from '@/modules/projects/service';
import { col, eq } from '@/lib/db';
import { Badge, Card, Empty, PageHead, Pager } from '@/components/ui/display';
import { FilterSelect } from '@/components/ui/form';
import { fmtDateTime } from '@/lib/time';
import Link from 'next/link';
export const metadata = { title: 'Hoạt động' };
const TYPES = { project: 'Dự án', version: 'Phiên bản', feedback: 'Góp ý', review: 'Duyệt', task: 'Công việc', milestone: 'Mốc', change: 'Phát sinh', payment: 'Tiền về', invoice: 'Yêu cầu thanh toán', discussion: 'Trao đổi' };
export default async function Activity({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) { const tr = await getT();
  const { slug } = await params, sp = await searchParams, ctx = await pageMember(slug), type = one(sp.type) in TYPES ? one(sp.type) : '', { rows, next } = await feed(ctx, { cursor: one(sp.cursor), limit: 40, type }), ps = await (await col('projects')).find({ _id: { $in: rows.map((r) => r.projectId!).filter(Boolean) }, workspaceId: ctx.ws._id }, { projection: { name: 1 } }).toArray();
  return <><PageHead title={tr('Hoạt động')} /><div className="mb-4"><FilterSelect name="type" label={tr('Loại')} value={type} options={[{ value: '', label: tr('Mọi loại') }, ...Object.entries(TYPES).map(([value, label]) => ({ value, label: tr(label) }))]} /></div><Card>{rows.length ? <><ul className="divide-y divide-line">{rows.map((e) => <li key={String(e._id)} className="flex flex-wrap gap-x-3 px-5 py-2.5"><span className="flex-1 basis-72"><b>{e.actor.name}</b> {sayEvent(ctx.user.locale, e.text)}{e.audience === 'internal' && <Badge tone="inner" className="ml-2">{tr('Nội bộ')}</Badge>}</span><Link className="text-sm text-muted hover:underline" href={'/w/' + slug + '/projects/' + e.projectId}>{ps.find((p) => eq(p._id, e.projectId))?.name}</Link><span className="text-sm text-muted">{fmtDateTime(e.createdAt, ctx.user.timezone, ctx.user.locale)}</span></li>)}</ul><Pager next={next} base={'/w/' + slug + '/activity' + (type ? '?type=' + type : '')} /></> : <Empty title={tr('Chưa có hoạt động')} />}</Card></>;
}
