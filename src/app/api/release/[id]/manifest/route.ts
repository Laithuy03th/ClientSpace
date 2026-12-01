import { route } from '@/lib/api';
import { anyCtx } from '@/lib/context';
import { col, isOid, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import { manifestExport } from '@/modules/decisions/release';

/** Rights are re-read here: a manifest someone could once open closes with their access. */
export const GET = route<{ id: string }>(async (req, { params }) => {
  const b = (isOid(params.id) ? await (await col('releaseBundles')).findOne({ _id: oid(params.id) }, { projection: { workspaceId: 1, number: 1 } }) : null) ?? fail('NOT_FOUND');
  const ctx = await anyCtx(b.workspaceId, req.nextUrl.searchParams.get('as') === 'client' ? 'client' : undefined);
  return new Response(JSON.stringify(await manifestExport(ctx, params.id), null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="manifest-BG-' + b.number + '.json"' } });
});
