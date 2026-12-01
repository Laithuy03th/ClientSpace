import { getT } from '@/lib/locale';
import { one, pageMember, safe, type SP } from '@/lib/page';
import { loadProject } from '@/lib/context';
import { discussion } from '@/modules/proofing/discussion';
import { mentionCandidates } from '@/modules/proofing/review';
import { capabilities } from '@/lib/env';
import { AiDraft } from '@/components/ai-draft';
import { aiProgressAction } from '@/app/w/actions';
import { Discussion } from '@/components/discussion';

export default async function DiscussionPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: SP }) { const tr = await getT();
  const { slug, id } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id));
  const ai = capabilities().ai && ctx.ent.features.has('ai');
  return <>{ai && <div className="mb-4"><AiDraft action={aiProgressAction.bind(null, slug)} data={{ projectId: id }} label={tr('Soạn cập nhật tiến độ')} note={tr('Chưa gửi cho ai. Sao chép và sửa trước khi đăng.')} /></div>}<Discussion who={'w:' + slug} projectId={id} threads={await discussion(ctx, p._id)} canPost={ctx.ws.status === 'active'} member people={await mentionCandidates(ctx, p._id, 'client')} openId={one((await searchParams).t)} /></>;
}
