'use client';
import { useEffect, useState } from 'react';
import { ActionForm, Check, Input, Submit, Textarea } from './ui/form';
import { Notice } from './ui/display';
import { enquiryAction } from '@/app/actions';
export function EnquiryForm({ slug, studio }: { slug: string; studio: string }) {
  const [at, set] = useState(0), [done, setDone] = useState(false);
  useEffect(() => { set(Date.now()); }, []);
  if (done) return <Notice tone="ok" title="Đã gửi">{studio} sẽ trả lời qua email bạn để lại.</Notice>;
  return <ActionForm action={enquiryAction} className="space-y-5 rounded-xl border border-line bg-canvas p-6" onOk={() => setDone(true)}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="started" value={at} /><div className="absolute -left-[9999px]" aria-hidden><label>Để trống<input name="website" tabIndex={-1} autoComplete="off" /></label></div><div className="grid gap-4 sm:grid-cols-2"><Input label="Tên" name="name" autoComplete="name" /><Input label="Email" name="email" type="email" autoComplete="email" /></div><Input label="Công ty" name="company" optional /><Textarea label="Bạn cần gì?" name="brief" rows={4} /><Check name="consent" label={'Tôi đồng ý để ' + studio + ' liên hệ lại'} /><Submit size="lg" variant="brand">Gửi</Submit></ActionForm>;
}
