import { route } from '@/lib/api';
import { requireAuth } from '@/lib/session';
import { rateLimit } from '@/lib/guard';
import { visibleNotifications } from '@/modules/notifications/inbox';

export const GET = route(async (req) => {
  const a = await requireAuth();
  await rateLimit('notif', String(a.user._id), 150, 60_000);
  const rows = await visibleNotifications(a.user, { slug: req.nextUrl.searchParams.get('ws') ?? undefined, limit: 12 });
  return { rows, unread: rows.filter((r) => !r.read).length };
});
