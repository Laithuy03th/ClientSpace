import { route } from '@/lib/api';
import { clientCtx, guestCtx, memberCtx } from '@/lib/context';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { roomData } from '@/modules/proofing/review';

/** Polled every 8s while the tab is visible. Same authorisation and DTO as the page itself. */
export const GET = route<{ did: string }>(async (req, { params }) => {
  const q = req.nextUrl.searchParams, [door, slug] = (q.get('who') ?? '').split(':');
  const ctx = door === 'w' ? await memberCtx(slug) : door === 'p' ? await clientCtx(slug) : door === 'g' ? await guestCtx() : fail('UNAUTHENTICATED');
  await rateLimit('feed', ctx.kind === 'guest' ? ctx.guest._id : String(ctx.user._id), 60, 60_000);
  return roomData(ctx, params.did, Number(q.get('v')) || null);
});
