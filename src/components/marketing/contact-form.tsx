'use client';
import { useEffect, useState } from 'react';
import { ActionForm, Check, Input, Submit, Textarea } from '../ui/form';
import { Notice } from '../ui/display';
import { contactAction } from '@/app/actions';
export function ContactForm() {
  const [t, set] = useState(0), [done, setDone] = useState(false), [utm, setUtm] = useState('');
  useEffect(() => { set(Date.now()); setUtm(location.search.slice(1)); }, []);
  if (done) return <Notice tone="ok" title="Đã nhận">Chúng tôi sẽ trả lời qua email bạn để lại.</Notice>;
  return <ActionForm action={contactAction} className="space-y-5 rounded-xl border border-line bg-surface p-6" onOk={() => setDone(true)}><input type="hidden" name="started" value={t} /><input type="hidden" name="utm" value={utm} /><div className="absolute -left-[9999px]" aria-hidden><label>Để trống<input name="website" tabIndex={-1} autoComplete="off" /></label></div><div className="grid gap-4 sm:grid-cols-2"><Input label="Tên" name="name" autoComplete="name" /><Input label="Email" name="email" type="email" autoComplete="email" /></div><Input label="Studio hoặc công ty" name="company" optional /><Textarea label="Nội dung" name="message" rows={5} /><Check name="consent" label="Tôi đồng ý để ClientSpace liên hệ lại về nội dung này" hint="Chúng tôi lưu thời điểm đồng ý và không dùng cho việc khác." /><Submit size="lg">Gửi</Submit></ActionForm>;
}
