import 'server-only';
import { z } from 'zod';
import { col, ObjectId, oid } from '@/lib/db';
import { capabilities, env } from '@/lib/env';
import { fail } from '@/lib/errors';
import { randomToken, sha256 } from '@/lib/crypto';
import { rateLimit } from '@/lib/guard';
import * as V from '@/lib/validate';
import { randomInt } from 'node:crypto';
import type { MemberCtx } from '@/lib/context';
import { auditCtx, stamp } from '@/modules/ops/events';
import { requireFeature } from '@/modules/billing/entitlements';
import { deliver } from '@/modules/notifications/email';
import { loadDeliverable } from './versions';

export const guestLinkInput = z.object({ deliverableId: V.id, label: V.str(60), email: z.union([V.email, z.literal('')]).default(''), comment: V.bool, days: V.int(1, 60) });
export async function createGuestLink(ctx: MemberCtx, i: z.output<typeof guestLinkInput>) {
  requireFeature(ctx, 'guest_links');
  const { d } = await loadDeliverable(ctx, i.deliverableId, 'manage');
  if (!d.publishedVersionNumber) fail('CONFLICT', 'Hãy gửi một phiên bản cho khách trước.');
  const requireEmail = !!i.email;
  if (requireEmail && !capabilities().email) fail('PROVIDER_UNAVAILABLE', 'Cần cấu hình gửi email để dùng link xác minh email.');
  const token = randomToken(24);
  await (await col('guestLinks')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, tokenHash: sha256(token), projectId: d.projectId, deliverableId: d._id, label: i.label, email: i.email || null, requireEmail, roles: i.comment ? ['view', 'comment'] : ['view'], expiresAt: new Date(Date.now() + Math.min(i.days, ctx.ws.policies.linkTtlDays) * 86_400_000), revokedAt: null, createdBy: ctx.user._id, uses: 0, ...stamp() });
  await auditCtx(ctx, 'guest_link.created', String(d._id), { label: i.label, requireEmail });
  return env().APP_URL.replace(/\/$/, '') + '/g/' + token;
}
export async function revokeGuestLink(ctx: MemberCtx, i: { id: string }) {
  const l = (await (await col('guestLinks')).findOne({ _id: oid(i.id), workspaceId: ctx.ws._id })) ?? fail('NOT_FOUND');
  await loadDeliverable(ctx, l.deliverableId, 'manage');
  await (await col('guestLinks')).updateOne({ _id: l._id }, { $set: { revokedAt: new Date() } });
  await (await col('guestSessions')).deleteMany({ linkId: l._id });
  await auditCtx(ctx, 'guest_link.revoked', i.id);
}
export async function peekGuestLink(token: string) {
  const l = await (await col('guestLinks')).findOne({ tokenHash: sha256(token) });
  if (!l) return null;
  const [ws, d] = await Promise.all([(await col('workspaces')).findOne({ _id: l.workspaceId }), (await col('deliverables')).findOne({ _id: l.deliverableId, deletedAt: null })]);
  if (!ws || !d || ws.status === 'suspended' || ws.status === 'closed') return null;
  return { l, ws, d, dead: !!l.revokedAt || l.expiresAt <= new Date() };
}
export async function sendGuestOtp(token: string, ip: string) {
  await rateLimit('guest_otp', ip, 6, 900_000);
  const g = await peekGuestLink(token);
  if (!g || g.dead || !g.l.requireEmail) fail('NOT_FOUND', 'Link đã hết hạn hoặc bị thu hồi.');
  await rateLimit('guest_otp_link', String(g!.l._id), 5, 900_000);
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await (await col('authTokens')).insertOne({ _id: sha256('otp:' + String(g!.l._id) + ':' + code + ':' + randomToken(4)), type: 'guest_otp', email: g!.l.email!, createdAt: new Date(), usedAt: null, expiresAt: new Date(Date.now() + 600_000), attempts: 0, data: { linkId: String(g!.l._id), codeHash: sha256(String(g!.l._id) + ':' + code) } });
  await deliver({ to: g!.l.email!, template: 'guest_otp', data: { code }, workspaceId: g!.ws._id });
}
export const enterInput = z.object({ token: V.str(80), name: V.str(60, 2), code: V.optStr(6) });
export async function enterGuest(i: z.output<typeof enterInput>, ip: string) {
  await rateLimit('guest_enter', ip, 20, 900_000);
  const g = await peekGuestLink(i.token);
  if (!g || g.dead) fail('NOT_FOUND', 'Link đã hết hạn hoặc bị thu hồi.');
  const { l } = g!;
  if (l.requireEmail) {
    const T = await col('authTokens');
    const t = await T.findOneAndUpdate({ type: 'guest_otp', 'data.linkId': String(l._id), usedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } }, { $inc: { attempts: 1 } }, { sort: { createdAt: -1 }, returnDocument: 'after' });
    if (!t || t.data?.codeHash !== sha256(String(l._id) + ':' + i.code)) fail('VALIDATION_ERROR', undefined, { code: 'Mã chưa đúng hoặc đã hết hạn.' });
    await T.updateOne({ _id: t!._id }, { $set: { usedAt: new Date() } });
  }
  const token = randomToken(32), expiresAt = new Date(Math.min(+l.expiresAt, Date.now() + 7 * 86_400_000));
  await (await col('guestSessions')).insertOne({ _id: sha256(token), linkId: l._id, workspaceId: l.workspaceId, name: i.name, email: l.email ?? undefined, expiresAt, createdAt: new Date() });
  await (await col('guestLinks')).updateOne({ _id: l._id }, { $inc: { uses: 1 } });
  return { token, expiresAt, deliverableId: String(l.deliverableId) };
}
