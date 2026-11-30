import { route } from '@/lib/api';
import { col } from '@/lib/db';
import { authApiKey, corsHeaders } from '@/modules/ops/integrations';

export const GET = route(async (req) => {
  const { key, ws } = await authApiKey(req.headers, 'projects:read');
  const rows = await (await col('projects')).find({ workspaceId: ws._id, status: { $ne: 'archived' } }, { projection: { name: 1, number: 1, status: 1, dueAt: 1 } }).sort({ createdAt: -1 }).limit(100).toArray();
  return Response.json({ data: rows.map((p) => ({ id: String(p._id), number: p.number, name: p.name, status: p.status, dueAt: p.dueAt ?? null })) }, { headers: corsHeaders(key, req.headers.get('origin')) });
}, { csrf: false });
