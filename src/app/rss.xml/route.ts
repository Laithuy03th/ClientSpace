import { env } from '@/lib/env';
import { POSTS } from '@/content/posts';
const x = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
export const dynamic = 'force-dynamic';
export function GET() {
  const u = env().APP_URL;
  return new Response('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>ClientSpace</title><link>' + u + '/blog</link><description>Nhật ký ClientSpace</description>' + POSTS.map((p) => '<item><title>' + x(p.title) + '</title><link>' + u + '/blog/' + p.slug + '</link><guid>' + u + '/blog/' + p.slug + '</guid><pubDate>' + new Date(p.date).toUTCString() + '</pubDate><description>' + x(p.summary) + '</description></item>').join('') + '</channel></rss>', { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
