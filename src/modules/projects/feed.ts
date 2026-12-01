import 'server-only';
import { col, ObjectId } from '@/lib/db';
import { hmac, safeEqual } from '@/lib/crypto';
import type { User } from '@/lib/schema';

/** The stored nonce is not the link: without AUTH_SECRET a leaked database cannot read anyone's calendar. A new nonce retires the old link. */
const sign = (id: string, nonce: string) => hmac('ics', id + ':' + nonce);
export const feedToken = (u: Pick<User, '_id' | 'calToken'>) => (u.calToken ? String(u._id) + '.' + sign(String(u._id), u.calToken) : null);
export async function feedUser(token: string) {
  const m = /^([0-9a-f]{24})\.([\w-]{43})$/.exec(token);
  const u = m && (await (await col('users')).findOne({ _id: new ObjectId(m[1]), status: 'active' }));
  return u && u.calToken && safeEqual(sign(m[1], u.calToken), m[2]) ? u : null;
}
