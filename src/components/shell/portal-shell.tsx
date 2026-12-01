'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { FolderOpen, Home, Plus, Scale, Wallet, Files } from 'lucide-react';
import { btn, cx, Count } from '../ui/display';
import { useT } from '../i18n-client';
import { Leaves } from '../fx/fx';

export interface PortalNav { home: number; decide: number; pay: number; finance: boolean; canRequest: boolean }
export function PortalShell({ slug, name, logo, accent, hideBranding, nav, top, children, banner }: { slug: string; name: string; logo: string | null; accent: string; hideBranding: boolean; nav: PortalNav; top: ReactNode; children: ReactNode; banner?: ReactNode }) {
  const p = usePathname(), t = useT(), b = '/p/' + slug;
  const items = [{ href: b, label: t('Cần bạn'), icon: Home, n: nav.home }, { href: b + '/decisions', label: t('Cần chốt'), icon: Scale, n: nav.decide }, { href: b + '/projects', label: t('Dự án'), icon: FolderOpen, n: 0 }, { href: b + '/files', label: t('Tệp'), icon: Files, n: 0 }, ...(nav.finance ? [{ href: b + '/invoices', label: t('Thanh toán'), icon: Wallet, n: nav.pay }] : [])];
  const on = (h: string) => (h === b ? p === b : p.startsWith(h) || (h.endsWith('/invoices') && (p.startsWith(b + '/quotes'))));
  return (
    <div data-portal style={{ '--brand': accent, '--on-brand': '#fff' } as React.CSSProperties} className="flex min-h-dvh flex-col pb-20 text-lg lg:pb-0">
      <header className="runline glass sticky top-0 z-30"><div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4">
        <Link href={b} className="flex min-w-0 items-center gap-3">{logo ? <img src={logo} alt="" className="size-9 rounded-md object-contain" /> : <span aria-hidden className="pin grid size-9 flex-none place-items-center bg-brand font-display text-xl font-bold text-on-brand">{name[0]}</span>}<span className="max-w-[16rem] truncate font-display text-xl font-semibold">{name}</span></Link>
        <nav aria-label={t('Điều hướng chính')} className="ml-4 hidden h-full gap-1 lg:flex">{items.map((i) => <Link key={i.href} href={i.href} aria-current={on(i.href) ? 'page' : undefined} className={cx('relative flex items-center gap-2 px-3 text-base font-medium whitespace-nowrap', on(i.href) ? 'text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:bg-brand' : 'text-muted hover:text-ink')}>{i.label}<Count n={i.n} label={i.n + ' ' + t('việc chờ')} /></Link>)}</nav>
        <span className="flex-1" />{nav.canRequest && <Link href={b + '/requests/new'} className={btn('brand', 'md', 'hidden whitespace-nowrap lg:inline-flex')}><Plus size={16} />{t('Gửi yêu cầu')}</Link>}{top}
      </div></header>
      {banner}
      <div className="relative flex-1"><div aria-hidden className="absolute fade-b inset-x-0 top-0 h-[30rem] overflow-hidden"><div className="aurora opacity-60"><i /></div></div><main id="main" className="relative mx-auto max-w-[1240px] px-4 py-6 sm:py-10">{children}</main></div>
      {!hideBranding && <footer className="forest relative mt-16 overflow-hidden"><div className="aurora opacity-60"><i /></div><Leaves n={8} fireflies={14} /><div className="relative mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-4 py-8 text-base text-[#d9f2de]"><span>{t('Mọi góp ý và lời duyệt đều ở lại với đúng phiên bản của nó.')}</span><span>{t('Vận hành bằng')} <Link href="/" className="font-semibold text-white underline underline-offset-4">ClientSpace</Link></span></div></footer>}
      <nav aria-label={t('Điều hướng chính')} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">{items.map((i) => <Link key={i.href} href={i.href} aria-current={on(i.href) ? 'page' : undefined} className={cx('relative flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium', on(i.href) ? 'text-ink' : 'text-muted')}><span className="relative"><i.icon size={22} strokeWidth={on(i.href) ? 2.4 : 1.8} />{i.n > 0 && <span className="absolute -top-2 left-3"><Count n={i.n} /></span>}</span>{i.label}</Link>)}{nav.canRequest && <Link href={b + '/requests/new'} className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium text-muted"><Plus size={22} />{t('Yêu cầu')}</Link>}</nav>
    </div>
  );
}
