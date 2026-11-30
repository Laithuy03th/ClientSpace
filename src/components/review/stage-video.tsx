'use client';
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Lock, Maximize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { btn, cx } from '../ui/display';
import { Menu, MenuItem } from '../ui/overlay';
import { fmtTimecode } from '@/lib/time';
import { useT } from '../i18n-client';
import { Marks, Pin } from './marks';
import { center, type Anchor, type RThread, type Tool } from './types';

export interface VideoHandle { toggle: () => void; seek: (ms: number, play?: boolean) => void; step: (dir: 1 | -1) => void; now: () => number; pause: () => void; focus: (a: Anchor) => void; duration: () => number }
interface P { src: string; accessUrl: string; w: number; h: number; durationMs: number | null; threads: RThread[]; selected: string | null; tool: Tool; draft: Anchor | null; bg: string; cues?: { startMs: number; endMs: number; text: string }[] | null; onSelect: (id: string) => void; onAnchor: (a: Anchor) => void; onTime?: (ms: number) => void; ref?: Ref<VideoHandle>; readOnly?: boolean; onPlayState?: (p: boolean) => void; poster?: string }
const STEP = 1000 / 30;
/** Markers closer than 2.2% of the bar share one button so each stays reachable by touch. */
function cluster(ts: RThread[], dur: number) {
  const a = ts.filter((t) => t.anchor.tMs != null).sort((x, y) => x.anchor.tMs! - y.anchor.tMs!), out: { at: number; items: RThread[] }[] = [];
  for (const t of a) { const at = t.anchor.tMs! / dur, last = out[out.length - 1]; if (last && at - last.at < 0.022) last.items.push(t); else out.push({ at, items: [t] }); }
  return out;
}
export function VideoStage({ src, accessUrl, w, h, durationMs, threads, selected, tool, draft, bg, cues, onSelect, onAnchor, onTime, ref, readOnly, onPlayState, poster }: P) {
  const t = useT(), v = useRef<HTMLVideoElement>(null), box = useRef<HTMLDivElement>(null), wrap = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(0), [dur, setDur] = useState(durationMs ?? 0), [playing, setPlaying] = useState(false), [muted, setMuted] = useState(false), [vol, setVol] = useState(1), [rate, setRate] = useState(1), [err, setErr] = useState<{ kind: 'codec' | 'network' | 'denied'; text: string } | null>(null), [rect, setRect] = useState({ l: 0, t: 0, w: 1, h: 1 }), [live, setLive] = useState<Anchor | null>(null), [buffering, setBuf] = useState(false), [bust, setBust] = useState(0);
  const D = dur || 1, tries = useRef(0), keep = useRef(0), g = useRef<{ x: number; y: number; moved: boolean; pts: number[] } | null>(null);
  // The picture rectangle inside the stage (letterbox/pillarbox removed); annotations live in this rectangle only.
  useLayoutEffect(() => {
    const f = () => { const b = box.current!.getBoundingClientRect(), k = Math.min(b.width / w, b.height / h); setRect({ l: (b.width - w * k) / 2, t: (b.height - h * k) / 2, w: w * k, h: h * k }); };
    f(); const ro = new ResizeObserver(f); ro.observe(box.current!); return () => ro.disconnect();
  }, [w, h]);
  const seek = useCallback((ms: number, play?: boolean) => { const e = v.current; if (!e) return; e.currentTime = Math.max(0, Math.min(ms, D)) / 1000; setNow(ms); if (play === true) void e.play().catch(() => {}); if (play === false) e.pause(); }, [D]);
  const toggle = useCallback(() => { const e = v.current; if (!e) return; if (e.paused) void e.play().catch(() => {}); else e.pause(); }, []);
  const step = useCallback((d: 1 | -1) => { v.current?.pause(); seek((v.current?.currentTime ?? 0) * 1000 + d * STEP); }, [seek]);
  useImperativeHandle(ref, () => ({ toggle, seek, step, now: () => Math.round((v.current?.currentTime ?? 0) * 1000), pause: () => v.current?.pause(), duration: () => D, focus: (a) => { if (a.tMs != null) seek(a.tMs, false); } }), [toggle, seek, step, D]);
  useEffect(() => { let id = 0; const f = () => { const e = v.current; if (e && !e.paused) { const ms = e.currentTime * 1000; setNow(ms); onTime?.(ms); } id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id); }, [onTime]);
  /** Expired link, network cut or codec problem? Ask the server whether we may still watch, then resume in place. */
  const recover = useCallback(async () => {
    const e = v.current!, code = e.error?.code; keep.current = e.currentTime || keep.current;
    if (!navigator.onLine) { setErr({ kind: 'network', text: t('Mất mạng. Video sẽ tiếp tục từ chỗ đang xem khi có mạng lại.') }); return; }
    const r = await fetch(accessUrl, { cache: 'no-store' }).catch(() => null);
    if (r && [401, 403, 404].includes(r.status)) { setErr({ kind: 'denied', text: t('Bạn không còn quyền xem video này.') }); return; }
    if (r?.ok && tries.current < 3 && (code !== 4 || keep.current > 0 || tries.current === 0)) { tries.current++; setBust((n) => n + 1); return; }
    setErr(code === 4 || code === 3 ? { kind: 'codec', text: t('Trình duyệt này không phát được định dạng video. Thử Chrome, Edge hoặc Safari mới.') } : { kind: 'network', text: t('Không tải được video.') });
  }, [accessUrl, t]);
  useEffect(() => { const f = () => { if (err?.kind === 'network') { tries.current = 0; setErr(null); setBust((n) => n + 1); } }; addEventListener('online', f); return () => removeEventListener('online', f); }, [err]);
  const url = src + (bust ? '&n=' + bust : '');
  const norm = (e: React.PointerEvent) => { const b = box.current!.getBoundingClientRect(); return { x: (e.clientX - b.left - rect.l) / rect.w, y: (e.clientY - b.top - rect.t) / rect.h }; };
  const c01 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1e5) / 1e5, at = () => Math.round((v.current?.currentTime ?? 0) * 1000);
  const annotate = !readOnly && tool !== 'pan';
  const frames = threads.filter((x) => x.anchor.type === 'frame' && (x.id === selected || Math.abs(x.anchor.tMs! - now) < 400));
  const cue = cues?.find((c) => now >= c.startMs && now < c.endMs), clusters = cluster(threads, D);
  const color = (x: RThread) => (x.visibility === 'internal' ? 'bg-[#6a3fc4]' : x.status === 'resolved' ? 'bg-[#0f7048]' : 'bg-[#c8380f]');
  return (
    <div ref={wrap} className="flex size-full flex-col" style={{ background: bg }}>
      <div ref={box} className={cx('relative min-h-0 flex-1 overflow-hidden', annotate ? 'cursor-crosshair touch-none' : 'cursor-pointer')}
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button')) return; if (annotate) { v.current?.pause(); e.currentTarget.setPointerCapture(e.pointerId); const p = norm(e); g.current = { ...p, moved: false, pts: [] }; } }}
        onPointerMove={(e) => { const G = g.current; if (!G) return; const p = norm(e); if (Math.hypot(p.x - G.x, p.y - G.y) < 0.008 && !G.moved) return; G.moved = true; const base = { type: 'frame' as const, tMs: at() }; if (tool === 'draw') { if (!G.pts.length) G.pts.push(c01(G.x), c01(G.y)); if (G.pts.length < 598) G.pts.push(c01(p.x), c01(p.y)); setLive({ ...base, shape: 'path', points: [...G.pts] }); } else { const x = c01(Math.min(G.x, p.x)), y = c01(Math.min(G.y, p.y)); setLive({ ...base, shape: 'rect', x, y, w: c01(Math.max(G.x, p.x)) - x, h: c01(Math.max(G.y, p.y)) - y }); } }}
        onPointerUp={(e) => { const G = g.current; g.current = null; if (!G) return; if (live) { onAnchor(live); setLive(null); return; } const p = norm(e); if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) onAnchor({ type: 'frame', shape: 'point', tMs: at(), x: c01(p.x), y: c01(p.y) }); }}
        onClick={(e) => { if (!annotate && !(e.target as HTMLElement).closest('button')) toggle(); }}>
        <video key={bust} ref={v} src={url} poster={poster} playsInline preload="metadata" className="absolute" style={{ left: rect.l, top: rect.t, width: rect.w, height: rect.h }} aria-label={t('Video đang xem')}
          onLoadedMetadata={(e) => { const x = e.currentTarget; if (Number.isFinite(x.duration) && x.duration > 0) setDur(x.duration * 1000); x.playbackRate = rate; x.volume = vol; x.muted = muted; if (keep.current) x.currentTime = keep.current; setErr(null); }}
          onPlay={() => { setPlaying(true); onPlayState?.(true); }} onPause={() => { setPlaying(false); onPlayState?.(false); }} onTimeUpdate={(e) => { const ms = e.currentTarget.currentTime * 1000; setNow(ms); onTime?.(ms); if (e.currentTarget.currentTime > 0) keep.current = e.currentTarget.currentTime; }} onWaiting={() => setBuf(true)} onPlaying={() => { setBuf(false); tries.current = 0; }} onCanPlay={() => setBuf(false)} onError={() => void recover()} />
        <div className="pointer-events-none absolute" style={{ left: rect.l, top: rect.t, width: rect.w, height: rect.h }}><Marks threads={frames} selected={selected} live={live ?? (draft?.type === 'frame' ? draft : null)} scale={1} w={rect.w} h={rect.h} /></div>
        {frames.map((x) => { const c = center(x.anchor); return c && <Pin key={x.id} t={x} x={rect.l + c.x * rect.w} y={rect.t + c.y * rect.h} on={x.id === selected} onSelect={onSelect} />; })}
        {cue && <p className="pointer-events-none absolute inset-x-6 bottom-5 text-center text-lg font-semibold whitespace-pre-line text-white [text-shadow:0_1px_4px_#000,0_0_2px_#000]">{cue.text}</p>}
        {buffering && playing && <div className="pointer-events-none absolute inset-0 grid place-items-center"><span className="size-10 animate-spin rounded-full border-4 border-white/30 border-t-white" /></div>}
        {!playing && !annotate && !err && <span className="pointer-events-none absolute inset-0 grid place-items-center"><span className="grid size-16 place-items-center rounded-full bg-black/60 text-white"><Play size={28} className="ml-1" fill="currentColor" /></span></span>}
        {err && <div role="alert" className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center text-white"><div><AlertTriangle className="mx-auto mb-3" /><p className="max-w-sm">{err.text}</p>{err.kind !== 'denied' && <button type="button" className={btn('soft', 'md', 'mt-4')} onClick={() => { tries.current = 0; setErr(null); setBust((n) => n + 1); }}><RotateCcw size={16} />{t('Thử lại')}</button>}</div></div>}
      </div>
      <div className="flex-none bg-[#17181a] px-3 pt-2 pb-2 text-white sm:px-4">
        <div className="relative mb-1 h-9">
          <input type="range" min={0} max={D} step={10} value={Math.min(now, D)} onChange={(e) => seek(Number(e.target.value))} aria-label={t('Vị trí phát')} aria-valuetext={fmtTimecode(now)} className="absolute inset-x-0 bottom-1 z-0 h-5 w-full cursor-pointer accent-white" />
          {threads.filter((x) => x.anchor.type === 'range').map((x) => <span key={x.id} aria-hidden className={cx('pointer-events-none absolute bottom-0 h-1 rounded-full', color(x), x.id === selected ? 'opacity-100' : 'opacity-60')} style={{ left: (x.anchor.tMs! / D) * 100 + '%', width: ((x.anchor.endMs! - x.anchor.tMs!) / D) * 100 + '%' }} />)}
          {draft?.tMs != null && <span aria-hidden className="pointer-events-none absolute bottom-0 h-1 rounded-full bg-[#ff7a52]" style={{ left: (draft.tMs / D) * 100 + '%', width: Math.max(0.6, (((draft.endMs ?? draft.tMs) - draft.tMs) / D) * 100) + '%' }} />}
          {clusters.map((c) => c.items.length === 1
            ? <button key={c.items[0].id} type="button" onClick={() => onSelect(c.items[0].id)} aria-label={'Góp ý ' + c.items[0].number + ' tại ' + fmtTimecode(c.items[0].anchor.tMs!)} aria-pressed={selected === c.items[0].id} className={cx('pin absolute top-0 z-10 grid size-5 -translate-x-0.5 place-items-center text-[10px] font-bold before:absolute before:-inset-1.5', color(c.items[0]), selected === c.items[0].id && 'ring-2 ring-white')} style={{ left: c.at * 100 + '%' }}>{c.items[0].visibility === 'internal' ? <Lock size={9} /> : c.items[0].number}</button>
            : <Menu key={'c' + c.at} align="start" trigger={<button type="button" aria-label={c.items.length + ' góp ý gần nhau'} className={cx('pin absolute top-0 z-10 h-5 min-w-6 -translate-x-0.5 bg-white px-1 text-[10px] font-bold text-black before:absolute before:-inset-1.5', c.items.some((x) => x.id === selected) && 'ring-2 ring-mark')} style={{ left: c.at * 100 + '%' }}>{c.items.length}</button>}>{c.items.map((x) => <MenuItem key={x.id} onSelect={() => onSelect(x.id)}><span className="num">{fmtTimecode(x.anchor.tMs!)}</span> #{x.number} <span className="max-w-48 truncate">{x.comments[0]?.body}</span></MenuItem>)}</Menu>)}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" className="press grid size-10 place-items-center rounded-md hover:bg-white/10" onClick={toggle} aria-label={playing ? t('Tạm dừng') : t('Phát')}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
          <button type="button" className="press grid size-9 place-items-center rounded-md hover:bg-white/10" onClick={() => step(-1)} aria-label={t('Lùi một khung (ước tính 1/30 giây)')} title={t('Lùi một khung (ước tính 1/30 giây)')}><ChevronLeft size={18} /></button>
          <button type="button" className="press grid size-9 place-items-center rounded-md hover:bg-white/10" onClick={() => step(1)} aria-label={t('Tới một khung (ước tính 1/30 giây)')} title={t('Tới một khung (ước tính 1/30 giây)')}><ChevronRight size={18} /></button>
          <span className="num mx-1 text-sm" data-testid="timecode">{fmtTimecode(now)} <span className="text-white/60">/ {fmtTimecode(dur)}</span></span>
          <span className="flex-1" />
          <select aria-label={t('Tốc độ phát')} value={rate} onChange={(e) => { const r = Number(e.target.value); setRate(r); if (v.current) v.current.playbackRate = r; }} className="h-9 rounded-md bg-transparent px-1 text-sm [&>option]:text-black">{[0.25, 0.5, 1, 1.5, 2].map((r) => <option key={r} value={r}>{r}×</option>)}</select>
          <button type="button" className="press grid size-9 place-items-center rounded-md hover:bg-white/10" onClick={() => { const m = !muted; setMuted(m); if (v.current) v.current.muted = m; }} aria-label={muted ? t('Bật tiếng') : t('Tắt tiếng')}>{muted || !vol ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
          <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : vol} aria-label={t('Âm lượng')} className="hidden w-20 accent-white sm:block" onChange={(e) => { const x = Number(e.target.value); setVol(x); setMuted(false); if (v.current) { v.current.volume = x; v.current.muted = false; } }} />
          <button type="button" className="press grid size-9 place-items-center rounded-md hover:bg-white/10" aria-label={t('Toàn màn hình')} onClick={() => { const e = wrap.current!; if (document.fullscreenElement) void document.exitFullscreen(); else if (e.requestFullscreen) void e.requestFullscreen(); else (v.current as any)?.webkitEnterFullscreen?.(); }}><Maximize size={18} /></button>
        </div>
      </div>
    </div>
  );
}
