import { route } from '@/lib/api';
import { clientCtx, guestCtx, memberCtx } from '@/lib/context';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { oid } from '@/lib/db';
import { touch } from '@/modules/proofing/presence';
import { roomData } from '@/modules/proofing/review';

/** Polled every 8s while the tab is visible. Same authorisation and DTO as the page itself. */
export const GET = route<{ did: string }>(async (req, { params }) => {
  const q = req.nextUrl.searchParams, [door, slug] = (q.get('who') ?? '').split(':');
  const ctx = door === 'w' ? await memberCtx(slug) : door === 'p' ? await clientCtx(slug) : door === 'g' ? await guestCtx() : fail('UNAUTHENTICATED');
  await rateLimit('feed', ctx.kind === 'guest' ? ctx.guest._id : String(ctx.user._id), 60, 60_000);
  const room = await roomData(ctx, params.did, Number(q.get('v')) || null);
  room.present = await touch(ctx, { _id: oid(room.deliverable.id), projectId: oid(room.project.id) }, room.version?.number ?? 0);
  return room;
});
