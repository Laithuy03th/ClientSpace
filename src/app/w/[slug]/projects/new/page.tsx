import { getT } from '@/lib/locale';
import { one, pageMember, type SP } from '@/lib/page';
import { has } from '@/lib/context';
import { listTemplates } from '@/modules/projects/service';
import { listOrgs } from '@/modules/clients/service';
import { activeMembers } from '@/modules/workspaces/service';
import { usage } from '@/modules/billing/entitlements';
import { Card, PageHead, QuotaState } from '@/components/ui/display';
import { ProjectForm } from '@/components/project-form';
import { createProjectAction } from '@/app/w/actions';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Tạo dự án' };
export default async function NewProject({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), sp = await searchParams;
  if (!has(ctx, 'project.create')) redirect('/denied');
  const [tpl, orgs, members, u] = [await listTemplates(ctx), await listOrgs(ctx), await activeMembers(ctx), await usage(ctx.ws._id)];
  const full = u.projects.used >= ctx.ent.limits.projects;
  return <><PageHead title={tr('Tạo dự án')} back={{ href: '/w/' + slug + '/projects', label: tr('Dự án') }} />{full && <div className="mb-4"><QuotaState title={tr('Đã dùng ') + u.projects.used + '/' + ctx.ent.limits.projects + tr(' dự án của gói ') + ctx.ent.planName} body={tr('Lưu trữ dự án cũ hoặc nâng gói để tạo thêm. Dữ liệu hiện có không bị ảnh hưởng.')} href={'/w/' + slug + '/settings/billing'} /></div>}<Card className="p-5"><ProjectForm action={createProjectAction.bind(null, slug)} orgs={orgs.map((o) => ({ value: o.id, label: o.name }))} members={members.map((m) => ({ value: m.id, label: m.name }))} templates={tpl.filter((t) => t.builtin || ctx.ent.features.has('templates')).map((t) => (t.builtin ? { ...t, name: tr(t.name), description: tr(t.description) } : t))} org={one(sp.org)} defaults={{ gate: ctx.ws.policies.gateDefault, revisionCap: ctx.ws.policies.revisionCap }} /></Card></>;
}
