import { getT } from '@/lib/locale';
import Link from 'next/link';
import { FolderKanban } from 'lucide-react';
import { one, pageMember, type SP } from '@/lib/page';
import { has, tzOf } from '@/lib/context';
import { listProjects, projectCovers, projectStats, STATUS_LABEL } from '@/modules/projects/service';
import { col } from '@/lib/db';
import { Badge, Card, Empty, LinkButton, PageHead, Pager, Progress, Status } from '@/components/ui/display';
import { FilterSearch, FilterSelect } from '@/components/ui/form';
import { SavedViews } from '@/components/saved-views';
import { fmtDate, isOverdue } from '@/lib/time';

export const metadata = { title: 'Dự án' };
export default async function Projects({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) { const tr = await getT();
  const { slug } = await params, sp = await searchParams, ctx = await pageMember(slug), b = '/w/' + slug + '/projects';
  const q = { status: one(sp.status), q: one(sp.q), org: one(sp.org), mine: one(sp.mine), cursor: one(sp.cursor) };
  const { rows, next } = await listProjects(ctx, q), st = await projectStats(ctx, rows.map((r) => r._id)), cov = await projectCovers(ctx, rows.map((r) => r._id));
  const orgs = await (await col('clientOrgs')).find({ workspaceId: ctx.ws._id, _id: { $in: rows.map((r) => r.orgId!).filter(Boolean) } }, { projection: { name: 1 } }).toArray();
  const views = await (await col('savedViews')).find({ workspaceId: ctx.ws._id, userId: ctx.user._id, scope: 'projects' }).toArray();
  const filtered = !!(q.status || q.q || q.mine), qs = new URLSearchParams(Object.entries(q).filter(([k, v]) => v && k !== 'cursor') as [string, string][]).toString();
  return (
    <>
      <PageHead title={tr('Dự án')} actions={has(ctx, 'project.create') ? <LinkButton href={b + '/new'}>{tr('Tạo dự án')}</LinkButton> : undefined} />
      <div className="mb-4 flex flex-wrap items-center gap-2"><FilterSearch placeholder={tr('Tìm theo tên')} value={q.q} /><FilterSelect name="status" label={tr('Trạng thái')} value={q.status} options={[{ value: '', label: tr('Chưa lưu trữ') }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label: tr(label) })), { value: 'all', label: tr('Tất cả') }]} /><FilterSelect name="mine" label={tr('Phụ trách')} value={q.mine} options={[{ value: '', label: tr('Mọi người phụ trách') }, { value: '1', label: tr('Tôi phụ trách') }]} /><SavedViews slug={slug} scope="projects" views={views.map((v) => ({ id: String(v._id), name: v.name, query: new URLSearchParams(v.query).toString() }))} base={b} current={qs} /></div>
      {rows.length ? <><ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((p) => { const s = st.get(String(p._id))!, late = isOverdue(p.dueAt) && !['completed', 'archived'].includes(p.status); return (
        <li key={String(p._id)}><Link href={b + '/' + p._id} className="lift press group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface">
          <div className="relative h-36 overflow-hidden bg-leaf-soft">{cov.get(String(p._id)) ? <img src={'/api/media/' + cov.get(String(p._id)) + '/content?r=thumb'} alt="" loading="lazy" className="size-full object-cover transition-transform duration-700 group-hover:scale-[1.06]" /> : <svg viewBox="-160 -120 320 140" className="sway absolute inset-x-0 -bottom-2 mx-auto h-32 fill-leaf opacity-30" aria-hidden>{[-50, -18, 18, 50].map((r) => <path key={r} transform={'rotate(' + r + ')'} d="M0 0C26-32 24-84 0-112C-24-84-26-32 0 0Z" />)}</svg>}</div><div className="flex flex-1 flex-col p-4">
          <div className="flex items-start justify-between gap-3"><span className="num text-xs text-muted">DA-{p.number}</span><Status s={p.status} /></div>
          <h2 className="mt-1 text-xl">{p.name}</h2><p className="text-sm text-muted">{orgs.find((o) => o._id.equals(p.orgId ?? ''))?.name ?? tr('Dự án nội bộ')}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">{s.changes > 0 && <Badge tone="mark">{s.changes}{' '}{tr('cần sửa')}</Badge>}{s.inReview > 0 && <Badge tone="warn">{s.inReview}{' '}{tr('chờ duyệt')}</Badge>}{s.late > 0 && <Badge tone="bad">{s.late}{' '}{tr('việc trễ')}</Badge>}{s.approved > 0 && <Badge tone="ok">{s.approved}/{s.deliverables}{' '}{tr('đã duyệt')}</Badge>}</div>
          <div className="mt-auto pt-4"><div className="mb-1 flex justify-between text-sm text-muted"><span>{s.progress == null ? tr('Chưa có mốc') : s.progress + '%'}</span><span className={late ? 'font-semibold text-bad' : ''}>{p.dueAt ? (late ? tr('Trễ hạn ') : tr('Hạn ')) + fmtDate(p.dueAt, tzOf(ctx)) : tr('Không có hạn')}</span></div><Progress value={s.progress ?? 0} label={tr('Tiến độ ') + p.name} tone={s.progress === 100 ? 'ok' : 'ink'} /></div></div>
        </Link></li>); })}</ul><Pager next={next} base={b + (qs ? '?' + qs : '')} /></>
        : <Card><Empty icon={<FolderKanban size={20} />} title={filtered ? tr('Không có dự án nào khớp') : tr('Chưa có dự án nào')} body={filtered ? tr('Thử bỏ bớt điều kiện lọc.') : has(ctx, 'project.create') ? tr('Tạo dự án từ mẫu để có sẵn mốc, việc và sản phẩm.') : tr('Bạn sẽ thấy dự án khi được thêm vào.')} action={filtered ? <LinkButton variant="soft" href={b}>{tr('Bỏ lọc')}</LinkButton> : has(ctx, 'project.create') ? <LinkButton href={b + '/new'}>{tr('Tạo dự án')}</LinkButton> : undefined} /></Card>}
    </>
  );
}
