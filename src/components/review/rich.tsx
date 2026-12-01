'use client';
import { Fragment } from 'react';
import { toast } from '../ui/toast';
import { useT } from '../i18n-client';

/** Plain text in, text out. The only thing that is recognised is a #RRGGBB code, shown with its swatch and copied on click. */
export function Rich({ text }: { text: string }) {
  const t = useT();
  return <>{text.split(/(#[0-9a-fA-F]{6}\b)/g).map((p, i) => (/^#[0-9a-fA-F]{6}$/.test(p) ? <button key={i} type="button" title={t('Sao chép') + ' ' + p} className="num mx-0.5 inline-flex items-center gap-1.5 rounded border border-line bg-surface px-1.5 py-px align-baseline text-sm hover:border-ink" onClick={() => void navigator.clipboard.writeText(p.toUpperCase()).then(() => toast.ok(t('Đã sao chép') + ' ' + p.toUpperCase()))}><span aria-hidden className="size-3 rounded-sm border border-black/20" style={{ background: p }} />{p.toUpperCase()}</button> : <Fragment key={i}>{p}</Fragment>))}</>;
}
