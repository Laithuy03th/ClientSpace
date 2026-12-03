import { getT } from '@/lib/locale';
import type { ReactNode } from 'react';
import { pageMember, safe } from '@/lib/page';
import { has, loadProject } from '@/lib/context';
import { col } from '@/lib/db';
import { PROJECT_FLOW, STATUS_LABEL } from '@/modules/projects/service';
import { PageHead, Status } from '@/components/ui/display';
import { HideInRoom, ProjectTabs, StatusMenu } from '@/components/project-tabs';
import Link from 'next/link';

export default async function ProjectLayout({ params, children }: { params: Promise<{ slug: string; id: string }>; children: ReactNode }) { const tr = await getT();
  const { slug, id } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id)), b = '/w/' + slug + '/projects/' + id;
  const org = p.orgId ? await (await col('clientOrgs')).findOne({ _id: p.orgId, workspaceId: ctx.ws._id }, { projection: { name: 1 } }) : null;
  const w = { workspaceId: ctx.ws._id, projectId: p._id };
  const [tasks, crs, ofs, iss] = await Promise.all([(await col('tasks')).countDocuments({ ...w, status: { $ne: 'done' } }), (await col('changeRequests')).countDocuments({ ...w, status: 'sent' }), (await col('changeOffers')).countDocuments({ ...w, status: { $in: ['draft', 'sent', 'stale'] } }), (await col('feedbackIssues')).countDocuments({ ...w, status: { $in: ['open', 'packet'] } })]);
  const tabs = [{ href: b, label: tr('Sản phẩm'), key: '' }, { href: b + '/scope', label: tr('Phạm vi'), key: 'scope', count: ofs }, { href: b + '/decisions', label: tr('Quyết định'), key: 'decisions', count: iss }, { href: b + '/tasks', label: tr('Việc'), key: 'tasks', count: tasks }, { href: b + '/timeline', label: tr('Dòng thời gian'), key: 'timeline' }, { href: b + '/discussion', label: tr('Trao đổi'), key: 'discussion' }, { href: b + '/changes', label: tr('Phát sinh'), key: 'changes', count: crs }, { href: b + '/release', label: tr('Bàn giao'), key: 'release' }, { href: b + '/campaign', label: tr('Chiến dịch'), key: 'campaign' }, ...(has(ctx, 'margin.read') ? [{ href: b + '/scenario', label: tr('Kịch bản'), key: 'scenario' }] : []), { href: b + '/people', label: tr('Con người'), key: 'people' }, { href: b + '/budget', label: tr('Giờ và ngân sách'), key: 'budget' }, ...(p.right === 'manage' ? [{ href: b + '/settings', label: tr('Cài đặt'), key: 'settings' }] : [])];
  return <div data-project><HideInRoom><PageHead back={{ href: '/w/' + slug + '/projects', label: tr('Dự án') }} title={p.name} meta={p.right === 'manage' && ctx.ws.status === 'active' ? <StatusMenu slug={slug} id={id} status={p.status} next={PROJECT_FLOW[p.status].map((s) => ({ value: s, label: STATUS_LABEL[s] }))} /> : <Status s={p.status} />} sub={<>{org && (has(ctx, 'client.manage') ? <Link className="underline underline-offset-4" href={'/w/' + slug + '/clients/' + p.orgId}>{org.name}</Link> : org.name)}{org && ' · '}<span className="num">DA-{p.number}</span></>} /><ProjectTabs items={tabs} base={b} /></HideInRoom>{children}</div>;
}
