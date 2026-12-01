import 'server-only';

const RULES: [RegExp, string][] = [
  [/(mongodb(?:\+srv)?:\/\/)[^\s"']+/gi, '$1[redacted]'],
  [/([?&](?:signature|sig|token|api_key|g|code|state)=)[^&\s"']+/gi, '$1[redacted]'],
  [/\beyJ[\w-]{10,}(?:\.[\w-]*){2,4}/g, '[redacted-jwt]'],
  [/(Bearer\s+)\S+/gi, '$1[redacted]'],
  [/cs_(?:live|key)_[A-Za-z0-9_-]+/g, '[redacted]'],
];
const KEYS = /secret|token|password|authorization|cookie|uri|api_?key|signature/i;
export const redact = (s: string) => RULES.reduce((a, [re, to]) => a.replace(re, to), s);

function clean(v: unknown, depth = 0): unknown {
  if (typeof v === 'string') return redact(v).slice(0, 500);
  if (v instanceof Error) return { name: v.name, message: redact(v.message).slice(0, 300) };
  if (v && typeof v === 'object' && depth < 3) {
    return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, KEYS.test(k) ? '[redacted]' : clean(x, depth + 1)]));
  }
  return typeof v === 'object' && v ? '[object]' : v;
}
function write(level: string, event: string, data: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === 'test' && level !== 'error') return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...(clean(data) as object) });
  (level === 'error' ? console.error : console.log)(line);
}
export const log = {
  info: (e: string, d?: Record<string, unknown>) => write('info', e, d),
  warn: (e: string, d?: Record<string, unknown>) => write('warn', e, d),
  error: (e: string, d?: Record<string, unknown>) => write('error', e, d),
};
