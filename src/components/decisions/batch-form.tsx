'use client';
import { useState } from 'react';
import { ActionForm, Check, Submit, Textarea } from '../ui/form';
import { DialogButton } from '../ui/overlay';
import { useT } from '../i18n-client';
import { batchAction } from '@/app/w/decision-actions';
/** Each cell gets its own request and its own answer, listed one by one. */
export function BatchForm({ slug, campaignId, rows, reviewers }: { slug: string; campaignId: string; rows: { id: string; label: string; title: string }[]; reviewers: { value: string; label: string }[] }) {
  const t = useT(), [res, set] = useState<{ cell: string; ok: boolean; reason: string }[] | null>(null);
  if (!rows.length || !reviewers.length) return null;
  return <DialogButton label={t('Gửi duyệt theo lô')} size="sm" title={t('Gửi duyệt theo lô')} sub={t('{n} ô đủ điều kiện. Mỗi ô có vòng duyệt riêng.', { n: rows.length })}>{res ? <ul className="space-y-2">{res.map((r, i) => <li key={i} className={r.ok ? 'text-ok' : 'text-bad'}><b>{r.cell}</b>: {r.ok ? t('đã gửi') : r.reason}</li>)}</ul> : <ActionForm action={batchAction.bind(null, slug)} closeDialog={false} className="space-y-4" onOk={(d) => set(d)}><input type="hidden" name="campaignId" value={campaignId} /><fieldset><legend className="font-medium">{t('Ô')}</legend>{rows.map((r) => <Check key={r.id} name="cellIds[]" value={r.id} label={r.label} hint={r.title} defaultChecked />)}</fieldset><fieldset><legend className="font-medium">{t('Người duyệt')}</legend>{reviewers.map((r) => <Check key={r.value} name="reviewers[]" value={r.value} label={r.label} defaultChecked={reviewers.length === 1} />)}</fieldset><Textarea label={t('Lời nhắn')} name="message" rows={2} optional /><Submit>{t('Gửi')}</Submit></ActionForm>}</DialogButton>;
}
