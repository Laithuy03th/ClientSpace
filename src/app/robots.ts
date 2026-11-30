import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';
export const dynamic = 'force-dynamic';
export default function robots(): MetadataRoute.Robots { return { rules: { userAgent: '*', allow: '/', disallow: ['/w/', '/p/', '/g/', '/guest', '/admin', '/account', '/app', '/api/', '/invite/', '/onboarding', '/support', '/login', '/reset-password', '/magic', '/verify-email'] }, sitemap: env().APP_URL + '/sitemap.xml' }; }
