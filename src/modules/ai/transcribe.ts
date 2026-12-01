import 'server-only';
import { col, ObjectId } from '@/lib/db';
import { capabilities, env } from '@/lib/env';
import { AppError, fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { authorOf, loadProject, type MemberCtx } from '@/lib/context';
import type { MediaAsset } from '@/lib/schema';
import { requireFeature } from '@/modules/billing/entitlements';
import { auditCtx, stamp } from '@/modules/ops/events';
import { providerOf } from '@/modules/media/provider';
import { loadDeliverable, loadVersion } from '@/modules/proofing/versions';
import { cuesToVtt } from '@/modules/proofing/subtitles';

/**
 * AIX-06. Speaks the OpenAI-compatible `POST …/audio/transcriptions` contract, which hosted services and a self-run
 * whisper.cpp server both offer, so the owner picks the provider in the environment. Off until it is configured.
 * Nothing is stored: the draft goes back to the person's form and only becomes subtitles when they save it.
 */
export const MAX_BYTES = 24 * 1024 * 1024;
const month = () => new Date().toISOString().slice(0, 7);
export const transcriptHost = () => (env().TRANSCRIBE_URL ? new URL(env().TRANSCRIBE_URL!).host : '');
export async function transcriptStatus(workspaceId: ObjectId) {
  const s = (await (await col('aiUsage')).aggregate<{ n: number }>([{ $match: { workspaceId, month: month(), feature: 'transcript' } }, { $group: { _id: null, n: { $sum: '$seconds' } } }]).toArray())[0]?.n ?? 0;
  return { enabled: capabilities().transcribe, usedMinutes: s / 60, capMinutes: env().TRANSCRIBE_MONTHLY_MINUTES };
}
/** Reads at most MAX_BYTES, so a wrong content length cannot make the server buffer a whole film. */
async function bounded(res: Response) {
  const parts: Uint8Array[] = []; let n = 0;
  for (const r = res.body!.getReader(); ; ) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX_BYTES) { await r.cancel(); fail('VALIDATION_ERROR', 'Video quá lớn để gỡ lời (bản xem tối đa 24 MB).'); } parts.push(value); }
  return new Blob(parts as BlobPart[]);
}
async function send(ctx: MemberCtx, a: MediaAsset, seconds: number, lang: 'vi' | 'en', target: string, info: Record<string, unknown>): Promise<{ segments?: { start: number; end: number; text: string }[] }> {
  await rateLimit('transcribe', String(ctx.ws._id), 6, 3_600_000);
  // Reserve first, then check the total that includes this reservation: two runs at once cannot both slip under the cap.
  const U = await col('aiUsage'), hold = new ObjectId(), drop = () => U.deleteOne({ _id: hold });
  await U.insertOne({ _id: hold, workspaceId: ctx.ws._id, userId: ctx.user._id, feature: 'transcript', inputTokens: 0, outputTokens: 0, costMicroCents: 0, seconds, month: month(), ...stamp() });
  const st = await transcriptStatus(ctx.ws._id);
  if (st.usedMinutes > st.capMinutes) { await drop(); fail('QUOTA_EXCEEDED', 'Đã chạm trần phút gỡ lời tháng này.'); }
  let audio: Blob;
  try { const r = await providerOf(a.provider).stream(a, 'stream'); if (!r.ok || !r.body) fail('PROVIDER_UNAVAILABLE', 'Chưa đọc được tệp video.'); audio = await bounded(r); } catch (e) { await drop(); throw e; }
  const form = new FormData();
  // A neutral file name: project and client names are not sent.
  form.set('file', audio, 'clip.mp4'); form.set('model', env().TRANSCRIBE_MODEL!); form.set('language', lang); form.set('response_format', 'verbose_json');
  await auditCtx(ctx, 'ai.transcribe', target, { ...info, seconds, host: transcriptHost() });
  let j: { segments?: { start: number; end: number; text: string }[] };
  try {
    const r = await fetch(env().TRANSCRIBE_URL!, { method: 'POST', headers: env().TRANSCRIBE_API_KEY ? { authorization: 'Bearer ' + env().TRANSCRIBE_API_KEY } : {}, body: form, redirect: 'error', signal: AbortSignal.timeout(120_000) });
    if (!r.ok) { await drop(); throw new AppError(r.status === 429 ? 'RATE_LIMITED' : 'PROVIDER_UNAVAILABLE', 'Dịch vụ gỡ lời chưa xử lý được. Thử lại sau.'); }
    j = await r.json();
  } catch (e) { if (e instanceof AppError) throw e; throw new AppError('PROVIDER_UNAVAILABLE', 'Dịch vụ gỡ lời chưa phản hồi.'); }
  return j;
}
export async function transcribe(ctx: MemberCtx, i: { deliverableId: string; number: number; lang: 'vi' | 'en'; consent: boolean }) {
  const { d } = await loadDeliverable(ctx, i.deliverableId, 'contribute');
  const v = (await loadVersion(ctx, d, i.number)) ?? fail('NOT_FOUND');
  requireFeature(ctx, 'ai');
  if (!capabilities().transcribe) fail('FEATURE_UNAVAILABLE', 'Gỡ lời tự động chưa được cấu hình trên hệ thống này.');
  if (d.kind !== 'video') fail('VALIDATION_ERROR');
  if (!i.consent) fail('VALIDATION_ERROR', undefined, { consent: 'Cần xác nhận được phép gửi âm thanh ra ngoài.' });
  const a = (await (await col('mediaAssets')).findOne({ _id: v.assetId, workspaceId: ctx.ws._id, status: 'ready' })) ?? fail('NOT_FOUND');
  const j = await send(ctx, a, Math.ceil((v.snapshot.durationMs ?? 0) / 1000) || 60, i.lang, i.deliverableId, { version: i.number });
  const max = v.snapshot.durationMs ?? Infinity;
  const cues = (Array.isArray(j.segments) ? j.segments : []).map((s) => ({ startMs: Math.round(s.start * 1000), endMs: Math.min(Math.round(s.end * 1000), max), text: String(s.text ?? '').replace(/<[^>]*>/g, '').replace(/-->/g, '→').trim().slice(0, 300) })).filter((c) => c.startMs >= 0 && c.endMs > c.startMs && c.text).slice(0, 2000);
  if (!cues.length) fail('PROVIDER_UNAVAILABLE', 'Không nghe thấy lời nói nào trong video.');
  return { vtt: cuesToVtt(cues), lines: cues.length };
}

