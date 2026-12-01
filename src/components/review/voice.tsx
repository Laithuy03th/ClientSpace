'use client';
import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square, Trash2 } from 'lucide-react';
import { btn, cx } from '../ui/display';
import { toast } from '../ui/toast';
import { useT } from '../i18n-client';
import { fmtClock } from '@/lib/time';
import { uploadFile } from '../upload';

export interface Voice { id: string; ms: number; url: string }
const MAX = 120_000;
const pick = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m));
/** Records in the browser, uploads through the same signed, quota-checked path as any other file. Guests have no account to own a file, so no microphone. */
export function VoiceButton({ who, projectId, value, onChange }: { who: string; projectId: string; value: Voice | null; onChange: (v: Voice | null) => void }) {
  const t = useT(), [st, set] = useState<'idle' | 'rec' | 'up'>('idle'), [ms, setMs] = useState(0), [level, setLevel] = useState(0), rec = useRef<{ m: MediaRecorder; s: MediaStream; a: AudioContext; at: number; raf: number; drop?: boolean } | null>(null);
  const [door, slug] = who.split(':');
  const close = () => { const r = rec.current; if (!r) return; cancelAnimationFrame(r.raf); r.s.getTracks().forEach((x) => x.stop()); void r.a.close().catch(() => {}); rec.current = null; };
  useEffect(() => () => { if (rec.current) rec.current.drop = true; close(); }, []);
  if (door === 'g') return null;
  const start = async () => {
    const mime = pick();
    if (!mime || !navigator.mediaDevices?.getUserMedia) return toast.bad(t('Trình duyệt này không ghi âm được.'));
    let s: MediaStream; try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast.bad(t('Chưa được phép dùng micro. Mở lại trong cài đặt trình duyệt.')); }
    const m = new MediaRecorder(s, { mimeType: mime, audioBitsPerSecond: 48_000 }), parts: Blob[] = [], a = new AudioContext(), an = a.createAnalyser(); an.fftSize = 256; a.createMediaStreamSource(s).connect(an);
    const buf = new Uint8Array(an.frequencyBinCount), r = (rec.current = { m, s, a, at: Date.now(), raf: 0 } as NonNullable<typeof rec.current>);
    const tick = () => { an.getByteTimeDomainData(buf); let p = 0; for (const b of buf) p = Math.max(p, Math.abs(b - 128)); setLevel(Math.min(1, p / 64)); const d = Date.now() - r.at; setMs(d); if (d >= MAX && m.state === 'recording') m.stop(); else r.raf = requestAnimationFrame(tick); };
    m.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    m.onstop = async () => {
      const dur = Math.min(MAX, Date.now() - r.at), drop = r.drop; close(); setLevel(0);
      if (drop || dur < 500) return set('idle');
      set('up');
      const ext = mime.includes('mp4') ? 'mp4' : 'webm', blob = new Blob(parts, { type: mime });
      try { const u = await uploadFile({ door: door as 'w' | 'p', slug, purpose: 'voice', projectId }, new File([blob], 'voice.' + ext, { type: 'video/' + ext })); onChange({ id: u.assetId, ms: dur, url: URL.createObjectURL(blob) }); }
      catch (e) { toast.bad((e as Error).message); }
      set('idle');
    };
    m.start(250); setMs(0); set('rec'); tick();
  };
  if (value) return <span className="flex w-full items-center gap-2 rounded-md bg-sunken p-1.5"><audio controls src={value.url} className="h-9 min-w-0 flex-1" aria-label={t('Nghe lại ghi âm')} /><button type="button" aria-label={t('Bỏ ghi âm')} className={btn('ghost', 'icon', 'size-8')} onClick={() => { URL.revokeObjectURL(value.url); onChange(null); }}><Trash2 size={15} /></button></span>;
  if (st === 'rec') return <span className="flex items-center gap-2 rounded-full bg-mark-soft py-1 pr-1 pl-3 text-sm text-mark-ink"><span aria-hidden className="size-2.5 rounded-full bg-mark transition-transform duration-75" style={{ transform: 'scale(' + (1 + level * 1.6) + ')' }} /><span className="num" role="timer" aria-live="off">{fmtClock(ms)}</span><button type="button" aria-label={t('Dừng ghi âm')} className={btn('mark', 'icon', 'size-8 rounded-full')} onClick={() => rec.current?.m.stop()}><Square size={13} fill="currentColor" /></button></span>;
  return <button type="button" disabled={st === 'up'} aria-label={t('Ghi âm góp ý')} title={t('Ghi âm góp ý')} className={cx(btn('ghost', 'icon', 'size-8'))} onClick={start}>{st === 'up' ? <Loader2 size={16} className="animate-spin" /> : <Mic size={16} />}</button>;
}
