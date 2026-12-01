import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { env, capabilities } from '@/lib/env';
import { AppError, fail, isDup } from '@/lib/errors';
import { randomToken } from '@/lib/crypto';
import { rateLimit } from '@/lib/guard';
import { log } from '@/lib/log';
import * as V from '@/lib/validate';
import { clientRole, has, loadProject, need, projectRight, scopedProjectIds, type ClientCtx, type Ctx, type MemberCtx } from '@/lib/context';
import type { MediaAsset, MediaKind, Purpose, UploadIntent } from '@/lib/schema';
import { activity, auditCtx, stamp, track } from '@/modules/ops/events';
import { bump, computeEntitlements, release, requireFeature } from '@/modules/billing/entitlements';
import { enqueue } from '@/modules/ops/jobs';
import { loadThread } from '@/modules/proofing/review';
import { createVersion, handoverGate, paymentGate, type Gate } from '@/modules/proofing/versions';
import { releaseLock } from '@/modules/decisions/release';
import { accountGuard } from './account';
import { activeProvider, FORMATS, MIME, providerOf, type Rendition } from './provider';

const INTENT_TTL = 45 * 60_000, POLICY = 1;
export const VOICE_MAX = 4 * 1024 * 1024;
const maxFor = (k: MediaKind) => ({ image: env().MEDIA_MAX_IMAGE_BYTES, video: env().MEDIA_MAX_VIDEO_BYTES, raw: env().MEDIA_MAX_RAW_BYTES })[k];
export const kindOf = (name: string, mime: string): MediaKind | null => {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  for (const k of ['image', 'video', 'raw'] as const) if (FORMATS[k].includes(ext) && (!mime || mime.split('/')[0] === (MIME[ext] ?? '').split('/')[0])) return k;
  return null;
};
export const intentInput = z.object({ purpose: z.enum(['deliverable', 'voice', 'attachment', 'brand', 'logo', 'avatar', 'receipt', 'library', 'subtitle']), name: V.str(200), bytes: V.int(1, 5e9), mime: V.optStr(100), projectId: V.optId, deliverableId: V.optId, orgId: V.optId, folder: V.optStr(80) });
type IntentIn = z.output<typeof intentInput>;

