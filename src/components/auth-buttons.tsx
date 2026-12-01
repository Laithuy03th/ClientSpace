import type { T } from '@/lib/i18n';
import { btn } from './ui/display';
export function ProviderButtons({ t, google, oidc, oidcLabel, next, refCode }: { t: T; google: boolean; oidc: boolean; oidcLabel: string; next: string; refCode?: string }) {
  const q = '?next=' + encodeURIComponent(next) + (refCode ? '&ref=' + encodeURIComponent(refCode) : '');
  if (!google && !oidc) return null;
  return <div className="space-y-2">{google && <a className={btn('soft', 'lg', 'w-full')} href={'/api/auth/google/start' + q}><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#4285F4" d="M45 24.5c0-1.6-.1-3.2-.4-4.7H24v9h11.8a10 10 0 0 1-4.4 6.600v5.500h7.100C42.700 37.100 45 31.300 45 24.500Z"/><path fill="#34A853" d="M24 46c6 0 11-2 14.600-5.300l-7.100-5.500a13.300 13.300 0 0 1-19.800-7H4.300v5.700A22 22 0 0 0 24 46Z"/><path fill="#FBBC05" d="M11.700 28.200a13.200 13.200 0 0 1 0-8.400v-5.700H4.300a22 22 0 0 0 0 19.800l7.400-5.700Z"/><path fill="#EA4335" d="M24 10.700c3.200 0 6.200 1.100 8.500 3.300l6.300-6.300A22 22 0 0 0 4.300 14.100l7.400 5.700A13.200 13.200 0 0 1 24 10.700Z"/></svg>{t('Tiếp tục với Google')}</a>}{oidc && <a className={btn('soft', 'lg', 'w-full')} href={'/api/auth/oidc/start' + q}>{t('Tiếp tục với')} {oidcLabel}</a>}</div>;
}
export const Or = ({ label }: { label: string }) => <div className="my-5 flex items-center gap-3 text-sm text-muted"><span className="h-px flex-1 bg-line" />{label}<span className="h-px flex-1 bg-line" /></div>;
