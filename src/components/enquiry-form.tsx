'use client';
import { useT } from './i18n-client';
import { useEffect, useState } from 'react';
import { ActionForm, Check, Input, Submit, Textarea } from './ui/form';
import { Notice } from './ui/display';
import { enquiryAction } from '@/app/actions';
export function EnquiryForm({ slug, studio }: { slug: string; studio: string }) { const tr = useT();
  const [at, set] = useState(0), [done, setDone] = useState(false);
  useEffect(() => { set(Date.now()); }, []);
  if (done) return <Notice tone="ok" title={tr('Đã gửi')}>{studio}{' '}{tr('sẽ trả lời qua email bạn để lại.')}</Notice>;
  return <ActionForm action={enquiryAction} className="space-y-5 rounded-xl border border-line bg-canvas p-6" onOk={() => setDone(true)}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="started" value={at} /><div className="absolute -left-[9999px]" aria-hidden><label>{tr('Để trống')}<input name="website" tabIndex={-1} autoComplete="off" /></label></div><div className="grid gap-4 sm:grid-cols-2"><Input label={tr('Tên')} name="name" autoComplete="name" /><Input label="Email" name="email" type="email" autoComplete="email" /></div><Input label={tr('Công ty')} name="company" optional /><Textarea label={tr('Bạn cần gì?')} name="brief" rows={4} /><Check name="consent" label={tr('Tôi đồng ý để ') + studio + tr(' liên hệ lại')} /><Submit size="lg" variant="brand">{tr('Gửi')}</Submit></ActionForm>;
}
