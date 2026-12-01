import { getT } from '@/lib/locale';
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
export default async function Automation({ params }: { params: Promise<{ slug: string }> }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), rules = await (await col('automationRules')).find({ workspaceId: ctx.ws._id }).toArray();
  if (!has(ctx, 'automation.manage')) redirect('/denied');
  const ok = ctx.ent.features.has('automation');
  return <div className="max-w-4xl space-y-4">{!ok && <QuotaState title={tr('Tự động hoá thuộc gói Agency')} body={tr('Các nhắc hạn cơ bản (duyệt, thanh toán, gói) luôn chạy ở mọi gói.')} href={'/w/' + slug + '/settings/billing'} />}<Card><CardHead title={tr('Quy tắc')} sub={tr('Khi một việc xảy ra thì nhắc người hoặc tạo việc. Chạy khi hệ thống xử lý hàng đợi, có thể trễ vài phút.')} action={ok && <DialogButton label={tr('Thêm quy tắc')} size="sm" title={tr('Quy tắc mới')}><ActionForm action={ruleAction.bind(null, slug)} className="space-y-4"><Input label={tr('Tên')} name="name" /><Select label="Khi" name="event" options={Object.entries(AUTO_EVENTS).map(([value, label]) => ({ value, label: tr(label) }))} /><Select label="Do" name="actorKind" options={[{ value: '', label: tr('Bất kỳ ai') }, { value: 'client', label: tr('Khách hàng') }, { value: 'guest', label: tr('Khách mời') }, { value: 'member', label: tr('Người trong studio') }]} /><Input label={tr('Chỉ khi nội dung chứa')} name="contains" optional /><Select label={tr('Thì')} name="action" options={Object.entries(AUTO_ACTIONS).map(([value, label]) => ({ value, label: tr(label) }))} /><Input label={tr('Nội dung nhắc hoặc tên việc')} name="text" /><Submit>{tr('Thêm')}</Submit></ActionForm></DialogButton>} />{rules.length ? <ul className="divide-y divide-line">{rules.map((r) => <li key={String(r._id)} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className="flex-1"><b>{r.name}</b>{!r.active && <Badge className="ml-2">{tr('Tạm dừng')}</Badge>}<span className="block text-sm text-muted">{AUTO_EVENTS[r.event as keyof typeof AUTO_EVENTS]} → {AUTO_ACTIONS[r.action.type as keyof typeof AUTO_ACTIONS]}: “{r.action.params.text}{tr('” · đã chạy')}{' '}{r.runs}{' '}{tr('lần')}{r.lastRunAt && tr(', lần cuối ') + relative(r.lastRunAt, ctx.user.locale)}</span></span><ActionButton action={ruleSetAction.bind(null, slug)} data={{ id: String(r._id), op: r.active ? 'pause' : 'resume' }} variant="ghost">{r.active ? tr('Tạm dừng') : tr('Bật lại')}</ActionButton><ActionButton action={ruleSetAction.bind(null, slug)} data={{ id: String(r._id), op: 'delete' }} variant="ghost" confirm={tr('Xoá quy tắc này?')}>{tr('Xoá')}</ActionButton></li>)}</ul> : <p className="px-5 py-6 text-muted">{tr('Chưa có quy tắc.')}</p>}</Card></div>;
}
