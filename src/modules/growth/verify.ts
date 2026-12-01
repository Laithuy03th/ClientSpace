import 'server-only';
import { col, isOid, oid } from '@/lib/db';
import { env } from '@/lib/env';
import { hmac, safeEqual } from '@/lib/crypto';
import type { ReviewDecision } from '@/lib/schema';

/** Binds the code to the stored snapshot: if anyone edits the record later, the printed code stops matching. */
export const decisionCode = (d: Pick<ReviewDecision, '_id' | 'snapshot' | 'decision'>) => hmac('evidence', String(d._id) + '|' + d.decision + '|' + JSON.stringify(d.snapshot)).replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase();
export const verifyUrl = (d: Pick<ReviewDecision, '_id' | 'snapshot' | 'decision'>) => env().APP_URL.replace(/\/$/, '') + '/verify/' + String(d._id) + '-' + decisionCode(d);
const mask = (s: string) => s.split(/\s+/).filter(Boolean).map((w) => w[0] + '•••').join(' ');
/** Public on purpose, so it says as little as possible: no title, no project, no e-mail, no image. */
export async function verifyDecision(ref: string) {
  const [id, code] = ref.split('-');
  if (!isOid(id) || !/^[A-Z0-9]{16}$/.test(code ?? '')) return null;
  const d = await (await col('reviewDecisions')).findOne({ _id: oid(id) });
  if (!d || !safeEqual(decisionCode(d), code)) return null;
  const s = d.snapshot as any, ws = await (await col('workspaces')).findOne({ _id: d.workspaceId }, { projection: { status: 1 } });
  return ws ? { decision: d.decision, studio: String(s.workspace ?? ''), version: Number(s.versionNumber), by: mask(String(s.reviewerName ?? '')), at: new Date(s.at ?? d.createdAt), checksum: String(s.asset?.checksum ?? '').slice(0, 12), terms: String(s.terms?.version ?? '') } : null;
}
