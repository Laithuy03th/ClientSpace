import { redirect } from 'next/navigation';
import { pageAuth } from '@/lib/page';
import { myPlaces } from '@/modules/workspaces/service';
import { Avatar, Card, LinkButton, Logo, PageHead, Status } from '@/components/ui/display';
import { logoutAction } from '@/modules/auth/actions';
import { btn } from '@/components/ui/display';
import Link from 'next/link';
import { Leaves } from '@/components/fx/fx';
import { getT } from '@/lib/locale';
import { ROLE_LABEL } from '@/lib/permissions';
import { col } from '@/lib/db';

export const metadata = { title: 'Chọn không gian' };
export default async function App() {
  const a = await pageAuth(), tr = await getT();
  const p = await myPlaces(a.user._id);
  const pending = a.user.emailVerifiedAt ? await (await col('invitations')).find({ email: a.user.email, status: 'pending', expiresAt: { $gt: new Date() } }).toArray() : [];
  const ws = await (await col('workspaces')).find({ _id: { $in: pending.map((i) => i.workspaceId) } }).toArray();
  if (!pending.length) {
    if (p.studios.length === 1 && !p.portals.length) redirect('/w/' + p.studios[0].ws.slug);
    if (p.portals.length === 1 && !p.studios.length) redirect('/p/' + p.portals[0].slug);
    if (!p.studios.length && !p.portals.length) redirect('/onboarding');
  }
  return (
    <main id="main" className="relative min-h-dvh overflow-hidden"><div className="aurora opacity-70"><i /></div><Leaves tone="light" n={14} fireflies={12} /><div className="relative mx-auto max-w-2xl px-4 py-12">
      <div className="mb-10 flex items-center justify-between"><Logo size={26} /><form action={logoutAction}><button className={btn('ghost', 'sm')}>{tr('Đăng xuất')}</button></form></div>
      <PageHead title={tr('Chào ') + a.user.name} sub={tr('Chọn nơi bạn muốn làm việc.')} />
      {pending.length > 0 && <Card className="mb-6 border-mark p-4"><p className="font-semibold">{tr('Bạn có lời mời đang chờ')}</p><p className="text-sm text-muted">{ws.map((w) => w.branding.portalName).join(', ')}. {tr('Mở link trong thư mời, hoặc nhờ người mời gửi lại link.')}</p></Card>}
      {p.studios.length > 0 && <><h2 className="mb-2 text-sm font-semibold text-muted">{tr('Studio của bạn')}</h2><ul className="mb-8 space-y-2">{p.studios.map(({ ws, role }) => <li key={String(ws._id)}><Link href={'/w/' + ws.slug} className="lift press flex items-center gap-3 rounded-xl border border-line bg-surface p-4"><Avatar name={ws.name} size={36} /><span className="flex-1"><span className="block font-semibold">{ws.name}</span><span className="text-sm text-muted">{tr(ROLE_LABEL[role])}</span></span>{ws.status !== 'active' && <Status s={ws.status} />}</Link></li>)}</ul></>}
      {p.portals.length > 0 && <><h2 className="mb-2 text-sm font-semibold text-muted">{tr('Cổng khách hàng')}</h2><ul className="mb-8 space-y-2">{p.portals.map((w) => <li key={String(w._id)}><Link href={'/p/' + w.slug} className="lift press flex items-center gap-3 rounded-xl border border-line bg-surface p-4"><Avatar name={w.branding.portalName} size={36} /><span className="font-semibold">{w.branding.portalName}</span></Link></li>)}</ul></>}
      {!a.user.isDemo && <LinkButton href="/onboarding" variant="soft">{tr('Tạo studio mới')}</LinkButton>}
    </div></main>
  );
}
