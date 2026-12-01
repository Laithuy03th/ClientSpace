'use client';
import { useT } from './i18n-client';
import { useState } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { btn, Notice } from './ui/display';
import { toast } from './ui/toast';
import type { ActionResult } from '@/lib/action';

/** Shows a draft and nothing else. The person copies what they want into the normal form; nothing is sent from here. */
export function AiDraft({ action, data, label, note }: { action: (prev: unknown, d: Record<string, unknown>) => Promise<ActionResult>; data: Record<string, unknown>; label: string; note: string }) { const tr = useT();
  const [busy, setBusy] = useState(false), [out, setOut] = useState<{ text: string; sources?: { n: number; title: string; href: string }[] } | null>(null), [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); const r = await action(null, data); setBusy(false); if (r.ok) setOut(r.data); else setErr(r.message); };
  return (
    <div className="space-y-3">
      <button type="button" className={btn('soft', 'md')} onClick={go} disabled={busy}><Sparkles size={16} />{busy ? tr('Đang soạn…') : label}</button>
      {err && <Notice tone="warn">{err}</Notice>}
      {out && <div className="rounded-md border border-inner/40 bg-inner-soft p-4"><p className="mb-2 text-sm font-medium text-inner">{tr('Bản nháp do AI tạo.')}{' '}{note}</p><p className="max-w-[70ch] whitespace-pre-wrap">{out.text}</p>{!!out.sources?.length && <ul className="mt-3 space-y-1 text-sm">{out.sources.map((s) => <li key={s.n}><Link className="underline" href={s.href}>[{s.n}] {s.title}</Link></li>)}</ul>}<button type="button" className={btn('ghost', 'sm', 'mt-2')} onClick={() => navigator.clipboard.writeText(out.text).then(() => toast.ok(tr('Đã sao chép')))}>{tr('Sao chép')}</button></div>}
    </div>
  );
}
