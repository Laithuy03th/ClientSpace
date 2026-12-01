'use client';
import { useT } from './i18n-client';
import { ActionButton } from './ui/form';
import { exportMeAction } from '@/modules/auth/actions';
export function ExportMe() { const tr = useT();
  const save = (d: unknown) => { const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = 'clientspace-du-lieu-cua-toi.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); };
  return <ActionButton action={exportMeAction} size="md" onOk={save}>{tr('Tải dữ liệu của tôi')}</ActionButton>;
}
