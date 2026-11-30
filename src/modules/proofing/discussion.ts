import 'server-only';
import { col, ObjectId } from '@/lib/db';
import { isInternal, type Ctx } from '@/lib/context';
import { hydrate } from './review';

export async function discussion(ctx: Ctx, projectId: ObjectId) {
  const ts = await (await col('threads')).find({ workspaceId: ctx.ws._id, projectId, scope: 'project', deletedAt: null, ...(isInternal(ctx) ? {} : { visibility: 'client' as const }) }).sort({ lastAt: -1 }).limit(60).toArray();
  const h = await hydrate(ctx, ts);
  return h.map((t, i) => ({ ...t, title: ts[i].title ?? '' }));
}
export type DiscussionVM = Awaited<ReturnType<typeof discussion>>[number];
