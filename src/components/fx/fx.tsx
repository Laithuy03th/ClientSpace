'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { btn, cx } from '../ui/display';
import { useT } from '../i18n-client';

/** Decoration is on unless the system asks for less motion or the visitor switched it off here. */
export const fxOn = () => typeof window !== 'undefined' && document.documentElement.dataset.fx !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const EVT = 'cs-fx';
export function FxInit() {
  useEffect(() => { try { if (localStorage.getItem('cs_fx') === 'off') { document.documentElement.dataset.fx = 'off'; dispatchEvent(new Event(EVT)); } } catch { /* storage blocked: keep the default */ } }, []);
  return null;
}
export function setFx(on: boolean) {
  if (on) delete document.documentElement.dataset.fx; else document.documentElement.dataset.fx = 'off';
  try { if (on) localStorage.removeItem('cs_fx'); else localStorage.setItem('cs_fx', 'off'); } catch { /* not kept, still applied now */ }
  dispatchEvent(new Event(EVT));
}
export function useFx() {
  const [on, set] = useState(false);
  useEffect(() => { const f = () => set(fxOn()); f(); const m = matchMedia('(prefers-reduced-motion: reduce)'); addEventListener(EVT, f); m.addEventListener('change', f); return () => { removeEventListener(EVT, f); m.removeEventListener('change', f); }; }, []);
  return on;
}
export function FxToggle({ className }: { className?: string }) {
  const t = useT(), on = useFx();
  return <button type="button" aria-pressed={on} className={btn('ghost', 'sm', className)} onClick={() => setFx(document.documentElement.dataset.fx === 'off')}><Sparkles size={15} aria-hidden />{on ? t('Tắt hiệu ứng') : t('Bật hiệu ứng')}</button>;
}

