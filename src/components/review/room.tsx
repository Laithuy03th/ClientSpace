'use client';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { preload } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ClipboardCheck, AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronUp, Columns2, Hand, Keyboard, Lamp, Lock, MapPin, Maximize2, MessageSquarePlus, Minus, Pencil, Pipette, Plus, RectangleHorizontal, Sun } from 'lucide-react';
import { leafBurst } from '../fx/fx';
import { Badge, btn, cx, Empty, Status } from '../ui/display';
import { Dialog, Menu, MenuItem, Tip } from '../ui/overlay';
import { toast } from '../ui/toast';
import { newOp } from '../ui/form';
import { useLocale, useT } from '../i18n-client';
import { fmtDateTime } from '@/lib/time';
import { createThreadAction } from '@/modules/proofing/actions';
import { ImageStage, type StageHandle } from './stage-image';
import { VideoStage, type VideoHandle } from './stage-video';
import { Composer, FilterBar, NoThreads, Thread, useAct, type Filter } from './panel';
import { CyclePanel, DecisionButtons, Stamp, decidable } from './decision';
import { Compare } from './compare';
import { InContext } from './in-context';
import { PdfStage } from './stage-pdf';
import { mediaUrl, type Anchor, type Draft, type RoomData, type Tool } from './types';

