import 'server-only';
import { col, eq } from '@/lib/db';
import { sayEvent } from '@/lib/say';
import type { User } from '@/lib/schema';
import { buildClientCtx, buildMemberCtx, projectRight } from '@/lib/context';

/** Reads the inbox with today's rights: after access is lost the row stays but its content is withheld. */
export async function visibleNotifications(u: User, o: { slug?: string; limit?: number; type?: string; unread?: boolean } = {}) {
  const ws = o.slug ? await (await col('workspaces')).findOne({ slug: o.slug }) : null;
  const f: any = { userId: u._id, ...(ws ? { workspaceId: ws._id } : {}), ...(o.type ? { type: o.type } : {}), ...(o.unread ? { readAt: null } : {}) };
  const ns = await (await col('notifications')).find(f).sort({ createdAt: -1 }).limit(o.limit ?? 50).toArray();
  const spaces = await (await col('workspaces')).find({ _id: { $in: ns.map((n) => n.workspaceId) } }).toArray();
  const ctxs = new Map(await Promise.all(spaces.map(async (w) => [String(w._id), { w, m: await buildMemberCtx(u, w, null), c: await buildClientCtx(u, w, null) }] as const)));
  const pids = ns.filter((n) => n.projectId).map((n) => n.projectId!);
  const ps = await (await col('projects')).find({ _id: { $in: pids } }, { projection: { workspaceId: 1, visibility: 1, managerId: 1 } }).toArray();
  return ns.map((n) => {
    const x = ctxs.get(String(n.workspaceId)), ctx = n.audience === 'internal' ? x?.m : x?.c, p = n.projectId ? ps.find((y) => eq(y._id, n.projectId)) : null;
    const ok = !!ctx && x!.w.status !== 'suspended' && (!n.projectId || (!!p && !!projectRight(ctx, p)));
    return { id: String(n._id), type: n.type, title: sayEvent(u.locale, ok ? n.title : 'Thông báo không còn khả dụng'), body: ok ? n.body : sayEvent(u.locale, 'Bạn không còn quyền xem nội dung này.'), href: ok ? n.href : '', at: n.createdAt.toISOString(), read: !!n.readAt, workspace: ok ? x!.w.branding.portalName : '' };
  });
}
