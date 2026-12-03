import { route } from '@/lib/api';
import { clientCtx, guestCtx, memberCtx, type Ctx } from '@/lib/context';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { onPing } from '@/lib/live';
import { loadDeliverable } from '@/modules/proofing/versions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
// Vercel stops a function at maxDuration and logs a timeout; closing a little earlier lets the browser reconnect cleanly (retry: 4 s).
const LIFETIME = process.env.VERCEL ? 55_000 : 10 * 60_000;
/** Server-sent pings for one room. Rights are checked on connect; every refresh it triggers is authorised again. Closes after LIFETIME. */
export const GET = route<{ did: string }>(async (req, { params }) => {
  const [door, slug] = (req.nextUrl.searchParams.get('who') ?? '').split(':');
  const ctx: Ctx = door === 'w' ? await memberCtx(slug) : door === 'p' ? await clientCtx(slug) : door === 'g' ? await guestCtx() : fail('UNAUTHENTICATED');
  await rateLimit('live', ctx.kind === 'guest' ? ctx.guest._id : String(ctx.user._id), 30, 60_000);
  const { d } = await loadDeliverable(ctx, params.did), enc = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      const send = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { stop(); } };
      // Internal activity must not be observable from the client side, not even as a bare ping.
      const off = onPing(String(d._id), (a) => { if (a === 'client' || ctx.kind === 'member') send('data: 1\n\n'); });
      const beat = setInterval(() => send(': keep\n\n'), 25_000), end = setTimeout(() => stop(), LIFETIME);
      stop = () => { off(); clearInterval(beat); clearTimeout(end); stop = () => {}; try { c.close(); } catch { /* already closed */ } };
      req.signal.addEventListener('abort', () => stop(), { once: true });
      send('retry: 4000\n: ok\n\n');
    },
    cancel() { stop(); },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store, no-transform', 'X-Accel-Buffering': 'no' } });
});
