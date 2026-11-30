import 'server-only';
import { lookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import ipaddr from 'ipaddr.js';
import { z } from 'zod';
import { col, ObjectId, oid, isOid } from '@/lib/db';
import { AppError, fail, isDup } from '@/lib/errors';
import { decrypt, encrypt, hmacWith, randomToken, safeEqual, sha256 } from '@/lib/crypto';
import { rateLimit } from '@/lib/guard';
import * as V from '@/lib/validate';
import { need, type MemberCtx } from '@/lib/context';
import type { ApiKey, AutomationRule, Workspace } from '@/lib/schema';
import { requireFeature, computeEntitlements } from '@/modules/billing/entitlements';
import { auditCtx, notify, projectStaff, projectClients, stamp } from './events';
import { enqueue, PermanentJobError } from './jobs';

// ── SSRF guard ──────────────────────────────────────────────────────────────
/** Anything that is not plain public unicast is refused: loopback, RFC1918, link-local, CGNAT, metadata, v4-mapped, NAT64… */
export function isPublicIp(ip: string): boolean {
  let a: ipaddr.IPv4 | ipaddr.IPv6;
  try { a = ipaddr.process(ip); } catch { return false; }
  return a.range() === 'unicast';
}
export function checkUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { return fail('VALIDATION_ERROR', undefined, { url: 'Địa chỉ chưa đúng.' }); }
  if (u.protocol !== 'https:') fail('VALIDATION_ERROR', undefined, { url: 'Chỉ nhận địa chỉ https://' });
  if (u.username || u.password) fail('VALIDATION_ERROR', undefined, { url: 'Không nhúng tài khoản trong địa chỉ.' });
  if (u.port && u.port !== '443') fail('VALIDATION_ERROR', undefined, { url: 'Chỉ cổng 443.' });
  const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.') && !h.includes(':')) fail('VALIDATION_ERROR', undefined, { url: 'Không gọi được địa chỉ nội bộ.' });
  if (ipaddr.isValid(h) && !isPublicIp(h)) fail('VALIDATION_ERROR', undefined, { url: 'Không gọi được địa chỉ nội bộ.' });
  return u;
}
export async function resolvePublic(u: URL): Promise<string> {
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = ipaddr.isValid(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length || addrs.some((a) => !isPublicIp(a.address))) fail('VALIDATION_ERROR', undefined, { url: 'Địa chỉ trỏ về mạng nội bộ hoặc không tồn tại.' });
  return addrs[0].address;
}
/** Connects to the address that was checked (no DNS rebinding) and never follows redirects. */
export async function safePost(raw: string, body: string, headers: Record<string, string>): Promise<number> {
  const u = checkUrl(raw), ip = await resolvePublic(u);
  return new Promise((ok, no) => {
    const r = httpsRequest({ host: ip, servername: ipaddr.isValid(u.hostname) ? undefined : u.hostname, path: u.pathname + u.search, method: 'POST', timeout: 8000, headers: { ...headers, Host: u.host, 'Content-Length': Buffer.byteLength(body) } }, (res) => { let n = 0; res.on('data', (c) => { n += c.length; if (n > 65536) res.destroy(); }); res.on('close', () => ok(res.statusCode ?? 0)); });
    r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', no); r.end(body);
  });
}
// ── Outbound webhooks ──────────────────────────────────────────────────────
export const WEBHOOK_EVENTS = ['project.created', 'project.status', 'version.published', 'feedback.created', 'review.requested', 'review.approved', 'review.changes_requested', 'request.submitted', 'invoice.issued', 'payment.confirmed'] as const;
export const webhookInput = z.object({ url: z.string().trim().max(500), events: V.list(20) });
export async function createWebhook(ctx: MemberCtx, i: z.output<typeof webhookInput>) {
  need(ctx, 'api.manage'); requireFeature(ctx, 'webhooks');
  const u = checkUrl(i.url); await resolvePublic(u);
  const events = i.events.filter((e) => (WEBHOOK_EVENTS as readonly string[]).includes(e));
  if (!events.length) fail('VALIDATION_ERROR', undefined, { events: 'Chọn ít nhất một sự kiện.' });
  if ((await (await col('webhookEndpoints')).countDocuments({ workspaceId: ctx.ws._id })) >= 10) fail('QUOTA_EXCEEDED');
  const secret = 'whsec_' + randomToken(24);
  await (await col('webhookEndpoints')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, url: u.toString(), events, secretEnc: encrypt(secret), active: true, failures: 0, createdBy: ctx.user._id, ...stamp() });
  await auditCtx(ctx, 'webhook.created', u.host);
  return secret;
}
export async function setWebhook(ctx: MemberCtx, i: { id: string; op: 'pause' | 'resume' | 'delete' }) {
  need(ctx, 'api.manage');
  const c = await col('webhookEndpoints'), f = { _id: oid(i.id), workspaceId: ctx.ws._id };
  if (i.op === 'delete') await c.deleteOne(f); else await c.updateOne(f, { $set: { active: i.op === 'resume', failures: 0 } });
  await auditCtx(ctx, 'webhook.' + i.op, i.id);
}
export async function fanOut(ws: ObjectId, eventId: string, event: string, data: Record<string, unknown>) {
  if (!(WEBHOOK_EVENTS as readonly string[]).includes(event)) return;
  for (const e of await (await col('webhookEndpoints')).find({ workspaceId: ws, active: true, events: event }).toArray()) {
    const id = new ObjectId();
    try { await (await col('webhookDeliveries')).insertOne({ _id: id, workspaceId: ws, endpointId: e._id, event, eventId, payload: { version: 1, id: eventId, event, workspaceId: String(ws), createdAt: new Date().toISOString(), data }, status: 'pending', attempts: 0, ...stamp() }); } catch (x) { if (isDup(x)) continue; throw x; }
    await enqueue('webhook.deliver', { id: String(id) }, { workspaceId: ws, dedupeKey: 'wh:' + id, maxAttempts: 5 });
  }
}
export async function deliverWebhook(id: string, post: typeof safePost = safePost) {
  const D = await col('webhookDeliveries');
  const d = await D.findOne({ _id: oid(id), status: 'pending' });
  const e = d && (await (await col('webhookEndpoints')).findOne({ _id: d.endpointId, workspaceId: d.workspaceId, active: true }));
  if (!d || !e) return;
  // Entitlement is re-checked when the job runs, not only when it was queued.
  if (!(await computeEntitlements(d.workspaceId)).features.has('webhooks')) { await D.updateOne({ _id: d._id }, { $set: { status: 'failed', error: 'FEATURE_UNAVAILABLE' } }); return; }
  const body = JSON.stringify(d.payload), t = String(Math.floor(Date.now() / 1000));
  try {
    const status = await post(e.url, body, { 'Content-Type': 'application/json', 'User-Agent': 'ClientSpace-Webhook/1', 'X-ClientSpace-Event': d.event, 'X-ClientSpace-Delivery': d.eventId, 'X-ClientSpace-Signature': 't=' + t + ',v1=' + hmacWith(decrypt(e.secretEnc), t + '.' + body) });
    await D.updateOne({ _id: d._id }, { $set: { responseStatus: status, status: status >= 200 && status < 300 ? 'delivered' : 'pending', deliveredAt: new Date(), updatedAt: new Date() }, $inc: { attempts: 1 } });
    if (status < 200 || status >= 300) throw new Error('HTTP ' + status);
    await (await col('webhookEndpoints')).updateOne({ _id: e._id }, { $set: { failures: 0 } });
  } catch (x) {
    await D.updateOne({ _id: d._id }, { $set: { error: (x as Error).message.slice(0, 120), updatedAt: new Date() }, ...(x instanceof AppError ? { $inc: { attempts: 1 } } : {}) });
    const u = await (await col('webhookEndpoints')).findOneAndUpdate({ _id: e._id }, { $inc: { failures: 1 } }, { returnDocument: 'after' });
    if ((u?.failures ?? 0) >= 20) await (await col('webhookEndpoints')).updateOne({ _id: e._id }, { $set: { active: false } });
    if (x instanceof AppError) { await D.updateOne({ _id: d._id }, { $set: { status: 'failed' } }); throw new PermanentJobError('SSRF_BLOCKED'); }
    throw x;
  }
}
// ── Inbound webhooks ───────────────────────────────────────────────────────
export interface InboundConfig { provider: string; secret: string; toleranceSec?: number }
/** Verify (raw body, timestamp, HMAC) → dedupe by event id → only then hand over for processing. */
export async function receiveWebhook(cfg: InboundConfig, raw: string, header: string | null, handle: (e: { id: string; type: string; data: any }) => Promise<'processed' | 'ignored'>) {
  const m = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(header ?? '');
  if (!m || Math.abs(Date.now() / 1000 - Number(m[1])) > (cfg.toleranceSec ?? 300) || !safeEqual(m[2], hmacWith(cfg.secret, m[1] + '.' + raw))) fail('FORBIDDEN', 'Chữ ký không hợp lệ.');
  const e = z.object({ id: z.string().min(3).max(120), type: z.string().max(80), data: z.record(z.string(), z.unknown()).default({}) }).parse(JSON.parse(raw));
  const W = await col('webhookEvents');
  try { await W.insertOne({ _id: new ObjectId(), provider: cfg.provider, eventId: e.id, type: e.type, status: 'received', payload: {}, ...stamp() }); }
  catch (x) { if (!isDup(x)) throw x; const prev = await W.findOne({ provider: cfg.provider, eventId: e.id }); if (prev && prev.status !== 'failed') return 'duplicate' as const; }
  try { const r = await handle(e); await W.updateOne({ provider: cfg.provider, eventId: e.id }, { $set: { status: r, updatedAt: new Date() } }); return r; }
  catch (x) { await W.updateOne({ provider: cfg.provider, eventId: e.id }, { $set: { status: 'failed', error: (x as Error).message.slice(0, 120) } }); throw x; }
}
// ── API keys ────────────────────────────────────────────────────────────────
export const SCOPES = { 'projects:read': 'Đọc dự án', 'requests:write': 'Gửi yêu cầu', 'requests:read': 'Đọc yêu cầu' } as const;
export const apiKeyInput = z.object({ name: V.str(60), scopes: V.list(10), days: V.optInt(1, 365), origins: V.lines(5, 200) });
export async function createApiKey(ctx: MemberCtx, i: z.output<typeof apiKeyInput>) {
  need(ctx, 'api.manage'); requireFeature(ctx, 'api');
  const scopes = i.scopes.filter((s) => s in SCOPES);
  if (!scopes.length) fail('VALIDATION_ERROR', undefined, { scopes: 'Chọn ít nhất một quyền.' });
  const origins = i.origins.map((o) => { try { return new URL(o).origin; } catch { return fail('VALIDATION_ERROR', undefined, { origins: 'Origin chưa đúng: ' + o }); } });
  if ((await (await col('apiKeys')).countDocuments({ workspaceId: ctx.ws._id, revokedAt: null })) >= 10) fail('QUOTA_EXCEEDED', 'Tối đa 10 khoá.');
  const secret = 'cs_key_' + randomToken(30);
  await (await col('apiKeys')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, name: i.name, prefix: secret.slice(0, 13), hash: sha256(secret), scopes, expiresAt: i.days ? new Date(Date.now() + i.days * 86_400_000) : null, revokedAt: null, createdBy: ctx.user._id, origins, ...stamp() });
  await auditCtx(ctx, 'api_key.created', i.name, { scopes });
  return secret;
}
export async function revokeApiKey(ctx: MemberCtx, i: { id: string }) { need(ctx, 'api.manage'); await (await col('apiKeys')).updateOne({ _id: oid(i.id), workspaceId: ctx.ws._id }, { $set: { revokedAt: new Date() } }); await auditCtx(ctx, 'api_key.revoked', i.id); }
export async function authApiKey(h: Headers, scope: keyof typeof SCOPES): Promise<{ key: ApiKey; ws: Workspace }> {
  const t = /^Bearer (cs_key_[\w-]{20,80})$/.exec(h.get('authorization') ?? '')?.[1];
  if (!t) return fail('UNAUTHENTICATED', 'Thiếu API key.');
  const key = await (await col('apiKeys')).findOne({ hash: sha256(t), revokedAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] });
  if (!key) return fail('UNAUTHENTICATED', 'API key không hợp lệ.');
  await rateLimit('api', String(key._id), 60, 60_000);
  if (!key.scopes.includes(scope)) fail('FORBIDDEN', 'API key thiếu quyền ' + scope + '.');
  const ws = await (await col('workspaces')).findOne({ _id: key.workspaceId, status: 'active' });
  if (!ws) return fail('NOT_FOUND');
  requireFeature({ ent: await computeEntitlements(ws._id) }, 'api');
  await (await col('apiKeys')).updateOne({ _id: key._id }, { $set: { lastUsedAt: new Date() } });
  return { key, ws };
}
export function corsHeaders(key: ApiKey | null, origin: string | null): Record<string, string> {
  return origin && key?.origins.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
}
// ── Automation: allow-listed event / condition / action, nothing executable ─
export const AUTO_EVENTS = { 'review.changes_requested': 'Khách yêu cầu sửa', 'review.approved': 'Khách duyệt', 'request.submitted': 'Có yêu cầu mới', 'feedback.created': 'Có góp ý mới', 'task.moved': 'Việc đổi trạng thái', 'project.status': 'Dự án đổi trạng thái' } as const;
export const AUTO_ACTIONS = { notify_team: 'Nhắc nhóm dự án', notify_owner: 'Nhắc chủ workspace', create_task: 'Tạo việc trong dự án', notify_clients: 'Nhắc khách của dự án' } as const;
export const ruleInput = z.object({ name: V.str(60), event: z.enum(Object.keys(AUTO_EVENTS) as [keyof typeof AUTO_EVENTS]), contains: V.optStr(60), actorKind: z.enum(['', 'client', 'member', 'guest']).default(''), action: z.enum(Object.keys(AUTO_ACTIONS) as [keyof typeof AUTO_ACTIONS]), text: V.str(160, 3) });
export async function saveRule(ctx: MemberCtx, i: z.output<typeof ruleInput>) {
  need(ctx, 'automation.manage'); requireFeature(ctx, 'automation');
  if ((await (await col('automationRules')).countDocuments({ workspaceId: ctx.ws._id })) >= 20) fail('QUOTA_EXCEEDED', 'Tối đa 20 quy tắc.');
  const conditions = [...(i.contains ? [{ field: 'text', op: 'contains', value: i.contains }] : []), ...(i.actorKind ? [{ field: 'actor', op: 'equals', value: i.actorKind }] : [])];
  await (await col('automationRules')).insertOne({ _id: new ObjectId(), workspaceId: ctx.ws._id, name: i.name, event: i.event, conditions, action: { type: i.action, params: { text: i.text } }, active: true, runs: 0, createdBy: ctx.user._id, ...stamp() });
  await auditCtx(ctx, 'automation.created', i.name);
}
export async function setRule(ctx: MemberCtx, i: { id: string; op: 'pause' | 'resume' | 'delete' }) {
  need(ctx, 'automation.manage');
  const c = await col('automationRules'), f = { _id: oid(i.id), workspaceId: ctx.ws._id };
  if (i.op === 'delete') await c.deleteOne(f); else await c.updateOne(f, { $set: { active: i.op === 'resume' } });
}
export const matches = (r: Pick<AutomationRule, 'conditions'>, e: { text: string; actor: string }) => r.conditions.every((c) => (c.field === 'text' && c.op === 'contains' ? e.text.toLowerCase().includes(c.value.toLowerCase()) : c.field === 'actor' && c.op === 'equals' ? e.actor === c.value : false));
export async function runAutomation(jobId: string, workspaceId: ObjectId, e: { type: string; text: string; actor: string; projectId: string | null; audience: string }) {
  const ws = await (await col('workspaces')).findOne({ _id: workspaceId, status: 'active' });
  if (!ws) return;
  await fanOut(workspaceId, jobId, e.type, { projectId: e.projectId, summary: e.audience === 'client' ? e.text : e.type });
  const ent = await computeEntitlements(workspaceId);
  if (!ent.features.has('automation')) return;
  // Events produced by automation come from "system" and never re-trigger rules.
  if (e.actor === 'system') return;
  for (const r of await (await col('automationRules')).find({ workspaceId, event: e.type, active: true }).limit(20).toArray()) {
    if (!matches(r, e)) continue;
    const key = 'auto:' + r._id + ':' + jobId, pid = isOid(e.projectId) ? oid(e.projectId!) : null, text = r.action.params.text;
    if (r.action.type === 'create_task') {
      if (!pid) continue;
      const p = await (await col('projects')).findOne({ _id: pid, workspaceId });
      if (p && !(await (await col('tasks')).findOne({ workspaceId, 'custom._auto': key }))) await (await col('tasks')).insertOne({ _id: new ObjectId(), workspaceId, projectId: pid, title: text, description: 'Tạo bởi quy tắc “' + r.name + '”', status: 'todo', assigneeId: p.managerId ?? null, priority: 'normal', labels: ['tự động'], checklist: [], attachments: [], order: Date.now(), blockedBy: [], custom: { _auto: key }, source: null, createdBy: r.createdBy, revision: 0, ...stamp() });
    } else {
      const to = r.action.type === 'notify_owner' ? [ws.ownerId] : r.action.type === 'notify_clients' ? (pid && e.audience === 'client' ? await projectClients(workspaceId, pid) : []) : pid ? await projectStaff(workspaceId, pid) : [ws.ownerId];
      const client = r.action.type === 'notify_clients';
      await notify(ws, to, { type: 'system', title: text, href: (client ? '/p/' : '/w/') + ws.slug + (pid ? '/projects/' + pid : ''), audience: client ? 'client' : 'internal', projectId: pid, key, email: false });
    }
    await (await col('automationRules')).updateOne({ _id: r._id }, { $inc: { runs: 1 }, $set: { lastRunAt: new Date() } });
  }
}
