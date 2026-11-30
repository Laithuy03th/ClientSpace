'use client';
import { useState } from 'react';
import { ActionForm, Input, Submit, Textarea, type FormAction } from './ui/form';
import { Uploader } from './upload';
import { useT } from './i18n-client';
export function ClaimForm({ action, invoiceId, slug, amount, media }: { action: FormAction; invoiceId: string; slug: string; amount: string; media: boolean }) {
  const t = useT(), [ev, setEv] = useState('');
  return <ActionForm action={action} opKey className="space-y-4"><input type="hidden" name="invoiceId" value={invoiceId} /><input type="hidden" name="evidenceAssetId" value={ev} /><Input label={t('Số tiền đã chuyển')} name="amount" inputMode="numeric" defaultValue={amount} /><Textarea label={t('Ghi chú')} name="note" optional rows={2} />{media && <div><p className="mb-1.5 text-base font-medium">{t('Ảnh biên lai')} <span className="font-normal text-muted">({t('không bắt buộc')})</span></p><Uploader compact target={{ door: 'p', slug, purpose: 'receipt' }} accept="image/*" label={ev ? t('Đã đính kèm') : t('Chọn ảnh')} hint={t('Chỉ để tham khảo, không thay việc đối soát.')} onDone={(u) => setEv(u.assetId)} /></div>}<Submit variant="brand" size="lg" className="w-full">{t('Gửi cho studio')}</Submit></ActionForm>;
}
