'use client';
import { useEffect, useRef, useState } from 'react';
import { Columns2, Diff, Layers, Pause, Play, SplitSquareHorizontal, X } from 'lucide-react';
import { btn, cx, Notice } from '../ui/display';
import { useT } from '../i18n-client';
import { ImageStage, type View } from './stage-image';
import { mediaUrl, type RoomData } from './types';

type V = RoomData['versions'][number];
/** Two versions next to each other. Zoom is shared in relative terms, so different aspect ratios stay comparable. */
export function Compare({ room, onClose, bg }: { room: RoomData; onClose: () => void; bg: string }) {
  const t = useT(), list = room.versions.filter((v) => v.status === 'ready'), [a, setA] = useState(list[1]?.number ?? list[0].number), [b, setB] = useState(list[0].number), [mode, setMode] = useState<'side' | 'slide' | 'onion' | 'diff'>('side'), [cut, setCut] = useState(50), [view, setView] = useState<View | null>(null), [sync, setSync] = useState(true);
  const A = list.find((v) => v.number === a)!, B = list.find((v) => v.number === b)!, video = room.deliverable.kind === 'video', same = A.width && B.width ? Math.abs(A.width / A.height! - B.width / B.height!) < 0.01 : false;
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [onClose]);
  const pick = (v: number, set: (n: number) => void, label: string) => <label className="flex items-center gap-2 text-sm">{label}<select className="field w-auto py-1" value={v} onChange={(e) => set(Number(e.target.value))}>{list.map((x) => <option key={x.number} value={x.number}>v{x.number}</option>)}</select></label>;
  const stage = (v: V) => <ImageStage src={mediaUrl(v.assetId, 'preview', room.kind)} w={v.width ?? 1600} h={v.height ?? 1200} alt={room.deliverable.title + ' v' + v.number} threads={[]} selected={null} tool="pan" draft={null} bg={bg} readOnly onSelect={() => {}} onAnchor={() => {}} onError={() => {}} {...(sync && same ? { view: view ?? { s: 0.0001, x: 0, y: 0 }, onView: setView } : {})} />;
  return (
    <div role="dialog" aria-modal="true" aria-label={t('So sánh phiên bản')} className="animate-fade fixed inset-0 z-40 flex flex-col bg-surface">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-2">
        <p className="font-display text-lg font-semibold">{t('So sánh')}</p>{pick(a, setA, t('Trái'))}{pick(b, setB, t('Phải'))}
        {!video && <div role="radiogroup" aria-label={t('Cách so sánh')} className="flex rounded-md bg-sunken p-0.5"><button type="button" role="radio" aria-checked={mode === 'side'} onClick={() => setMode('side')} className={cx('flex min-h-8 items-center gap-1.5 rounded px-2.5 text-sm', mode === 'side' && 'bg-surface shadow-sm')}><Columns2 size={14} />{t('Cạnh nhau')}</button><button type="button" role="radio" aria-checked={mode === 'slide'} disabled={!same} title={same ? undefined : t('Hai bản khác tỉ lệ nên không chồng lên nhau được')} onClick={() => setMode('slide')} className={cx('flex min-h-8 items-center gap-1.5 rounded px-2.5 text-sm disabled:opacity-40', mode === 'slide' && 'bg-surface shadow-sm')}><SplitSquareHorizontal size={14} />{t('Thanh trượt')}</button>{([['onion', t('Chồng mờ'), Layers], ['diff', t('Điểm khác'), Diff]] as const).map(([k, l, I]) => <button key={k} type="button" role="radio" aria-checked={mode === k} disabled={!same} title={same ? undefined : t('Hai bản khác tỉ lệ nên không chồng lên nhau được')} onClick={() => setMode(k)} className={cx('flex min-h-8 items-center gap-1.5 rounded px-2.5 text-sm disabled:opacity-40', mode === k && 'bg-surface shadow-sm')}><I size={14} />{l}</button>)}</div>}
        {!video && mode === 'side' && same && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sync} onChange={(e) => setSync(e.target.checked)} className="size-4" />{t('Zoom cùng nhau')}</label>}
        <span className="flex-1" /><button type="button" className={btn('ghost', 'icon')} aria-label={t('Đóng so sánh')} onClick={onClose}><X size={18} /></button>
      </div>
      {video ? <VideoPair A={A} B={B} room={room} /> : mode === 'side' || !same ? (
        <div className="grid min-h-0 flex-1 grid-rows-2 gap-px bg-line sm:grid-cols-2 sm:grid-rows-1">{[A, B].map((v, i) => <div key={i + '-' + v.number} className="relative min-h-0">{stage(v)}<span className="absolute top-2 left-2 rounded bg-black/70 px-2 py-0.5 text-sm font-semibold text-white">v{v.number}</span></div>)}</div>
      ) : mode === 'onion' || mode === 'diff' ? (
        <div className="relative flex min-h-0 flex-1 flex-col" style={{ background: mode === 'diff' ? '#000' : bg }}>
          <div className="relative m-4 min-h-0 flex-1 sm:m-8" style={{ isolation: 'isolate', filter: mode === 'diff' ? 'brightness(' + (1 + cut / 12) + ')' : undefined }}>{[A, B].map((v, i) => <img key={i} src={mediaUrl(v.assetId, 'preview', room.kind)} alt={'v' + v.number} draggable={false} className="absolute inset-0 size-full object-contain" style={i ? (mode === 'diff' ? { mixBlendMode: 'difference' } : { opacity: cut / 100 }) : {}} />)}</div>
          <div className="flex items-center gap-3 bg-surface px-4 py-2 text-sm"><span>{mode === 'diff' ? t('Làm rõ') : 'v' + A.number}</span><input type="range" min={0} max={100} value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label={mode === 'diff' ? t('Làm rõ điểm khác') : t('Độ mờ bản sau')} className="flex-1" /><span>{mode === 'diff' ? t('Đen nghĩa là giống nhau') : 'v' + B.number}</span></div>
        </div>
      ) : (
        <div className="relative min-h-0 flex-1" style={{ background: bg }}>
          <div className="absolute inset-4 sm:inset-8">{[A, B].map((v, i) => <img key={i} src={mediaUrl(v.assetId, 'preview', room.kind)} alt={'v' + v.number} draggable={false} className="absolute inset-0 size-full object-contain" style={i ? { clipPath: 'inset(0 0 0 ' + cut + '%)' } : { clipPath: 'inset(0 ' + (100 - cut) + '% 0 0)' }} />)}<div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/.4)]" style={{ left: cut + '%' }}><span className="absolute top-1/2 left-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black shadow-pop"><SplitSquareHorizontal size={18} /></span></div><input type="range" min={0} max={100} step={0.5} value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label={t('Vị trí thanh so sánh')} className="absolute inset-0 size-full cursor-ew-resize opacity-0" /></div>
        </div>
      )}
    </div>
  );
}
function VideoPair({ A, B, room }: { A: V; B: V; room: RoomData }) {
  const t = useT(), l = useRef<HTMLVideoElement>(null), r = useRef<HTMLVideoElement>(null), [play, setPlay] = useState(false), [pos, setPos] = useState(0), [dur, setDur] = useState(1), [link, setLink] = useState(true);
  const both = () => [l.current, r.current].filter(Boolean) as HTMLVideoElement[];
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#17181a] text-white">
      <div className="grid min-h-0 flex-1 grid-rows-2 gap-1 sm:grid-cols-2 sm:grid-rows-1">{[[A, l], [B, r]].map(([v, ref]: any, i) => <div key={i} className="relative min-h-0"><video ref={ref} src={mediaUrl(v.assetId, 'stream', room.kind)} playsInline muted={i === 0} preload="metadata" controls={!link} className="size-full object-contain" onLoadedMetadata={(e) => { const n = e.currentTarget.duration; if (Number.isFinite(n)) setDur((d) => Math.max(d, n)); }} onTimeUpdate={(e) => i === 1 && setPos(e.currentTarget.currentTime)} onPause={() => i === 1 && setPlay(false)} /><span className="absolute top-2 left-2 rounded bg-black/70 px-2 py-0.5 text-sm font-semibold">v{v.number}</span></div>)}</div>
      <div className="flex flex-wrap items-center gap-3 p-3">
        <button type="button" disabled={!link} aria-label={play ? t('Tạm dừng') : t('Phát')} className="grid size-10 place-items-center rounded-md hover:bg-white/10 disabled:opacity-40" onClick={() => { const p = !play; setPlay(p); both().forEach((x) => (p ? void x.play().catch(() => {}) : x.pause())); }}>{play ? <Pause size={20} /> : <Play size={20} />}</button>
        <input type="range" min={0} max={dur} step={0.02} value={pos} disabled={!link} aria-label={t('Vị trí phát')} className="min-w-32 flex-1 accent-white" onChange={(e) => { const x = Number(e.target.value); setPos(x); both().forEach((v) => { v.currentTime = Math.min(x, v.duration || x); }); }} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} className="size-4" />{t('Tua cùng nhau')}</label>
        <p className="w-full text-xs text-white/60">{t('Tua cùng thời điểm, không tự khớp nội dung khi hai bản dựng khác nhau.')}</p>
      </div>
    </div>
  );
}
export { Notice };
