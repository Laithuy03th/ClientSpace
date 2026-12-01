import type { Metadata } from 'next';
import Link from 'next/link';
import { POSTS } from '@/content/posts';
import { ViOnly, Wrap } from '@/components/marketing/parts';
import { fmtDate } from '@/lib/time';
export const metadata: Metadata = { title: 'Nhật ký', alternates: { canonical: '/blog', types: { 'application/rss+xml': '/rss.xml' } } };
export default function Blog() { return <Wrap className="relative pt-14"><ViOnly /><h1 className="relative text-5xl">Nhật ký</h1><p className="mt-3 text-ink-2">Ghi chép về quy trình duyệt, và <Link className="underline underline-offset-4" href="/changelog">những thay đổi của sản phẩm</Link>.</p><ul className="mt-10 divide-y divide-line border-y border-line">{POSTS.map((p) => <li key={p.slug}><Link href={'/blog/' + p.slug} className="group grid gap-2 py-8 sm:grid-cols-[10rem_1fr]"><span className="text-base text-muted">{fmtDate(p.date + 'T12:00:00Z')}</span><span><span className="block font-display text-3xl font-semibold group-hover:underline">{p.title}</span><span className="mt-2 block text-ink-2">{p.summary}</span></span></Link></li>)}</ul></Wrap>; }