interface P { x: number; y: number; s: number; v: number; a: number; w: number; p: number; c: string; leaf: boolean }
/** Falling leaves and fireflies on one small canvas. Stops when off screen, in a hidden tab, or switched off. */
export function Leaves({ n = 22, fireflies = 18, tone = 'dark', className }: { n?: number; fireflies?: number; tone?: 'dark' | 'light'; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), on = useFx();
  useEffect(() => {
    const c = ref.current, g = c?.getContext('2d'); if (!c || !g || !on) return;
    const C = tone === 'dark' ? ['#8cc152', '#cfe8a0', '#57b57f', '#a3e635'] : ['#2f8a58', '#57b57f', '#8cc152', '#0b7a45'];
    let w = 0, h = 0, raf = 0, last = 0, seen = true, ps: P[] = [];
    const r = Math.random, fit = () => { const d = Math.min(2, devicePixelRatio || 1); w = c.clientWidth; h = c.clientHeight; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); };
    const mk = (leaf: boolean, anywhere = true): P => ({ x: r() * w, y: anywhere ? r() * h : -30, s: leaf ? 0.35 + r() * 0.6 : 1 + r() * 2.2, v: leaf ? 14 + r() * 26 : 5 + r() * 9, a: r() * 7, w: 10 + r() * 26, p: r() * 7, c: C[Math.floor(r() * C.length)], leaf });
    fit(); const k = w < 700 ? 0.5 : 1; ps = [...Array.from({ length: Math.round(n * k) }, () => mk(true)), ...Array.from({ length: Math.round(fireflies * k) }, () => mk(false))];
    const draw = (now: number) => {
      raf = 0; const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; g.clearRect(0, 0, w, h);
      for (const q of ps) {
        q.p += dt;
        if (q.leaf) {
          q.y += q.v * dt; q.a += dt * 0.9; const x = q.x + Math.sin(q.p * 0.9) * q.w; if (q.y > h + 40) Object.assign(q, mk(true, false));
          g.save(); g.translate(x, q.y); g.rotate(q.a); g.scale(q.s, q.s * (0.55 + 0.45 * Math.abs(Math.sin(q.p * 1.3)))); g.globalAlpha = tone === 'dark' ? 0.62 : 0.5; g.fillStyle = q.c; g.beginPath(); g.moveTo(0, 20); g.quadraticCurveTo(22, -2, 0, -28); g.quadraticCurveTo(-22, -2, 0, 20); g.fill(); g.restore();
        } else {
          q.y -= q.v * dt; if (q.y < -10) { q.y = h + 10; q.x = r() * w; } const al = 0.25 + 0.75 * Math.abs(Math.sin(q.p * 1.4)), x = q.x + Math.sin(q.p * 0.7) * 18, R = q.s * 6;
          const gr = g.createRadialGradient(x, q.y, 0, x, q.y, R); gr.addColorStop(0, tone === 'dark' ? 'rgba(234,255,154,' + al + ')' : 'rgba(163,230,53,' + al * 0.7 + ')'); gr.addColorStop(1, 'rgba(163,230,53,0)'); g.fillStyle = gr; g.fillRect(x - R, q.y - R, R * 2, R * 2);
        }
      }
      go();
    };
    const go = () => { if (!raf && seen && document.visibilityState === 'visible') raf = requestAnimationFrame(draw); };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; go(); }), ro = new ResizeObserver(fit); io.observe(c); ro.observe(c); document.addEventListener('visibilitychange', go); go();
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', go); g.clearRect(0, 0, w, h); };
  }, [on, n, fireflies, tone]);
  return <canvas ref={ref} aria-hidden className={cx('pointer-events-none absolute inset-0 size-full', className)} />;
}
/** A muted loop behind content. Shows only its poster when effects are off or the connection asks to save data. */
export function LoopVideo({ src, poster, className }: { src: string; poster: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null), on = useFx(), [load, setLoad] = useState(false);
  useEffect(() => { const v = ref.current; if (!v) return; const slow = !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData; if (!on || slow) { v.pause(); return; } setLoad(true); const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) void v.play().catch(() => {}); else v.pause(); }); io.observe(v); return () => io.disconnect(); }, [on, load]);
  return <video ref={ref} aria-hidden tabIndex={-1} muted loop playsInline disablePictureInPicture preload="none" poster={poster} src={load ? src : undefined} className={cx('pointer-events-none absolute inset-0 size-full object-cover', className)} />;
}
export function Twinkles({ n = 14, className }: { n?: number; className?: string }) {
  return <span aria-hidden className={cx('pointer-events-none absolute inset-0', className)}>{Array.from({ length: n }, (_, i) => <svg key={i} viewBox="0 0 24 24" width={8 + ((i * 7) % 12)} className="twinkle absolute fill-current" style={{ left: ((i * 61 + 7) % 97) + '%', top: ((i * 37 + 11) % 91) + '%', '--tw': 2.2 + ((i * 13) % 20) / 10 + 's', '--td': -((i * 17) % 30) / 10 + 's' } as React.CSSProperties}><path d="M12 0c1 8 4 11 12 12-8 1-11 4-12 12-1-8-4-11-12-12 8-1 11-4 12-12Z" /></svg>)}</span>;
}
/** Tilts a card a few degrees towards the pointer. */
export function Tilt({ children, className, max = 7 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  return <div ref={ref} className={className} style={{ transformStyle: 'preserve-3d', transition: 'transform .25s var(--ease-out)' }} onPointerMove={(e) => { if (e.pointerType !== 'mouse' || !fxOn()) return; const b = ref.current!.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5; ref.current!.style.transform = `perspective(1100px) rotateY(${x * max}deg) rotateX(${-y * max}deg)`; }} onPointerLeave={() => { ref.current!.style.transform = ''; }}>{children}</div>;
}
/** Counts up once when it first appears. The server sends the real number, so nothing depends on the animation. */
export function CountUp({ value }: { value: number }) {
  const [n, set] = useState(value), ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!fxOn() || value < 2 || !ref.current) { set(value); return; }
    let raf = 0; const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect(); const t0 = performance.now(); const f = (t: number) => { const k = Math.min(1, (t - t0) / 900); set(Math.round(value * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); });
    io.observe(ref.current); return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);
  return <span ref={ref} className="tabular-nums">{n}</span>;
}
/** A burst of leaves, for the moment a version is approved. */
export function leafBurst() {
  if (!fxOn()) return;
  const c = document.createElement('canvas'), g = c.getContext('2d'); if (!g) return;
  c.setAttribute('aria-hidden', 'true'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:95;pointer-events:none'; document.body.append(c);
  const W = (c.width = innerWidth), H = (c.height = innerHeight), C = ['#a3e635', '#57b57f', '#0b7a45', '#ffd166', '#cfe8a0'], t0 = performance.now();
  const ps = Array.from({ length: 130 }, (_, i) => { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 420 + Math.random() * 760; return { x: W / 2, y: H * 0.72, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: Math.random() * 7, s: 0.5 + Math.random() * 0.8, c: C[i % C.length] }; });
  let last = t0; const f = (t: number) => { const dt = Math.min(0.04, (t - last) / 1000), k = (t - t0) / 2600; last = t; g.clearRect(0, 0, W, H); g.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.6) / 0.4); for (const q of ps) { q.vy += 780 * dt; q.vx *= 0.985; q.x += q.vx * dt; q.y += q.vy * dt; q.a += dt * 6; g.save(); g.translate(q.x, q.y); g.rotate(q.a); g.scale(q.s, q.s * Math.abs(Math.sin(q.a))); g.fillStyle = q.c; g.beginPath(); g.moveTo(0, 18); g.quadraticCurveTo(18, -2, 0, -24); g.quadraticCurveTo(-18, -2, 0, 18); g.fill(); g.restore(); } if (k < 1) requestAnimationFrame(f); else c.remove(); };
  requestAnimationFrame(f);
}
