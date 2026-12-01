'use client';
import { useT } from './i18n-client';
import { useState } from 'react';
import { ActionForm, Check, Input, Select, Submit, Textarea, type FormAction } from './ui/form';
import { cx, Badge } from './ui/display';

type O = { value: string; label: string };
export interface Tpl { id: string; name: string; description: string; builtin: boolean; version: number; industry: string; body: { milestones: { title: string; offsetDays: number }[]; tasks: { title: string }[]; deliverables: { title: string }[]; revisionCap: number } }
export function ProjectForm({ action, orgs, members, templates, v, revision, hidden, defaults, org }: { org?: string; action: FormAction; orgs: O[]; members: O[]; templates?: Tpl[]; v?: Record<string, any>; revision?: number; hidden?: Record<string, string>; defaults: { gate: boolean; revisionCap: number } }) { const tr = useT();
  const [tpl, setTpl] = useState<Tpl | null>(null);
  return (
    <ActionForm action={action} className="space-y-6" opKey={!v}>
      {Object.entries(hidden ?? {}).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}
      {revision != null && <input type="hidden" name="revision" value={revision} />}
      {templates && <fieldset><legend className="mb-2 font-medium">{tr('Bắt đầu từ')}</legend><input type="hidden" name="templateId" value={tpl?.id ?? ''} /><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{[null, ...templates].map((x) => <button key={x?.id ?? 'none'} type="button" aria-pressed={tpl?.id === x?.id} onClick={() => setTpl(x)} className={cx('press rounded-lg border bg-surface p-3 text-left', (tpl?.id ?? '') === (x?.id ?? '') ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-line-strong')}><span className="block font-semibold">{x?.name ?? tr('Dự án trống')}</span><span className="text-sm text-muted">{x ? x.description : tr('Tự thêm mốc và việc.')}</span>{x && !x.builtin && <span className="mt-1 block"><Badge>{tr('Mẫu của bạn v')}{x.version}</Badge></span>}</button>)}</div>{tpl && <div className="mt-3 rounded-lg bg-sunken p-4 text-sm"><p className="mb-2 font-semibold">{tr('Sẽ tạo:')}{' '}{tpl.body.milestones.length}{' '}{tr('mốc,')}{' '}{tpl.body.tasks.length}{' '}{tr('việc,')}{' '}{tpl.body.deliverables.length}{' '}{tr('sản phẩm,')}{' '}{tpl.body.revisionCap}{' '}{tr('vòng sửa')}</p><ul className="grid gap-x-6 sm:grid-cols-2">{tpl.body.milestones.map((m) => <li key={m.title}>{m.title} <span className="text-muted">{tr('(ngày')}{' '}{m.offsetDays})</span></li>)}</ul></div>}</fieldset>}
      <div className="grid gap-4 sm:grid-cols-2"><Input label={tr('Tên dự án')} name="name" defaultValue={v?.name} wrap="sm:col-span-2" /><Select label={tr('Khách hàng')} name="orgId" defaultValue={v?.orgId ?? org ?? ''} options={[{ value: '', label: tr('Dự án nội bộ') }, ...orgs]} /><Select label={tr('Người phụ trách')} name="managerId" defaultValue={v?.managerId ?? ''} options={members} /><Input label={tr('Bắt đầu')} name="startAt" type="date" defaultValue={v?.startAt} optional /><Input label={tr('Hạn hoàn thành')} name="dueAt" type="date" defaultValue={v?.dueAt} optional /></div>
      <Textarea label={tr('Tóm tắt cho khách')} name="clientSummary" defaultValue={v?.clientSummary} rows={2} optional hint={tr('Khách nhìn thấy đoạn này trong cổng.')} />
      <Textarea label={tr('Mô tả nội bộ')} name="description" defaultValue={v?.description} rows={3} optional hint={tr('Chỉ studio thấy.')} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Select label={tr('Ai trong studio xem được')} name="visibility" defaultValue={v?.visibility ?? 'assigned'} options={[{ value: 'assigned', label: tr('Người được thêm vào') }, { value: 'workspace', label: tr('Theo chính sách studio') }]} /><Input label={tr('Số vòng sửa')} name="revisionCap" type="number" min={0} max={50} defaultValue={v?.revisionCap ?? (tpl ? tpl.body.revisionCap : defaults.revisionCap)} key={tpl?.id ?? 'x'} /><Input label={tr('Ngân sách giờ')} name="budgetHours" inputMode="decimal" defaultValue={v?.budgetHours} optional /><Input label={tr('Ngân sách tiền')} name="budgetAmount" inputMode="numeric" defaultValue={v?.budgetAmount} optional /></div>
      <Check name="gate" label={tr('Chỉ mở tệp gốc khi khách thanh toán đủ')} hint={tr('Khách vẫn xem bản xem trước có dấu mờ và duyệt bình thường.')} defaultChecked={v?.gate ?? defaults.gate} />
      <Submit size="lg">{v ? tr('Lưu thay đổi') : tr('Tạo dự án')}</Submit>
    </ActionForm>
  );
}
