import { getT } from '@/lib/locale';
import { redirect } from 'next/navigation';
import { pageMember, safe } from '@/lib/page';
import { has, loadProject } from '@/lib/context';
import { col } from '@/lib/db';
import { listOrgs } from '@/modules/clients/service';
import { activeMembers } from '@/modules/workspaces/service';
import { Card, CardHead } from '@/components/ui/display';
import { ActionForm, Input, Select, Submit, Textarea } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { ProjectForm } from '@/components/project-form';
import { CustomFields } from '@/components/task-board';
import { copyProjectAction, projectCustomAction, templateAction, updateProjectAction } from '@/app/w/actions';
import { ymd } from '@/lib/time';

export default async function ProjectSettings({ params }: { params: Promise<{ slug: string; id: string }> }) { const tr = await getT();
  const { slug, id } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id));
  if (p.right !== 'manage') redirect('/w/' + slug + '/projects/' + id);
  const [orgs, members, fields, tpls] = [await listOrgs(ctx), await activeMembers(ctx), await (await col('customFields')).find({ workspaceId: ctx.ws._id, entity: 'project' }).toArray(), await (await col('projectTemplates')).find({ workspaceId: ctx.ws._id, current: true }).toArray()];
  const opts = orgs.map((o) => ({ value: o.id, label: o.name }));
  if (p.orgId && !opts.some((o) => o.value === String(p.orgId))) { const o = await (await col('clientOrgs')).findOne({ _id: p.orgId }); if (o) opts.push({ value: String(o._id), label: o.name }); }
  return (
    <div className="grid gap-6 xl:grid-cols-[1.7fr_1fr]">
      <Card className="p-5"><ProjectForm action={updateProjectAction.bind(null, slug)} hidden={{ id }} revision={p.revision} orgs={opts} members={members.map((m) => ({ value: m.id, label: m.name }))} v={{ name: p.name, description: p.description, clientSummary: p.clientSummary, orgId: p.orgId ? String(p.orgId) : '', managerId: p.managerId ? String(p.managerId) : '', startAt: p.startAt ? p.startAt.toISOString().slice(0, 10) : '', dueAt: p.dueAt ? ymd(p.dueAt, ctx.ws.timezone) : '', visibility: p.visibility, revisionCap: p.revisionCap, budgetHours: p.budgetMinutes ? String(p.budgetMinutes / 60).replace('.', ',') : '', budgetAmount: p.budgetMinor ? String(p.budgetMinor) : '', gate: p.gate }} defaults={{ gate: p.gate, revisionCap: p.revisionCap }} /></Card>
      <div className="space-y-6">
        {fields.length > 0 && <Card><CardHead title={tr('Trường riêng')} /><ActionForm action={projectCustomAction.bind(null, slug)} className="space-y-4 p-5"><input type="hidden" name="id" value={id} /><CustomFields fields={fields.map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options }))} v={p.custom} /><Submit variant="soft">{tr('Lưu')}</Submit></ActionForm></Card>}
        <Card><CardHead title={tr('Dùng lại')} /><div className="flex flex-wrap gap-2 p-5">{has(ctx, 'project.create') && <DialogButton label={tr('Sao chép dự án')} variant="soft" title={tr('Sao chép cấu trúc')} sub={tr('Mốc, việc và tên sản phẩm. Không chép người, tệp, link, duyệt hay thanh toán.')}><ActionForm action={copyProjectAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="id" value={id} /><Input label={tr('Tên dự án mới')} name="name" defaultValue={p.name + tr(' (bản sao)')} /><Submit>{tr('Sao chép')}</Submit></ActionForm></DialogButton>}{has(ctx, 'template.manage') && ctx.ent.features.has('templates') && <DialogButton label={tr('Lưu thành mẫu')} variant="soft" title={tr('Lưu thành mẫu')} sub={tr('Lưu đè một mẫu sẽ tạo phiên bản mới; dự án cũ không đổi.')}><ActionForm action={templateAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="projectId" value={id} /><Input label={tr('Tên mẫu')} name="name" defaultValue={p.name} /><Textarea label={tr('Mô tả')} name="description" optional rows={2} /><Select label={tr('Cập nhật mẫu có sẵn')} name="rootId" options={[{ value: '', label: tr('Tạo mẫu mới') }, ...tpls.map((t) => ({ value: String(t.rootId), label: t.name + ' v' + t.version }))]} /><Submit>{tr('Lưu mẫu')}</Submit></ActionForm></DialogButton>}</div></Card>
      </div>
    </div>
  );
}
