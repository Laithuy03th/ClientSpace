import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Play, Star } from 'lucide-react';
import { env } from '@/lib/env';
import { Logo } from '@/components/ui/display';
import { EnquiryForm } from '@/components/enquiry-form';
import { publicShowcase } from '@/modules/growth/showcase';

export const dynamic = 'force-dynamic';
type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const s = await publicShowcase((await params).slug); if (!s) return { title: 'Không tìm thấy', robots: { index: false } };
  const img = s.pieces[0] ? [env().APP_URL + '/api/showcase/' + s.slug + '/' + s.pieces[0].id] : undefined;
  return { title: { absolute: s.name }, description: s.headline, alternates: { canonical: '/s/' + s.slug }, openGraph: { title: s.name, description: s.headline, images: img } };
}
export default async function Showcase({ params }: P) {
  const s = await publicShowcase((await params).slug); if (!s) notFound();
  return (
    <div style={{ '--brand': s.accent, '--on-brand': '#fff' } as React.CSSProperties} data-portal className="min-h-dvh bg-surface text-lg">
      <header className="mx-auto flex max-w-[1240px] items-center gap-3 px-5 py-6">{s.logoId ? <img src={'/api/media/public/' + s.logoId} alt="" className="size-11 rounded-md object-contain" /> : <span aria-hidden className="pin grid size-11 place-items-center bg-brand font-display text-2xl font-bold text-on-brand">{s.name[0]}</span>}<span className="font-display text-2xl font-semibold">{s.name}</span><span className="flex-1" /><a href="#lien-he" className="press inline-flex min-h-11 items-center rounded-md bg-brand px-5 font-semibold text-on-brand">Liên hệ</a></header>
      <main id="main">
        <section className="mx-auto max-w-[1240px] px-5 pt-10 pb-14 sm:pt-20"><h1 className="max-w-[18ch] text-[2.7rem] leading-[1.05] sm:text-7xl">{s.headline}</h1>{s.about && <p className="mt-6 max-w-[58ch] text-xl whitespace-pre-line text-ink-2">{s.about}</p>}{s.services.length > 0 && <ul className="mt-7 flex flex-wrap gap-2">{s.services.map((x) => <li key={x} className="rounded-full border border-line-strong px-4 py-1.5 text-base">{x}</li>)}</ul>}</section>
        {s.pieces.length > 0 && <section aria-label="Sản phẩm" className="mx-auto max-w-[1240px] columns-1 gap-5 px-5 sm:columns-2 lg:columns-3">{s.pieces.map((p, i) => <figure key={p.id} className="reveal mb-5 break-inside-avoid overflow-hidden rounded-xl bg-[#2b2d2f]"><div className="relative"><img src={'/api/showcase/' + s.slug + '/' + p.id} alt={p.title} width={p.w} height={p.h} loading={i > 2 ? 'lazy' : 'eager'} className="block h-auto w-full" />{p.video && <span className="absolute right-3 bottom-3 grid size-10 place-items-center rounded-full bg-black/70 text-white" title="Video"><Play size={16} fill="currentColor" /></span>}</div><figcaption className="flex items-baseline justify-between gap-3 bg-canvas px-4 py-3 text-base"><b>{p.title}</b>{p.client && <span className="text-sm text-muted">{p.client}</span>}</figcaption></figure>)}</section>}
        {s.quotes.length > 0 && <section className="mx-auto mt-16 max-w-[1240px] px-5"><h2 className="mb-6 text-4xl">Khách nói gì</h2><ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{s.quotes.map((q, i) => <li key={i} className="rounded-xl border border-line p-6"><p className="flex gap-0.5 text-mark" aria-label={q.score + '/5'}>{Array.from({ length: q.score }, (_, k) => <Star key={k} size={16} fill="currentColor" aria-hidden />)}</p><blockquote className="mt-3">“{q.text}”</blockquote><p className="mt-3 text-base text-muted">{q.name}</p></li>)}</ul></section>}
        <section id="lien-he" className="mx-auto mt-20 grid max-w-[1240px] gap-10 px-5 pb-20 lg:grid-cols-[1fr_1.1fr]"><div><h2 className="text-4xl sm:text-5xl">Kể về dự án của bạn</h2><p className="mt-4 max-w-[44ch] text-ink-2">{s.name} trả lời qua email. Thông tin chỉ gửi tới studio này.</p></div><EnquiryForm slug={s.slug} studio={s.name} /></section>
      </main>
      {!s.hideBranding && <footer className="border-t border-line"><div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-base text-muted"><span>Sản phẩm trưng bày khi khách hàng cho phép.</span><Link href="/?utm_source=showcase" className="inline-flex items-center gap-2">Làm việc với khách bằng <Logo size={20} /></Link></div></footer>}
    </div>
  );
}
