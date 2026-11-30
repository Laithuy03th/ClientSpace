import { route } from '@/lib/api';
import { memberCtx } from '@/lib/context';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import { assertFresh } from '@/lib/session';
import { toCsv } from '@/lib/validate';
import { EXPORTS, exportRows, logExport, type ExportKind } from '@/modules/reporting/service';

export const GET = route<{ slug: string; kind: string }>(async (req, { params }) => {
  const ctx = await memberCtx(params.slug), kind = params.kind as ExportKind, json = req.nextUrl.searchParams.get('format') === 'json';
  if (!(kind in EXPORTS)) fail('NOT_FOUND');
  await rateLimit('export', String(ctx.user._id), 20, 3_600_000);
  const rows: unknown[][] = []; let head: string[] = [];
  for (let p = 0; p < 10; p++) {
    const r = await exportRows(ctx, kind, p);
    head = r.head; rows.push(...r.rows);
    // Anything beyond one page is a large export and needs a recent re-authentication.
    if (r.more && p === 0) assertFresh({ user: ctx.user, session: ctx.session! });
    if (!r.more) break;
  }
  await logExport(ctx, kind, rows.length);
  const name = kind + '-' + new Date().toISOString().slice(0, 10) + (json ? '.json' : '.csv');
  return new Response(json ? JSON.stringify({ schema: 1, kind, columns: head, rows }) : toCsv(head, rows), { headers: { 'Content-Type': json ? 'application/json' : 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + name + '"' } });
});
