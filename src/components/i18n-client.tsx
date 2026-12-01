'use client';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { translator, type Locale } from '@/lib/i18n';

const Ctx = createContext<{ locale: Locale; tz: string; dict?: Record<string, string> }>({ locale: 'vi', tz: 'Asia/Ho_Chi_Minh' });
export function I18nProvider({ locale, tz, dict, children }: { locale: Locale; tz: string; dict?: Record<string, string>; children: ReactNode }) {
  const v = useMemo(() => ({ locale, tz, dict }), [locale, tz, dict]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
export function useT() { const { locale, dict } = useContext(Ctx); return useMemo(() => translator(locale, dict), [locale, dict]); }
export const useLocale = () => useContext(Ctx);
