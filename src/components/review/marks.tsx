'use client';
import { Check, Lock } from 'lucide-react';
import { cx } from '../ui/display';
import { useT } from '../i18n-client';
import type { Anchor, RThread } from './types';

/** White casing under a coloured stroke keeps marks readable on both light and dark artwork. */
function Shape({ a, tone, strong, k, w, h }: { a: Anchor; tone: string; strong: boolean; k: number; w: number; h: number }) {
  const s = a.type === 'frame' ? a.shape : a.type === 'page' ? (a.shape ?? 'point') : a.type, sw = (strong ? 3 : 2) * k;
  if (s === 'rect') return <><rect x={a.x! * w} y={a.y! * h} width={a.w! * w} height={a.h! * h} fill={tone} fillOpacity={strong ? 0.14 : 0.05} stroke="#fff" strokeWidth={sw + 2.5 * k} strokeOpacity={0.85} /><rect x={a.x! * w} y={a.y! * h} width={a.w! * w} height={a.h! * h} fill="none" stroke={tone} strokeWidth={sw} /></>;
  if (s === 'path' && a.points) { const p = a.points.reduce((o, n, i) => o + (i % 2 ? (n * h).toFixed(1) + ' ' : (i ? 'L' : 'M') + (n * w).toFixed(1) + ' '), ''); return <><path d={p} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={sw + 2.5 * k} strokeLinecap="round" strokeLinejoin="round" /><path d={p} fill="none" stroke={tone} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" /></>; }
  return null;
}
const tone = (t: RThread) => (t.visibility === 'internal' ? '#6a3fc4' : t.status === 'resolved' ? '#0f7048' : '#c8380f');
export function Marks({ threads, selected, live, scale, w, h }: { threads: RThread[]; selected: string | null; live: Anchor | null; scale: number; w: number; h: number }) {
  const k = 1 / Math.max(scale, 0.01);
  return (
    <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" viewBox={'0 0 ' + w + ' ' + h} aria-hidden>
      {threads.map((t) => <Shape key={t.id} a={t.anchor} tone={tone(t)} strong={t.id === selected} k={k} w={w} h={h} />)}
      {live && <Shape a={live} tone="#c8380f" strong k={k} w={w} h={h} />}
    </svg>
  );
}
export function Pin({ t, x, y, on, onSelect, smooth }: { t: RThread; x: number; y: number; on: boolean; onSelect: (id: string) => void; smooth?: boolean }) {
  const tr = useT(), inner = t.visibility === 'internal', done = t.status === 'resolved';
  return (
    <button type="button" data-pin={t.number} onClick={() => onSelect(t.id)} aria-pressed={on}
      aria-label={tr('Góp ý số') + ' ' + t.number + (inner ? ', ' + tr('Nội bộ').toLowerCase() : '') + ', ' + tr(done ? 'Đã xử lý' : 'Đang mở').toLowerCase() + ': ' + (t.comments[0]?.body ?? '').slice(0, 60)}
      className={cx('pin absolute grid min-h-8 min-w-8 place-items-center border-2 border-white px-1 text-sm font-bold text-white shadow-[0_2px_6px_rgb(0_0_0/.45)] before:absolute before:-inset-2 focus-visible:outline-white', inner ? 'bg-[#6a3fc4]' : done ? 'bg-[#0f7048]' : 'bg-[#c8380f]', done && !on && 'opacity-75', on ? 'z-20 scale-125' : 'z-10 hover:scale-110', smooth ? 'transition-[left,top,transform] duration-200' : 'transition-transform duration-150')}
      style={{ left: x, top: y, transform: 'translate(-2px,-100%)' + (on ? ' scale(1.22)' : ''), transformOrigin: '0 100%' }}>
      {done ? <Check size={15} strokeWidth={3} /> : inner ? <span className="flex items-center gap-0.5"><Lock size={11} strokeWidth={3} />{t.number}</span> : t.number}
    </button>
  );
}
