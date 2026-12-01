'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { BarChart3, CalendarDays, ChevronsUpDown, Clock, FileText, FolderKanban, Home, Image as Img, Inbox, Menu as MenuIcon, Plus, Receipt, Settings, Users, Wallet } from 'lucide-react';
import { Avatar, btn, Count, cx, Logo } from '../ui/display';
import { Drawer, Menu, MenuItem, MenuLabel, MenuSep } from '../ui/overlay';
import { useT } from '../i18n-client';
import { Twinkles } from '../fx/fx';

const ICON = { home: Home, requests: Inbox, projects: FolderKanban, clients: Users, calendar: CalendarDays, media: Img, quotes: FileText, invoices: Receipt, payments: Wallet, time: Clock, reports: BarChart3, settings: Settings } as const;
export interface NavItem { key: keyof typeof ICON; label: string; href: string; count?: number }
export interface Place { name: string; href: string; kind: 'w' | 'p'; on: boolean }
function Nav({ groups, places, name, role, onGo }: { groups: NavItem[][]; places: Place[]; name: string; role: string; onGo?: () => void }) {
  const p = usePathname(), t = useT();
  const on = (i: NavItem) => (i.key === 'home' ? p === i.href : p === i.href || p.startsWith(i.href + '/'));
  return (
    <div className="flex h-full flex-col gap-4">
      <Link href="/app" className="px-2 pt-1"><Logo size={22} /></Link>
      <Menu align="start" trigger={<button type="button" className="press flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface p-2 text-left hover:border-leaf"><Avatar name={name} size={30} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{name}</span><span className="block truncate text-xs text-muted">{role}</span></span><ChevronsUpDown size={15} className="text-muted" /></button>}>
        <MenuLabel>{t('Chuyển không gian')}</MenuLabel>
        {places.map((x) => <MenuItem key={x.href} asChild><Link href={x.href}><Avatar name={x.name} size={22} /><span className="flex-1 truncate">{x.name}</span>{x.kind === 'p' && <span className="text-xs text-muted">{t('Cổng khách')}</span>}{x.on && <span className="size-2 rounded-full bg-leaf" />}</Link></MenuItem>)}
        <MenuSep /><MenuItem asChild><Link href="/onboarding"><Plus size={15} />{t('Tạo studio mới')}</Link></MenuItem>
      </Menu>
      <nav aria-label={t('Điều hướng chính')} className="flex-1 space-y-4 overflow-y-auto">{groups.filter((g) => g.length).map((g, i) => <ul key={i} className="space-y-0.5">{g.map((it) => { const I = ICON[it.key]; return <li key={it.key}><Link href={it.href} onClick={onGo} aria-current={on(it) ? 'page' : undefined} className={cx('press flex min-h-10 items-center gap-3 rounded-md px-2.5 font-medium lg:min-h-9', on(it) ? 'shine bg-leaf text-on-leaf shadow-[0_8px_22px_-10px_var(--leaf)]' : 'text-ink-2 hover:translate-x-0.5 hover:bg-leaf-soft')}><I size={18} strokeWidth={1.9} aria-hidden /><span className="flex-1">{t(it.label)}</span><Count n={it.count ?? 0} label={(it.count ?? 0) + ' ' + t('việc chờ')} /></Link></li>; })}</ul>)}</nav>
    </div>
  );
}
export function StudioShell({ groups, places, name, role, top, children, banner }: { groups: NavItem[][]; places: Place[]; name: string; role: string; top: ReactNode; children: ReactNode; banner?: ReactNode }) {
  const [open, setOpen] = useState(false), t = useT();
  return (
    <div className="lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside data-theme="dark" className="forest sticky top-0 hidden h-dvh overflow-hidden p-3 lg:block"><div className="aurora opacity-60"><i /></div><svg aria-hidden viewBox="-120 -200 240 210" className="sway pointer-events-none absolute -bottom-3 left-1/2 w-72 -translate-x-1/2 opacity-25">{[-58, -30, 0, 30, 58].map((r, i) => <path key={r} transform={'rotate(' + r + ')'} d="M0 0C44-50 40-140 0-190C-40-140-44-50 0 0Z" fill={['#57b57f', '#8cc152', '#a3e635'][i % 3]} />)}</svg><Twinkles n={9} className="text-[#d9ff9a] opacity-70" /><div className="relative h-full"><Nav {...{ groups, places, name, role }} /></div></aside>
      <div className="min-w-0">
        <header className="runline glass sticky top-0 z-30 flex h-14 items-center gap-2 px-3 sm:px-6"><button type="button" className={btn('ghost', 'icon', 'lg:hidden')} aria-label={t('Mở menu')} onClick={() => setOpen(true)}><MenuIcon size={20} /></button>{top}</header>
        {banner}
        <main id="main" className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
      <Drawer open={open} onOpenChange={setOpen} title={t('Menu')}><Nav {...{ groups, places, name, role }} onGo={() => setOpen(false)} /></Drawer>
    </div>
  );
}