async function authorizeUpload(ctx: MemberCtx | ClientCtx, i: IntentIn, kind: MediaKind) {
  let projectId: ObjectId | null = null, orgId: ObjectId | null = null, deliverableId: ObjectId | null = null, clientVisible = false;
  if (i.purpose === 'deliverable') {
    if (ctx.kind !== 'member') fail('FORBIDDEN');
    const d = (isOid(i.deliverableId) ? await (await col('deliverables')).findOne({ _id: oid(i.deliverableId!), workspaceId: ctx.ws._id, deletedAt: null }) : null) ?? fail('NOT_FOUND');
    await loadProject(ctx, d.projectId, 'contribute');
    if (d.kind !== kind) fail('VALIDATION_ERROR', 'Sản phẩm này nhận tệp ' + ({ image: 'ảnh', video: 'video', raw: 'PDF/ZIP' })[d.kind] + '.');
    if (kind === 'video') requireFeature(ctx, 'video_review');
    projectId = d.projectId; deliverableId = d._id;
  } else if (i.purpose === 'voice') {
    // A spoken comment: short, audio in a video container, owned by whoever recorded it and invisible until a comment carries it.
    if (kind !== 'video' || i.bytes > VOICE_MAX) fail('VALIDATION_ERROR', 'Ghi âm tối đa 2 phút.');
    if (ctx.kind === 'member') projectId = (await loadProject(ctx, i.projectId))._id;
    else { if (!i.projectId || !clientRole(ctx, i.projectId, 'comment')) fail('NOT_FOUND'); projectId = oid(i.projectId); orgId = ctx.access.get(i.projectId)!.orgId; }
  } else if (i.purpose === 'receipt') {
    if (ctx.kind !== 'client' || !ctx.billingOrgIds.length || kind !== 'image') fail('FORBIDDEN');
    orgId = (ctx as ClientCtx).billingOrgIds[0];
  } else if (i.purpose === 'logo') { need(ctx, 'branding.manage'); if (kind !== 'image') fail('VALIDATION_ERROR', 'Logo phải là ảnh.'); }
  else if (i.purpose === 'avatar') { if (kind !== 'image') fail('VALIDATION_ERROR', 'Ảnh đại diện phải là ảnh.'); }
  else if (i.purpose === 'brand') { need(ctx, 'client.manage'); orgId = isOid(i.orgId) ? ((await (await col('clientOrgs')).findOne({ _id: oid(i.orgId!), workspaceId: ctx.ws._id }))?._id ?? fail('NOT_FOUND')) : fail('NOT_FOUND'); }
  else if (ctx.kind === 'client') {
    clientVisible = true;
    if (i.projectId) { if (!clientRole(ctx, i.projectId, 'comment')) fail('NOT_FOUND'); projectId = oid(i.projectId); orgId = ctx.access.get(i.projectId)!.orgId; }
    else orgId = ctx.orgIds[0];
  } else if (i.projectId) projectId = (await loadProject(ctx, i.projectId, 'contribute'))._id;
  else if (i.purpose === 'library' || i.purpose === 'subtitle') need(ctx, 'project.create');
  return { projectId, orgId, deliverableId, clientVisible };
}
/** Step 1. The server picks the id, the folder, the delivery type and the byte budget; the browser picks nothing. */
export async function createIntent(ctx: MemberCtx | ClientCtx, i: IntentIn) {
  if (ctx.ws.isDemo) fail('FEATURE_UNAVAILABLE', 'Bản demo dùng sẵn dữ liệu mẫu nên không nhận tệp tải lên. Tạo workspace miễn phí để thử với tệp của bạn.');
  if (ctx.ws.uploadsBlocked) fail('FORBIDDEN', 'Tải tệp đang bị tạm khoá cho workspace này. Liên hệ hỗ trợ.');
  if (!capabilities().media) fail('PROVIDER_UNAVAILABLE', 'Kho media chưa được cấu hình nên chưa thể tải tệp lên.');
  await rateLimit('upload', String(ctx.user._id), 60, 600_000);
  const kind = kindOf(i.name, i.mime) ?? fail('VALIDATION_ERROR', 'Định dạng chưa hỗ trợ. Nhận ảnh JPG, PNG, WebP, GIF, AVIF và video MP4, MOV, WebM' + (capabilities().raw ? ', cùng PDF, ZIP.' : '.'));
  if (kind === 'raw' && !capabilities().raw) fail('FEATURE_UNAVAILABLE', 'Tệp PDF/ZIP đang tắt trên hệ thống này.');
  const max = i.purpose === 'avatar' || i.purpose === 'logo' ? Math.min(2 * 1024 * 1024, maxFor(kind)) : i.purpose === 'voice' ? VOICE_MAX : maxFor(kind);
  if (i.bytes > max) fail('VALIDATION_ERROR', 'Tệp nặng ' + Math.ceil(i.bytes / 1048576) + ' MB, giới hạn là ' + Math.floor(max / 1048576) + ' MB.');
  const scope = await authorizeUpload(ctx, i, kind);
  await accountGuard();
  const ent = await computeEntitlements(ctx.ws._id), provider = activeProvider();
  const id = new ObjectId(), folder = [env().CLOUDINARY_FOLDER, String(ctx.ws._id), scope.projectId ? String(scope.projectId) : 'shared'].join('/');
  const ext = i.name.split('.').pop()!.toLowerCase();
  const publicId = folder + '/' + randomToken(18) + (kind === 'raw' ? '.' + ext : '');
  const intent: UploadIntent = { _id: id, workspaceId: ctx.ws._id, userId: ctx.user._id, actorKind: ctx.kind, ...scope, purpose: i.purpose, kind, provider: provider.id as 'local' | 'cloudinary', publicId, folder: i.folder, maxBytes: max, declared: { name: i.name, bytes: i.bytes, mime: i.mime }, status: 'issued', expiresAt: new Date(Date.now() + INTENT_TTL), policyVersion: POLICY, attempts: 0, ...stamp() };
  const target = provider.uploadTarget(publicId, kind, max, folder);
  await tx(async (s) => {
    if (!(await bump(ctx.ws._id, 'storage', i.bytes, ent.limits.storageBytes, 'reserved', s))) fail('QUOTA_EXCEEDED', 'Không đủ dung lượng trong gói ' + ent.planName + '. Xoá bớt tệp cũ hoặc nâng gói.');
    // Account-wide ceiling: all tenants share one provider quota.
    if (!(await bump(null, 'storage', i.bytes, env().MEDIA_PROVIDER_BUDGET_BYTES, 'reserved', s))) fail('PROVIDER_UNAVAILABLE', 'Kho media chung đang gần đầy nên tạm dừng nhận tệp mới. Chúng tôi đã ghi nhận.');
    await (await col('uploadIntents')).insertOne(intent, { session: s });
    await (await col('quotaReservations')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, intentId: id, bytes: i.bytes, status: 'held', expiresAt: intent.expiresAt, ...stamp() }, { session: s });
    await enqueue('intent.expire', { id: String(id) }, { workspaceId: ctx.ws._id, runAt: new Date(+intent.expiresAt + 5 * 60_000), dedupeKey: 'intent.expire:' + id, session: s });
  });
  return { intentId: String(id), kind, upload: target, expiresAt: intent.expiresAt };
}
export const finalizeInput = z.object({ intentId: V.id, changelog: V.optStr(2000), resolved: V.ids });
export interface FinalizeResult { assetId: string; versionNumber: number | null; name: string; kind: MediaKind; bytes: number }
/**
 * Step 3. Nothing about the file is taken from the browser: identity, bytes, type and duration all come from the provider.
 * Retrying returns the same asset/version; usage is settled exactly once.
 */
