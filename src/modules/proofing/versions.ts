import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid, tx } from '@/lib/db';
import { fail } from '@/lib/errors';
import * as V from '@/lib/validate';
import { clientRole, loadProject, type Ctx, type MemberCtx } from '@/lib/context';
import type { AssetVersion, Deliverable, MediaAsset, Project } from '@/lib/schema';
import { activity, auditCtx, notify, projectClients, stamp } from '@/modules/ops/events';
import { markOnboarding } from '@/modules/workspaces/service';

/** Loads a deliverable through project scope. Clients and guests only reach published work. */
export async function loadDeliverable(ctx: Ctx, id: unknown, atLeast: 'view' | 'contribute' | 'manage' = 'view'): Promise<{ d: Deliverable; p: Project & { right: string } }> {
  const d = (isOid(String(id)) ? await (await col('deliverables')).findOne({ _id: oid(String(id)), workspaceId: ctx.ws._id, deletedAt: null }) : null) ?? fail('NOT_FOUND');
  if (ctx.kind === 'guest' && !eq(ctx.link.deliverableId, d._id)) fail('NOT_FOUND');
  const p = await loadProject(ctx, d.projectId, atLeast);
  if (ctx.kind !== 'member' && !d.publishedVersionNumber) fail('NOT_FOUND');
  return { d, p };
}
export async function loadVersion(ctx: Ctx, d: Deliverable, number?: number | null): Promise<AssetVersion | null> {
  const f: any = { deliverableId: d._id, workspaceId: ctx.ws._id };
  if (ctx.kind !== 'member') f.publishedAt = { $ne: null };
  if (number) f.number = number; else f.status = 'ready';
  return (await col('assetVersions')).find(f).sort({ number: -1 }).limit(1).next();
}
/**
 * New immutable version. The number comes from an atomic counter on the deliverable and is backed by a unique index,
 * so two simultaneous uploads can never share a number.
 */
