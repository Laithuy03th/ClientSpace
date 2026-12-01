'use server';
import { z } from 'zod';
import { cookies } from 'next/headers';
import * as V from '@/lib/validate';
import { fail } from '@/lib/errors';
import { isHttps } from '@/lib/env';
import { GUEST_COOKIE } from '@/lib/context';
import { memberAction, portalAction, publicAction, reviewAction } from '@/lib/action';
import * as R from './review';
import * as W from './versions';
import * as G from './guests';
import { setIntent } from '@/modules/decisions/consensus';
import { parseVtt } from './subtitles';
import { transcribe } from '@/modules/ai/transcribe';
import { col } from '@/lib/db';

// Called from the review room by studio members, clients and guests alike.
export const createThreadAction = reviewAction(R.threadInput, async function createThread(ctx, i) { return { data: await R.createThread(ctx, i) }; });
export const replyAction = reviewAction(R.replyInput, async function reply(ctx, i) { await R.reply(ctx, i); });
export const resolveAction = reviewAction(R.resolveInput, async function resolve(ctx, i) { await R.setResolved(ctx, i); });
export const editCommentAction = reviewAction(R.editInput, async function editComment(ctx, i) { await R.editComment(ctx, i); });
export const deleteCommentAction = reviewAction(z.object({ commentId: V.id }), async function deleteComment(ctx, i) { await R.deleteComment(ctx, i); });
export const reactAction = reviewAction(R.reactInput, async function react(ctx, i) { await R.react(ctx, i); });
export const intentAction = reviewAction(z.object({ threadId: V.id, intent: z.enum(['comment', 'question', 'preference', 'change', 'approval_note']) }), async function intent(ctx, i) { await setIntent(ctx, i); });
export const importantAction = reviewAction(z.object({ threadId: V.id, important: z.boolean() }), async function important(ctx, i) { await R.setImportant(ctx, i); });
export const toTaskAction = reviewAction(z.object({ threadId: V.id }), async function toTask(ctx, i) { return { message: 'Đã tạo việc từ góp ý', data: { taskId: await R.threadToTask(ctx, i) } }; });
export const mentionsAction = reviewAction(z.object({ deliverableId: V.id, visibility: z.enum(['internal', 'client']) }), async function mentions(ctx, i) { const { p } = await W.loadDeliverable(ctx, i.deliverableId); return { data: await R.mentionCandidates(ctx, p._id, i.visibility) }; });
export const startDiscussionAction = reviewAction(R.discussionInput, async function startDiscussion(ctx, i) { return { message: 'Đã đăng', data: { id: await R.startDiscussion(ctx, i) } }; });

// Studio only.
export const publishAction = memberAction(z.object({ deliverableId: V.id, number: V.int(1) }), async function publish(ctx, i) { await W.publishVersion(ctx, i); return { message: 'Đã gửi bản v' + i.number + ' cho khách' }; });
export const changelogAction = memberAction(W.changelogInput, async function changelog(ctx, i) { await W.setChangelog(ctx, i); return { message: 'Đã lưu ghi chú bản' }; });
export const restoreVersionAction = memberAction(z.object({ deliverableId: V.id, number: V.int(1) }), async function restoreVersion(ctx, i) { return { message: 'Đã khôi phục thành bản v' + (await W.restoreVersion(ctx, i)) }; });
export const deleteVersionAction = memberAction(z.object({ deliverableId: V.id, number: V.int(1) }), async function deleteVersion(ctx, i) { await W.deleteVersion(ctx, i); return { message: 'Đã xoá bản v' + i.number }; });
export const handoverAction = memberAction(z.object({ deliverableId: V.id }), async function handover(ctx, i) { await W.releaseHandover(ctx, i); return { message: 'Đã báo khách tệp bàn giao' }; });
export const requestReviewAction = memberAction(R.cycleInput, async function requestReview(ctx, i) { await R.requestReview(ctx, i); return { message: 'Đã gửi yêu cầu duyệt' }; });
export const cancelCycleAction = memberAction(z.object({ cycleId: V.id, reason: V.optStr(300) }), async function cancelCycle(ctx, i) { await R.cancelCycle(ctx, i); return { message: 'Đã thu hồi yêu cầu duyệt' }; });
export const reopenAction = memberAction(z.object({ deliverableId: V.id, reason: V.optStr(300) }), async function reopen(ctx, i) { await R.reopen(ctx, i); return { message: 'Đã mở lại để duyệt tiếp' }; });
export const guestLinkAction = memberAction(G.guestLinkInput, async function guestLink(ctx, i) { return { message: 'Đã tạo link', data: { url: await G.createGuestLink(ctx, i) } }; });
export const revokeGuestAction = memberAction(z.object({ id: V.id }), async function revokeGuest(ctx, i) { await G.revokeGuestLink(ctx, i); return { message: 'Đã thu hồi link' }; });
export const subtitleAction = memberAction(z.object({ deliverableId: V.id, number: V.int(1), lang: z.enum(['vi', 'en']), vtt: z.string().max(200_000, 'Phụ đề tối đa 200 KB.') }), async function subtitle(ctx, i) {
  const { d } = await W.loadDeliverable(ctx, i.deliverableId, 'contribute');
  const v = (await W.loadVersion(ctx, d, i.number)) ?? fail('NOT_FOUND');
  if (d.kind !== 'video') fail('VALIDATION_ERROR');
  const cues = i.vtt.trim() ? parseVtt(i.vtt, v.snapshot.durationMs) : [];
  await (await col('assetVersions')).updateOne({ _id: v._id }, { $set: { subtitles: cues.length ? { lang: i.lang, cues } : null, updatedAt: new Date() } });
  return { message: cues.length ? 'Đã lưu ' + cues.length + ' dòng phụ đề' : 'Đã gỡ phụ đề' };
});
export const transcribeAction = memberAction(z.object({ deliverableId: V.id, number: V.int(1), lang: z.enum(['vi', 'en']), consent: V.bool }), async function transcribeVideo(ctx, i) { const r = await transcribe(ctx, i); return { message: 'Đã gỡ lời ' + r.lines + ' dòng. Đọc lại rồi lưu.', data: r }; }, { noRevalidate: true });

// Client only.
export const decideAction = portalAction(R.decideInput, async function decide(ctx, i) {
  const r = await R.decide(ctx, i);
  return { message: r.status === 'approved' ? 'Đã duyệt bản v' + i.versionNumber : r.status === 'changes_requested' ? 'Đã gửi yêu cầu sửa' : 'Đã ghi nhận. Còn chờ ' + r.waiting + ' người duyệt', data: r };
});

// Guests.
export const guestOtpAction = publicAction(z.object({ token: V.str(80) }), async function guestOtp(i, m) { await G.sendGuestOtp(i.token, m.ip); return { message: 'Đã gửi mã tới email được mời' }; });
export const enterGuestAction = publicAction(G.enterInput, async function enterGuest(i, m) {
  const g = await G.enterGuest(i, m.ip);
  (await cookies()).set(GUEST_COOKIE, g.token, { httpOnly: true, sameSite: 'lax', secure: isHttps(), path: '/', expires: g.expiresAt });
  return { redirectTo: '/guest' };
});
