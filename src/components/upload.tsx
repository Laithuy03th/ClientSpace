'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, FileUp, Loader2, RotateCcw, X } from 'lucide-react';
import { btn, cx } from './ui/display';
import { toast } from './ui/toast';
import { useT } from './i18n-client';
import { fmtBytes } from '@/lib/time';

export interface UploadTargetInfo { door: 'w' | 'p'; slug: string; purpose: 'deliverable' | 'voice' | 'attachment' | 'brand' | 'logo' | 'avatar' | 'receipt' | 'library'; projectId?: string; deliverableId?: string; orgId?: string; folder?: string }
export interface Uploaded { assetId: string; name: string; kind: string; versionNumber: number | null }
type Item = { id: number; file: File; state: 'wait' | 'up' | 'process' | 'done' | 'fail'; pct: number; error?: string; intentId?: string; sent?: boolean };

async function api<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.error?.message ?? 'Không gửi được. Kiểm tra kết nối.'), { code: j?.error?.code });
  return j.data as T;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Direct browser → provider upload, chunked so a dropped connection resends one chunk instead of the whole file. */
async function send(up: { url: string; fields: Record<string, string>; chunkSize: number }, file: File, onPct: (n: number) => void, abort: AbortSignal) {
  const uid = crypto.randomUUID(), multi = file.size > up.chunkSize;
  const part = (from: number, to: number) => new Promise<void>((ok, no) => {
    const x = new XMLHttpRequest(), fd = new FormData();
    for (const [k, v] of Object.entries(up.fields)) fd.append(k, v);
    fd.append('file', multi ? file.slice(from, to) : file, file.name);
    x.open('POST', up.url);
    if (multi) { x.setRequestHeader('X-Unique-Upload-Id', uid); x.setRequestHeader('Content-Range', 'bytes ' + from + '-' + (to - 1) + '/' + file.size); }
    x.upload.onprogress = (e) => onPct(Math.min(99, ((from + e.loaded) / file.size) * 100));
    x.onload = () => { if (x.status < 300) ok(); else { let m = ''; try { const j = JSON.parse(x.responseText); m = j?.error?.message ?? ''; } catch { /* not JSON */ } no(Object.assign(new Error(m || 'Kho media từ chối tệp (' + x.status + ').'), { fatal: x.status < 500 && x.status !== 429 })); } };
    x.onerror = () => no(new Error('Mất kết nối khi đang tải.'));
    x.onabort = () => no(Object.assign(new Error('Đã huỷ'), { fatal: true }));
    abort.addEventListener('abort', () => x.abort(), { once: true });
    x.send(fd);
  });
  for (let from = 0; from < file.size; from += up.chunkSize) {
    const to = Math.min(file.size, from + up.chunkSize);
    for (let n = 0; ; n++) { try { await part(from, to); break; } catch (e: any) { if (e.fatal || n >= 3) throw e; await sleep(800 * 2 ** n); } }
  }
}
/** One file, no interface: same intent → direct upload → verified finalize as the Uploader. */
export async function uploadFile(target: UploadTargetInfo, file: File): Promise<Uploaded> {
  const i = await api<any>('/api/media/upload-intents', { ...target, name: file.name, bytes: file.size, mime: file.type });
  await send(i.upload, file, () => {}, new AbortController().signal);
  for (let n = 0; ; n++) { try { return await api<Uploaded>('/api/media/finalize', { door: target.door, slug: target.slug, intentId: i.intentId }); } catch (e: any) { if (n >= 4 || !['CONFLICT', 'PROVIDER_UNAVAILABLE'].includes(e.code)) throw e; await sleep(1200 * (n + 1)); } }
}
export function Uploader({ target, accept, multiple, onDone, extra, label, hint, compact }: { target: UploadTargetInfo; accept: string; multiple?: boolean; onDone?: (u: Uploaded) => void; extra?: () => Record<string, unknown>; label?: string; hint?: string; compact?: boolean }) {
  const t = useT(), router = useRouter(), [items, set] = useState<Item[]>([]), [over, setOver] = useState(false), input = useRef<HTMLInputElement>(null);
  const aborts = useRef(new Map<number, AbortController>()), seq = useRef(0);
  const patch = (id: number, p: Partial<Item>) => set((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const busy = items.some((i) => i.state === 'up' || i.state === 'process');
  useEffect(() => { if (!busy) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [busy]);
  async function run(it: Item) {
    const ac = new AbortController(); aborts.current.set(it.id, ac);
    let intentId = it.sent ? it.intentId : undefined;
    try {
      if (!intentId) {
        patch(it.id, { state: 'up', pct: 0, error: undefined });
        const i = await api<any>('/api/media/upload-intents', { ...target, name: it.file.name, bytes: it.file.size, mime: it.file.type });
        intentId = i.intentId as string; patch(it.id, { intentId });
        await send(i.upload, it.file, (pct) => patch(it.id, { pct }), ac.signal);
      }
      patch(it.id, { state: 'process', pct: 100, sent: true });
      // The server asks the provider what really arrived; only then does the file exist for anyone.
      for (let n = 0; ; n++) {
        try { const u = await api<Uploaded>('/api/media/finalize', { door: target.door, slug: target.slug, intentId, changelog: '', resolved: [], ...(extra?.() ?? {}) }); patch(it.id, { state: 'done' }); onDone?.(u); if (!onDone) { toast.ok(t('Đã tải lên') + ' ' + u.name); router.refresh(); } return; }
        catch (e: any) { if (n >= 4 || !['CONFLICT', 'PROVIDER_UNAVAILABLE', undefined].includes(e.code)) throw e; await sleep(1200 * (n + 1)); }
      }
    } catch (e: any) {
      const final = ['VALIDATION_ERROR', 'QUOTA_EXCEEDED', 'FORBIDDEN', 'FEATURE_UNAVAILABLE'].includes(e.code);
      if (ac.signal.aborted && intentId) void api('/api/media/cancel', { door: target.door, slug: target.slug, intentId }).catch(() => {});
      patch(it.id, { state: 'fail', error: e.message, intentId: final ? undefined : intentId, sent: final ? false : it.sent });
    }
  }
  function add(files: FileList | null) {
    const list = [...(files ?? [])].slice(0, multiple ? 20 : 1).map((file) => ({ id: ++seq.current, file, state: 'wait' as const, pct: 0 }));
    if (!list.length) return;
    set((l) => (multiple ? [...l, ...list] : list));
    void (async () => { for (const i of list) await run(i); })();
    if (input.current) input.current.value = '';
  }
  return (
    <div>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={cx('flex flex-wrap items-center gap-3 rounded-lg border border-dashed transition-colors', compact ? 'px-3 py-2' : 'px-5 py-6', over ? 'border-ink bg-sunken' : 'border-line-strong')}>
        <FileUp size={compact ? 18 : 24} className="text-muted" aria-hidden />
        <div className="min-w-0 flex-1 basis-40"><p className="font-medium">{label ?? t('Kéo tệp vào đây')}</p>{hint && <p className="text-sm text-muted">{hint}</p>}</div>
        <button type="button" className={btn('soft', 'sm')} onClick={() => input.current?.click()} disabled={busy && !multiple}>{t('Chọn tệp')}</button>
        <input ref={input} type="file" accept={accept} multiple={multiple} className="sr-only" tabIndex={-1} aria-label={label ?? t('Chọn tệp')} onChange={(e) => add(e.target.files)} />
      </div>
      {items.length > 0 && (
        <ul className="mt-2 space-y-1.5" aria-live="polite">
          {items.map((i) => (
            <li key={i.id} className="rounded-md bg-sunken px-3 py-2">
              <div className="flex items-center gap-2">
                {i.state === 'done' ? <Check size={16} className="text-ok" /> : i.state === 'fail' ? <AlertTriangle size={16} className="text-bad" /> : <Loader2 size={16} className={cx('text-muted', i.state !== 'wait' && 'animate-spin')} />}
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{i.file.name}</span>
                <span className="num text-xs text-muted">{i.state === 'up' ? Math.round(i.pct) + '%' : i.state === 'process' ? t('Đang kiểm tra') : i.state === 'done' ? t('Xong') : fmtBytes(i.file.size)}</span>
                {i.state === 'fail' && <button type="button" className="p-1" aria-label={t('Thử lại')} onClick={() => run(i)}><RotateCcw size={15} /></button>}
                {i.state === 'up' && <button type="button" className="p-1" aria-label={t('Huỷ')} onClick={() => aborts.current.get(i.id)?.abort()}><X size={15} /></button>}
              </div>
              {i.state === 'up' && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line"><div className="h-full bg-ink transition-[width]" style={{ width: i.pct + '%' }} /></div>}
              {i.error && <p role="alert" className="mt-1 text-sm text-bad">{i.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
