import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { POSTS } from '@/content/posts';
import { ViOnly, Wrap } from '@/components/marketing/parts';
import { fmtDate } from '@/lib/time';
export function generateStaticParams() { return POSTS.map((p) => ({ slug: p.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> { const { slug } = await params, p = POSTS.find((x) => x.slug === slug); return p ? { title: p.title, description: p.summary, alternates: { canonical: '/blog/' + slug }, openGraph: { type: 'article', publishedTime: p.date } } : {}; }
export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params, p = POSTS.find((x) => x.slug === slug); if (!p) notFound(); return <Wrap className="pt-14"><ViOnly /><article className="mx-auto max-w-[720px]"><p className="text-base text-muted">{fmtDate(p.date + 'T12:00:00Z')} · {p.author}</p><h1 className="mt-2 text-5xl">{p.title}</h1><p className="mt-4 text-xl text-ink-2">{p.summary}</p><div className="prose-cs mt-8">{p.body.map(([h, b]) => <section key={h}><h2>{h}</h2><p>{b}</p></section>)}</div></article></Wrap>; }
