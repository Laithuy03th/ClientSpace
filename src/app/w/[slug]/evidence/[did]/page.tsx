import { pageMember, safe } from '@/lib/page';
import { evidence } from '@/modules/proofing/review';
import { EvidenceDoc } from '@/components/evidence-doc';
import { serverT } from '@/lib/i18n.server';
export const metadata = { title: 'Biên bản duyệt' };
export default async function Evidence({ params }: { params: Promise<{ slug: string; did: string }> }) { const { slug, did } = await params, ctx = await pageMember(slug), e = await safe(() => evidence(ctx, did)); return <EvidenceDoc e={e} t={serverT(ctx.user.locale)} tz={ctx.user.timezone} locale={ctx.user.locale} portal={ctx.ws.branding.portalName} back={'/w/' + slug + '/projects/' + e.p._id + '/d/' + did} />; }
