import 'server-only';
import { col, type Tx } from './db';
import { hmac, sha256 } from './crypto';
import { fail, isDup } from './errors';
import { env } from './env';

/** Durable fixed-window limiter: survives restarts and is shared by every instance. */
export async function rateLimit(name: string, key: string, max: number, windowMs: number) {
  const slot = Math.floor(Date.now() / windowMs);
  const _id = name + ':' + hmac('rl', key).slice(0, 24) + ':' + slot;
  const c = await col('rateLimits');
  const run = () => c.findOneAndUpdate({ _id }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((slot + 1) * windowMs + 60_000) } }, { upsert: true, returnDocument: 'after' });
  let r;
  try { r = await run(); } catch (e) { if (!isDup(e)) throw e; r = await run(); }
  if ((r?.count ?? 1) > max) {
    await securityEvent('rate_limited', name + ':' + hmac('rl', key).slice(0, 12));
    fail('RATE_LIMITED');
  }
}
/** Hands one slot back, e.g. after a correct password, so only failures count towards the per-account limit. */
export async function refundRate(name: string, key: string, windowMs: number) {
  await (await col('rateLimits')).updateOne({ _id: name + ':' + hmac('rl', key).slice(0, 24) + ':' + Math.floor(Date.now() / windowMs), count: { $gt: 0 } }, { $inc: { count: -1 } });
}
export async function securityEvent(type: string, key: string, data: Record<string, unknown> = {}, ids: { userId?: any; workspaceId?: any } = {}) {
  const now = new Date();
  await (await col('securityEvents')).insertOne({ type, key, data, userId: ids.userId ?? null, workspaceId: ids.workspaceId ?? null, createdAt: now, updatedAt: now } as any);
}

/**
 * Runs `fn` at most once per (scope, key). Must be used inside the same transaction as the business write,
 * so a crash leaves either both the effect and the record, or neither.
 */
export async function once<T>(scope: string, key: string, body: unknown, session: Tx, fn: () => Promise<T>): Promise<T> {
  if (!key || key.length > 120) fail('VALIDATION_ERROR', 'Thiếu mã thao tác (operation id).');
  const c = await col('idempotencyRecords');
  const _id = sha256(scope + '|' + key), bodyHash = sha256(JSON.stringify(body ?? null));
  const prev = await c.findOne({ _id }, { session });
  if (prev) {
    if (prev.bodyHash !== bodyHash) fail('CONFLICT', 'Mã thao tác đã được dùng cho một nội dung khác.');
    return prev.result as T;
  }
  const result = await fn();
  await c.insertOne({ _id, bodyHash, result: (result ?? null) as unknown, createdAt: new Date(), expiresAt: new Date(Date.now() + 90 * 86_400_000) }, { session });
  return result;
}

/** CSRF defence for cookie-authenticated mutations, on top of SameSite=Lax and Next's own Server Action check. */
export function assertOrigin(h: Headers) {
  const origin = h.get('origin');
  if (!origin) { if (h.get('sec-fetch-site') === 'cross-site') fail('FORBIDDEN', 'Nguồn yêu cầu không hợp lệ.'); return; }
  let host: string;
  try { host = new URL(origin).host; } catch { return fail('FORBIDDEN', 'Nguồn yêu cầu không hợp lệ.'); }
  const allowed = [new URL(env().APP_URL).host];
  // Outside production the dev server may run on another port; same-host is enough there.
  if (env().APP_ENV !== 'production') allowed.push(h.get('host') ?? '');
  if (!allowed.includes(host)) fail('FORBIDDEN', 'Nguồn yêu cầu không hợp lệ.');
}
