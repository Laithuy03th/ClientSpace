import { pageMember, safe } from '@/lib/page';
import { loadProject, tzOf } from '@/lib/context';
import { col } from '@/lib/db';
import { Card, CardHead, Empty } from '@/components/ui/display';
import { addDays, fmtDay, DAY } from '@/lib/time';
import { CalendarDays } from 'lucide-react';

/** Read-only Gantt: one bar per task/milestone with real dates, dependency arrows, today line. No chart library. */
export default async function Timeline({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id)), tz = tzOf(ctx), w = { workspaceId: ctx.ws._id, projectId: p._id };
  const ts = (await (await col('tasks')).find(w).sort({ dueAt: 1 }).limit(200).toArray()).filter((t) => t.dueAt), ms = (await (await col('milestones')).find(w).sort({ dueAt: 1 }).toArray()).filter((m) => m.dueAt);
  const rows = [...ms.map((m) => ({ id: String(m._id), title: m.title, a: +m.dueAt!, b: +m.dueAt!, ms: true, done: m.status === 'done', dep: [] as string[] })), ...ts.map((t) => ({ id: String(t._id), title: t.title, a: +(t.startAt ?? addDays(t.dueAt!, -Math.max(1, Math.ceil((t.estimateMinutes ?? 480) / 480)))), b: +t.dueAt!, ms: false, done: t.status === 'done', dep: t.blockedBy.map(String) }))].sort((x, y) => x.a - y.a);
  if (!rows.length) return <Card><Empty icon={<CalendarDays size={20} />} title="Chưa có mốc hay việc nào có hạn" body="Đặt hạn cho việc để dòng thời gian hiện ra." /></Card>;
  const min = Math.min(...rows.map((r) => r.a), Date.now()) - 2 * DAY, max = Math.max(...rows.map((r) => r.b), Date.now()) + 3 * DAY, days = Math.ceil((max - min) / DAY), dw = Math.max(16, Math.min(44, 1100 / days)), W = days * dw, H = 38, x = (t: number) => ((t - min) / DAY) * dw, undated = await (await col('tasks')).countDocuments({ ...w, dueAt: null });
  return (
    <Card><CardHead title="Dòng thời gian" sub={undated ? undated + ' việc chưa có hạn nên không hiện ở đây. Việc không có ngày bắt đầu được vẽ theo ước tính.' : 'Việc không có ngày bắt đầu được vẽ theo ước tính.'} />
      <div className="flex"><ul className="w-40 flex-none border-r border-line sm:w-60"><li className="h-9" />{rows.map((r) => <li key={r.id} className="flex items-center truncate px-3 text-sm" style={{ height: H }} title={r.title}><span className={'truncate ' + (r.done ? 'text-muted line-through' : r.ms ? 'font-semibold' : '')}>{r.title}</span></li>)}</ul>
        <div className="scroll-x flex-1" tabIndex={0} aria-label="Biểu đồ thời gian, cuộn ngang"><svg width={W} height={rows.length * H + 36} role="img" aria-label={'Dòng thời gian ' + rows.length + ' mục'}>{Array.from({ length: days }, (_, i) => { const d = new Date(min + i * DAY), wd = d.getUTCDay(); return <g key={i}>{(wd === 0 || wd === 6) && <rect x={i * dw} y={36} width={dw} height={rows.length * H} fill="var(--sunken)" opacity=".6" />}{wd === 1 && <><line x1={i * dw} x2={i * dw} y1={24} y2={rows.length * H + 36} stroke="var(--line)" /><text x={i * dw + 4} y={20} fontSize="12" fill="var(--muted)">{fmtDay(d, tz)}</text></>}</g>; })}
          <line x1={x(Date.now())} x2={x(Date.now())} y1={26} y2={rows.length * H + 36} stroke="var(--mark)" strokeWidth="2" /><text x={x(Date.now()) + 4} y={34} fontSize="11" fill="var(--mark-ink)">Hôm nay</text>
          {rows.flatMap((r, i) => r.dep.map((d) => { const j = rows.findIndex((y) => y.id === d); if (j < 0) return null; const x1 = x(rows[j].b), y1 = 36 + j * H + H / 2, x2 = x(r.a), y2 = 36 + i * H + H / 2; return <path key={r.id + d} d={'M' + x1 + ' ' + y1 + ' C' + (x1 + 18) + ' ' + y1 + ' ' + (x2 - 18) + ' ' + y2 + ' ' + x2 + ' ' + y2} fill="none" stroke="var(--line-strong)" strokeWidth="1.5" strokeDasharray="4 3" />; }))}
          {rows.map((r, i) => { const y = 36 + i * H + H / 2, late = !r.done && r.b < Date.now(), c = r.done ? 'var(--ok)' : late ? 'var(--bad)' : 'var(--ink)'; return r.ms ? <g key={r.id}><rect x={-7} y={-7} width={14} height={14} transform={'translate(' + x(r.b) + ' ' + y + ') rotate(45)'} fill={c} /><title>{r.title + ', ' + fmtDay(new Date(r.b), tz) + (late ? ', trễ' : r.done ? ', xong' : '')}</title></g> : <g key={r.id}><rect x={x(r.a)} y={y - 9} width={Math.max(6, x(r.b) - x(r.a))} height={18} rx={4} fill={c} opacity={r.done ? 0.5 : 1} /><title>{r.title + ', đến ' + fmtDay(new Date(r.b), tz) + (late ? ', trễ' : '')}</title></g>; })}</svg></div></div>
    </Card>
  );
}
