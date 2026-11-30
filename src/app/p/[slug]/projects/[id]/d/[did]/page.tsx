import { one, pageClient, safe, type SP } from '@/lib/page';
import { getT } from '@/lib/locale';
import { roomData } from '@/modules/proofing/review';
import { ReviewRoom } from '@/components/review/room';

export default async function PortalRoom({ params, searchParams }: { params: Promise<{ slug: string; did: string }>; searchParams: SP }) {
  const { slug, did } = await params, ctx = await pageClient(slug), t = await getT(), room = await safe(async () => roomData(ctx, did, Number(one((await searchParams).v)) || null));
  return <div data-portal style={{ '--brand': ctx.ws.branding.accent } as React.CSSProperties}><ReviewRoom key={room.version?.id ?? 'none'} initial={room} who={'p:' + slug} back={{ href: '/p/' + slug + '/projects/' + room.project.id, label: room.project.name }} evidenceHref={'/p/' + slug + '/evidence/' + did} canCompare={ctx.ent.features.has('compare')} /><span className="sr-only">{t('Phòng duyệt')}</span></div>;
}
