import { one, pageClient, safe, type SP } from '@/lib/page';
import { clientRole, loadProject } from '@/lib/context';
import { getT } from '@/lib/locale';
import { discussion } from '@/modules/proofing/discussion';
import { Discussion } from '@/components/discussion';
import { PageHead } from '@/components/ui/display';
export default async function PortalDiscussion({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: SP }) {
  const { slug, id } = await params, ctx = await pageClient(slug), p = await safe(() => loadProject(ctx, id)), t = await getT();
  return <><PageHead back={{ href: '/p/' + slug + '/projects/' + id, label: p.name }} title={t('Trao đổi')} /><Discussion who={'p:' + slug} projectId={id} threads={await discussion(ctx, p._id)} canPost={clientRole(ctx, p._id, 'comment') && ctx.ws.status === 'active'} people={[]} openId={one((await searchParams).t)} /></>;
}