export async function createVersion(ctx: MemberCtx, deliverableId: ObjectId, asset: MediaAsset, o: { changelog: string; resolvedThreadIds: ObjectId[]; restoredFrom?: number }, s: any): Promise<AssetVersion> {
  const d = (await (await col('deliverables')).findOneAndUpdate({ _id: deliverableId, workspaceId: ctx.ws._id, deletedAt: null }, { $inc: { versionSeq: 1, revision: 1 }, $set: { updatedAt: new Date() } }, { returnDocument: 'after', session: s })) ?? fail('NOT_FOUND');
  if (d.kind !== asset.kind) fail('VALIDATION_ERROR', 'Loại tệp không khớp với sản phẩm.');
  const v: AssetVersion = { _id: new ObjectId(), workspaceId: ctx.ws._id, deliverableId, projectId: d.projectId, number: d.versionSeq, assetId: asset._id, changelog: o.changelog, resolvedThreadIds: o.resolvedThreadIds, restoredFrom: o.restoredFrom ?? null, publishedAt: null, status: 'ready', createdBy: ctx.user._id, createdByName: ctx.user.name, snapshot: { bytes: asset.bytes, width: asset.width, height: asset.height, durationMs: asset.durationMs, checksum: asset.checksum, format: asset.format, providerAssetId: asset.providerAssetId }, ...stamp() };
  await (await col('assetVersions')).insertOne(v, { session: s });
  await (await col('deliverables')).updateOne({ _id: d._id }, { $set: { currentVersionId: v._id, currentVersionNumber: v.number } }, { session: s });
  await markOnboarding(ctx.ws._id, 'upload', s);
  await activity(ctx, { projectId: d.projectId, type: 'version.uploaded', audience: 'internal', text: 'Tải lên ' + d.title + ' v' + v.number, ref: { type: 'deliverable', id: String(d._id) } }, s);
  return v;
}
/** Publishing makes a version visible to the client. An open cycle on an older version is superseded, never carried over. */
export async function publishVersion(ctx: MemberCtx, i: { deliverableId: string; number: number }) {
  const { d, p } = await loadDeliverable(ctx, i.deliverableId, 'contribute');
  await tx(async (s) => {
    const x = { session: s }, V_ = await col('assetVersions');
    const v = (await V_.findOne({ deliverableId: d._id, number: i.number, status: 'ready' }, x)) ?? fail('NOT_FOUND');
    if (v.publishedAt) return;
    if (v.number <= d.publishedVersionNumber) fail('CONFLICT', 'Đã có bản mới hơn được gửi cho khách.');
    const asset = await (await col('mediaAssets')).findOne({ _id: v.assetId, workspaceId: ctx.ws._id, status: 'ready' }, x);
    if (!asset) fail('CONFLICT', 'Tệp chưa xử lý xong nên chưa gửi được cho khách.');
    const claimed = await V_.updateOne({ _id: v._id, publishedAt: null }, { $set: { publishedAt: new Date(), publishedBy: ctx.user._id, updatedAt: new Date() } }, x);
    if (!claimed.modifiedCount) return;
    if (d.activeCycleId) await (await col('reviewCycles')).updateOne({ _id: d.activeCycleId, active: true, status: 'requested' }, { $set: { status: 'canceled', active: false, canceledReason: 'Có phiên bản mới v' + v.number, updatedAt: new Date() } }, x);
    const r = await (await col('deliverables')).updateOne({ _id: d._id, publishedVersionNumber: d.publishedVersionNumber }, { $set: { publishedVersionId: v._id, publishedVersionNumber: v.number, activeCycleId: null, status: d.status === 'approved' ? 'draft' : d.status === 'in_review' ? 'draft' : d.status, updatedAt: new Date() }, $inc: { revision: 1 } }, x);
    if (!r.modifiedCount) fail('CONFLICT');
    await markOnboarding(ctx.ws._id, 'publish', s);
    await activity(ctx, { projectId: d.projectId, type: 'version.published', audience: 'client', text: d.title + ': gửi bản v' + v.number, ref: { type: 'deliverable', id: String(d._id) } }, s);
    await notify(ctx.ws, await projectClients(ctx.ws._id, d.projectId, undefined, s), { type: 'version', title: 'Bản mới v' + v.number + ': ' + d.title, body: p.name, href: '/p/' + ctx.ws.slug + '/projects/' + d.projectId + '/d/' + d._id + '?v=' + v.number, audience: 'client', projectId: d.projectId, key: 'pub:' + v._id }, { session: s });
    await auditCtx(ctx, 'version.published', String(v._id), { number: v.number }, s);
  });
}
export const changelogInput = z.object({ deliverableId: V.id, number: V.int(1), changelog: V.optStr(2000), resolved: V.ids });
export async function setChangelog(ctx: MemberCtx, i: z.output<typeof changelogInput>) {
  const { d } = await loadDeliverable(ctx, i.deliverableId, 'contribute');
  const r = await (await col('assetVersions')).updateOne({ deliverableId: d._id, number: i.number, publishedAt: null }, { $set: { changelog: i.changelog, resolvedThreadIds: i.resolved.map((x) => oid(x)), updatedAt: new Date() } });
  if (!r.matchedCount) fail('CONFLICT', 'Bản đã gửi cho khách thì ghi chú không sửa được nữa.');
}
/** Restore = a new version that points at the same stored asset. History is never rewritten. */
export async function restoreVersion(ctx: MemberCtx, i: { deliverableId: string; number: number }) {
  const { d } = await loadDeliverable(ctx, i.deliverableId, 'contribute');
  const src = (await (await col('assetVersions')).findOne({ deliverableId: d._id, number: i.number, status: 'ready' })) ?? fail('NOT_FOUND');
  const asset = (await (await col('mediaAssets')).findOne({ _id: src.assetId, workspaceId: ctx.ws._id, status: 'ready' })) ?? fail('CONFLICT', 'Tệp của bản này không còn.');
  return tx(async (s) => {
    const v = await createVersion(ctx, d._id, asset, { changelog: 'Khôi phục từ v' + i.number, resolvedThreadIds: [], restoredFrom: i.number }, s);
    await auditCtx(ctx, 'version.restored', String(v._id), { from: i.number, to: v.number }, s);
    return v.number;
  });
}
export async function deleteVersion(ctx: MemberCtx, i: { deliverableId: string; number: number }) {
  const { d } = await loadDeliverable(ctx, i.deliverableId, 'manage');
  const v = (await (await col('assetVersions')).findOne({ deliverableId: d._id, number: i.number, status: 'ready' })) ?? fail('NOT_FOUND');
  if (await (await col('reviewDecisions')).countDocuments({ versionId: v._id }, { limit: 1 })) fail('CONFLICT', 'Bản này đã có quyết định duyệt nên phải giữ lại.');
  if (eq(d.publishedVersionId, v._id)) fail('CONFLICT', 'Khách đang xem bản này. Hãy gửi bản mới hơn trước.');
  // The row stays as a tombstone so numbering and links remain explainable.
  await tx(async (s) => {
    await (await col('assetVersions')).updateOne({ _id: v._id }, { $set: { status: 'deleted', updatedAt: new Date() } }, { session: s });
    if (eq(d.currentVersionId, v._id)) {
      const prev = await (await col('assetVersions')).find({ deliverableId: d._id, status: 'ready', _id: { $ne: v._id } }, { session: s }).sort({ number: -1 }).limit(1).next();
      await (await col('deliverables')).updateOne({ _id: d._id }, { $set: { currentVersionId: prev?._id ?? null, currentVersionNumber: prev?.number ?? 0 } }, { session: s });
    }
    await auditCtx(ctx, 'version.deleted', String(v._id), { number: v.number }, s);
  });
}

