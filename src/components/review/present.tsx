'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Presentation, X } from 'lucide-react';
import { btn, cx } from '../ui/display';
import { useT } from '../i18n-client';

export interface Slide { title: string; version: number; src: string; video: boolean; poster?: string }
/** Full-screen walk through a project's current versions, for a meeting or a shared screen. Arrow keys, swipe, Esc. */
export function PresentButton({ slides, title, label }: { slides: Slide[]; title: string; label?: string }) {
  const t = useT(), [open, set] = useState(false), [i, setI] = useState(0), box = useRef<HTMLDivElement>(null), x0 = useRef<number | null>(null);
  const go = useCallback((d: number) => setI((n) => Math.min(slides.length - 1, Math.max(0, n + d))), [slides.length]);
  const close = useCallback(() => { set(false); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); }, []);
  useEffect(() => {
    if (!open) return;
    void box.current?.requestFullscreen?.().catch(() => {}); box.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); go(1); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1); else if (e.key === 'Escape') close(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [open, go, close]);
  if (!slides.length) return null;
  const s = slides[i];
  return (
    <>
      <button type="button" className={btn('soft', 'sm')} onClick={() => { setI(0); set(true); }}><Presentation size={16} />{label ?? t('Trình chiếu')}</button>
      {open && <div ref={box} role="dialog" aria-modal="true" aria-label={t('Trình chiếu') + ': ' + title} tabIndex={-1} className="fixed inset-0 z-[80] flex flex-col bg-[#141516] text-white outline-none" onPointerDown={(e) => { x0.current = e.clientX; }} onPointerUp={(e) => { const d = e.clientX - (x0.current ?? e.clientX); x0.current = null; if (Math.abs(d) > 60) go(d < 0 ? 1 : -1); }}>
        {/* A fixed 1fr track, so max-h-full has a height to resolve against: a tall image stays inside and never covers the controls. */}
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center p-4 sm:p-10">{s.video ? <video key={s.src} src={s.src} poster={s.poster} controls playsInline className="animate-fade max-h-full max-w-full" /> : <img key={s.src} src={s.src} alt={s.title + ', v' + s.version} draggable={false} className="animate-fade max-h-full max-w-full object-contain select-none" />}</div>
        <div className="flex items-center gap-3 px-4 pb-4 sm:px-8"><div className="min-w-0 flex-1"><p className="truncate font-display text-2xl font-semibold">{s.title}</p><p className="text-sm text-white/60">{title} · v{s.version}</p></div><div className="hidden gap-1.5 sm:flex" aria-hidden>{slides.map((_, k) => <span key={k} className={cx('h-1.5 rounded-full transition-all duration-200', k === i ? 'w-6 bg-white' : 'w-1.5 bg-white/35')} />)}</div><span className="num text-sm text-white/70" aria-live="polite">{i + 1}/{slides.length}</span><button type="button" aria-label={t('Trước')} disabled={!i} className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30" onClick={() => go(-1)}><ChevronLeft /></button><button type="button" aria-label={t('Sau')} disabled={i === slides.length - 1} className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30" onClick={() => go(1)}><ChevronRight /></button><button type="button" aria-label={t('Thoát trình chiếu')} className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20" onClick={close}><X size={18} /></button></div>
      </div>}
    </>
  );
}
