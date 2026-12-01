import 'server-only';
import { col, type ObjectId } from '@/lib/db';
import type { Ctx } from '@/lib/context';
import type { Deliverable } from '@/lib/schema';

const WINDOW = 22_000;
export interface Present { name: string; kind: 'member' | 'client' | 'guest'; version: number }
const keyOf = (ctx: Ctx) => (ctx.kind === 'guest' ? 'g' + ctx.guest._id.slice(0, 16) : ctx.kind[0] + String(ctx.user._id));
/** Called from the room's feed only, so it is written by someone who has just been authorised for this deliverable. */
export async function touch(ctx: Ctx, d: Pick<Deliverable, '_id' | 'projectId'>, version: number): Promise<Present[]> {
  const P = await col('presence'), now = new Date(), me = keyOf(ctx), orgs = ctx.kind === 'client' ? [...new Set([...ctx.access.values()].map((a) => String(a.orgId)))] : [];
  await P.updateOne({ _id: String(d._id) + ':' + me }, { $set: { workspaceId: ctx.ws._id, deliverableId: d._id, actor: me, kind: ctx.kind, name: ctx.kind === 'guest' ? ctx.guest.name : ctx.user.name, orgIds: orgs, version, at: now, expiresAt: new Date(+now + 120_000) } }, { upsert: true });
  const rows = await P.find({ deliverableId: d._id as ObjectId, at: { $gt: new Date(+now - WINDOW) }, actor: { $ne: me } }).sort({ at: -1 }).limit(12).toArray();
  // The studio sees everyone. A client sees the studio and colleagues of the same company. A guest sees the studio only.
  return rows.filter((r) => ctx.kind === 'member' || r.kind === 'member' || (ctx.kind === 'client' && r.kind === 'client' && r.orgIds.some((o) => orgs.includes(o)))).map((r) => ({ name: r.name, kind: r.kind, version: r.version }));
}
