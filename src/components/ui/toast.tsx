'use client';
import { useEffect, useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { cx } from './display';
import { useT } from '../i18n-client';

type T = { id: number; tone: 'ok' | 'bad' | 'info'; text: string; sub?: string; action?: { label: string; run: () => void } };
let push: ((t: Omit<T, 'id'>) => void) | null = null;
export const toast = {
  ok: (text: string, sub?: string, action?: T['action']) => push?.({ tone: 'ok', text, sub, action }),
  bad: (text: string, sub?: string) => push?.({ tone: 'bad', text, sub }),
  info: (text: string, sub?: string, action?: T['action']) => push?.({ tone: 'info', text, sub, action }),
};
let seq = 0;
export function Toaster() {
  const t = useT(), [list, set] = useState<T[]>([]);
  useEffect(() => {
    push = (t) => { const id = ++seq; set((l) => [...l.slice(-2), { ...t, id }]); setTimeout(() => set((l) => l.filter((x) => x.id !== id)), t.tone === 'bad' ? 9000 : t.action ? 8000 : 4500); };
    return () => { push = null; };
  }, []);
  return (
    <div role="region" aria-label={t('Thông báo')} aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[90] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:px-6">
      {list.map((x) => (
        <div key={x.id} role={x.tone === 'bad' ? 'alert' : 'status'} className="animate-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg bg-ink px-4 py-3 text-on-ink shadow-pop">
          {x.tone === 'bad' ? <AlertTriangle size={18} className="mt-0.5 flex-none text-[#ff9bb4] dark:text-bad" /> : <Check size={18} className={cx('mt-0.5 flex-none', x.tone === 'ok' ? 'text-[#6fdba8] dark:text-ok' : '')} />}
          <div className="min-w-0 flex-1"><p className="font-medium">{x.text}</p>{x.sub && <p className="text-sm opacity-75">{x.sub}</p>}{x.action && <button className="mt-1 font-semibold underline underline-offset-4" onClick={() => { x.action!.run(); set((l) => l.filter((y) => y.id !== x.id)); }}>{x.action.label}</button>}</div>
          <button aria-label={t('Đóng thông báo')} className="-m-1 p-1 opacity-70 hover:opacity-100" onClick={() => set((l) => l.filter((y) => y.id !== x.id))}><X size={16} /></button>
        </div>
      ))}
    </div>
  );
}
export function OfflineBar() { const tr = useT();
  const [off, set] = useState(false);
  useEffect(() => { const f = () => set(!navigator.onLine); f(); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
  return off ? <div role="status" className="sticky top-0 z-[80] bg-warn-soft px-4 py-2 text-center text-sm font-medium text-warn">{tr('Đang ngoại tuyến. Nội dung bạn đang soạn được giữ lại trên máy này.')}</div> : null;
}
