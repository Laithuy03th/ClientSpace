'use client';
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { useT } from '../i18n-client';
import { ImageStage, type StageHandle } from './stage-image';
import type { Anchor, RThread, Tool } from './types';

interface P { src: string; title: string; threads: RThread[]; selected: string | null; tool: Tool; draft: Anchor | null; bg: string; onSelect: (id: string) => void; onAnchor: (a: Anchor) => void; onError: () => void; onScale?: (s: number) => void; onLoad?: () => void; ref?: Ref<StageHandle> }
type Page = { url: string; w: number; h: number };
/** Pages are drawn in the browser from the authorised file; no page image is ever made public or stored. */
export function PdfStage({ src, title, threads, selected, tool, draft, bg, onSelect, onAnchor, onError, onScale, onLoad, ref }: P) {
  const t = useT(), doc = useRef<any>(null), stage = useRef<StageHandle>(null), [n, setN] = useState(0), [page, setPage] = useState(1), [img, setImg] = useState<Page | null>(null), later = useRef<Anchor | null>(null);
  const fail = useRef(onError); useEffect(() => { fail.current = onError; });
  useEffect(() => {
    let dead = false, task: any;
    void (async () => {
      try {
        const pdf = await import('pdfjs-dist');
        pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        task = pdf.getDocument({ url: src, withCredentials: true, isEvalSupported: false, enableXfa: false, disableRange: true, disableStream: true } as any);
        const d = await task.promise; if (dead) return;
        doc.current = d; setN(d.numPages); setPage((p) => Math.min(p, d.numPages));
      } catch { if (!dead) fail.current(); }
    })();
    return () => { dead = true; void task?.destroy?.(); doc.current = null; };
  }, [src]);
  useEffect(() => {
    if (!n || !doc.current) return;
    let dead = false, url = '';
    void (async () => {
      try {
        const pg = await doc.current.getPage(page), base = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(3, 1800 / base.width) }), c = document.createElement('canvas');
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        await pg.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp, background: '#ffffff' } as any).promise;
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
        if (dead || !blob) return;
        url = URL.createObjectURL(blob); setImg({ url, w: c.width, h: c.height });
      } catch { if (!dead) fail.current(); }
    })();
    return () => { dead = true; if (url) setTimeout(() => URL.revokeObjectURL(url), 500); };
  }, [n, page]);
  const here = useMemo(() => threads.filter((x) => x.anchor.type === 'page' && x.anchor.page === page), [threads, page]);
  useImperativeHandle(ref, () => ({
    zoom: (k) => stage.current?.zoom(k), fit: () => stage.current?.fit(), actual: () => stage.current?.actual(), nudge: (x, y) => stage.current?.nudge(x, y),
    focus: (a) => { if (a.type !== 'page') return; if (a.page === page) stage.current?.focus(a); else { later.current = a; setPage(Math.min(Math.max(1, a.page!), n || 1)); } },
  }), [page, n]);
  const put = (a: Anchor) => onAnchor(a.type === 'rect' ? { type: 'page', page, shape: 'rect', x: a.x, y: a.y, w: a.w, h: a.h } : a.type === 'path' ? { type: 'page', page, shape: 'path', points: a.points } : { type: 'page', page, shape: 'point', x: a.x, y: a.y });
  const go = (d: number) => setPage((p) => Math.min(n, Math.max(1, p + d)));
  return (
    <div className="relative size-full" style={{ background: bg }} data-pdf-page={page}>
      {img ? <ImageStage key={img.url} ref={stage} src={img.url} w={img.w} h={img.h} alt={title + ', ' + t('Trang') + ' ' + page} threads={here} selected={selected} tool={tool} draft={draft?.type === 'page' && draft.page === page ? draft : null} bg={bg} onSelect={onSelect} onAnchor={put} onError={onError} onScale={onScale} onLoad={() => { onLoad?.(); const a = later.current; later.current = null; if (a) setTimeout(() => stage.current?.focus(a), 30); }} /> : <div className="grid size-full place-items-center text-white"><Loader2 className="animate-spin" aria-label={t('Đang tải…')} /></div>}
      {n > 1 && <div className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center rounded-lg bg-[#17181a]/90 p-1 text-white shadow-pop"><button type="button" aria-label={t('Trang trước')} disabled={page <= 1} className="grid size-10 place-items-center rounded-md hover:bg-white/15 disabled:opacity-40" onClick={() => go(-1)}><ChevronLeft size={18} /></button><span className="num min-w-16 text-center text-sm" aria-live="polite">{page} / {n}</span><button type="button" aria-label={t('Trang sau')} disabled={page >= n} className="grid size-10 place-items-center rounded-md hover:bg-white/15 disabled:opacity-40" onClick={() => go(1)}><ChevronRight size={18} /></button></div>}
    </div>
  );
}
