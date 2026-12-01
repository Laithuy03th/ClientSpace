import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { AppError } from './errors';
import { log } from './log';
import { sayer, sayFields } from './say';
import { assertOrigin, securityEvent } from './guard';
import { randomToken } from './crypto';

type Handler<P> = (req: NextRequest, p: { params: P; requestId: string }) => Promise<unknown>;
/** Route Handler wrapper: request id, uniform envelope, safe errors, private caching, origin check on cookie mutations. */
export function route<P = Record<string, string>>(h: Handler<P>, o: { csrf?: boolean } = {}) {
  return async (req: NextRequest, c: { params: Promise<any> }) => {
    const requestId = req.headers.get('x-request-id')?.slice(0, 40) || randomToken(9);
    const head = { 'Cache-Control': 'private, no-store', 'X-Request-Id': requestId };
    try {
      if (o.csrf !== false && !['GET', 'HEAD'].includes(req.method)) assertOrigin(req.headers);
      const r = await h(req, { params: (await c.params) as P, requestId });
      if (r instanceof Response) { if (!r.headers.has('cache-control')) r.headers.set('Cache-Control', 'private, no-store'); r.headers.set('X-Request-Id', requestId); return r; }
      return NextResponse.json({ data: r ?? null, requestId }, { headers: head });
    } catch (e) {
      const err = e instanceof AppError ? e : new AppError('INTERNAL');
      if (!(e instanceof AppError)) log.error('route_failed', { path: req.nextUrl.pathname, requestId, error: e as Error });
      if (err.code === 'FORBIDDEN') await securityEvent('access_denied', req.nextUrl.pathname, { requestId }).catch(() => {});
      const t = await sayer();
      return NextResponse.json({ error: { code: err.code, message: t(err.message), fields: sayFields(t, err.fields) }, requestId }, { status: err.status, headers: head });
    }
  };
}
export async function readJson(req: NextRequest, maxBytes = 200_000): Promise<unknown> {
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > maxBytes) throw new AppError('VALIDATION_ERROR', 'Dữ liệu gửi lên quá lớn.');
  const text = await req.text();
  if (Buffer.byteLength(text) > maxBytes) throw new AppError('VALIDATION_ERROR', 'Dữ liệu gửi lên quá lớn.');
  try { return JSON.parse(text || '{}'); } catch { throw new AppError('VALIDATION_ERROR', 'JSON không hợp lệ.'); }
}
