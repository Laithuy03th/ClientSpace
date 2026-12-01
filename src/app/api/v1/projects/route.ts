import { route } from '@/lib/api';
import { col, ObjectId } from '@/lib/db';
import { fail } from '@/lib/errors';
import { authApiKey, corsHeaders } from '@/modules/ops/integrations';

export const GET = route(async (req) => {
  const { key, ws } = await authApiKey(req.headers, 'projects:read'), q = req.nextUrl.searchParams, cursor = q.get('cursor');
  if (cursor && !/^[0-9a-f]{24}$/.test(cursor)) fail('VALIDATION_ERROR', undefined, { cursor: 'Cursor không hợp lệ.' });
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(q.get('limit') ?? 100)) || 100));
  const rows = await (await col('projects')).find({ workspaceId: ws._id, status: { $ne: 'archived' }, ...(cursor ? { _id: { $lt: new ObjectId(cursor) } } : {}) }, { projection: { name: 1, number: 1, status: 1, dueAt: 1 } }).sort({ _id: -1 }).limit(limit + 1).toArray();
  const page = rows.slice(0, limit);
  return Response.json({ data: page.map((p) => ({ id: String(p._id), number: p.number, name: p.name, status: p.status, dueAt: p.dueAt ?? null })), nextCursor: rows.length > limit ? String(page[page.length - 1]._id) : null }, { headers: corsHeaders(key, req.headers.get('origin')) });
}, { csrf: false });
