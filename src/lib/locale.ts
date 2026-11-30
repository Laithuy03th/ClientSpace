import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { getAuth } from './session';
import { isLocale, translator, type Locale } from './i18n';

export const getLocale = cache(async (): Promise<Locale> => {
  const a = await getAuth();
  if (a) return a.user.locale;
  const c = (await cookies()).get('cs_locale')?.value;
  return isLocale(c) ? c : 'vi';
});
export const getTheme = cache(async (): Promise<'light' | 'dark' | 'system'> => {
  const a = await getAuth();
  const c = a?.user.theme ?? (await cookies()).get('cs_theme')?.value;
  return c === 'light' || c === 'dark' ? c : 'system';
});
export const getT = async () => translator(await getLocale());
