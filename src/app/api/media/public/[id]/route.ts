import { route } from '@/lib/api';
import { fail } from '@/lib/errors';
import { loadAsset } from '@/modules/media/service';
import { providerOf } from '@/modules/media/provider';

/** Logos and avatars that were uploaded for that purpose. Everything else answers NOT_FOUND. */
export const GET = route<{ id: string }>(async (_req, { params }) => {
  const a = await loadAsset(params.id);
  if (!a.isPublic || !['logo', 'avatar'].includes(a.purpose) || a.status !== 'ready') fail('NOT_FOUND');
  const res = await providerOf(a.provider).stream(a, 'thumb');
  res.headers.set('Cache-Control', 'public, max-age=3600');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  return res;
});
