import { getT } from '@/lib/locale';
import { pageMember, safe } from '@/lib/page';
import { loadProject, tzOf } from '@/lib/context';
import { col } from '@/lib/db';
import { Card, CardHead, Empty } from '@/components/ui/display';
import { addDays, DAY } from '@/lib/time';
import { TimelineChart } from '@/components/timeline-chart';
import { rescheduleAction } from '@/app/w/actions';
import { CalendarDays } from 'lucide-react';

/** Gantt: one bar per task/milestone with real dates, dependency arrows, today line. No chart library. */
export default async function Timeline({ params }: { params: Promise<{ slug: string; id: string }> }) { const tr = await getT();
  const { slug, id } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id)), tz = tzOf(ctx), w = { workspaceId: ctx.ws._id, projectId: p._id };
  const ts = (await (await col('tasks')).find(w).sort({ dueAt: 1 }).limit(200).toArray()).filter((t) => t.dueAt), ms = (await (await col('milestones')).find(w).sort({ dueAt: 1 }).toArray()).filter((m) => m.dueAt);
  const rows = [...ms.map((m) => ({ id: String(m._id), title: m.title, a: +m.dueAt!, b: +m.dueAt!, ms: true, done: m.status === 'done', dep: [] as string[], revision: 0, hasStart: true })), ...ts.map((t) => ({ id: String(t._id), title: t.title, a: +(t.startAt ?? addDays(t.dueAt!, -Math.max(1, Math.ceil((t.estimateMinutes ?? 480) / 480)))), b: +t.dueAt!, ms: false, done: t.status === 'done', dep: t.blockedBy.map(String), revision: t.revision, hasStart: !!t.startAt }))].sort((x, y) => x.a - y.a);
  if (!rows.length) return <Card><Empty icon={<CalendarDays size={20} />} title={tr('Chưa có mốc hay việc nào có hạn')} body={tr('Đặt hạn cho việc để dòng thời gian hiện ra.')} /></Card>;
  const min = Math.min(...rows.map((r) => r.a), Date.now()) - 2 * DAY, max = Math.max(...rows.map((r) => r.b), Date.now()) + 3 * DAY, days = Math.ceil((max - min) / DAY), dw = Math.max(16, Math.min(44, 1100 / days)), H = 38, undated = await (await col('tasks')).countDocuments({ ...w, dueAt: null });
  return (
    <Card><CardHead title={tr('Dòng thời gian')} sub={undated ? undated + tr(' việc chưa có hạn nên không hiện ở đây. Việc không có ngày bắt đầu được vẽ theo ước tính.') : tr('Kéo thanh việc để dời hạn, hoặc chọn rồi dùng ← → và Enter. Việc không có ngày bắt đầu được vẽ theo ước tính.')} />
      <div className="flex"><ul className="w-40 flex-none border-r border-line sm:w-60"><li className="h-9" />{rows.map((r) => <li key={r.id} className="flex items-center truncate px-3 text-sm" style={{ height: H }} title={r.title}><span className={'truncate ' + (r.done ? 'text-muted line-through' : r.ms ? 'font-semibold' : '')}>{r.title}</span></li>)}</ul>
        <div className="scroll-x flex-1" tabIndex={0} aria-label={tr('Biểu đồ thời gian, cuộn ngang')}><TimelineChart rows={rows} min={min} days={days} dw={dw} tz={tz} now={Date.now()} can={p.right !== 'view' && ctx.ws.status === 'active'} action={rescheduleAction.bind(null, slug)} /></div></div>
    </Card>
  );
}
