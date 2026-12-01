import 'server-only';
import { col, ObjectId, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import { buildMemberCtx, need, type MemberCtx } from '@/lib/context';
import { addDays, ymd } from '@/lib/time';
import { randomToken } from '@/lib/crypto';
import { createOrg } from '@/modules/clients/service';
import { createProject, saveMilestone, setProjectStatus } from '@/modules/projects/service';
import { createThread } from '@/modules/proofing/review';
import { orgDoc, seedDeliverable, seedVersion } from '@/modules/demo/service';
import { stamp } from '@/modules/ops/events';

export const SAMPLE = 'Dự án mẫu: Ra mắt Ô long sương';
/** A ready-made project in the owner's real workspace, so the review room can be tried before a first client exists. Uses the files shipped with the app; no storage is spent and nobody is e-mailed. */
export async function createSample(ctx0: MemberCtx): Promise<string> {
  need(ctx0, 'project.create'); need(ctx0, 'client.manage');
  if (await (await col('projects')).findOne({ workspaceId: ctx0.ws._id, name: SAMPLE, status: { $ne: 'archived' } })) fail('CONFLICT', 'Dự án mẫu đã có trong danh sách.');
  const orgId = await createOrg(ctx0, orgDoc('Mộc Trà (khách mẫu)') as any), day = (n: number) => ymd(addDays(new Date(), n), ctx0.ws.timezone);
  const p = await createProject(ctx0, { name: SAMPLE, orgId: String(orgId), dueAt: day(10), clientSummary: 'Dữ liệu mẫu. Thử mọi thứ rồi lưu trữ khi không cần nữa.', revisionCap: 2 } as any);
  const ctx = (await buildMemberCtx(ctx0.user, (await (await col('workspaces')).findOne({ _id: ctx0.ws._id }))!, ctx0.session))!;
  await setProjectStatus(ctx, { id: String(p._id), status: 'active' });
  for (const [title, n] of [['Chốt ý tưởng', 2], ['Duyệt poster', 6], ['Bàn giao', 10]] as const) await saveMilestone(ctx, { id: null, projectId: String(p._id), title, dueAt: day(n), ownerId: null, requiresApproval: n === 6, clientVisible: true });
  const did = await seedDeliverable(ctx, p._id, 'Poster ra mắt', 'image', { dueAt: addDays(new Date(), 6) });
  await seedVersion(ctx, p._id, did, 'moctra-poster-v1.jpg', 'Bản đầu tiên.');
  const v1 = (await (await col('assetVersions')).findOne({ deliverableId: did, number: 1 }))!, T = await col('threads'), C = await col('comments');
  // The sample client's words are marked as such; they are not attributed to any real account.
  const says = [[0.33, 0.1, 'Tiêu đề hơi nhỏ, đứng xa không đọc được.'], [0.5, 0.45, 'Nền nhạt quá, mình muốn cảm giác đậm và ấm hơn.']] as const;
  for (const [k, [x, y, body]] of says.entries()) { const id = new ObjectId(), author = { kind: 'client' as const, name: 'Khách mẫu' }, base = { workspaceId: ctx.ws._id, projectId: p._id, deliverableId: did, versionId: v1._id, visibility: 'client' as const, author, ...stamp() }; await T.insertOne({ _id: id, scope: 'version', versionNumber: 1, number: k + 1, anchor: { type: 'point', x, y }, status: 'resolved', resolvedBy: ctx.user.name, resolvedAt: new Date(), important: false, taskId: null, commentCount: 1, lastAt: new Date(), watchers: [], deletedAt: null, ...base }); await C.insertOne({ _id: new ObjectId(), threadId: id, body, history: [], reactions: [], mentions: [], ...base }); }
  await (await col('deliverables')).updateOne({ _id: did }, { $set: { threadSeq: says.length } });
  await seedVersion(ctx, p._id, did, 'moctra-poster-v2.jpg', 'Nền xanh đậm, tiêu đề lớn gần gấp đôi.');
  await createThread(ctx, { deliverableId: String(did), versionNumber: 2, anchor: { type: 'point', x: 0.36, y: 0.33 }, body: 'Bấm vào ghim này để xem góp ý. Thử Hút mã màu, So sánh và Xem trong bối cảnh ở thanh trên.', visibility: 'internal', opKey: 'smp_' + randomToken(9).replace(/[^\w]/g, 'x') });
  const vid = await seedDeliverable(ctx, p._id, 'Teaser 8 giây', 'video', { order: 1 }); await seedVersion(ctx, p._id, vid, 'nhip-teaser-v2.mp4', 'Bản dựng thử.');
  void oid;
  return String(p._id);
}
