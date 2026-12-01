'use client';
import { useState } from 'react';
import { ActionForm, Input, Select, Submit, Textarea } from '../ui/form';
import { useT } from '../i18n-client';
import type { ActionResult } from '@/lib/action';
export function ConfirmForm({ action, id, rev, methods }: { action: (p: unknown, f: FormData | Record<string, unknown>) => Promise<ActionResult>; id: string; rev: number; methods: { value: string; label: string }[] }) {
  const t = useT(), [m, setM] = useState('manual_view');
  return <ActionForm action={action} className="space-y-4"><input type="hidden" name="id" value={id} /><input type="hidden" name="rev" value={rev} /><Select label={t('Kết quả')} name="result" options={[{ value: 'pass', label: t('Đạt') }, { value: 'fail', label: t('Chưa đạt') }, { value: 'not_checked', label: t('Chưa kiểm') }]} /><Select label={t('Kiểm bằng')} name="method" value={m} onChange={(e) => setM(e.target.value)} options={methods} />{m === 'sampled_frames' && <Input label={t('Đã xem những mốc nào')} name="coverage" hint={t('Phần chưa xem được ghi là chưa kiểm.')} />}<Textarea label={t('Ghi chú')} name="note" rows={2} optional /><Submit>{t('Lưu kết quả')}</Submit></ActionForm>;
}
