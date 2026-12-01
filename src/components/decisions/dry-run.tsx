'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { btn } from '../ui/display';
import { useT } from '../i18n-client';
import { toast } from '../ui/toast';
import { applyDryAction, dryRunAction } from '@/app/w/decision-actions';

interface Row { taskId: string; title: string; userId: string; due: string; hours: number | null }
interface Out { rows: { name: string; week: string; minutes: number; booked: number; capacity: number | null; over: boolean | null }[]; bottlenecks: string[]; clash: string[]; missing: string[] }
/** Try people and dates on paper first. Nothing is booked and nobody is told until someone ticks rows and applies them. */
export function DryRun({ slug, projectId, tasks, people }: { slug: string; projectId: string; tasks: Row[]; people: { value: string; label: string }[] }) {
  const t = useT(), router = useRouter(), [rows, setRows] = useState(tasks), [on, setOn] = useState<Set<string>>(new Set()), [out, setOut] = useState<Out | null>(null), [busy, set] = useState(false);
  const up = (id: string, p: Partial<Row>) => { setRows(rows.map((r) => (r.taskId === id ? { ...r, ...p } : r))); setOn(new Set([...on, id])); setOut(null); };
  const payload = () => ({ projectId, rows: rows.filter((r) => on.has(r.taskId)).map((r) => ({ taskId: r.taskId, userId: r.userId, due: r.due })) });
  const go = async (apply: boolean) => {
    set(true); const r = apply ? await applyDryAction(slug, null, payload()) : await dryRunAction(slug, null, payload()); set(false);
    if (!r.ok) { toast.bad(r.message); return; }
    if (apply) { toast.ok(r.message ?? ''); setOut(null); setOn(new Set()); router.refresh(); } else setOut(r.data as Out);
  };
  const hrs = (m: number) => Math.round(m / 6) / 10 + 'h';
  return <div className="space-y-4 p-5">
    <ul className="space-y-2">{rows.map((r) => <li key={r.taskId} className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 rounded-lg border border-line p-3 md:grid-cols-[auto_1.6fr_1fr_auto]"><input type="checkbox" className="size-5" checked={on.has(r.taskId)} aria-label={t('Chọn việc {t}', { t: r.title })} onChange={(e) => { const n = new Set(on); if (e.target.checked) n.add(r.taskId); else n.delete(r.taskId); setOn(n); setOut(null); }} /><span className="min-w-0 font-medium break-words">{r.title} <span className="text-sm font-normal text-muted">{r.hours == null ? t('chưa ước tính') : r.hours + 'h'}</span></span>
      <select className="field col-start-2 min-h-10 md:col-start-auto" aria-label={t('Người làm {t}', { t: r.title })} value={r.userId} onChange={(e) => up(r.taskId, { userId: e.target.value })}><option value="">{t('Chưa giao')}</option>{people.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select><input type="date" className="field col-start-2 min-h-10 md:col-start-auto" aria-label={t('Hạn {t}', { t: r.title })} value={r.due} onChange={(e) => up(r.taskId, { due: e.target.value })} /></li>)}</ul>
    <div className="flex flex-wrap gap-2"><button type="button" className={btn('soft', 'md')} disabled={busy || !on.size} aria-busy={busy} onClick={() => void go(false)}>{t('Chạy thử {n} việc', { n: on.size })}</button><button type="button" className={btn('primary', 'md')} disabled={busy || !out} onClick={() => void go(true)}>{t('Áp dụng các việc đã chọn')}</button></div>
    {out && <div role="status" className="space-y-3 rounded-xl bg-sunken p-4">{out.rows.length > 0 && <ul className="space-y-1">{out.rows.map((r) => <li key={r.name + r.week} className={r.over ? 'font-semibold text-bad' : ''}>{r.name} · {t('tuần từ')} {r.week}: {hrs(r.minutes)}{r.booked > 0 && ' + ' + t('đã nhận {h}', { h: hrs(r.booked) })} / {r.capacity == null ? t('chưa khai giờ làm') : hrs(r.capacity)}{r.over && ' · ' + t('quá tải')}</li>)}</ul>}{[...out.clash, ...out.missing].map((x) => <p key={x} className="text-sm text-warn">{x}</p>)}{!out.rows.some((r) => r.over) && !out.clash.length && !out.missing.length && <p className="text-ok">{t('Không thấy quá tải hay trái thứ tự trong các việc đã chọn.')}</p>}<p className="text-sm text-muted">{t('Chưa có gì được ghi. Chỉ các việc đã chọn mới đổi khi bạn bấm áp dụng.')}</p></div>}
  </div>;
}