export async function finalize(ctx: MemberCtx | ClientCtx, i: z.output<typeof finalizeInput>): Promise<FinalizeResult> {
  const I = await col('uploadIntents');
  const it = (await I.findOne({ _id: oid(i.intentId), workspaceId: ctx.ws._id, userId: ctx.user._id })) ?? fail('NOT_FOUND');
  if (it.status === 'finalized') return result(it);
  if (it.status === 'failed') fail('CONFLICT', it.error || 'Lượt tải này đã thất bại. Hãy tải lại tệp.');
  if (it.status === 'expired' || it.expiresAt <= new Date()) fail('CONFLICT', 'Lượt tải đã hết hạn. Hãy tải lại tệp.');
  const lock = await I.updateOne({ _id: it._id, $or: [{ status: { $in: ['issued', 'uploading'] } }, { status: 'validating', updatedAt: { $lt: new Date(Date.now() - 30_000) } }] }, { $set: { status: 'validating', updatedAt: new Date() }, $inc: { attempts: 1 } });
  if (!lock.modifiedCount) {
    const now = await I.findOne({ _id: it._id });
    if (now?.status === 'finalized') return result(now);
    fail('CONFLICT', 'Tệp đang được xử lý. Chờ vài giây rồi thử lại.');
  }
  const provider = providerOf(it.provider);
  let f;
  try { f = await provider.inspect(it.publicId, it.kind); } catch (e) { await I.updateOne({ _id: it._id }, { $set: { status: 'uploading' } }); throw e; }
  if (!f) { await I.updateOne({ _id: it._id }, { $set: { status: 'uploading' } }); fail('CONFLICT', 'Chưa nhận được tệp. Kiểm tra mạng rồi tải lại.'); }
  const bad = !FORMATS[it.kind].includes(f!.format) ? 'Nội dung tệp không đúng định dạng đã khai báo.' : f!.audio && it.purpose !== 'voice' ? 'Tệp này chỉ có âm thanh.' : f!.bytes > it.maxBytes ? 'Tệp thật vượt giới hạn cho phép.' : it.kind === 'image' && (!f!.width || !f!.height) ? 'Không đọc được kích thước ảnh.' : it.kind === 'image' && f!.width! * f!.height! > 80_000_000 ? 'Ảnh quá lớn (trên 80 megapixel).' : '';
  if (bad) { await abort(it, bad); fail('VALIDATION_ERROR', bad); }
  try {
    const ent = await computeEntitlements(ctx.ws._id);
    const over = Math.max(0, f!.bytes - it.declared.bytes);
    await tx(async (s) => {
      const x = { session: s };
      if (over && !(await bump(ctx.ws._id, 'storage', over, ent.limits.storageBytes, 'reserved', s))) fail('QUOTA_EXCEEDED', 'Tệp thật lớn hơn khai báo và vượt dung lượng còn lại.');
      if (over) await bump(null, 'storage', over, Number.MAX_SAFE_INTEGER, 'reserved', s);
      const held = it.declared.bytes + over;
      for (const w of [ctx.ws._id, null]) { await release(w, 'storage', held, 'reserved', s); await bump(w, 'storage', f!.bytes, Number.MAX_SAFE_INTEGER, 'used', s); }
      const asset: MediaAsset = { _id: new ObjectId(), workspaceId: ctx.ws._id, provider: it.provider, cloud: provider.cloud, publicId: it.publicId, providerAssetId: f!.providerAssetId, providerVersion: f!.version, resourceType: it.kind, deliveryType: 'authenticated', format: f!.format, mime: f!.mime, bytes: f!.bytes, width: f!.width, height: f!.height, durationMs: f!.durationMs, checksum: f!.checksum, ownerId: ctx.user._id, ownerKind: ctx.kind, projectId: it.projectId, orgId: it.orgId, deliverableId: it.deliverableId, kind: it.kind, purpose: it.purpose, name: it.declared.name, folder: it.folder, tags: [], status: 'ready', isPublic: it.purpose === 'logo' || it.purpose === 'avatar', clientVisible: it.clientVisible, deletedAt: null, ...stamp() };
      await (await col('mediaAssets')).insertOne(asset, x);
      await (await col('quotaReservations')).updateOne({ intentId: it._id, status: 'held' }, { $set: { status: 'settled', bytes: f!.bytes, updatedAt: new Date() } }, x);
      const u = await I.updateOne({ _id: it._id, status: 'validating' }, { $set: { status: 'finalized', assetId: asset._id, updatedAt: new Date() } }, x);
      if (!u.modifiedCount) fail('CONFLICT');
      if (it.purpose === 'deliverable' && ctx.kind === 'member') await createVersion(ctx, it.deliverableId!, asset, { changelog: i.changelog, resolvedThreadIds: i.resolved.map((r) => oid(r)) }, s);
      else if (it.projectId && !['receipt', 'voice'].includes(it.purpose)) await activity(ctx, { projectId: it.projectId, type: 'media.uploaded', audience: it.clientVisible ? 'client' : 'internal', text: 'Tải lên ' + it.declared.name }, s);
    });
  } catch (e) {
    if (e instanceof AppError && e.code === 'QUOTA_EXCEEDED') { await abort(it, e.message); throw e; }
    const now = await I.findOne({ _id: it._id });
    if (now?.status === 'finalized') return result(now);
    await I.updateOne({ _id: it._id, status: 'validating' }, { $set: { status: 'uploading' } });
    if (isDup(e)) fail('CONFLICT');
    throw e;
  }
  await track('upload_ready', { workspaceId: ctx.ws._id, userId: ctx.user._id, once: true });
  return result((await I.findOne({ _id: it._id }))!);
}
async function result(it: UploadIntent): Promise<FinalizeResult> {
  const a = (await (await col('mediaAssets')).findOne({ _id: it.assetId! }))!;
  const v = it.purpose === 'deliverable' ? await (await col('assetVersions')).find({ assetId: a._id }).sort({ number: 1 }).limit(1).next() : null;
  return { assetId: String(a._id), versionNumber: v?.number ?? null, name: a.name, kind: a.kind, bytes: a.bytes };
}
/** Failed/expired upload: give the reservation back once and have the provider object removed (retryable job). */
async function abort(it: UploadIntent, error: string, status: 'failed' | 'expired' = 'failed') {
  await tx(async (s) => {
    const u = await (await col('uploadIntents')).updateOne({ _id: it._id, status: { $nin: ['finalized', 'failed', 'expired'] } }, { $set: { status, error, updatedAt: new Date() } }, { session: s });
    if (!u.modifiedCount) return;
    const r = await (await col('quotaReservations')).findOneAndUpdate({ intentId: it._id, status: 'held' }, { $set: { status: 'released', updatedAt: new Date() } }, { session: s });
    if (r) for (const w of [it.workspaceId, null]) await release(w, 'storage', r.bytes, 'reserved', s);
    await enqueue('media.destroy_orphan', { provider: it.provider, publicId: it.publicId, kind: it.kind, intentId: String(it._id) }, { workspaceId: it.workspaceId, dedupeKey: 'orphan:' + it._id, session: s });
  });
}
export async function cancelIntent(ctx: MemberCtx | ClientCtx, i: { intentId: string }) {
  const it = (await (await col('uploadIntents')).findOne({ _id: oid(i.intentId), workspaceId: ctx.ws._id, userId: ctx.user._id })) ?? fail('NOT_FOUND');
  await abort(it, 'Đã huỷ');
}
export async function expireIntent(id: string) {
  const it = await (await col('uploadIntents')).findOne({ _id: oid(id) });
  if (!it || it.expiresAt > new Date() || ['finalized', 'failed', 'expired'].includes(it.status)) return;
  if (it.status === 'validating' && Date.now() - +it.updatedAt < 120_000) throw new Error('still validating');
  await abort(it, 'Hết hạn', 'expired');
}
/** Orphans are found through our own intents only, and only removed when no asset row uses that id. */
export async function destroyOrphan(p: { provider: 'local' | 'cloudinary'; publicId: string; kind: MediaKind; intentId: string }) {
  const it = await (await col('uploadIntents')).findOne({ _id: oid(p.intentId) });
  if (!it || it.status === 'finalized' || (await (await col('mediaAssets')).findOne({ publicId: p.publicId }))) return;
  await providerOf(p.provider).destroy(p.publicId, p.kind);
}

