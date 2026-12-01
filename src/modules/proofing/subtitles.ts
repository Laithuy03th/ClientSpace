import { fail } from '@/lib/errors';

export interface Cue { startMs: number; endMs: number; text: string }
const stamp = (s: string) => { const m = /^(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})$/.exec(s.trim()); return m ? ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]) : -1; };
/** Accepts WebVTT and SRT. Text only: any markup is stripped, so nothing from a subtitle file is ever rendered as HTML. */
export function parseVtt(src: string, durationMs?: number): Cue[] {
  const cues: Cue[] = [];
  for (const block of src.replace(/\r/g, '').replace(/^WEBVTT[^\n]*\n/, '').split(/\n{2,}/)) {
    const lines = block.split('\n').filter((l) => l.trim());
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [a, b] = lines[at].split('-->').map((x) => stamp(x.trim().split(/\s+/)[0]));
    if (a < 0 || b <= a || (durationMs && a > durationMs + 250)) fail('VALIDATION_ERROR', undefined, { vtt: 'Dòng thời gian chưa đúng: ' + lines[at].slice(0, 60) });
    const text = lines.slice(at + 1).join('\n').replace(/<[^>]*>/g, '').trim().slice(0, 300);
    if (text) cues.push({ startMs: a, endMs: b, text });
    if (cues.length > 2000) fail('VALIDATION_ERROR', undefined, { vtt: 'Tối đa 2000 dòng.' });
  }
  if (!cues.length) fail('VALIDATION_ERROR', undefined, { vtt: 'Không đọc được dòng phụ đề nào (VTT hoặc SRT).' });
  return cues.sort((x, y) => x.startMs - y.startMs);
}
const clock = (ms: number) => [Math.floor(ms / 3_600_000), Math.floor(ms / 60_000) % 60, Math.floor(ms / 1000) % 60].map((n) => String(n).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
export const cuesToVtt = (cues: Cue[]) => cues.map((c) => clock(c.startMs) + ' --> ' + clock(c.endMs) + '\n' + c.text).join('\n\n');
