import 'server-only';
import { translator, type Locale, type T } from './i18n';
import { EN } from './i18n.en';
import { EN_ACT, EN_MSG } from './i18n.en.msg';
import { EN_SITE, EN_SITE_UI } from './i18n.en.site';
import { EN_STUDIO } from './i18n.en.studio';
import { EN_V2 } from './i18n.en.v2';

/** The dictionary stays on the server. Vietnamese readers never download it; English readers get it once with the page. */
export const DICT: Record<string, string> = { ...EN_SITE_UI, ...EN_V2, ...EN_STUDIO, ...EN };
/** Long public-site copy is rendered on the server only. */
const ALL: Record<string, string> = { ...EN_SITE, ...DICT };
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
/** Sentences assembled by business code (a gate's reason, what a scenario lacks) reach the page as data, so they fall through to the message patterns. */
export const serverT = (locale: Locale): T => { const t = translator(locale, ALL); return (vi, vars) => { const s = t(vi, vars); return locale === 'en' && s === vi ? say(locale, vi) : s; }; };