// ── Read access ─────────────────────────────────────────────────────────────
export async function loadAsset(id: string): Promise<MediaAsset> {
  return (isOid(id) ? await (await col('mediaAssets')).findOne({ _id: oid(id), status: { $in: ['ready', 'deletion_pending'] } }) : null) ?? fail('NOT_FOUND');
}
/** A recording is exactly as visible as the comment that carries it. */
async function voiceAccess(ctx: Ctx, a: MediaAsset, r: Rendition, download: boolean, open: Access): Promise<Access> {
  if (a.status !== 'ready' || r !== 'stream' || download) fail('NOT_FOUND');
  const c = await (await col('comments')).findOne({ workspaceId: ctx.ws._id, 'voice.assetId': a._id, deletedAt: null });
  if (!c) { if (ctx.kind !== 'guest' && eq(a.ownerId, ctx.user._id)) return open; fail('NOT_FOUND'); }
  await loadThread(ctx, String(c!.threadId));
  return open;
}
export interface Access { watermark: boolean; degraded: boolean; gate: Gate | null }
/** Decides who may fetch which rendition. Denials are NOT_FOUND so another tenant's ids reveal nothing. */
export async function authorizeAsset(ctx: Ctx, a: MediaAsset, r: Rendition, download: boolean): Promise<Access> {
  if (!eq(a.workspaceId, ctx.ws._id)) fail('NOT_FOUND');
  const open: Access = { watermark: false, degraded: false, gate: null };
  if (a.purpose === 'voice') return voiceAccess(ctx, a, r, download, open);
  if (ctx.kind === 'member') {
    if (a.status !== 'ready' && !has(ctx, 'project.manageAll')) fail('NOT_FOUND');
    if (a.purpose === 'receipt') { if (!has(ctx, 'finance.read')) fail('NOT_FOUND'); return open; }
    if (a.projectId) { const p = await (await col('projects')).findOne({ _id: a.projectId, workspaceId: ctx.ws._id }); if (!p || !projectRight(ctx, p)) fail('NOT_FOUND'); return open; }
    if (a.orgId && !has(ctx, 'client.manage') && !has(ctx, 'request.manage') && !eq(a.ownerId, ctx.user._id)) fail('NOT_FOUND');
    return open;
  }
  if (a.status !== 'ready') fail('NOT_FOUND');
  if (a.purpose === 'deliverable') {
    const vs = await (await col('assetVersions')).find({ workspaceId: ctx.ws._id, assetId: a._id, publishedAt: { $ne: null }, status: 'ready' }).toArray();
    if (!vs.length || !clientRole(ctx, vs[0].projectId, 'view')) fail('NOT_FOUND');
    const d = (await (await col('deliverables')).findOne({ _id: vs[0].deliverableId, deletedAt: null })) ?? fail('NOT_FOUND');
    if (ctx.kind === 'guest') { if (!eq(ctx.link.deliverableId, d._id) || r === 'original' || download) fail('NOT_FOUND'); }
    if (r === 'original' || download) {
      const approved = vs.find((v) => eq(v._id, d.approvedVersionId));
      const gate = await handoverGate(d, approved?._id ?? vs[0]._id);
      if (gate.locked) fail(gate.reason === 'unpaid' ? 'PAYMENT_PENDING' : 'FORBIDDEN', gate.reason === 'unpaid' ? 'Tệp bàn giao mở khi khoản còn lại được xác nhận.' : 'Tệp gốc chỉ tải được sau khi bản này được duyệt.');
      if (ctx.kind === 'client') { const why = await releaseLock(d, approved?._id ?? vs[0]._id); if (why) fail('FORBIDDEN', why); }
      return { ...open, gate };
    }
    const locked = (await paymentGate(d)).locked;
    // A document preview is the file itself, so there is nothing weaker to show while money is outstanding.
    if (locked && a.kind === 'raw') fail('PAYMENT_PENDING', 'Tài liệu mở khi khoản còn lại được xác nhận.');
    return { watermark: locked && a.kind === 'image', degraded: locked && a.kind === 'video', gate: null };
  }
  if (ctx.kind === 'guest') fail('NOT_FOUND');
  const c = ctx as ClientCtx;
  if (eq(a.ownerId, c.user._id)) return open;
  if (a.purpose === 'receipt') { if (!c.billingOrgIds.some((o) => eq(o, a.orgId))) fail('NOT_FOUND'); return open; }
  if (!a.clientVisible) fail('NOT_FOUND');
  if (a.projectId ? !clientRole(c, a.projectId, 'view') : !c.orgIds.some((o) => eq(o, a.orgId))) fail('NOT_FOUND');
  return open;
}

