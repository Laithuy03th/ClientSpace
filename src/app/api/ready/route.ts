import { db } from '@/lib/db';
import { log } from '@/lib/log';

export const dynamic = 'force-dynamic';
export async function GET() {
  const head = { 'Cache-Control': 'no-store' };
  try { await (await db()).command({ ping: 1 }); return Response.json({ ok: true }, { headers: head }); }
  catch (e) { log.error('not_ready', { error: e as Error }); return Response.json({ ok: false }, { status: 503, headers: head }); }
}
