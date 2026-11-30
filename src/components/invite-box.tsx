'use client';
import { useState, type ReactNode } from 'react';
import { ActionForm, CopyButton, Submit, type FormAction } from './ui/form';
import { Dialog } from './ui/overlay';
import { btn, Notice, type Variant, type Size } from './ui/display';
import { useT } from './i18n-client';
/** Invite flow that always ends with something usable: the mail status told honestly, and the link to hand over. */
export function InviteBox({ action, label, title, sub, children, variant = 'soft', size = 'md', submit }: { action: FormAction; label: ReactNode; title: string; sub?: string; children: ReactNode; variant?: Variant; size?: Size; submit?: string }) {
  const t = useT(), [open, set] = useState(false), [url, setUrl] = useState<string | null>(null);
  return <><button type="button" className={btn(variant, size)} onClick={() => { setUrl(null); set(true); }}>{label}</button><Dialog open={open} onOpenChange={set} title={title} sub={sub}>{url ? <div className="space-y-4"><Notice tone="ok" title={t('Lời mời đã sẵn sàng')}>{t('Link chỉ hiện một lần và chỉ dùng được với đúng email được mời.')}</Notice><div className="flex gap-2"><input readOnly aria-label="Link" className="field num" value={url} onFocus={(e) => e.target.select()} /><CopyButton text={url}>{t('Sao chép')}</CopyButton></div><button type="button" className={btn('primary')} onClick={() => set(false)}>{t('Xong')}</button></div> : <ActionForm action={action} closeDialog={false} className="space-y-4" onOk={(d) => { if (d?.url) setUrl(d.url); else set(false); }}>{children}<Submit>{submit ?? t('Tạo lời mời')}</Submit></ActionForm>}</Dialog></>;
}
