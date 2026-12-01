import Link from 'next/link';
import { FolderOpen } from 'lucide-react';
import { one, pageClient, type SP } from '@/lib/page';
import { tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { listProjects, projectCovers, projectStats } from '@/modules/projects/service';
import { listRequests } from '@/modules/requests/service';
import { Badge, Card, Empty, LinkButton, Pager, Progress, Status } from '@/components/ui/display';
import { fmtDate } from '@/lib/time';

export async function generateMetadata() { return { title: (await getT())('Dự án') }; }
export default async function PortalProjects({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params, ctx = await pageClient(slug), t = await getT(), b = '/p/' + slug, l = ctx.user.locale;
  const { rows, next } = await listProjects(ctx, { status: 'all', cursor: one((await searchParams).cursor) }), st = await projectStats(ctx, rows.map((r) => r._id)), req = await listRequests(ctx), cov = await projectCovers(ctx, rows.map((r) => r._id));
  return (
    <>
      <h1 className="mb-6 text-3xl">{t('Dự án')}</h1>
      {rows.length ? <ul className="grid gap-3 sm:grid-cols-2">{rows.map((p) => { const s = st.get(String(p._id))!; return <li key={String(p._id)}><Link href={b + '/projects/' + p._id} className="lift press group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface">{cov.get(String(p._id)) && <div className="h-44 overflow-hidden bg-leaf-soft"><img src={'/api/media/' + cov.get(String(p._id)) + '/content?r=thumb&as=client'} alt="" loading="lazy" className="size-full object-cover transition-transform duration-700 group-hover:scale-[1.06]" /></div>}<div className="flex flex-1 flex-col p-5"><div className="flex items-start justify-between gap-3"><h2 className="text-xl">{p.name}</h2><Status s={p.status} /></div>{p.clientSummary && <p className="mt-1 line-clamp-2 text-base text-muted">{p.clientSummary}</p>}<div className="mt-3 flex flex-wrap gap-1.5">{s.inReview > 0 && <Badge tone="mark">{t('{n} chờ duyệt', { n: s.inReview })}</Badge>}{s.approved > 0 && <Badge tone="ok">{t('{a}/{b} đã duyệt', { a: s.approved, b: s.deliverables })}</Badge>}</div><div className="mt-auto pt-4">{s.progress != null && <Progress value={s.progress} label={p.name} tone={s.progress === 100 ? 'ok' : 'ink'} />}<p className="mt-1.5 text-sm text-muted">{p.dueAt ? t('Dự kiến') + ' ' + fmtDate(p.dueAt, tzOf(ctx), l) : ''}</p></div></div></Link></li>; })}</ul> : <Card><Empty icon={<FolderOpen size={20} />} title={t('Chưa có dự án nào')} body={t('Dự án xuất hiện khi studio chia sẻ với bạn.')} /></Card>}
      <Pager next={next} base={b + '/projects'} />
      <div className="mt-10 mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl">{t('Yêu cầu của bạn')}</h2><LinkButton variant="soft" size="sm" href={b + '/requests'}>{t('Xem tất cả')}</LinkButton></div>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">{req.rows.slice(0, 6).map((r) => <li key={String(r._id)}><Link href={b + '/requests/' + r._id} className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-5 py-2.5 hover:bg-canvas"><span><span className="num text-sm text-muted">#{r.number}</span> {r.title}</span><Status s={r.status} /></Link></li>)}{!req.rows.length && <li className="px-5 py-6 text-muted">{t('Bạn chưa gửi yêu cầu nào.')}</li>}</ul>
    </>
  );
}
