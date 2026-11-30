import { z } from 'zod';
import { readJson, route } from '@/lib/api';
import { col, ObjectId, oid, tx } from '@/lib/db';
import { fail, isDup } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import * as V from '@/lib/validate';
import { consume } from '@/modules/billing/entitlements';
import { authApiKey, corsHeaders } from '@/modules/ops/integrations';
import { membersWith, notify, stamp } from '@/modules/ops/events';
import { nextNumber } from '@/modules/workspaces/service';
import { DEFAULT_FIELDS } from '@/modules/requests/service';

const body = z.object({ clientId: V.id, title: V.str(160, 3), description: V.str(4000, 5), idempotencyKey: V.opKey });
export const OPTIONS = async (req: Request) => {
  // Preflight carries no key, so only origins that some live key explicitly listed are echoed back.
  const origin = req.headers.get('origin') ?? '';
  const known = origin && (await (await col('apiKeys')).countDocuments({ origins: origin, revokedAt: null }, { limit: 1 }));
  return new Response(null, { status: 204, headers: known ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'authorization, content-type', Vary: 'Origin' } : {} });
};
export const POST = route(async (req) => {
  const { key, ws } = await authApiKey(req.headers, 'requests:write');
  await rateLimit('api_req', String(key._id), 20, 3_600_000);
  const i = V.parse(body, await readJson(req, 20_000));
  const org = (await (await col('clientOrgs')).findOne({ _id: oid(i.clientId), workspaceId: ws._id, status: 'active' })) ?? fail('VALIDATION_ERROR', undefined, { clientId: 'Không hợp lệ.' });
  const R = await col('requests'), opKey = 'api:' + key._id + ':' + i.idempotencyKey, head = corsHeaders(key, req.headers.get('origin'));
  const prev = await R.findOne({ workspaceId: ws._id, opKey });
  if (prev) return Response.json({ data: { id: String(prev._id), number: prev.number, duplicate: true } }, { headers: head });
  const answers = { goal: i.description }, _id = new ObjectId();
  try {
    const number = await tx(async (s) => {
      await consume(ws._id, 'activeRequests', 1, s);
      const n = await nextNumber(ws._id, 'request', s);
      await R.insertOne({ _id, workspaceId: ws._id, number: n, orgId: org._id, contactId: null, createdBy: key.createdBy, status: 'submitted', title: i.title, answers, snapshot: { title: i.title, answers, fields: DEFAULT_FIELDS, attachments: [], at: new Date() }, attachments: [], priority: 'normal', order: Date.now(), revision: 0, opKey, checklist: [], source: 'api', submittedAt: new Date(), ...stamp() }, { session: s });
      await notify(ws, await membersWith(ws._id, 'request.manage', s), { type: 'request', title: 'Yêu cầu mới qua API: ' + i.title, href: '/w/' + ws.slug + '/requests/' + _id, audience: 'internal', key: 'req:' + _id + ':api' }, { session: s });
      return n;
    });
    return Response.json({ data: { id: String(_id), number } }, { status: 201, headers: head });
  } catch (e) {
    if (isDup(e)) { const p = await R.findOne({ workspaceId: ws._id, opKey }); if (p) return Response.json({ data: { id: String(p._id), number: p.number, duplicate: true } }, { headers: head }); }
    throw e;
  }
}, { csrf: false });
