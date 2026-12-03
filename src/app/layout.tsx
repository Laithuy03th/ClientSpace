import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import './globals.css';
import { getLocale, getTheme } from '@/lib/locale';
import { getAuth } from '@/lib/session';
import { capabilities, env } from '@/lib/env';
import { col } from '@/lib/db';
import { DICT, serverT } from '@/lib/i18n.server';
import { I18nProvider } from '@/components/i18n-client';
import { OfflineBar, Toaster } from '@/components/ui/toast';
import { FxInit } from '@/components/fx/fx';
import { NavProgress } from '@/components/nav-progress';
import { Reauth } from '@/components/reauth';
import { DEFAULT_TZ } from '@/lib/time';

export function generateMetadata(): Metadata {
  return { metadataBase: new URL(env().APP_URL), title: { default: 'ClientSpace: góp ý, duyệt và bàn giao cho studio sáng tạo', template: '%s · ClientSpace' }, description: 'Cổng hợp tác giữa studio sáng tạo và khách hàng: góp ý đúng chỗ trên ảnh và video, duyệt đúng phiên bản, theo dõi thanh toán.', applicationName: 'ClientSpace', openGraph: { siteName: 'ClientSpace', type: 'website', locale: 'vi_VN' } };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f1f8f2' }, { media: '(prefers-color-scheme: dark)', color: '#0a1711' }] };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, theme, auth, h] = await Promise.all([getLocale(), getTheme(), getAuth(), headers()]);
  const nonce = h.get('x-nonce') ?? undefined, cap = capabilities();
  const providers = auth ? (await (await col('authAccounts')).find({ userId: auth.user._id }).toArray()).map((a) => a.provider).filter((p) => (p === 'google' && cap.google) || (p === 'oidc' && cap.oidc)) : [];
  return (
    <html lang={locale} data-theme={theme === 'system' ? undefined : theme} suppressHydrationWarning>
      <head>{theme === 'system' && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: "(function(){var m=matchMedia('(prefers-color-scheme: dark)');function f(){document.documentElement.dataset.theme=m.matches?'dark':'light'}f();m.addEventListener('change',f)})()" }} />}</head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-on-ink">{serverT(locale)('Đến nội dung chính')}</a>
        <I18nProvider locale={locale} dict={locale === 'en' ? DICT : undefined} tz={auth?.user.timezone ?? DEFAULT_TZ}>
          <Reauth demo={!!auth?.user.isDemo} password={!!auth?.user.passwordHash} mfa={!!auth?.user.mfa?.enabledAt} providers={providers} oidcLabel={cap.oidcLabel}>
            <FxInit /><NavProgress /><OfflineBar />{children}<Toaster />
          </Reauth>
        </I18nProvider>
      </body>
    </html>
  );
}
