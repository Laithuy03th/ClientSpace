import { getT } from '@/lib/locale';
import { one, pageMember, safe, type SP } from '@/lib/page';
import { loadProject, tzOf } from '@/lib/context';
import { col } from '@/lib/db';
import { listTasks, PRIORITY, TASK_STATUS } from '@/modules/projects/service';
import { activeMembers } from '@/modules/workspaces/service';
import { TaskBoard, type TaskVM } from '@/components/task-board';
import { FilterSearch, FilterSelect } from '@/components/ui/form';
import { SavedViews } from '@/components/saved-views';
import { ymd } from '@/lib/time';

export default async function Tasks({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: SP }) { const tr = await getT();
  const { slug, id } = await params, sp = await searchParams, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id)), b = '/w/' + slug + '/projects/' + id + '/tasks';
  const q = { status: one(sp.status), assignee: one(sp.assignee), priority: one(sp.priority), q: one(sp.q), due: one(sp.due), view: one(sp.view) };
  const [tasks, members, ms, fields, views, all] = [await listTasks(ctx, p._id, q), await activeMembers(ctx), await (await col('milestones')).find({ workspaceId: ctx.ws._id, projectId: p._id }).sort({ order: 1 }).toArray(), await (await col('customFields')).find({ workspaceId: ctx.ws._id, entity: 'task' }).toArray(), await (await col('savedViews')).find({ workspaceId: ctx.ws._id, userId: ctx.user._id, scope: 'tasks:' + id }).toArray(), await (await col('tasks')).find({ workspaceId: ctx.ws._id, projectId: p._id }, { projection: { title: 1, status: 1 } }).limit(500).toArray()];
  const vm: TaskVM[] = tasks.map((t) => ({ id: String(t._id), title: t.title, description: t.description, status: t.status, assigneeId: t.assigneeId ? String(t.assigneeId) : '', priority: t.priority, startAt: t.startAt ? t.startAt.toISOString().slice(0, 10) : '', dueAt: t.dueAt ? ymd(t.dueAt, ctx.ws.timezone) : '', late: !!t.dueAt && t.dueAt < new Date() && t.status !== 'done', labels: t.labels, checklist: t.checklist, order: t.order, milestoneId: t.milestoneId ? String(t.milestoneId) : '', estimate: t.estimateMinutes ? String(t.estimateMinutes / 60).replace('.', ',') : '', blockedBy: t.blockedBy.map(String), blocked: t.blockedBy.some((x) => all.find((y) => y._id.equals(x))?.status !== 'done'), revision: t.revision, custom: t.custom, source: t.source ? { href: '/w/' + slug + '/projects/' + id + '/d/' + t.source.deliverableId + '?thread=' + t.source.threadId, internal: t.source.visibility === 'internal' } : null }));
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2"><FilterSearch placeholder={tr('Tìm việc')} value={q.q} /><FilterSelect name="assignee" label={tr('Người làm')} value={q.assignee} options={[{ value: '', label: tr('Mọi người') }, { value: 'me', label: tr('Việc của tôi') }, { value: 'none', label: tr('Chưa giao') }, ...members.map((m) => ({ value: m.id, label: m.name }))]} /><FilterSelect name="priority" label={tr('Ưu tiên')} value={q.priority} options={[{ value: '', label: tr('Mọi mức ưu tiên') }, ...Object.entries(PRIORITY).map(([value, label]) => ({ value, label: tr(label) }))]} /><FilterSelect name="due" label={tr('Hạn')} value={q.due} options={[{ value: '', label: tr('Mọi hạn') }, { value: 'overdue', label: tr('Quá hạn') }, { value: 'week', label: tr('7 ngày tới') }]} /><FilterSelect name="view" label={tr('Kiểu xem')} value={q.view} options={[{ value: '', label: tr('Bảng Kanban') }, { value: 'list', label: tr('Danh sách') }]} /><SavedViews slug={slug} scope={'tasks:' + id} base={b} current={qs} views={views.map((v) => ({ id: String(v._id), name: v.name, query: new URLSearchParams(v.query).toString() }))} /></div>
      <TaskBoard key={qs} slug={slug} projectId={id} tasks={vm} can={p.right !== 'view' && ctx.ws.status === 'active'} list={q.view === 'list'} openId={one(sp.t)} people={members.map((m) => ({ value: m.id, label: m.name }))} milestones={ms.map((m) => ({ value: String(m._id), label: m.title }))} all={all.map((t) => ({ value: String(t._id), label: t.title }))} fields={fields.map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options }))} statuses={Object.fromEntries(Object.entries(TASK_STATUS).map(([a, l]) => [a, tr(l)])) as typeof TASK_STATUS} tz={tzOf(ctx)} filtered={!!(q.q || q.assignee || q.priority || q.due)} timer={ctx.ent.features.has('time_tracking')} />
    </>
  );
}
