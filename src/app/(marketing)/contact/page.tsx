import { getT } from '@/lib/locale';
import type { Metadata } from 'next';
import { Wrap } from '@/components/marketing/parts';
import { ContactForm } from '@/components/marketing/contact-form';
export const metadata: Metadata = { title: 'Liên hệ', alternates: { canonical: '/contact' } };
export default async function Contact() { const tr = await getT(); return <Wrap className="relative grid gap-12 pt-14 lg:grid-cols-[1fr_1.2fr]"><div><h1 className="relative text-5xl">{tr('Kể cho chúng tôi về studio của bạn.')}</h1><p className="mt-5 max-w-[44ch] text-xl text-ink-2">{tr('Số người, loại sản phẩm, và chỗ nào trong quy trình duyệt đang làm bạn mất thời gian nhất.')}</p></div><ContactForm /></Wrap>; }
