import { redirect } from 'next/navigation';
import { pageMember } from '@/lib/page';
import { has } from '@/lib/context';
import { col } from '@/lib/db';
import { AUTO_ACTIONS, AUTO_EVENTS } from '@/modules/ops/integrations';
import { Badge, Card, CardHead, QuotaState } from '@/components/ui/display';
import { ActionButton, ActionForm, Input, Select, Submit } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { ruleAction, ruleSetAction } from '@/app/w/actions';
import { relative } from '@/lib/time';
export const metadata = { title: 'Tự động hoá' };
export default async function Automation({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, ctx = await pageMember(slug), rules = await (await col('automationRules')).find({ workspaceId: ctx.ws._id }).toArray();
  if (!has(ctx, 'automation.manage')) redirect('/denied');
  const ok = ctx.ent.features.has('automation');
  return <div className="max-w-4xl space-y-4">{!ok && <QuotaState title="Tự động hoá thuộc gói Agency" body="Các nhắc hạn cơ bản (duyệt, thanh toán, gói) luôn chạy ở mọi gói." href={'/w/' + slug + '/settings/billing'} />}<Card><CardHead title="Quy tắc" sub="Khi một việc xảy ra thì nhắc người hoặc tạo việc. Chạy khi hệ thống xử lý hàng đợi, có thể trễ vài phút." action={ok && <DialogButton label="Thêm quy tắc" size="sm" title="Quy tắc mới"><ActionForm action={ruleAction.bind(null, slug)} className="space-y-4"><Input label="Tên" name="name" /><Select label="Khi" name="event" options={Object.entries(AUTO_EVENTS).map(([value, label]) => ({ value, label }))} /><Select label="Do" name="actorKind" options={[{ value: '', label: 'Bất kỳ ai' }, { value: 'client', label: 'Khách hàng' }, { value: 'guest', label: 'Khách mời' }, { value: 'member', label: 'Người trong studio' }]} /><Input label="Chỉ khi nội dung chứa" name="contains" optional /><Select label="Thì" name="action" options={Object.entries(AUTO_ACTIONS).map(([value, label]) => ({ value, label }))} /><Input label="Nội dung nhắc hoặc tên việc" name="text" /><Submit>Thêm</Submit></ActionForm></DialogButton>} />{rules.length ? <ul className="divide-y divide-line">{rules.map((r) => <li key={String(r._id)} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className="flex-1"><b>{r.name}</b>{!r.active && <Badge className="ml-2">Tạm dừng</Badge>}<span className="block text-sm text-muted">{AUTO_EVENTS[r.event as keyof typeof AUTO_EVENTS]} → {AUTO_ACTIONS[r.action.type as keyof typeof AUTO_ACTIONS]}: “{r.action.params.text}” · đã chạy {r.runs} lần{r.lastRunAt && ', lần cuối ' + relative(r.lastRunAt)}</span></span><ActionButton action={ruleSetAction.bind(null, slug)} data={{ id: String(r._id), op: r.active ? 'pause' : 'resume' }} variant="ghost">{r.active ? 'Tạm dừng' : 'Bật lại'}</ActionButton><ActionButton action={ruleSetAction.bind(null, slug)} data={{ id: String(r._id), op: 'delete' }} variant="ghost" confirm="Xoá quy tắc này?">Xoá</ActionButton></li>)}</ul> : <p className="px-5 py-6 text-muted">Chưa có quy tắc.</p>}</Card></div>;
}
