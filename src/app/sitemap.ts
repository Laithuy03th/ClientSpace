import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';
import { POSTS } from '@/content/posts';
export const dynamic = 'force-dynamic';
/** Public pages only. Nothing tenant-owned can appear here because nothing is read from the database. */
export default function sitemap(): MetadataRoute.Sitemap { return ['', '/features', '/pricing', '/use-cases/design', '/use-cases/video', '/use-cases/web', '/demo', '/contact', '/help', '/blog', '/changelog', '/legal/terms', '/legal/privacy', ...POSTS.map((p) => '/blog/' + p.slug)].map((p) => ({ url: env().APP_URL + p })); }
