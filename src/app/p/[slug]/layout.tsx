import type { ReactNode } from 'react';
import { pageClient } from '@/lib/page';
import { clientTodos } from '@/modules/reporting/service';
import { decisionInbox } from '@/modules/decisions/inbox';
import { maintenance } from '@/modules/admin/service';
import { PortalShell } from '@/components/shell/portal-shell';
import { BellMenu, CommandK, DemoBar, ProfileMenu, ThemeToggle } from '@/components/shell/topbar';
import { Notice } from '@/components/ui/display';
import { demoAction } from '@/app/actions';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) { const ctx = await pageClient((await params).slug); return { title: { default: ctx.ws.branding.portalName, template: '%s · ' + ctx.ws.branding.portalName }, robots: { index: false } }; }
export default async function PortalLayout({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) {
  const { slug } = await params, ctx = await pageClient(slug), todos = await clientTodos(ctx), picks = (await decisionInbox(ctx)).filter((x) => x.can), br = ctx.ws.branding, branded = ctx.ent.features.has('branding'), m = await maintenance();
  return (
    <PortalShell slug={slug} name={br.portalName} logo={branded && br.logoAssetId ? '/api/media/public/' + br.logoAssetId : null} accent={branded ? br.accent : '#0b7a45'} hideBranding={br.hideBranding && ctx.ent.features.has('white_label')}
      nav={{ home: todos.length, decide: picks.length, pay: todos.filter((t) => t.kind === 'invoice' || t.kind === 'quote').length, finance: ctx.billingOrgIds.length > 0, canRequest: ctx.ws.status === 'active' }}
      top={<><CommandK slug={slug} door="p" /><ThemeToggle /><BellMenu slug={slug} allHref="/account/notifications" /><ProfileMenu name={ctx.user.name} email={ctx.user.email} avatar={ctx.user.avatarAssetId ? '/api/media/public/' + ctx.user.avatarAssetId : null} admin={false} /></>}
      banner={<>{ctx.ws.isDemo && <DemoBar role="client" action={demoAction} />}{m && <div className="mx-auto max-w-[1080px] px-4 pt-3"><Notice tone="warn" title="Đang bảo trì">{m.message}</Notice></div>}{ctx.ws.status !== 'active' && <div className="mx-auto max-w-[1080px] px-4 pt-3"><Notice tone="warn">Cổng này đang ở chế độ chỉ đọc. Bạn vẫn xem và tải được những gì đã có.</Notice></div>}</>}>{children}</PortalShell>
  );
}
