import type { Metadata } from 'next';
import { CHANGELOG } from '@/content/posts';
import { ViOnly, Wrap } from '@/components/marketing/parts';
import { fmtDate } from '@/lib/time';
export const metadata: Metadata = { title: 'Thay đổi', alternates: { canonical: '/changelog' } };
export default function Changelog() { return <Wrap className="relative pt-14"><ViOnly /><h1 className="relative text-5xl">Thay đổi</h1><ol className="mt-10 space-y-10">{CHANGELOG.map((c) => <li key={c.date} className="grid gap-3 border-t border-line pt-6 sm:grid-cols-[10rem_1fr]"><span className="text-base text-muted">{fmtDate(c.date + 'T12:00:00Z')}</span><div><h2 className="text-2xl">{c.title}</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-ink-2">{c.items.map((i) => <li key={i}>{i}</li>)}</ul></div></li>)}</ol></Wrap>; }
