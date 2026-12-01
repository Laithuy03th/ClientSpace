import 'server-only';
import { EN_ACT, EN_MSG } from './i18n.en.msg';
import { DICT } from './i18n.server';
import { getLocale } from './locale';
import type { Locale } from './i18n';

const compile = (d: Record<string, string>) => Object.entries(d).filter(([k]) => /{[a-f]}/.test(k)).map(([k, en]) => {
  const names: string[] = [];
  const re = new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{([a-f])\}/g, (_, n: string) => { names.push(n); return '(.*?)'; }) + '$', 's');
  return { re, names, en, fixed: k.replace(/[{][a-f][}]/g, "").length };
}).sort((x, y) => y.fixed - x.fixed); // the most specific sentence wins
const MSG = compile(EN_MSG), ACT = compile(EN_ACT);
/** Business code writes its messages in Vietnamese once; they are turned into the reader's language here, on the way out. */
function find(d: Record<string, string>, ps: typeof MSG, locale: Locale, s: string): string {
  if (locale !== 'en' || !s) return s;
  const whole = d[s] ?? (d === EN_MSG ? DICT[s] : undefined);
  if (whole) return whole;
  for (const p of ps) {
    const m = p.re.exec(s);
    if (m) return p.en.replace(/{([a-f])(!?)}/g, (_, n: string, label: string) => { const part = m[p.names.indexOf(n) + 1] ?? ''; return (label && (d[part] ?? DICT[part])) || part; });
  }
  return s;
}
export const say = (locale: Locale, s: string) => find(EN_MSG, MSG, locale, s);
/** For activity lines and notification titles. */
export const sayEvent = (locale: Locale, s: string) => find(EN_ACT, ACT, locale, s);
export async function sayer() { const l = await getLocale().catch(() => 'vi' as Locale); return (s: string) => say(l, s); }
export const sayFields = (t: (s: string) => string, f?: Record<string, string>) => f && Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(v)]));
