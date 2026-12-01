import { getT } from '@/lib/locale';
import { notFound } from 'next/navigation';
import { pageMember } from '@/lib/page';
import { capabilities } from '@/lib/env';
import { PageHead } from '@/components/ui/display';
import { AskForm } from '@/components/ask-form';
import { aiAskAction } from '@/app/w/actions';
export const metadata = { title: 'Hỏi trong workspace' };
export default async function Ask({ params }: { params: Promise<{ slug: string }> }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug);
  if (!capabilities().ai || !ctx.ent.features.has('ai')) notFound();
  return <><PageHead title={tr('Hỏi trong workspace')} sub={tr('Chỉ đọc những gì bạn có quyền xem. Câu trả lời luôn kèm nguồn; không có thao tác nào được thực hiện thay bạn.')} /><AskForm action={aiAskAction.bind(null, slug)} /></>;
}
