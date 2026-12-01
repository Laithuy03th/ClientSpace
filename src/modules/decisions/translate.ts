import 'server-only';
import { z } from 'zod';
import { col, eq, ObjectId, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import { authorOf, loadProject, type Ctx, type MemberCtx } from '@/lib/context';
import { auditCtx, stamp } from '@/modules/ops/events';

/** UXP-05. A translation sits beside the original and is marked as one. Decisions always quote the original wording. */
export const translateInput = z.object({ commentId: V.id, lang: z.enum(['vi', 'en']), text: V.str(4000) });
export async function saveTranslation(ctx: MemberCtx, i: z.output<typeof translateInput>) {
  const c = (await (await col('comments')).findOne({ _id: oid(i.commentId), workspaceId: ctx.ws._id, deletedAt: null })) ?? fail('NOT_FOUND'); await loadProject(ctx, c.projectId, 'contribute');
  await (await col('commentTranslations')).updateOne({ commentId: c._id, lang: i.lang }, { $set: { text: i.text, by: authorOf(ctx), method: 'manual', confirmed: false, updatedAt: new Date() }, $setOnInsert: { _id: new ObjectId(), workspaceId: ctx.ws._id, threadId: c.threadId, projectId: c.projectId, createdAt: new Date() } }, { upsert: true });
  await auditCtx(ctx, 'comment.translated', i.commentId, { lang: i.lang });
}
/** Only the author of the original may say the translation means what they meant. */
export async function confirmTranslation(ctx: Ctx, i: { id: string }) {
  if (ctx.kind === 'guest') fail('FORBIDDEN'); const T = await col('commentTranslations'), t = (await T.findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND'), c = (await (await col('comments')).findOne({ _id: t.commentId, deletedAt: null })) ?? fail('NOT_FOUND'); await loadProject(ctx, t.projectId);
  if (!eq(c.author.userId, (ctx as Exclude<Ctx, { kind: 'guest' }>).user._id)) fail('FORBIDDEN', 'Chỉ người viết góp ý xác nhận được bản dịch.'); await T.updateOne({ _id: t._id, text: t.text }, { $set: { confirmed: true, updatedAt: new Date() } });
}
export async function translations(ctx: Ctx, threadIds: ObjectId[]) {
  const rows = await (await col('commentTranslations')).find({ workspaceId: ctx.ws._id, threadId: { $in: threadIds } }).limit(400).toArray(); if (ctx.kind === 'member' || !rows.length) return rows;
  const ok = await (await col('comments')).find({ _id: { $in: rows.map((r) => r.commentId) }, visibility: 'client', deletedAt: null }, { projection: { _id: 1 } }).toArray(); return rows.filter((r) => ok.some((c) => eq(c._id, r.commentId)));
}
void stamp;
