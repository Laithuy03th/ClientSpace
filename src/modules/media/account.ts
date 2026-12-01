import 'server-only';
import { v2 as cloudinary } from 'cloudinary';
import { col } from '@/lib/db';
import { env } from '@/lib/env';
import { fail } from '@/lib/errors';
import { log } from '@/lib/log';

/**
 * The provider account may be shared with other products. Our own counters cannot see what those spend, so the account's
 * own usage figure is read once an hour and uploads stop before the account does. No figure means unknown, never "fine":
 * the internal budget still applies and the admin page says the figure is missing.
 */
export interface AccountUsage { provider: string; usedPercent: number | null; at: Date | null; error: string }
const ID = 'media_account', FRESH = 26 * 3_600_000;
export async function readAccountUsage(): Promise<AccountUsage> {
  const s = await (await col('systemState')).findOne({ _id: ID });
  return { provider: env().MEDIA_PROVIDER, usedPercent: s && s.provider === env().MEDIA_PROVIDER && typeof s.usedPercent === 'number' ? s.usedPercent : null, at: (s?.at as Date) ?? null, error: String(s?.error ?? '') };
}
export const percentOf = (u: any): number | null => { const own = [u?.credits?.used_percent, u?.storage?.used_percent, u?.bandwidth?.used_percent, u?.transformations?.used_percent].filter((x): x is number => typeof x === 'number' && Number.isFinite(x)); return own.length ? Math.max(...own) : typeof u?.credits?.usage === 'number' && u.credits.limit > 0 ? (u.credits.usage / u.credits.limit) * 100 : null; };
export async function saveAccountUsage(usedPercent: number | null, error = '', at = new Date()) { await (await col('systemState')).updateOne({ _id: ID }, { $set: { provider: env().MEDIA_PROVIDER, usedPercent, error, at, updatedAt: at } }, { upsert: true }); }
export async function pollAccountUsage() {
  const e = env(); if (e.MEDIA_PROVIDER !== 'cloudinary' || !e.CLOUDINARY_API_SECRET) return;
  try { cloudinary.config({ cloud_name: e.CLOUDINARY_CLOUD_NAME, api_key: e.CLOUDINARY_API_KEY, api_secret: e.CLOUDINARY_API_SECRET, secure: true }); const p = percentOf(await cloudinary.api.usage()); await saveAccountUsage(p, p == null ? 'no_figure' : ''); if (p != null && p >= e.MEDIA_ACCOUNT_STOP_PERCENT) log.error('media_account_nearly_full', { percent: Math.round(p) }); }
  catch (x: any) { await saveAccountUsage(null, String(x?.error?.http_code ?? x?.http_code ?? 'unreachable')); }
}
/** Called before any upload is authorised. A stale figure is treated as unknown. */
export async function accountGuard(now = new Date()) {
  const u = await readAccountUsage();
  if (u.usedPercent != null && u.at && +now - +u.at < FRESH && u.usedPercent >= env().MEDIA_ACCOUNT_STOP_PERCENT) fail('PROVIDER_UNAVAILABLE', 'Kho media chung đang gần đầy nên tạm dừng nhận tệp mới. Chúng tôi đã ghi nhận.');
}