// ── Handover / payment gate ────────────────────────────────────────────────
export interface Gate { locked: boolean; reason: 'none' | 'not_approved' | 'unpaid'; dueMinor: number; currency: string }
/** Computed from the ledger at request time; a refund or reversal re-locks immediately. */
export async function handoverGate(d: Deliverable, versionId?: ObjectId): Promise<Gate> {
  const none = { dueMinor: 0, currency: 'VND' };
  if (d.status !== 'approved' || !d.approvedVersionId || (versionId && !eq(versionId, d.approvedVersionId))) return { locked: true, reason: 'not_approved', ...none };
  if (!d.gate) return { locked: false, reason: 'none', ...none };
  return paymentGate(d);
}
export async function paymentGate(d: Pick<Deliverable, 'gate' | 'workspaceId' | 'projectId'>): Promise<Gate> {
  if (!d.gate) return { locked: false, reason: 'none', dueMinor: 0, currency: 'VND' };
  const inv = await (await col('studioInvoices')).find({ workspaceId: d.workspaceId, projectId: d.projectId, status: 'issued' }).toArray();
  const due = inv.reduce((a, v) => a + Math.max(0, v.totals.totalMinor - v.paidMinor - v.creditedMinor), 0);
  return { locked: !inv.length || due > 0, reason: !inv.length || due > 0 ? 'unpaid' : 'none', dueMinor: due, currency: inv[0]?.currency ?? 'VND' };
}
export async function releaseHandover(ctx: MemberCtx, i: { deliverableId: string }) {
  const { d, p } = await loadDeliverable(ctx, i.deliverableId, 'manage');
  if (d.status !== 'approved') fail('CONFLICT', 'Chỉ bàn giao bản đã được duyệt.');
  await (await col('deliverables')).updateOne({ _id: d._id }, { $set: { handoverAt: new Date() } });
  await activity(ctx, { projectId: d.projectId, type: 'handover.ready', audience: 'client', text: 'Bàn giao ' + d.title });
  await notify(ctx.ws, await projectClients(ctx.ws._id, d.projectId), { type: 'version', title: 'Tệp bàn giao đã sẵn sàng: ' + d.title, body: p.name, href: '/p/' + ctx.ws.slug + '/files', audience: 'client', projectId: d.projectId, key: 'handover:' + d._id + ':' + d.approvedVersionId });
}
export const canSeeVersion = (ctx: Ctx, v: AssetVersion) => ctx.kind === 'member' || (!!v.publishedAt && clientRole(ctx, v.projectId, 'view'));
