'use client';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { translator, type Locale } from '@/lib/i18n';

const Ctx = createContext<{ locale: Locale; tz: string }>({ locale: 'vi', tz: 'Asia/Ho_Chi_Minh' });
export function I18nProvider({ locale, tz, children }: { locale: Locale; tz: string; children: ReactNode }) {
  const v = useMemo(() => ({ locale, tz }), [locale, tz]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
export function useT() { const { locale } = useContext(Ctx); return useMemo(() => translator(locale), [locale]); }
export const useLocale = () => useContext(Ctx);
