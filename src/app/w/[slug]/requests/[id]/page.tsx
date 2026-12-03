import { getT } from '@/lib/locale';
import { pageMember, safe } from '@/lib/page';
import { has } from '@/lib/context';
import { col } from '@/lib/db';
import { serverT } from '@/lib/i18n.server';
import { FLOW, loadRequest, REQUEST_LABEL } from '@/modules/requests/service';
import { activeMembers } from '@/modules/workspaces/service';
import { PRIORITY } from '@/modules/projects/service';
import { Card, CardHead, DL, LinkButton, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionForm, Check, Input, Select, Submit, Textarea } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { CheckToggle } from '@/components/check-toggle';
import { Brief } from '@/components/request-detail';
import { capabilities } from '@/lib/env';
import { AiDraft } from '@/components/ai-draft';
import { aiBriefAction, reqAssignAction, reqCheckAction, reqConvertAction, reqTransitionAction } from '@/app/w/actions';
import { fmtDateTime, ymd } from '@/lib/time';
import Link from 'next/link';

export const metadata = { title: 'Yêu cầu' };
const VERB = { accepted: 'Nhận yêu cầu', needs_info: 'Cần bổ sung', rejected: 'Từ chối', in_progress: 'Bắt đầu làm', delivered: 'Đã giao', closed: 'Đóng yêu cầu', submitted: '', draft: '' } as const;
export default async function RequestPage({ params }: { params: Promise<{ slug: string; id: string }> }) { const tr = await getT();
  const { slug, id } = await params, ctx = await pageMember(slug), r = await safe(() => loadRequest(ctx, id)), can = has(ctx, 'request.manage') && ctx.ws.status === 'active', t = serverT('vi');
  const [org, members, files, projects] = await Promise.all([(await col('clientOrgs')).findOne({ _id: r.orgId }), activeMembers(ctx), (await col('mediaAssets')).find({ workspaceId: ctx.ws._id, _id: { $in: r.snapshot?.attachments ?? r.attachments } }).toArray(), (await col('projects')).find({ workspaceId: ctx.ws._id, orgId: r.orgId, status: { $nin: ['archived', 'completed'] } }, { projection: { name: 1 } }).toArray()]);
  const next = FLOW[r.status].filter((f) => f.by === 'staff'), miss = r.checklist.filter((c) => c.required && !c.done).length;
  return (
    <>
      <PageHead back={{ href: '/w/' + slug + '/requests', label: tr('Yêu cầu') }} title={r.title} meta={<Status s={r.status} />} sub={'#' + r.number + ' · ' + (org?.name ?? '')} actions={can ? next.map((n, i) => <DialogButton key={n.to} label={tr(VERB[n.to])} variant={i === 0 && !['rejected', 'needs_info'].includes(n.to) ? 'primary' : n.to === 'rejected' ? 'danger' : 'soft'} title={tr(VERB[n.to])}><ActionForm action={reqTransitionAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value={n.to} />{n.to === 'in_progress' && miss > 0 && <><Notice tone="warn">{tr('Brief còn thiếu')}{' '}{miss}{' '}{tr('mục kiểm tra.')}</Notice><Check name="override" label={tr('Vẫn bắt đầu dù brief chưa đủ')} hint={tr('Lý do sẽ được lưu vào nhật ký.')} /></>}<Textarea label={['needs_info', 'rejected'].includes(n.to) ? tr('Lý do (khách sẽ đọc)') : tr('Ghi chú')} name="reason" rows={3} optional={!['needs_info', 'rejected'].includes(n.to)} /><Submit variant={n.to === 'rejected' ? 'danger' : 'primary'}>{VERB[n.to]}</Submit></ActionForm></DialogButton>) : undefined} />
      {r.decisionReason && <div className="mb-4"><Notice tone={r.status === 'rejected' ? 'bad' : 'info'} title={tr(REQUEST_LABEL[r.status])}>{r.decisionReason}</Notice></div>}
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Brief r={r} t={t} files={files.map((f) => ({ id: String(f._id), name: f.name, kind: f.kind }))} />
        <div className="space-y-6">
          {can && <Card className="p-5"><ActionForm action={reqAssignAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="id" value={id} /><Select label={tr('Người phụ trách')} name="assigneeId" defaultValue={r.assigneeId ? String(r.assigneeId) : ''} options={[{ value: '', label: tr('Chưa giao') }, ...members.map((m) => ({ value: m.id, label: m.name }))]} /><div className="grid grid-cols-2 gap-3"><Input label={tr('Hạn')} name="dueAt" type="date" defaultValue={r.dueAt ? ymd(r.dueAt, ctx.ws.timezone) : ''} /><Select label={tr('Ưu tiên')} name="priority" defaultValue={r.priority} options={Object.entries(PRIORITY).map(([value, label]) => ({ value, label: tr(label) }))} /></div><Submit variant="soft">{tr('Lưu phân công')}</Submit></ActionForm></Card>}
          {can && capabilities().ai && ctx.ent.features.has('ai') && <Card className="p-5"><AiDraft action={aiBriefAction.bind(null, slug)} data={{ id }} label={tr('Gợi ý câu hỏi còn thiếu')} note={tr('Chọn câu phù hợp rồi gửi qua nút Cần bổ sung.')} /></Card>}
          <Card><CardHead title={tr('Kiểm tra brief')} /><ul className="px-5 py-2">{r.checklist.map((c, i) => <li key={i} className="flex items-center gap-3 py-1.5">{can ? <CheckToggle action={reqCheckAction.bind(null, slug)} data={{ id, index: i }} on={c.done} label={c.label} /> : <Status s={c.done ? 'done' : 'todo'} />}<span className={c.done ? 'text-muted line-through' : ''}>{c.label}</span></li>)}{!r.checklist.length && <li className="py-3 text-muted">{tr('Yêu cầu này không có checklist.')}</li>}</ul>{r.override && <p className="border-t border-line px-5 py-3 text-sm text-muted">{tr('Đã bỏ qua:')}{' '}{r.override.reason}</p>}</Card>
          <Card className="p-5"><DL rows={[[tr('Gửi lúc'), fmtDateTime(r.submittedAt, ctx.user.timezone, ctx.user.locale)], [tr('Nguồn'), { portal: tr('Cổng khách'), studio: tr('Studio nhập'), api: 'API', lead: 'Lead' }[r.source]], [tr('Dự án'), r.projectId ? <Link className="underline" href={'/w/' + slug + '/projects/' + r.projectId}>{tr('Mở dự án')}</Link> : tr('Chưa chuyển')]]} />{can && !r.projectId && ['accepted', 'in_progress'].includes(r.status) && <div className="mt-4"><DialogButton label={tr('Chuyển thành dự án hoặc việc')} variant="primary" title={tr('Chuyển yêu cầu')}><ActionForm action={reqConvertAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="id" value={id} /><Select label={tr('Tạo thành')} name="projectId" options={[{ value: '', label: tr('Dự án mới') }, ...projects.map((p) => ({ value: String(p._id), label: tr('Việc trong: ') + p.name }))]} /><p className="text-sm text-muted">{tr('Brief và tệp đính kèm được liên kết theo.')}</p><Submit>{tr('Chuyển')}</Submit></ActionForm></DialogButton></div>}{r.projectId && <div className="mt-4"><LinkButton variant="soft" href={'/w/' + slug + '/projects/' + r.projectId}>{tr('Mở dự án')}</LinkButton></div>}</Card>
        </div>
      </div>
    </>
  );
}
