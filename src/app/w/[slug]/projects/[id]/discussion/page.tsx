import { one, pageMember, safe, type SP } from '@/lib/page';
import { loadProject } from '@/lib/context';
import { discussion } from '@/modules/proofing/discussion';
import { mentionCandidates } from '@/modules/proofing/review';
import { Discussion } from '@/components/discussion';

export default async function DiscussionPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: SP }) {
  const { slug, id } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id));
  return <Discussion who={'w:' + slug} projectId={id} threads={await discussion(ctx, p._id)} canPost={ctx.ws.status === 'active'} member people={await mentionCandidates(ctx, p._id, 'client')} openId={one((await searchParams).t)} />;
}
