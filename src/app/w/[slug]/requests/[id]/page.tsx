import { pageMember, safe } from '@/lib/page';
import { has } from '@/lib/context';
import { col } from '@/lib/db';
import { translator } from '@/lib/i18n';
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

export const metadata = { title: 'Yêu cầu' };
const VERB = { accepted: 'Nhận yêu cầu', needs_info: 'Cần bổ sung', rejected: 'Từ chối', in_progress: 'Bắt đầu làm', delivered: 'Đã giao', closed: 'Đóng yêu cầu', submitted: '', draft: '' } as const;
export default async function RequestPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageMember(slug), r = await safe(() => loadRequest(ctx, id)), can = has(ctx, 'request.manage') && ctx.ws.status === 'active', t = translator('vi');
  const [org, members, files, projects] = [await (await col('clientOrgs')).findOne({ _id: r.orgId }), await activeMembers(ctx), await (await col('mediaAssets')).find({ workspaceId: ctx.ws._id, _id: { $in: r.snapshot?.attachments ?? r.attachments } }).toArray(), await (await col('projects')).find({ workspaceId: ctx.ws._id, orgId: r.orgId, status: { $nin: ['archived', 'completed'] } }, { projection: { name: 1 } }).toArray()];
  const next = FLOW[r.status].filter((f) => f.by === 'staff'), miss = r.checklist.filter((c) => c.required && !c.done).length;
  return (
    <>
      <PageHead back={{ href: '/w/' + slug + '/requests', label: 'Yêu cầu' }} title={r.title} meta={<Status s={r.status} />} sub={'#' + r.number + ' · ' + (org?.name ?? '')} actions={can ? next.map((n, i) => <DialogButton key={n.to} label={VERB[n.to]} variant={i === 0 && !['rejected', 'needs_info'].includes(n.to) ? 'primary' : n.to === 'rejected' ? 'danger' : 'soft'} title={VERB[n.to]}><ActionForm action={reqTransitionAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value={n.to} />{n.to === 'in_progress' && miss > 0 && <><Notice tone="warn">Brief còn thiếu {miss} mục kiểm tra.</Notice><Check name="override" label="Vẫn bắt đầu dù brief chưa đủ" hint="Lý do sẽ được lưu vào nhật ký." /></>}<Textarea label={['needs_info', 'rejected'].includes(n.to) ? 'Lý do (khách sẽ đọc)' : 'Ghi chú'} name="reason" rows={3} optional={!['needs_info', 'rejected'].includes(n.to)} /><Submit variant={n.to === 'rejected' ? 'danger' : 'primary'}>{VERB[n.to]}</Submit></ActionForm></DialogButton>) : undefined} />
      {r.decisionReason && <div className="mb-4"><Notice tone={r.status === 'rejected' ? 'bad' : 'info'} title={REQUEST_LABEL[r.status]}>{r.decisionReason}</Notice></div>}
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Brief r={r} t={t} files={files.map((f) => ({ id: String(f._id), name: f.name, kind: f.kind }))} />
        <div className="space-y-6">
          {can && <Card className="p-5"><ActionForm action={reqAssignAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="id" value={id} /><Select label="Người phụ trách" name="assigneeId" defaultValue={r.assigneeId ? String(r.assigneeId) : ''} options={[{ value: '', label: 'Chưa giao' }, ...members.map((m) => ({ value: m.id, label: m.name }))]} /><div className="grid grid-cols-2 gap-3"><Input label="Hạn" name="dueAt" type="date" defaultValue={r.dueAt ? ymd(r.dueAt, ctx.ws.timezone) : ''} /><Select label="Ưu tiên" name="priority" defaultValue={r.priority} options={Object.entries(PRIORITY).map(([value, label]) => ({ value, label }))} /></div><Submit variant="soft">Lưu phân công</Submit></ActionForm></Card>}
          {can && capabilities().ai && ctx.ent.features.has('ai') && <Card className="p-5"><AiDraft action={aiBriefAction.bind(null, slug)} data={{ id }} label="Gợi ý câu hỏi còn thiếu" note="Chọn câu phù hợp rồi gửi qua nút Cần bổ sung." /></Card>}
          <Card><CardHead title="Kiểm tra brief" /><ul className="px-5 py-2">{r.checklist.map((c, i) => <li key={i} className="flex items-center gap-3 py-1.5">{can ? <CheckToggle action={reqCheckAction.bind(null, slug)} data={{ id, index: i }} on={c.done} label={c.label} /> : <Status s={c.done ? 'done' : 'todo'} />}<span className={c.done ? 'text-muted line-through' : ''}>{c.label}</span></li>)}{!r.checklist.length && <li className="py-3 text-muted">Yêu cầu này không có checklist.</li>}</ul>{r.override && <p className="border-t border-line px-5 py-3 text-sm text-muted">Đã bỏ qua: {r.override.reason}</p>}</Card>
          <Card className="p-5"><DL rows={[['Gửi lúc', fmtDateTime(r.submittedAt, ctx.user.timezone)], ['Nguồn', { portal: 'Cổng khách', studio: 'Studio nhập', api: 'API', lead: 'Lead' }[r.source]], ['Dự án', r.projectId ? <a className="underline" href={'/w/' + slug + '/projects/' + r.projectId}>Mở dự án</a> : 'Chưa chuyển']]} />{can && !r.projectId && ['accepted', 'in_progress'].includes(r.status) && <div className="mt-4"><DialogButton label="Chuyển thành dự án hoặc việc" variant="primary" title="Chuyển yêu cầu"><ActionForm action={reqConvertAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="id" value={id} /><Select label="Tạo thành" name="projectId" options={[{ value: '', label: 'Dự án mới' }, ...projects.map((p) => ({ value: String(p._id), label: 'Việc trong: ' + p.name }))]} /><p className="text-sm text-muted">Brief và tệp đính kèm được liên kết theo.</p><Submit>Chuyển</Submit></ActionForm></DialogButton></div>}{r.projectId && <div className="mt-4"><LinkButton variant="soft" href={'/w/' + slug + '/projects/' + r.projectId}>Mở dự án</LinkButton></div>}</Card>
        </div>
      </div>
    </>
  );
}
