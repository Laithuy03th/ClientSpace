import 'server-only';
import { EN_MSG } from './i18n.en.msg';
import { DICT } from './i18n.server';
import { getLocale } from './locale';
import type { Locale } from './i18n';

const PATTERNS = Object.entries(EN_MSG).filter(([k]) => /{[a-f]}/.test(k)).map(([k, en]) => {
  const names: string[] = [];
  const re = new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{([a-f])\}/g, (_, n: string) => { names.push(n); return '(.*?)'; }) + '$', 's');
  return { re, names, en, fixed: k.replace(/[{][a-f][}]/g, "").length };
}).sort((x, y) => y.fixed - x.fixed); // the most specific sentence wins
/** Business code writes its messages in Vietnamese once; they are turned into the reader's language here, on the way out. */
export function say(locale: Locale, s: string): string {
  if (locale !== 'en' || !s) return s;
  const whole = EN_MSG[s] ?? DICT[s];
  if (whole) return whole;
  for (const p of PATTERNS) {
    const m = p.re.exec(s);
    if (m) return p.en.replace(/{([a-f])}/g, (_, n: string) => { const part = m[p.names.indexOf(n) + 1] ?? ''; return EN_MSG[part] ?? DICT[part] ?? part; });
  }
  return s;
}
export async function sayer() { const l = await getLocale().catch(() => 'vi' as Locale); return (s: string) => say(l, s); }
export const sayFields = (t: (s: string) => string, f?: Record<string, string>) => f && Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(v)]));
