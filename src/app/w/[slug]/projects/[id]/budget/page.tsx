import { pageMember, safe } from '@/lib/page';
import { has, loadProject } from '@/lib/context';
import { col, eq } from '@/lib/db';
import { projectEconomics } from '@/modules/time/service';
import { Card, CardHead, Empty, Progress, QuotaState, Stat, Table } from '@/components/ui/display';
import { ActionForm, Submit } from '@/components/ui/form';
import { billTimeAction } from '@/app/w/actions';
import { fmtDate, fmtMinutes } from '@/lib/time';
import { formatMoney, mulDiv } from '@/lib/money';

const m = (n: number | null) => (n == null ? 'Chưa có dữ liệu' : fmtMinutes(n));
export default async function Budget({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id)), e = await projectEconomics(ctx, p._id);
  const bill = has(ctx, 'finance.write') && has(ctx, 'rate.read') ? await (await col('timeEntries')).find({ workspaceId: ctx.ws._id, projectId: p._id, status: 'approved', billable: true, invoiceId: null, deletedAt: null, billRateMinor: { $gt: 0 } }).sort({ startedAt: 1 }).limit(200).toArray() : [];
  const users = await (await col('users')).find({ _id: { $in: bill.map((b) => b.userId) } }, { projection: { name: 1 } }).toArray(), pct = e.budgetMinutes && e.minutes != null ? Math.round((e.minutes / e.budgetMinutes) * 100) : null, $ = (n: number | null) => (n == null ? 'Chưa có dữ liệu' : formatMoney(n, e.currency));
  return (
    <div className="space-y-6">
      {!ctx.ent.features.has('time_tracking') && <QuotaState title="Theo dõi giờ có trong gói Studio" body="Bạn vẫn xem được số liệu đã ghi trước đây." href={'/w/' + slug + '/settings/billing'} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Stat label="Đã làm" value={<span className="text-2xl">{m(e.minutes)}</span>} sub={e.billable != null ? fmtMinutes(e.billable) + ' tính tiền' : undefined} /><Stat label="Ước tính từ việc" value={<span className="text-2xl">{m(e.estimate)}</span>} sub={e.tasksNoEstimate ? e.tasksNoEstimate + ' việc chưa ước tính' : undefined} />{e.canFin && <Stat label="Đã phát hành" value={<span className="text-2xl">{$(e.accrual)}</span>} sub={'Thực nhận ' + $(e.cash)} />}{e.canMargin && <Stat label="Lợi nhuận ước tính" value={<span className="text-2xl">{$(e.marginAccrual)}</span>} tone={e.marginAccrual != null && e.marginAccrual < 0 ? 'bad' : undefined} sub={'Theo tiền thực nhận: ' + $(e.marginCash)} />}</div>
      {e.budgetMinutes != null && <Card className="p-5"><div className="mb-2 flex justify-between"><span className="font-semibold">Ngân sách giờ</span><span className={pct! > 100 ? 'font-semibold text-bad' : ''}>{m(e.minutes)} / {fmtMinutes(e.budgetMinutes)}{pct != null && ' (' + pct + '%)'}</span></div><Progress value={pct ?? 0} label="Ngân sách giờ" tone={pct! > 100 ? 'bad' : pct! >= 80 ? 'mark' : 'ink'} /><p className="mt-2 text-sm text-muted">Cảnh báo một lần ở mốc {p.budgetThresholds.join('% và ')}%. Dự án không tự dừng.</p></Card>}
      {e.canMargin && <p className="text-sm text-muted">Lợi nhuận ước tính = tiền đã phát hành (trừ giảm giá) − giờ làm × đơn giá chi phí tại thời điểm ghi. {e.uncosted > 0 && fmtMinutes(e.uncosted) + ' chưa có đơn giá nên chưa tính. '}Đây không phải báo cáo kế toán.</p>}
      <Card><CardHead title="Ước tính và thực tế" />{e.perTask.length ? <Table caption="So sánh ước tính và thực tế" head={['Việc', 'Ước tính', 'Thực tế', 'Chênh lệch']}>{e.perTask.map((t) => <tr key={t.id}><td>{t.title}</td><td data-label="Ước tính">{m(t.estimate)}</td><td data-label="Thực tế">{m(t.actual)}</td><td data-label="Chênh lệch" className={t.estimate != null && t.actual != null && t.actual > t.estimate ? 'font-semibold text-bad' : ''}>{t.estimate != null && t.actual != null ? (t.actual > t.estimate ? '+' : '') + fmtMinutes(t.actual - t.estimate) : '—'}</td></tr>)}</Table> : <Empty title="Chưa có việc nào được ước tính hoặc ghi giờ" />}</Card>
      {bill.length > 0 && <Card><CardHead title="Giờ đã duyệt, chưa tính tiền" /><ActionForm action={billTimeAction.bind(null, slug)}><input type="hidden" name="projectId" value={id} /><ul className="divide-y divide-line">{bill.map((b) => <li key={String(b._id)}><label className="flex min-h-12 cursor-pointer items-center gap-3 px-5 py-2"><input type="checkbox" name="entryIds[]" value={String(b._id)} defaultChecked className="size-5" /><span className="flex-1">{users.find((u) => eq(u._id, b.userId))?.name} · {fmtDate(b.startedAt, ctx.ws.timezone)} <span className="text-muted">{b.note}</span></span><span>{fmtMinutes(b.minutes)}</span><span className="num w-32 text-right">{formatMoney(mulDiv(b.billRateMinor!, b.minutes, 60), b.currency)}</span></label></li>)}</ul><div className="border-t border-line p-4"><Submit>Tạo yêu cầu thanh toán nháp</Submit></div></ActionForm></Card>}
    </div>
  );
}
