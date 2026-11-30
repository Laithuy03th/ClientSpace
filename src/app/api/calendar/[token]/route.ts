import { route } from '@/lib/api';
import { col } from '@/lib/db';
import { buildClientCtx, buildMemberCtx } from '@/lib/context';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { addDays } from '@/lib/time';
import { calendarItems, toIcs } from '@/modules/projects/service';

/** Personal feed: current rights are re-evaluated on every fetch and private tasks are left out. */
export const GET = route<{ token: string }>(async (req, { params }) => {
  const t = params.token.replace(/\.ics$/, '');
  if (t.length < 20) fail('NOT_FOUND');
  await rateLimit('ics', t, 20, 600_000);
  const u = (await (await col('users')).findOne({ calToken: t, status: 'active' })) ?? fail('NOT_FOUND');
  const ws = (await (await col('workspaces')).findOne({ slug: req.nextUrl.searchParams.get('ws') ?? '', status: 'active' })) ?? fail('NOT_FOUND');
  const ctx = (await buildMemberCtx(u, ws, null)) ?? (await buildClientCtx(u, ws, null)) ?? fail('NOT_FOUND');
  const items = (await calendarItems(ctx, addDays(new Date(), -30), addDays(new Date(), 180))).filter((i) => !i.private);
  return new Response(toIcs(items, ws.name), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
});