// ── Library ─────────────────────────────────────────────────────────────────
export interface MediaQuery { q?: string; project?: string; kind?: string; folder?: string; tag?: string; sort?: string; trash?: string; cursor?: string }
export async function listAssets(ctx: Ctx, q: MediaQuery = {}) {
  const ids = await scopedProjectIds(ctx);
  const f: any = { workspaceId: ctx.ws._id, status: q.trash && ctx.kind === 'member' ? 'deletion_pending' : 'ready', purpose: { $nin: ['receipt', 'avatar', 'logo', 'voice'] } };
  const scope = ctx.kind === 'member' ? [{ projectId: { $in: ids } }, { projectId: null, purpose: { $in: ['library', 'attachment'] }, ...(has(ctx, 'request.manage') ? {} : { ownerId: ctx.user._id }) }, ...(has(ctx, 'client.manage') ? [{ purpose: 'brand' }] : [])] : [{ projectId: { $in: ids }, clientVisible: true, purpose: { $ne: 'deliverable' } }];
  f.$or = scope;
  if (isOid(q.project)) f.projectId = ids.find((x) => eq(x, q.project!)) ?? fail('NOT_FOUND');
  if (q.kind && ['image', 'video', 'raw'].includes(q.kind)) f.kind = q.kind;
  if (q.folder) f.folder = q.folder.slice(0, 80);
  if (q.tag) f.tags = q.tag.slice(0, 30);
  if (q.q) f.name = V.rx(q.q);
  const sort: Record<string, any> = { name: { name: 1, _id: 1 }, size: { bytes: -1, _id: 1 }, old: { createdAt: 1, _id: 1 } };
  const page = Math.max(0, Math.min(200, Number(q.cursor) || 0));
  const rows = await (await col('mediaAssets')).find(f).sort(sort[q.sort ?? ''] ?? { createdAt: -1, _id: -1 }).skip(page * 48).limit(49).toArray();
  return { rows: rows.slice(0, 48), next: rows.length > 48 ? page + 1 : null };
}
async function editable(ctx: MemberCtx, id: string) {
  const a = await loadAsset(id);
  if (!eq(a.workspaceId, ctx.ws._id)) fail('NOT_FOUND');
  if (a.projectId) await loadProject(ctx, a.projectId, 'contribute'); else if (!eq(a.ownerId, ctx.user._id)) need(ctx, 'project.manageAll');
  return a;
}
export const assetEditInput = z.object({ id: V.id, name: V.str(160), folder: V.optStr(80), tags: V.csv(12, 30), clientVisible: V.bool, projectId: V.optId });
export async function editAsset(ctx: MemberCtx, i: z.output<typeof assetEditInput>) {
  const a = await editable(ctx, i.id);
  const set: Partial<MediaAsset> = { name: i.name, folder: i.folder, tags: i.tags, updatedAt: new Date() };
  if (a.purpose !== 'deliverable') set.clientVisible = i.clientVisible;
  // Moving changes the project only with rights on both ends; the stored path and owner never change.
  if (i.projectId && !eq(i.projectId, a.projectId)) { if (a.purpose === 'deliverable' || a.purpose === 'receipt') fail('CONFLICT', 'Tệp thuộc phiên bản sản phẩm không chuyển được.'); set.projectId = (await loadProject(ctx, i.projectId, 'contribute'))._id; }
  await (await col('mediaAssets')).updateOne({ _id: a._id }, { $set: set });
  await auditCtx(ctx, 'media.updated', i.id, { clientVisible: set.clientVisible });
}
export async function references(a: MediaAsset) {
  const w = { workspaceId: a.workspaceId };
  const versions = await (await col('assetVersions')).find({ ...w, assetId: a._id }).toArray();
  const [decisions, tasks, reqs, kits, pays] = await Promise.all([
    (await col('reviewDecisions')).countDocuments({ ...w, versionId: { $in: versions.map((v) => v._id) } }), (await col('tasks')).countDocuments({ ...w, attachments: a._id }), (await col('requests')).countDocuments({ ...w, attachments: a._id }), (await col('brandKits')).countDocuments({ ...w, assetIds: a._id, current: true }), (await col('studioPayments')).countDocuments({ ...w, evidenceAssetId: a._id }),
  ]);
  return { versions, decisions, tasks, requests: reqs, brandKits: kits, payments: pays, live: versions.filter((v) => v.status === 'ready').length };
}
export async function deleteAsset(ctx: MemberCtx, i: { id: string }) {
  const a = await editable(ctx, i.id);
  const r = await references(a);
  if (r.decisions) fail('CONFLICT', 'Tệp thuộc bản đã có quyết định duyệt nên phải giữ làm bằng chứng.');
  if (r.payments) fail('CONFLICT', 'Tệp là chứng từ thanh toán nên phải giữ.');
  if (r.live) fail('CONFLICT', 'Tệp đang là một phiên bản sản phẩm. Xoá phiên bản đó trước.');
  if (r.tasks + r.requests + r.brandKits) fail('CONFLICT', 'Tệp đang được dùng ở ' + (r.tasks + r.requests + r.brandKits) + ' nơi (việc, yêu cầu hoặc brand kit). Gỡ khỏi đó trước.');
  const at = new Date(Date.now() + ctx.ws.policies.retentionDays * 86_400_000);
  await tx(async (s) => {
    const u = await (await col('mediaAssets')).updateOne({ _id: a._id, status: 'ready' }, { $set: { status: 'deletion_pending', deletedAt: new Date(), deletedBy: ctx.user._id, updatedAt: new Date() } }, { session: s });
    if (!u.modifiedCount) fail('CONFLICT');
    await enqueue('media.destroy', { id: String(a._id) }, { workspaceId: ctx.ws._id, runAt: at, dedupeKey: 'media.destroy:' + a._id + ':' + Date.now(), session: s });
    await auditCtx(ctx, 'media.deleted', i.id, { name: a.name, purgeAt: at }, s);
  });
  return at;
}
export async function restoreAsset(ctx: MemberCtx, i: { id: string }) {
  const a = await editable(ctx, i.id);
  await (await col('mediaAssets')).updateOne({ _id: a._id, status: 'deletion_pending' }, { $set: { status: 'ready', deletedAt: null, updatedAt: new Date() } });
  await auditCtx(ctx, 'media.restored', i.id);
}
/** A closed studio past the owner's retention period. Files behind a decision or a payment stay; provider first, then usage. */
export async function purgeAsset(a: MediaAsset) {
  const A = await col('mediaAssets'), r = await references(a);
  if (r.decisions || r.payments) return false;
  try { await providerOf(a.provider).destroy(a.publicId, a.kind); } catch { log.warn('media_purge_failed', { id: String(a._id) }); return false; }
  await tx(async (s) => {
    const u = await A.updateOne({ _id: a._id, status: { $in: ['ready', 'deletion_pending'] } }, { $set: { status: 'deleted', deletedAt: a.deletedAt ?? new Date(), updatedAt: new Date() } }, { session: s });
    if (u.modifiedCount) for (const w of [a.workspaceId, null]) await release(w, 'storage', a.bytes, 'used', s);
  });
  return true;
}
/** Retention elapsed: remove at the provider first, then settle usage. A provider failure leaves it pending and retries. */
export async function destroyAsset(id: string) {
  const A = await col('mediaAssets');
  const a = await A.findOne({ _id: oid(id), status: 'deletion_pending' });
  if (!a || !a.deletedAt) return;
  const ws = await (await col('workspaces')).findOne({ _id: a.workspaceId });
  if (Date.now() - +a.deletedAt < (ws?.policies.retentionDays ?? 30) * 86_400_000 - 60_000) return;
  if ((await references(a)).live) { await A.updateOne({ _id: a._id }, { $set: { status: 'ready', deletedAt: null } }); return; }
  try { await providerOf(a.provider).destroy(a.publicId, a.kind); } catch (e) { await A.updateOne({ _id: a._id }, { $set: { error: 'PROVIDER_DELETE_FAILED' } }); log.warn('media_delete_failed', { id }); throw e; }
  await tx(async (s) => {
    const u = await A.updateOne({ _id: a._id, status: 'deletion_pending' }, { $set: { status: 'deleted', error: undefined, updatedAt: new Date() } }, { session: s });
    if (u.modifiedCount && a.provider !== 'bundled') for (const w of [a.workspaceId, null]) await release(w, 'storage', a.bytes, 'used', s);
  });
}
/** Same-tenant duplicates only: a checksum never reveals anything about another workspace. */
export async function duplicatesOf(ctx: MemberCtx, checksum: string) {
  return (await col('mediaAssets')).find({ workspaceId: ctx.ws._id, checksum, status: 'ready', projectId: { $in: await scopedProjectIds(ctx) } }, { projection: { name: 1, createdAt: 1 } }).limit(5).toArray();
}
export async function storageReport(ctx: MemberCtx) {
  const rows = await (await col('mediaAssets')).aggregate<{ _id: string; bytes: number; n: number }>([{ $match: { workspaceId: ctx.ws._id, provider: { $ne: 'bundled' }, status: { $in: ['ready', 'deletion_pending'] } } }, { $group: { _id: '$kind', bytes: { $sum: '$bytes' }, n: { $sum: 1 } } }]).toArray();
  const failed = await (await col('uploadIntents')).countDocuments({ workspaceId: ctx.ws._id, status: { $in: ['failed', 'expired'] }, createdAt: { $gt: new Date(Date.now() - 30 * 86_400_000) } });
  return { rows, failed };
}
export type { Purpose };
