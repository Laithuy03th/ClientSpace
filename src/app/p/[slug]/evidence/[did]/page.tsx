import { pageClient, safe } from '@/lib/page';
import { evidence } from '@/modules/proofing/review';
import { EvidenceDoc } from '@/components/evidence-doc';
import { getT } from '@/lib/locale';
export default async function Evidence({ params }: { params: Promise<{ slug: string; did: string }> }) { const { slug, did } = await params, ctx = await pageClient(slug), e = await safe(() => evidence(ctx, did)); return <EvidenceDoc e={e} t={await getT()} tz={ctx.user.timezone} locale={ctx.user.locale} portal={ctx.ws.branding.portalName} back={'/p/' + slug + '/projects/' + e.p._id + '/d/' + did} />; }
