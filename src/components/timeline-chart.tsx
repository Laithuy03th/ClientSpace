'use client';
import { useLocale, useT } from './i18n-client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from './ui/toast';
import { fmtDay } from '@/lib/time';
import type { ActionResult } from '@/lib/action';

const DAY = 86_400_000, H = 38, TOP = 36;
export interface Row { id: string; title: string; a: number; b: number; ms: boolean; done: boolean; dep: string[]; revision: number; hasStart: boolean }
/** Drag a bar, or focus it and use ← →. The server checks the revision, so two people cannot silently overwrite each other. */
export function TimelineChart({ rows, min, days, dw, tz, now, can, action }: { rows: Row[]; min: number; days: number; dw: number; tz: string; now: number; can: boolean; action: (p: unknown, d: Record<string, unknown>) => Promise<ActionResult> }) { const tr = useT(), { locale } = useLocale();
  const router = useRouter(), [move, setMove] = useState<{ id: string; d: number } | null>(null), [busy, setBusy] = useState(''), g = useRef<{ id: string; x: number } | null>(null), x = (t: number) => ((t - min) / DAY) * dw, W = days * dw;
  const commit = async (r: Row, d: number) => {
    setMove(d ? { id: r.id, d } : null); if (!d || busy) return;
    setBusy(r.id); const res = await action(null, { id: r.id, revision: r.revision, days: d }).catch(() => null); setBusy('');
    if (res?.ok) { if (res.message) toast.ok(res.message); router.refresh(); setTimeout(() => setMove(null), 600); } else { setMove(null); toast.bad(res?.message ?? tr('Không gửi được. Kiểm tra kết nối rồi thử lại.')); router.refresh(); }
  };
  const off = (r: Row) => (move?.id === r.id ? move.d * DAY : 0);
  return (
    <svg width={W} height={rows.length * H + TOP} role="group" aria-label={tr('Dòng thời gian ') + rows.length + tr(' mục')} className="touch-pan-x select-none">
      {Array.from({ length: days }, (_, i) => { const d = new Date(min + i * DAY), wd = d.getUTCDay(); return <g key={i}>{(wd === 0 || wd === 6) && <rect x={i * dw} y={TOP} width={dw} height={rows.length * H} fill="var(--sunken)" opacity=".6" />}{wd === 1 && <><line x1={i * dw} x2={i * dw} y1={24} y2={rows.length * H + TOP} stroke="var(--line)" /><text x={i * dw + 4} y={20} fontSize="12" fill="var(--muted)">{fmtDay(d, tz)}</text></>}</g>; })}
      <line x1={x(now)} x2={x(now)} y1={26} y2={rows.length * H + TOP} stroke="var(--mark)" strokeWidth="2" /><text x={x(now) + 4} y={34} fontSize="11" fill="var(--mark-ink)">{tr('Hôm nay')}</text>
      {rows.flatMap((r, i) => r.dep.map((d) => { const j = rows.findIndex((y) => y.id === d); if (j < 0) return null; const x1 = x(rows[j].b + off(rows[j])), y1 = TOP + j * H + H / 2, x2 = x(r.a + off(r)), y2 = TOP + i * H + H / 2; return <path key={r.id + d} d={'M' + x1 + ' ' + y1 + ' C' + (x1 + 18) + ' ' + y1 + ' ' + (x2 - 18) + ' ' + y2 + ' ' + x2 + ' ' + y2} fill="none" stroke={x2 < x1 ? 'var(--bad)' : 'var(--line-strong)'} strokeWidth="1.5" strokeDasharray="4 3" />; }))}
      {rows.map((r, i) => {
        const y = TOP + i * H + H / 2, b = r.b + off(r), a = r.a + off(r), late = !r.done && b < now, c = r.done ? 'var(--ok)' : late ? 'var(--bad)' : 'var(--ink)', label = r.title + tr(', đến ') + fmtDay(new Date(b), tz, locale) + (late ? tr(', trễ') : r.done ? tr(', xong') : ''), drag = can && !r.ms && !r.done;
        if (r.ms) return <g key={r.id} role="img" aria-label={label}><rect x={-7} y={-7} width={14} height={14} transform={'translate(' + x(r.b) + ' ' + y + ') rotate(45)'} fill={c} /><title>{label}</title></g>;
        return (
          <g key={r.id} role={drag ? 'slider' : 'img'} tabIndex={drag ? 0 : undefined} aria-label={r.title} aria-valuenow={drag ? move?.id === r.id ? move.d : 0 : undefined} aria-valuetext={drag ? fmtDay(new Date(b), tz, locale) : undefined} aria-busy={busy === r.id} data-task={r.id} className={drag ? 'cursor-grab outline-offset-4 focus-visible:outline-2 active:cursor-grabbing' : ''}
            onPointerDown={(e) => { if (!drag || busy) return; e.currentTarget.setPointerCapture(e.pointerId); g.current = { id: r.id, x: e.clientX }; }}
            onPointerMove={(e) => { if (g.current?.id === r.id) setMove({ id: r.id, d: Math.round((e.clientX - g.current.x) / dw) }); }}
            onPointerUp={() => { if (g.current?.id !== r.id) return; g.current = null; void commit(r, move?.id === r.id ? move.d : 0); }}
            onPointerCancel={() => { g.current = null; setMove(null); }}
            onKeyDown={(e) => { if (!drag) return; if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setMove({ id: r.id, d: (move?.id === r.id ? move.d : 0) + (e.key === 'ArrowRight' ? 1 : -1) }); } else if (e.key === 'Enter' && move?.id === r.id) void commit(r, move.d); else if (e.key === 'Escape') setMove(null); }}>
            <rect x={x(a)} y={y - 10} width={Math.max(10, x(b) - x(a))} height={20} rx={5} fill={c} opacity={r.done ? 0.5 : busy === r.id ? 0.6 : 1} /><title>{label}</title>{move?.id === r.id && move.d !== 0 && <text x={x(b) + 8} y={y + 4} fontSize="12" fontWeight="600" fill="var(--ink)">{(move.d > 0 ? '+' : '') + move.d + tr(' ngày → ') + fmtDay(new Date(b), tz, locale)}</text>}
          </g>
        );
      })}
    </svg>
  );
}