const BGS = { dark: '#2b2d2f', mid: '#8b8f93', light: '#eceded' } as const;
const WIDE = '(min-width: 1024px)';
const subWide = (f: () => void) => { const m = matchMedia(WIDE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); };
/** The panel exists once: as a column on wide screens, as a sheet otherwise. */
const useWide = () => useSyncExternalStore(subWide, () => matchMedia(WIDE).matches, () => true);
type Tab = 'feedback' | 'versions' | 'review';
function ToolBtn({ on, set, icon, label }: { on: boolean; set: () => void; icon: ReactNode; label: string }) {
  return <Tip label={label}><button type="button" aria-label={label} aria-pressed={on} onClick={set} className={cx('press grid size-10 place-items-center rounded-md', on ? 'bg-white text-black' : 'text-white hover:bg-white/15')}>{icon}</button></Tip>;
}
export function ReviewRoom({ initial, who, back, evidenceHref, tools, versionExtra, canCompare, taskBase }: { initial: RoomData; who: string; back: { href: string; label: string }; evidenceHref?: string; tools?: ReactNode; versionExtra?: ReactNode; canCompare: boolean; taskBase?: string }) {
  const t = useT(), wide = useWide(), { locale, tz } = useLocale(), router = useRouter(), path = usePathname(), sp = useSearchParams();
  const [room, setRoom] = useState(initial), [sel, setSel] = useState<string | null>(sp.get('thread')), [tool, setTool] = useState<Tool>('pan'), [draft, setDraftState] = useState<Draft | null>(null), [bg, setBg] = useState<keyof typeof BGS>('dark'), [tab, setTab] = useState<Tab>('feedback'), [sheet, setSheet] = useState(false), [f, setF] = useState<Filter>({ status: sp.get('thread') ? 'all' : 'open', author: '', vis: 'all' }), [help, setHelp] = useState(false), [cmp, setCmp] = useState(false), [scene, setScene] = useState(false), [stamp, setStamp] = useState(false), [scale, setScale] = useState(0), [broken, setBroken] = useState(false), [gone, setGone] = useState(false), [bust, setBust] = useState(0);
  const img = useRef<StageHandle>(null), vid = useRef<VideoHandle>(null), v = room.version, isVideo = room.deliverable.kind === 'video', isPdf = room.deliverable.kind === 'raw' && v?.format === 'pdf', slug = who.split(':')[1] ?? '';
  // Sent with the HTML, so the artwork starts loading before the scripts do.
  if (v?.assetId && v.status === 'ready' && room.deliverable.kind === 'image') preload(mediaUrl(v.assetId, 'preview', room.kind), { as: 'image', fetchPriority: 'high' });
  useEffect(() => { setRoom(initial); setBroken(false); }, [initial]);
  const key = 'cs-draft:' + room.deliverable.id + ':' + (v?.number ?? 0);
  // An unsent comment survives reloads, expired links and dropped connections.
  const setDraft = useCallback((d: Draft | null) => { setDraftState(d); try { if (d) sessionStorage.setItem(key, JSON.stringify({ ...d, voice: null })); else sessionStorage.removeItem(key); } catch { /* private mode */ } }, [key]);
  useEffect(() => { try { const s = sessionStorage.getItem(key); const d = s ? (JSON.parse(s) as Draft) : null; setDraftState(d?.body ? d : null); if (d?.body) { setTab('feedback'); setSheet(true); } } catch { /* ignore */ } }, [key]);
  useEffect(() => { if (matchMedia('(pointer: fine)').matches && initial.canComment && initial.deliverable.kind === 'image') setTool('pin'); }, [initial.canComment, initial.deliverable.kind]);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/review/' + initial.deliverable.id + '/feed?who=' + encodeURIComponent(who) + '&v=' + (initial.version?.number ?? ''), { cache: 'no-store' });
      if ([401, 403, 404].includes(r.status)) { setGone(true); return; }
      if (!r.ok) return;
      const d = (await r.json()).data as RoomData;
      setRoom((p) => { if (d.deliverable.publishedNumber > p.deliverable.publishedNumber && d.deliverable.publishedNumber > (p.version?.number ?? 0)) toast.info(t('Đã có bản v{n}', { n: d.deliverable.publishedNumber }), t('Bạn vẫn đang xem v{n}.', { n: p.version?.number ?? 0 }), { label: t('Xem bản mới'), run: () => router.push(path + '?v=' + d.deliverable.publishedNumber) }); return d; });
    } catch { /* offline: keep what is on screen */ }
  }, [initial.deliverable.id, initial.version?.number, who, t, router, path]);
  useEffect(() => { if (gone) return; const id = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 8000); return () => clearInterval(id); }, [refresh, gone]);
  // Pings make changes by others appear at once; the 8 s poll above still covers missed pings and revoked access.
  useEffect(() => {
    if (gone || typeof EventSource === 'undefined') return;
    let es: EventSource | null = null, wait: ReturnType<typeof setTimeout> | null = null;
    const open = () => { if (es || document.visibilityState !== 'visible') return; es = new EventSource('/api/review/' + initial.deliverable.id + '/live?who=' + encodeURIComponent(who)); es.onmessage = () => { wait ??= setTimeout(() => { wait = null; void refresh(); }, 120); }; };
    const vis = () => { if (document.visibilityState === 'visible') { open(); void refresh(); } else { es?.close(); es = null; } };
    open(); void refresh(); document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); es?.close(); if (wait) clearTimeout(wait); };
  }, [gone, initial.deliverable.id, who, refresh]);
  const [pending, run] = useAct(who, () => void refresh());
  const member = room.kind === 'member';
  const shown = useMemo(() => room.threads.filter((x) => (f.status === 'all' || x.status === f.status) && (!f.author || x.author === f.author) && (f.vis === 'all' || x.visibility === f.vis)), [room.threads, f]);
  const start = useCallback((a: Anchor, add = '') => { setDraft({ anchor: a, voice: draft?.voice ?? null, body: [draft?.body ?? '', add].filter(Boolean).join(' ') + (add ? ' ' : ''), visibility: draft?.visibility ?? (member && !v?.published ? 'internal' : member ? 'client' : 'client'), important: draft?.important ?? false, op: draft?.op ?? newOp(), mentions: draft?.mentions ?? [] }); setTab('feedback'); setSheet(true); setSel(null); vid.current?.pause(); }, [draft, member, v?.published, setDraft]);
  const select = useCallback((id: string) => { const th = room.threads.find((x) => x.id === id); setSel((s) => (s === id ? s : id)); setTab('feedback'); if (th) { img.current?.focus(th.anchor); vid.current?.focus(th.anchor); if (f.status !== 'all' && th.status !== f.status) setF({ ...f, status: 'all' }); } if (window.innerWidth < 1024) setSheet(true); }, [room.threads, f]);
  // Deep link: wait for the artwork, then bring the thread into view once.
  const linked = useRef(false);
  const onReady = useCallback(() => { if (linked.current) return; linked.current = true; const id = sp.get('thread'); if (id) setTimeout(() => select(id), 60); }, [sp, select]);
  useEffect(() => { if (isVideo) onReady(); }, [isVideo, onReady]);
  const send = () => { if (!draft || !v || pending) return; run(createThreadAction, { deliverableId: room.deliverable.id, versionNumber: v.number, anchor: draft.anchor, body: draft.body.trim() || t('Góp ý bằng giọng nói'), voice: draft.voice ? { id: draft.voice.id, ms: draft.voice.ms } : null, visibility: draft.visibility, important: draft.important, opKey: draft.op, mentions: draft.mentions.map((m) => m.id) }, (d) => { setDraft(null); setSel(d.threadId); if (f.status === 'resolved') setF({ ...f, status: 'open' }); if (!matchMedia('(pointer: fine)').matches) setTool('pan'); }); };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input:not([type=range]),textarea,select,[contenteditable],[role=dialog],[role=menu]') || e.ctrlKey || e.metaKey || e.altKey) return;
      const i = shown.findIndex((x) => x.id === sel), go = (d: number) => shown.length && select(shown[(i + d + shown.length) % shown.length].id);
      const k = e.key.toLowerCase();
      if (k === 'c' && room.canComment && v) { e.preventDefault(); start(isVideo ? { type: 'time', tMs: vid.current?.now() ?? 0 } : { type: 'point', x: 0.5, y: 0.5 }); }
      else if (k === 'j') go(1); else if (k === 'k') go(-1);
      else if (e.key === '?') setHelp(true);
      else if (e.key === 'Escape') { if (draft && !draft.body.trim()) setDraft(null); else setSel(null); setTool('pan'); }
      else if (isVideo && vid.current) { if (e.key === ' ' && !el.closest('button')) { e.preventDefault(); vid.current.toggle(); } else if (e.key === 'ArrowLeft' && el.tagName !== 'INPUT') vid.current.seek(vid.current.now() - 5000); else if (e.key === 'ArrowRight' && el.tagName !== 'INPUT') vid.current.seek(vid.current.now() + 5000); else if (e.key === ',') vid.current.step(-1); else if (e.key === '.') vid.current.step(1); }
      else if (img.current) { if (e.key === '+' || e.key === '=') img.current.zoom(1.25); else if (e.key === '-') img.current.zoom(0.8); else if (e.key === '0') img.current.fit(); else if (e.key === '1') img.current.actual(); else if (e.key.startsWith('Arrow') && el.tagName !== 'INPUT') { e.preventDefault(); img.current.nudge(e.key === 'ArrowLeft' ? 60 : e.key === 'ArrowRight' ? -60 : 0, e.key === 'ArrowUp' ? 60 : e.key === 'ArrowDown' ? -60 : 0); } }
    };
    addEventListener('keydown', h); return () => removeEventListener('keydown', h);
  }, [shown, sel, select, room.canComment, v, isVideo, start, draft, setDraft]);
  const old = v && room.deliverable.publishedNumber > v.number, openN = room.threads.filter((x) => x.status === 'open').length, canDecide = !!decidable(room);
  const goV = (n: number) => router.push(path + '?v=' + n);
  const tabs: [Tab, string, number | null][] = [['feedback', t('Góp ý'), openN], ['versions', t('Phiên bản'), null], ...(room.kind === 'guest' ? [] : [['review', t('Duyệt'), null] as [Tab, string, number | null]])];
  const dl = room.kind === 'client' && room.canDownload && v?.number === room.deliverable.approvedNumber && v?.assetId ? '/api/media/' + v.assetId + '/content?r=original&dl=1&as=client' : null;
  if (gone) return <div className="grid min-h-dvh place-items-center"><Empty page icon={<Lock size={20} />} title={t('Bạn không còn quyền xem nội dung này')} body={t('Quyền truy cập vừa thay đổi. Liên hệ studio nếu bạn nghĩ đây là nhầm lẫn.')} /></div>;
  const panel = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" aria-label={t('Thông tin phiên bản')} className="flex flex-none border-b border-line px-2">{tabs.map(([k, l, n]) => <button key={k} id={'tab-' + k} type="button" role="tab" aria-selected={tab === k} aria-controls="room-panel" onClick={() => { setTab(k); setSheet(true); }} className={cx('relative flex min-h-12 flex-1 items-center justify-center gap-1.5 text-base font-medium', tab === k ? 'text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-ink' : 'text-muted')}>{l}{n ? <span className="pin grid min-w-5 place-items-center bg-mark px-1.5 text-xs font-semibold text-on-mark">{n}</span> : null}</button>)}</div>
      <div id="room-panel" role="tabpanel" aria-labelledby={'tab-' + tab} className="min-h-0 flex-1 overflow-y-auto bg-canvas p-3">
        {tab === 'feedback' && (
          <div className="space-y-3">
            {draft && v && <Composer draft={draft} set={setDraft} onSend={send} onCancel={() => setDraft(null)} pending={pending} room={room} who={who} video={isVideo ? { now: () => vid.current?.now() ?? 0, duration: () => v.durationMs ?? vid.current?.duration() ?? 0 } : undefined} />}
            <div className="flex flex-wrap items-center justify-between gap-2"><FilterBar f={f} set={setF} threads={room.threads} member={member} />{room.canComment && v && !draft && <button type="button" className={btn('ghost', 'sm')} onClick={() => start({ type: 'general' })}><Plus size={14} />{t('Góp ý chung')}</button>}</div>
            {shown.length ? shown.map((x) => <Thread key={x.id} t={x} who={who} on={sel === x.id} onSelect={select} after={() => void refresh()} room={room} studio={taskBase ? { taskHref: (id) => taskBase + id } : undefined} />) : <NoThreads any={room.threads.length > 0} canComment={room.canComment} kind={room.deliverable.kind} onClear={() => setF({ status: 'all', author: '', vis: 'all' })} />}
          </div>
        )}
        {tab === 'versions' && (
          <div className="space-y-3">
            {versionExtra}
            <ol className="space-y-2">{room.versions.map((x) => <li key={x.number}><button type="button" disabled={x.status !== 'ready'} onClick={() => goV(x.number)} aria-current={x.number === v?.number ? 'true' : undefined} className={cx('press flex w-full gap-3 rounded-lg border bg-surface p-3 text-left', x.number === v?.number ? 'border-ink' : 'border-line hover:border-line-strong')}>{room.deliverable.kind !== 'raw' && x.status === 'ready' && <img src={mediaUrl(x.assetId, 'thumb', room.kind)} alt="" loading="lazy" className="size-16 flex-none rounded bg-[#2b2d2f] object-contain" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />}<span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="font-display text-xl font-semibold">v{x.number}</span>{x.approved && <Status s="approved" />}{x.number === room.deliverable.publishedNumber && !x.approved && <Badge tone="info">{t('Mới nhất')}</Badge>}{!x.published && <Status s="unpublished" />}{x.status === 'deleted' && <Badge>{t('Đã gỡ')}</Badge>}</span><span className="block text-sm text-muted">{x.by} · {fmtDateTime(x.at, tz, locale)}</span>{x.changelog && <span className="mt-1 line-clamp-3 block text-sm whitespace-pre-line">{x.changelog}</span>}<span className="mt-1 block text-sm text-muted">{x.total ? t('{a}/{b} góp ý còn mở', { a: x.open, b: x.total }) : t('Chưa có góp ý')}</span></span></button></li>)}</ol>
          </div>
        )}
        {tab === 'review' && <CyclePanel room={room} evidenceHref={evidenceHref} downloadHref={dl} />}
      </div>
    </div>
  );
  return (
    <div className="fixed inset-0 z-[35] flex flex-col bg-surface text-base" data-room>
      <header className="flex flex-none items-center gap-2 border-b border-line px-2 py-2 sm:px-3">
        <Link href={back.href} aria-label={t('Quay lại') + ' ' + back.label} className={btn('ghost', 'icon', 'flex-none')}><ChevronLeft size={20} /></Link>
        <div className="min-w-0 flex-1"><h1 className="truncate text-lg font-semibold">{room.deliverable.title}</h1><p className="hidden truncate text-sm text-muted sm:block">{room.project.name}</p></div>
        {room.present.length > 0 && <ul aria-label={t('Đang xem cùng bạn')} className="flex flex-none -space-x-2">{room.present.slice(0, 4).map((x, i) => <li key={i} title={x.name + (x.version ? ' · v' + x.version : '')} className={cx('animate-in grid size-8 place-items-center rounded-full border-2 border-surface text-xs font-bold text-white', x.kind === 'member' ? 'bg-[#17181a]' : 'bg-[#c8380f]')}><span aria-hidden>{x.name.split(' ').map((y) => y[0]).slice(-2).join('').toUpperCase()}</span><span className="sr-only">{x.name}</span></li>)}{room.present.length > 4 && <li className="grid size-8 place-items-center rounded-full border-2 border-surface bg-sunken text-xs">+{room.present.length - 4}</li>}</ul>}
        {v && <Menu trigger={<button type="button" className={btn('soft', 'sm', 'flex-none')} aria-label={t('Chọn phiên bản, đang xem v{n}', { n: v.number })}>v{v.number}<ChevronDown size={14} /></button>}>{room.versions.filter((x) => x.status === 'ready').map((x) => <MenuItem key={x.number} onSelect={() => goV(x.number)}><span className="font-semibold">v{x.number}</span>{x.approved ? <Badge tone="ok" icon={<Check size={11} />}>{t('Đã duyệt')}</Badge> : x.number === room.deliverable.publishedNumber ? <Badge tone="info">{t('Mới nhất')}</Badge> : !x.published ? <Badge icon={<Lock size={11} />}>{t('Chưa gửi')}</Badge> : null}<span className="ml-auto text-sm text-muted">{x.open ? x.open + ' ' + t('mở') : ''}</span></MenuItem>)}</Menu>}
        <span className="hidden sm:inline-flex"><Status s={room.deliverable.status === 'draft' && !v?.published ? 'unpublished' : room.deliverable.status} /></span>
        {canCompare && room.versions.filter((x) => x.status === 'ready').length > 1 && room.deliverable.kind !== 'raw' && <button type="button" className={btn('ghost', 'icon', 'hidden flex-none md:grid')} aria-label={t('So sánh phiên bản')} title={t('So sánh phiên bản')} onClick={() => setCmp(true)}><Columns2 size={18} /></button>}
        {room.kind !== 'guest' && v && <Link href={(room.kind === 'member' ? '/w/' : '/p/') + slug + '/projects/' + room.project.id + '/verify/' + room.deliverable.id + '?v=' + v.number} className={btn('ghost', 'icon', 'hidden flex-none md:grid')} aria-label={t('Bằng chứng sửa đổi')} title={t('Bằng chứng sửa đổi')}><ClipboardCheck size={18} /></Link>}
        {room.deliverable.kind === 'image' && v?.assetId && <button type="button" className={btn('ghost', 'icon', 'hidden flex-none md:grid')} aria-label={t('Xem trong bối cảnh')} title={t('Xem trong bối cảnh')} onClick={() => setScene(true)}><Lamp size={18} /></button>}
        <button type="button" className={btn('ghost', 'icon', 'hidden flex-none lg:grid')} aria-label={t('Phím tắt')} title={t('Phím tắt')} onClick={() => setHelp(true)}><Keyboard size={18} /></button>
        {tools}
        <div className="hidden items-center gap-2 lg:flex">{room.kind === 'client' && <DecisionButtons room={room} slug={slug} onDone={(d) => { if (d?.status === 'approved') { leafBurst(); setStamp(true); setTimeout(() => setStamp(false), 2600); } setTab('review'); void refresh(); router.refresh(); }} />}</div>
      </header>
      {old && <div role="status" className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1 bg-warn-soft px-4 py-2 text-sm text-warn"><AlertTriangle size={16} /><span className="flex-1 text-ink">{t('Bạn đang xem v{a}. Bản mới nhất là v{b}; chỉ bản mới nhất duyệt được.', { a: v!.number, b: room.deliverable.publishedNumber })}</span><button type="button" className={btn('soft', 'sm')} onClick={() => goV(room.deliverable.publishedNumber)}>{t('Xem v{n}', { n: room.deliverable.publishedNumber })}</button></div>}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-0 min-w-0 flex-1">
          {!v ? <div className="grid size-full place-items-center bg-canvas"><Empty title={t('Chưa có phiên bản nào')} body={member ? t('Tải tệp đầu tiên lên để bắt đầu nhận góp ý.') : t('Studio sẽ gửi bản đầu tiên cho bạn ở đây.')} action={versionExtra} /></div>
            : v.status === 'deleted' || !v.assetId ? <div className="grid size-full place-items-center bg-canvas"><Empty title={t('Phiên bản này đã được gỡ')} body={t('Bản ghi được giữ để lịch sử vẫn rõ ràng.')} /></div>
            : broken ? <div className="grid size-full place-items-center bg-canvas"><Empty icon={<AlertTriangle size={20} />} title={t('Không tải được hình')} body={t('Kho media có thể đang gián đoạn. Góp ý của bạn vẫn an toàn.')} action={<button type="button" className={btn('primary')} onClick={() => { setBroken(false); setBust(Date.now()); }}>{t('Thử lại')}</button>} /></div>
            : isPdf ? <PdfStage key={v.assetId} ref={img} src={mediaUrl(v.assetId, 'stream', room.kind)} title={room.deliverable.title} threads={shown} selected={sel} tool={tool === 'color' ? 'pan' : tool} draft={draft?.anchor ?? null} bg={BGS[bg]} onSelect={select} onAnchor={start} onError={() => setBroken(true)} onScale={setScale} onLoad={onReady} />
            : room.deliverable.kind === 'raw' ? <div className="grid size-full place-items-center bg-canvas"><Empty title={v.format.toUpperCase()} body={t('Tài liệu mở trong thẻ mới. Góp ý ghi theo số trang.')} action={<><a className={btn('primary')} href={mediaUrl(v.assetId, 'stream', room.kind)} target="_blank" rel="noreferrer">{t('Mở tài liệu')}</a>{room.canComment && <button type="button" className={btn('soft')} onClick={() => start({ type: 'page', page: 1, x: 0.5, y: 0.5 })}>{t('Góp ý theo trang')}</button>}</>} /></div>
            : isVideo ? <VideoStage key={v.assetId} ref={vid} poster={mediaUrl(v.assetId, 'thumb', room.kind)} src={mediaUrl(v.assetId, 'stream', room.kind)} accessUrl={'/api/media/' + v.assetId + '/access' + (room.kind === 'member' ? '' : '?as=' + room.kind)} w={v.width ?? 1280} h={v.height ?? 720} durationMs={v.durationMs} threads={shown} selected={sel} tool={tool} draft={draft?.anchor ?? null} bg="#17181a" cues={v.subtitles?.cues} onSelect={select} onAnchor={start} />
            : <ImageStage key={v.assetId} ref={img} src={mediaUrl(v.assetId, 'preview', room.kind) + (bust ? '&n=' + bust : '')} w={v.width ?? 1600} h={v.height ?? 1200} alt={room.deliverable.title + ', v' + v.number} threads={shown} selected={sel} tool={tool} draft={draft?.anchor ?? null} bg={BGS[bg]} onSelect={select} onAnchor={start} onColor={(a, hex) => { start(a, hex); setTool('pan'); }} onError={() => setBroken(true)} onScale={setScale} onLoad={onReady} />}
          <Stamp n={v?.number ?? 0} on={stamp} />
          {v?.assetId && !broken && (room.deliverable.kind !== 'raw' || isPdf) && (
            <div className={cx('pointer-events-none absolute inset-x-0 flex justify-center gap-2 px-2', isVideo ? 'top-3' : 'bottom-3')}>
              <div className="pointer-events-auto flex items-center rounded-lg bg-[#17181a]/90 p-1 shadow-pop">
                <ToolBtn on={tool === 'pan'} set={() => setTool('pan')} icon={<Hand size={18} />} label={isVideo ? t('Xem') : t('Di chuyển')} />
                {room.canComment && <><ToolBtn on={tool === 'pin'} set={() => setTool('pin')} icon={<MapPin size={18} />} label={t('Ghim góp ý')} /><ToolBtn on={tool === 'rect'} set={() => setTool('rect')} icon={<RectangleHorizontal size={18} />} label={t('Khoanh vùng')} /><ToolBtn on={tool === 'draw'} set={() => setTool('draw')} icon={<Pencil size={18} />} label={t('Vẽ tay')} />{room.deliverable.kind === 'image' && <ToolBtn on={tool === 'color'} set={() => setTool('color')} icon={<Pipette size={18} />} label={t('Hút mã màu')} />}</>}
              </div>
              {!isVideo && <div className="pointer-events-auto hidden items-center rounded-lg bg-[#17181a]/90 p-1 text-white shadow-pop sm:flex"><button type="button" aria-label={t('Thu nhỏ')} className="grid size-10 place-items-center rounded-md hover:bg-white/15" onClick={() => img.current?.zoom(0.8)}><Minus size={18} /></button><button type="button" aria-label={t('Cỡ thật')} className="num min-w-14 text-sm" onClick={() => img.current?.actual()}>{Math.round(scale * 100)}%</button><button type="button" aria-label={t('Phóng to')} className="grid size-10 place-items-center rounded-md hover:bg-white/15" onClick={() => img.current?.zoom(1.25)}><Plus size={18} /></button><button type="button" aria-label={t('Vừa khung')} className="grid size-10 place-items-center rounded-md hover:bg-white/15" onClick={() => img.current?.fit()}><Maximize2 size={17} /></button><button type="button" aria-label={t('Đổi nền xem')} title={t('Đổi nền xem')} className="grid size-10 place-items-center rounded-md hover:bg-white/15" onClick={() => setBg((b) => (b === 'dark' ? 'mid' : b === 'mid' ? 'light' : 'dark'))}><Sun size={17} /></button></div>}
            </div>
          )}
          {tool !== 'pan' && !draft && v?.assetId && room.canComment && <p className={cx('pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-mark px-4 py-1.5 text-sm font-medium whitespace-nowrap text-on-mark shadow-pop lg:hidden', isVideo ? 'top-20' : 'top-3')}>{tool === 'color' ? t('Chạm vào màu cần lấy mã') : tool === 'pin' ? t('Chạm vào chỗ muốn góp ý') : tool === 'rect' ? t('Kéo để khoanh vùng') : t('Vẽ lên chỗ cần sửa')}</p>}
        </div>
        <aside aria-label={t('Góp ý và duyệt')} className="hidden w-[25rem] flex-none flex-col border-l border-line lg:flex xl:w-[27rem]">{wide && panel}</aside>
      </div>
      {/* Phone and tablet: the panel is a sheet; the two actions that matter stay under the thumb. */}
      <div className="flex-none border-t border-line bg-surface lg:hidden">
        <div className={cx('flex flex-col overflow-hidden transition-[height] duration-200 ease-out', sheet ? 'h-[52dvh]' : 'h-0')}>{sheet && !wide && panel}</div>
        <div className="flex items-center gap-2 border-t border-line p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <button type="button" aria-expanded={sheet} className={btn('ghost', 'lg', 'flex-none gap-1.5 px-2')} onClick={() => setSheet((s) => !s)}>{sheet ? <ChevronDown size={18} /> : <ChevronUp size={18} />}{t('Góp ý')}{openN ? <span className="pin grid min-w-5 place-items-center bg-mark px-1.5 text-xs text-on-mark">{openN}</span> : null}</button>
          {room.kind === 'client' && canDecide && !draft ? <DecisionButtons room={room} slug={slug} big onDone={(d) => { if (d?.status === 'approved') { leafBurst(); setStamp(true); setTimeout(() => setStamp(false), 2600); } setSheet(true); setTab('review'); void refresh(); router.refresh(); }} />
            : room.canComment && v && !draft && <button type="button" className={btn('mark', 'lg', 'flex-1')} onClick={() => { if (isVideo) start({ type: 'time', tMs: vid.current?.now() ?? 0 }); else { setTool('pin'); setSheet(false); } }}><MessageSquarePlus size={18} />{isVideo ? t('Góp ý tại đây') : t('Thêm góp ý')}</button>}
        </div>
      </div>
      {scene && v?.assetId && <InContext src={mediaUrl(v.assetId, 'preview', room.kind)} title={room.deliverable.title} by={room.studio} w={v.width ?? 1600} h={v.height ?? 1200} onClose={() => setScene(false)} />}
      {cmp && <Compare room={room} bg={BGS[bg]} onClose={() => setCmp(false)} />}
      <Dialog open={help} onOpenChange={setHelp} title={t('Phím tắt')} sub={t('Không hoạt động khi bạn đang gõ chữ.')}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">{([['C', t('Góp ý mới')], ['J / K', t('Góp ý kế tiếp / trước')], ['Ctrl + Enter', t('Gửi góp ý')], ['Esc', t('Bỏ chọn')], ...(isVideo ? [['Space', t('Phát / dừng')], ['← / →', t('Tua 5 giây')], [', / .', t('Lùi / tới một khung, ước tính 1/30 giây')]] : [['+ / −', t('Phóng to / thu nhỏ')], ['0 / 1', t('Vừa khung / cỡ thật')], ['← ↑ ↓ →', t('Di chuyển ảnh')]])] as [string, string][]).map(([k, l]) => <div key={k} className="contents"><dt><kbd className="num rounded border border-line-strong bg-canvas px-2 py-0.5 text-sm">{k}</kbd></dt><dd>{l}</dd></div>)}</dl>
      </Dialog>
    </div>
  );
}
