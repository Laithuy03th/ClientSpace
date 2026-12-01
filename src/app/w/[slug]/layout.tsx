import { getT } from '@/lib/locale';
import { capabilities } from '@/lib/env';
import type { ReactNode } from 'react';
import { pageMember } from '@/lib/page';
import { has, scopedProjectIds } from '@/lib/context';
import { col } from '@/lib/db';
import { ROLE_LABEL } from '@/lib/permissions';
import { myPlaces } from '@/modules/workspaces/service';
import { overLimits } from '@/modules/billing/service';
import { liveAnnouncements, maintenance } from '@/modules/admin/service';
import { StudioShell, type NavItem } from '@/components/shell/studio-nav';
import { BellMenu, CommandK, DemoBar, ProfileMenu, QuickCreate, ThemeToggle } from '@/components/shell/topbar';
import { TimerChip } from '@/components/shell/timer';
import { runningTimer } from '@/modules/time/service';
import { LinkButton, Notice } from '@/components/ui/display';
import { demoAction } from '@/app/actions';
import { fmtDateTime } from '@/lib/time';

export default async function StudioLayout({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), b = '/w/' + slug, w = { workspaceId: ctx.ws._id };
  const ids = await scopedProjectIds(ctx);
  const [places, reqs, pays, timer, limits, ann, maint, grant] = await Promise.all([
    myPlaces(ctx.user._id), has(ctx, 'request.manage') ? (await col('requests')).countDocuments({ ...w, status: 'submitted' }) : 0, has(ctx, 'finance.verify') ? (await col('studioPayments')).countDocuments({ ...w, status: 'pending_verification' }) : 0,
    runningTimer(ctx.user._id), has(ctx, 'billing.manage') ? overLimits(ctx.ws._id) : [], liveAnnouncements(), maintenance(), (await col('supportGrants')).findOne({ ...w, revokedAt: null, expiresAt: { $gt: new Date() } }),
  ]);
  const fb = await (await col('deliverables')).countDocuments({ ...w, projectId: { $in: ids }, deletedAt: null, status: 'changes_requested' });
  const n = (key: NavItem['key'], label: string, path: string, count?: number): NavItem => ({ key, label, href: b + path, count });
  const groups: NavItem[][] = [
    [n('home', tr('Tổng quan'), ''), ...(has(ctx, 'request.manage') ? [n('requests', tr('Yêu cầu'), '/requests', reqs)] : []), n('projects', tr('Dự án'), '/projects', fb), n('calendar', tr('Lịch'), '/calendar'), n('media', tr('Tệp'), '/media')],
    [...(has(ctx, 'client.manage') ? [n('clients', tr('Khách hàng'), '/clients')] : []), ...(has(ctx, 'finance.read') ? [n('quotes', tr('Báo giá'), '/quotes'), n('invoices', tr('Thanh toán'), '/invoices')] : []), ...(has(ctx, 'finance.verify') ? [n('payments', tr('Đối soát'), '/payments', pays)] : [])],
    [n('time', tr('Giờ làm'), '/time'), ...(has(ctx, 'report.read') ? [n('reports', tr('Báo cáo'), '/reports')] : []), n('settings', tr('Cài đặt'), '/settings')],
  ];
  const quick = [...(has(ctx, 'project.create') ? [{ label: tr('Dự án'), href: b + '/projects/new' }] : []), ...(has(ctx, 'client.manage') ? [{ label: tr('Khách hàng'), href: b + '/clients?new=1' }] : []), ...(has(ctx, 'finance.write') ? [{ label: tr('Báo giá'), href: b + '/quotes/new' }, { label: tr('Yêu cầu thanh toán'), href: b + '/invoices/new' }] : []), ...(has(ctx, 'request.manage') ? [{ label: tr('Yêu cầu thay khách'), href: b + '/requests/new' }] : [])];
  const over = limits.filter((l) => l.used > l.limit), near = limits.filter((l) => l.used <= l.limit && l.limit > 0 && l.used / l.limit >= 0.9);
  const tp = timer && String(timer.workspaceId) === String(ctx.ws._id) ? await (await col('projects')).findOne({ _id: timer.projectId }, { projection: { name: 1 } }) : null;
  return (
    <StudioShell groups={groups} name={ctx.ws.name} role={tr(ROLE_LABEL[ctx.role])} places={[...places.studios.map((s) => ({ name: s.ws.name, href: '/w/' + s.ws.slug, kind: 'w' as const, on: s.ws.slug === slug })), ...places.portals.map((p) => ({ name: p.branding.portalName, href: '/p/' + p.slug, kind: 'p' as const, on: false }))]}
      top={<><CommandK slug={slug} door="w" quick={[...groups.flat().map((g) => ({ label: g.label, href: g.href })), ...(capabilities().ai && ctx.ent.features.has('ai') ? [{ label: tr('Hỏi trong workspace'), href: b + '/ask' }] : [])]} /><span className="flex-1" />{timer && tp && <TimerChip slug={slug} startedAt={timer.startedAt.toISOString()} project={tp.name} />}<QuickCreate items={quick} /><ThemeToggle /><BellMenu slug={slug} allHref="/account/notifications" /><ProfileMenu name={ctx.user.name} email={ctx.user.email} avatar={ctx.user.avatarAssetId ? '/api/media/public/' + ctx.user.avatarAssetId : null} admin={!!ctx.user.platformRoles?.length} /></>}
      banner={<>
        {ctx.ws.isDemo && <DemoBar role="studio" action={demoAction} />}
        <div className="mx-auto max-w-[1360px] space-y-2 px-4 pt-3 empty:hidden sm:px-6">
          {maint && <Notice tone="warn" title={tr('Đang bảo trì')}>{maint.message}</Notice>}
          {ann.map((a) => <Notice key={String(a._id)} title={a.title}>{a.body}</Notice>)}
          {grant && <Notice tone="warn" title={tr('Hỗ trợ ClientSpace đang được phép xem workspace này')}>{tr('Đến')}{' '}{fmtDateTime(grant.expiresAt, ctx.user.timezone, ctx.user.locale)}{tr('. Thu hồi ở Cài đặt → Dữ liệu.')}</Notice>}
          {ctx.ws.status !== 'active' && <Notice tone="warn" title={tr('Workspace chỉ đọc')}>{ctx.ws.status === 'closing' ? tr('Đang chờ đóng ngày ') + fmtDateTime(ctx.ws.closeAt, ctx.ws.timezone, ctx.user.locale) + '.' : tr('Đã lưu trữ.')}{' '}{tr('Chủ sở hữu có thể mở lại ở Cài đặt → Dữ liệu.')}</Notice>}
          {ctx.ws.ownerTransfer && String(ctx.ws.ownerTransfer.toUserId) === String(ctx.user._id) && <Notice tone="warn" title={tr('Bạn được đề nghị nhận quyền sở hữu')} action={<LinkButton size="sm" variant="soft" href={b + '/settings/team'}>Xem</LinkButton>} />}
          {ctx.ent.status === 'grace' && has(ctx, 'billing.manage') && <Notice tone="warn" title={tr('Gói đã hết kỳ')} action={<LinkButton size="sm" variant="soft" href={b + '/settings/billing'}>{tr('Gia hạn')}</LinkButton>}>{tr('Tính năng giữ nguyên đến')}{' '}{fmtDateTime(ctx.ent.graceUntil, ctx.ws.timezone, ctx.user.locale)}.</Notice>}
          {over.length > 0 && <Notice tone="warn" title={tr('Đang vượt hạn mức gói')} action={<LinkButton size="sm" variant="soft" href={b + '/settings/usage'}>{tr('Xem chi tiết')}</LinkButton>}>{tr('Dữ liệu giữ nguyên và vẫn xuất được; chỉ tạo mới bị tạm dừng.')}</Notice>}
          {!over.length && near.length > 0 && <Notice tone="info" title={tr('Sắp chạm hạn mức gói')} action={<LinkButton size="sm" variant="soft" href={b + '/settings/usage'}>Xem</LinkButton>} />}
        </div>
      </>}>{children}</StudioShell>
  );
}