/** UXP-04. A draft beside the recording. The recording stays the source; the author edits or confirms the words. */
export async function transcribeVoice(ctx: MemberCtx, i: { commentId: string; lang: 'vi' | 'en'; consent: boolean }) {
  const c = (await (await col('comments')).findOne({ _id: new ObjectId(i.commentId), workspaceId: ctx.ws._id, deletedAt: null })) ?? fail('NOT_FOUND'); await loadProject(ctx, c.projectId, 'contribute');
  if (!c.voice) fail('VALIDATION_ERROR'); requireFeature(ctx, 'ai'); if (!capabilities().transcribe) fail('FEATURE_UNAVAILABLE', 'Gỡ lời tự động chưa được cấu hình trên hệ thống này.'); if (!i.consent) fail('VALIDATION_ERROR', undefined, { consent: 'Cần xác nhận được phép gửi âm thanh ra ngoài.' });
  const a = (await (await col('mediaAssets')).findOne({ _id: c.voice!.assetId, workspaceId: ctx.ws._id, status: 'ready' })) ?? fail('NOT_FOUND'), j = await send(ctx, a, Math.ceil(c.voice!.ms / 1000) || 60, i.lang, i.commentId, { voice: true }), text = (Array.isArray(j.segments) ? j.segments : []).map((s) => String(s.text ?? '').trim()).join(' ').replace(/<[^>]*>/g, '').trim().slice(0, 4000);
  if (!text) fail('PROVIDER_UNAVAILABLE', 'Không nghe thấy lời nói nào trong video.');
  await (await col('commentTranslations')).updateOne({ commentId: c._id, lang: i.lang }, { $set: { text, by: authorOf(ctx), method: 'assist', confirmed: false, updatedAt: new Date() }, $setOnInsert: { _id: new ObjectId(), workspaceId: ctx.ws._id, threadId: c.threadId, projectId: c.projectId, createdAt: new Date() } }, { upsert: true });
  return { text };
}
