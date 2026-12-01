'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { btn } from '../ui/display';
import { useT } from '../i18n-client';
import { toast } from '../ui/toast';
import { conflictAssistAction, whyAction } from '@/app/w/decision-actions';
import { clientWhyAction } from '@/app/p/decision-actions';
/** Optional. The same page works without it: the register below can be searched and read by hand. */
export function WhyBox({ slug, projectId, portal }: { slug: string; projectId: string; portal?: boolean }) {
  const t = useT(), [q, setQ] = useState(''), [busy, set] = useState(false), [r, setR] = useState<{ answer: string; abstained: boolean; sources: { label: string; kind: string; id: string }[] } | null>(null);
  return <form className="space-y-2 p-5" onSubmit={(e) => { e.preventDefault(); set(true); void (portal ? clientWhyAction : whyAction)(slug, null, { projectId, q }).then((x) => { set(false); if (x.ok) setR(x.data!); else toast.bad(x.message); }); }}><label className="block"><span className="mb-1 block font-medium">{t('Hỏi vì sao một điều được chốt')}</span><span className="flex gap-2"><input className="field" value={q} onChange={(e) => setQ(e.target.value)} /><button className={btn('soft', 'md')} disabled={busy || q.trim().length < 5} aria-busy={busy}><Sparkles size={15} />{t('Hỏi')}</button></span></label>{r && <div role="status" className="rounded-lg bg-sunken px-4 py-3"><p className="text-sm text-muted">{r.abstained ? t('AI không đủ căn cứ') : t('AI gợi ý, hãy mở nguồn để kiểm')}</p><p className="mt-1">{r.answer}</p>{r.sources.length > 0 && <p className="mt-1 flex flex-wrap gap-2 text-sm">{r.sources.map((s) => <Link key={s.id} className="underline underline-offset-4" href={'?trail=' + s.kind + ':' + s.id + '#truy-vet'}>{s.label}</Link>)}</p>}</div>}</form>;
}
export function ConflictAssist({ slug, deliverableId }: { slug: string; deliverableId: string }) {
  const t = useT(), [busy, set] = useState(false), [r, setR] = useState<{ pairs: { a: number; b: number; reason: string }[]; dropped: number } | null>(null);
  return <div><button type="button" className={btn('ghost', 'sm')} disabled={busy} aria-busy={busy} onClick={() => { set(true); void conflictAssistAction(slug, null, { deliverableId }).then((x) => { set(false); if (x.ok) setR(x.data!); else toast.bad(x.message); }); }}><Sparkles size={14} />{t('Gợi ý cặp trái nhau')}</button>{r && <ul role="status" className="mt-1 text-sm">{r.pairs.map((p, i) => <li key={i}>#{p.a} ↔ #{p.b}: {p.reason}</li>)}{!r.pairs.length && <li className="text-muted">{t('Không thấy cặp nào rõ ràng.')}</li>}{r.dropped > 0 && <li className="text-muted">{t('Bỏ {n} cặp khác phiên bản hoặc vị trí.', { n: r.dropped })}</li>}</ul>}</div>;
}
