export type Locale = 'vi' | 'en';
export type T = (vi: string, vars?: Record<string, string | number>) => string;
/**
 * gettext style: Vietnamese source strings are the keys, English is a catalogue, anything missing falls back to
 * Vietnamese. `npm run check:i18n` lists the strings that have no translation yet. User content is never translated.
 */
export const translator = (locale: Locale, dict?: Record<string, string>): T => (vi, vars) => {
  let s = locale === 'en' ? dict?.[vi] ?? vi : vi;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll('{' + k + '}', String(v));
  return s;
};
export const isLocale = (x: unknown): x is Locale => x === 'vi' || x === 'en';
