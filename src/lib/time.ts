/** All storage is UTC. These helpers only convert at the edges (display, form input, "today" in a timezone). */
export const DEFAULT_TZ = 'Asia/Ho_Chi_Minh';
export const DAY = 86_400_000, HOUR = 3_600_000, MINUTE = 60_000;
export const TIMEZONES = ['Asia/Ho_Chi_Minh', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Tokyo', 'Asia/Seoul', 'Australia/Sydney', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'UTC'];
export const isTimezone = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

type D = Date | string | number;
const loc = (l: string) => (l === 'en' ? 'en-GB' : 'vi-VN');
export const fmtDate = (d: D | null | undefined, tz = DEFAULT_TZ, l = 'vi') => d ? new Intl.DateTimeFormat(loc(l), { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d)) : '—';
export const fmtDay = (d: D, tz = DEFAULT_TZ, l = 'vi') => new Intl.DateTimeFormat(loc(l), { timeZone: tz, day: 'numeric', month: 'short' }).format(new Date(d));
export const fmtDateTime = (d: D | null | undefined, tz = DEFAULT_TZ, l = 'vi') => d ? new Intl.DateTimeFormat(loc(l), { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(d)) : '—';
export const fmtTime = (d: D, tz = DEFAULT_TZ, l = 'vi') => new Intl.DateTimeFormat(loc(l), { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(d));

/** YYYY-MM-DD of an instant as seen in a timezone. */
export const ymd = (d: D, tz = DEFAULT_TZ) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
export function tzOffset(at: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(at.getTime() / 1000) * 1000;
}
/** A wall-clock time in a timezone → UTC instant. A deadline date means the end of that day (23:59). */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const guess = new Date(date + 'T' + time + ':00Z');
  const first = new Date(guess.getTime() - tzOffset(guess, tz));
  return new Date(guess.getTime() - tzOffset(first, tz));
}
export const endOfDay = (date: string, tz: string) => zonedToUtc(date, '23:59', tz);
export const startOfDay = (date: string, tz: string) => zonedToUtc(date, '00:00', tz);
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
export function addMonths(d: Date, n: number) {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1); r.setUTCMonth(r.getUTCMonth() + n);
  r.setUTCDate(Math.min(day, new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate()));
  return r;
}
/** Monday (YYYY-MM-DD) of the week that contains the instant. */
export function weekOf(d: D, tz = DEFAULT_TZ) {
  const t = new Date(ymd(d, tz) + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
export const isOverdue = (d: Date | null | undefined, now = new Date()) => !!d && d.getTime() < now.getTime();
export function relative(d: D, l = 'vi', now = Date.now()) {
  const s = Math.round((new Date(d).getTime() - now) / 1000), a = Math.abs(s);
  const f = new Intl.RelativeTimeFormat(l === 'en' ? 'en' : 'vi', { numeric: 'auto' });
  if (a < 60) return l === 'en' ? 'just now' : 'vừa xong';
  if (a < 3600) return f.format(Math.trunc(s / 60), 'minute');
  if (a < 86400) return f.format(Math.trunc(s / 3600), 'hour');
  if (a < 2592000) return f.format(Math.trunc(s / 86400), 'day');
  return f.format(Math.trunc(s / 2592000), 'month');
}
export const fmtMinutes = (m: number) => { const h = Math.floor(Math.abs(m) / 60), r = Math.round(Math.abs(m) % 60); return (m < 0 ? '−' : '') + (h ? h + 'g ' : '') + (r || !h ? r + 'p' : '').trim(); };
export const fmtClock = (ms: number) => { const s = Math.max(0, ms) / 1000; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60); return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0'); };
export const fmtTimecode = (ms: number) => fmtClock(ms) + '.' + String(Math.floor((Math.max(0, ms) % 1000) / 10)).padStart(2, '0');
export const fmtBytes = (n: number) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i && n < 10 ? n.toFixed(1) : Math.round(n)).toString().replace('.', ',') + ' ' + u[i]; };
