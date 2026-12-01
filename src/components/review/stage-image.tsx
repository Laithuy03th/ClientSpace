'use client';
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { cx } from '../ui/display';
import { Marks, Pin } from './marks';
import { center, type Anchor, type RThread, type Tool } from './types';

export interface StageHandle { zoom: (k: number) => void; fit: () => void; actual: () => void; focus: (a: Anchor) => void; nudge: (dx: number, dy: number) => void }
interface P { src: string; w: number; h: number; alt: string; threads: RThread[]; selected: string | null; tool: Tool; draft: Anchor | null; bg: string; onSelect: (id: string) => void; onAnchor: (a: Anchor) => void; onError: () => void; onScale?: (s: number) => void; onLoad?: () => void; ref?: Ref<StageHandle>; onColor?: (a: Anchor, hex: string) => void; readOnly?: boolean; view?: View; onView?: (v: View) => void }
export interface View { s: number; x: number; y: number }
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Everything is stored in 0..1 of the artwork. The view is one translate+scale; pins are drawn in screen space. */
export function ImageStage({ src, w, h, alt, threads, selected, tool, draft, bg, onSelect, onAnchor, onError, onScale, onLoad, onColor, ref, readOnly, view: ext, onView }: P) {
  const box = useRef<HTMLDivElement>(null), [own, setOwn] = useState<View>({ s: 0.0001, x: 0, y: 0 }), [ready, setReady] = useState(false), [smooth, setSmooth] = useState(false), [live, setLive] = useState<Anchor | null>(null);
  const view = ext ?? own, vref = useRef(view); useEffect(() => { vref.current = view; });
  const set = useCallback((v: View, anim = false) => { setSmooth(anim); if (anim) setTimeout(() => setSmooth(false), 260); vref.current = v; if (onView) onView(v); else setOwn(v); onScale?.(v.s); }, [onView, onScale]);
  const size = () => { const r = box.current!.getBoundingClientRect(); return { cw: r.width, ch: r.height, l: r.left, t: r.top }; };
  const fitView = useCallback((): View => { const { cw, ch } = size(); const pad = cw < 640 ? 16 : 40; const bar = readOnly ? 0 : 64, s = Math.min((cw - pad) / w, (ch - bar - pad) / h, 1.5); return { s, x: (cw - w * s) / 2, y: (ch - bar - h * s) / 2 }; }, [w, h, readOnly]);
  const userMoved = useRef(false), pixels = useRef<CanvasRenderingContext2D | null>(null), [swatch, setSwatch] = useState<{ x: number; y: number; hex: string } | null>(null);
  /** Reads the preview the viewer is already looking at; nothing is fetched again. */
  const sample = (p: { x: number; y: number }): string | null => {
    const el = box.current?.querySelector('img'); if (!el?.naturalWidth) return null;
    try {
      if (!pixels.current) { const c = document.createElement('canvas'); c.width = el.naturalWidth; c.height = el.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(el, 0, 0); pixels.current = x; }
      const d = pixels.current.getImageData(Math.min(el.naturalWidth - 1, Math.floor(p.x * el.naturalWidth)), Math.min(el.naturalHeight - 1, Math.floor(p.y * el.naturalHeight)), 1, 1).data;
      return '#' + [d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase();
    } catch { return null; }
  };
  useLayoutEffect(() => {
    set(fitView()); userMoved.current = false;
    const ro = new ResizeObserver(() => { if (!userMoved.current) set(fitView()); else { const { cw, ch } = size(), v = vref.current; set({ ...v, x: clamp(v.x, 80 - w * v.s, cw - 80), y: clamp(v.y, 80 - h * v.s, ch - 80) }); } });
    ro.observe(box.current!); return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, src]);
  const zoomAt = useCallback((k: number, px: number, py: number, anim = false) => { const v = vref.current, s = clamp(v.s * k, 0.05, 8), r = s / v.s; userMoved.current = true; set({ s, x: px - (px - v.x) * r, y: py - (py - v.y) * r }, anim); }, [set]);
  useImperativeHandle(ref, () => ({
    zoom: (k) => { const { cw, ch } = size(); zoomAt(k, cw / 2, ch / 2, true); },
    fit: () => { userMoved.current = false; set(fitView(), true); },
    actual: () => { const { cw, ch } = size(); userMoved.current = true; set({ s: 1, x: (cw - w) / 2, y: (ch - h) / 2 }, true); },
    nudge: (dx, dy) => { const v = vref.current; userMoved.current = true; set({ ...v, x: v.x + dx, y: v.y + dy }); },
    focus: (a) => {
      const c = center(a); if (!c) return;
      const { cw, ch } = size(), v = vref.current, sx = v.x + c.x * w * v.s, sy = v.y + c.y * h * v.s;
      // Only move when the mark is off-screen or near the edge, so the artwork does not jump while someone is looking.
      const m = Math.min(90, cw / 5, ch / 5);
      if (sx < m || sx > cw - m || sy < m || sy > ch - m) { userMoved.current = true; set({ ...v, x: cw / 2 - c.x * w * v.s, y: ch / 2 - c.y * h * v.s }, true); }
    },
  }), [fitView, set, w, h, zoomAt]);
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const { l, t } = size(); if (e.shiftKey) { const v = vref.current; userMoved.current = true; set({ ...v, x: v.x - e.deltaY }); } else zoomAt(Math.exp(-clamp(e.deltaY, -60, 60) * (e.ctrlKey ? 0.012 : 0.0035)), e.clientX - l, e.clientY - t); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  }, [set, zoomAt]);
  const ptr = useRef(new Map<number, { x: number; y: number }>()), g = useRef<{ x0: number; y0: number; v: View; moved: boolean; pts: number[]; d?: number } | null>(null);
  const norm = (cx0: number, cy0: number) => { const { l, t } = size(), v = vref.current; return { x: (cx0 - l - v.x) / (w * v.s), y: (cy0 - t - v.y) / (h * v.s) }; };
  const inside = (p: { x: number; y: number }) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  const r5 = (n: number) => Math.round(clamp(n, 0, 1) * 1e5) / 1e5;
  const drawing = !readOnly && (tool === 'rect' || tool === 'draw');
  return (
    <div ref={box} className={cx('relative size-full touch-none overflow-hidden select-none', tool === 'pan' || readOnly ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair')} style={{ background: bg }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-pin]')) return;
        e.currentTarget.setPointerCapture(e.pointerId); ptr.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptr.current.size === 2) { const [a, b] = [...ptr.current.values()]; g.current = { x0: 0, y0: 0, v: vref.current, moved: true, pts: [], d: Math.hypot(a.x - b.x, a.y - b.y) }; setLive(null); return; }
        g.current = { x0: e.clientX, y0: e.clientY, v: vref.current, moved: false, pts: [] };
      }}
      onPointerMove={(e) => {
        if (tool === 'color' && !readOnly && e.pointerType === 'mouse' && !g.current) { const p = norm(e.clientX, e.clientY), hex = inside(p) ? sample(p) : null, { l, t } = size(); setSwatch(hex ? { x: e.clientX - l, y: e.clientY - t, hex } : null); }
        const G = g.current; if (!G || !ptr.current.has(e.pointerId)) return;
        const prev = [...ptr.current.values()]; ptr.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptr.current.size === 2) { const [a, b] = [...ptr.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y), { l, t } = size(), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, pm = { x: (prev[0].x + prev[1].x) / 2, y: (prev[0].y + prev[1].y) / 2 }; zoomAt(d / (G.d || d), mx - l, my - t); const v = vref.current; set({ ...v, x: v.x + mx - pm.x, y: v.y + my - pm.y }); G.d = d; return; }
        const dx = e.clientX - G.x0, dy = e.clientY - G.y0;
        if (!G.moved && Math.hypot(dx, dy) < 5) return;
        G.moved = true;
        if (drawing) {
          const a = norm(G.x0, G.y0), b = norm(e.clientX, e.clientY);
          if (tool === 'rect') { const x = r5(Math.min(a.x, b.x)), y = r5(Math.min(a.y, b.y)); setLive({ type: 'rect', x, y, w: r5(Math.max(a.x, b.x)) - x, h: r5(Math.max(a.y, b.y)) - y }); }
          else { if (!G.pts.length) G.pts.push(r5(a.x), r5(a.y)); if (G.pts.length < 598) G.pts.push(r5(b.x), r5(b.y)); setLive({ type: 'path', points: [...G.pts] }); }
        } else { userMoved.current = true; set({ ...G.v, x: G.v.x + dx, y: G.v.y + dy }); }
      }}
      onPointerUp={(e) => {
        const G = g.current; ptr.current.delete(e.pointerId); if (!G || ptr.current.size) return; g.current = null;
        if (live) { const ok = live.type === 'rect' ? live.w! > 0.004 && live.h! > 0.004 : (live.points?.length ?? 0) >= 4; if (ok) onAnchor(live); setLive(null); return; }
        if (!G.moved && !readOnly && tool === 'color') { const p = norm(e.clientX, e.clientY), hex = inside(p) ? sample(p) : null; if (hex) onColor?.({ type: 'point', x: r5(p.x), y: r5(p.y) }, hex); return; }
        if (!G.moved && !readOnly && (tool === 'pin' || drawing)) { const p = norm(e.clientX, e.clientY); if (inside(p)) onAnchor({ type: 'point', x: r5(p.x), y: r5(p.y) }); }
      }}
      onPointerLeave={() => setSwatch(null)}
      onPointerCancel={(e) => { ptr.current.delete(e.pointerId); g.current = null; setLive(null); }}
      onDoubleClick={(e) => { if (tool !== 'pan' && !readOnly) return; const { l, t } = size(); zoomAt(2, e.clientX - l, e.clientY - t, true); }}>
      <div className={cx('absolute top-0 left-0 origin-top-left', smooth && 'transition-transform duration-200 ease-out')} style={{ width: w, height: h, transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.s + ')', willChange: 'transform' }}>
        {!ready && <div className="absolute inset-0 animate-pulse-soft bg-white/10" aria-hidden />}
        <img src={src} alt={alt} draggable={false} width={w} height={h} className={cx('checker size-full transition-opacity duration-200', ready ? 'opacity-100' : 'opacity-0')} onLoad={() => { pixels.current = null; setReady(true); onLoad?.(); }} onError={onError} />
        <Marks threads={threads} selected={selected} live={live ?? draft} scale={view.s} w={w} h={h} />
      </div>
      {threads.map((t) => { const c = center(t.anchor); return c && <Pin key={t.id} t={t} x={view.x + c.x * w * view.s} y={view.y + c.y * h * view.s} smooth={smooth} on={selected === t.id} onSelect={onSelect} />; })}
      {swatch && tool === 'color' && <span aria-hidden className="num pointer-events-none absolute z-30 flex -translate-y-1/2 items-center gap-2 rounded-full bg-[#17181a] py-1 pr-3 pl-1 text-sm text-white shadow-pop" style={{ left: swatch.x + 18, top: swatch.y }}><span className="size-6 rounded-full border-2 border-white" style={{ background: swatch.hex }} />{swatch.hex}</span>}
      {draft && center(draft) && <span data-draft-pin className="pin animate-pin pointer-events-none absolute grid size-8 place-items-center border-2 border-white bg-mark text-on-mark shadow-pop" style={{ left: view.x + center(draft)!.x * w * view.s, top: view.y + center(draft)!.y * h * view.s, transform: 'translate(-2px,-100%)' }} aria-hidden>+</span>}
    </div>
  );
}
