'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog as D } from 'radix-ui';
import { Bell, Check, LogOut, Moon, Plus, Search, Sun, User } from 'lucide-react';
import { Avatar, btn, cx } from '../ui/display';
import { Menu, MenuItem, MenuLabel, MenuSep } from '../ui/overlay';
import { useLocale, useT } from '../i18n-client';
import { relative } from '@/lib/time';
import { setFx, useFx } from '../fx/fx';
import { toast } from '../ui/toast';
import { logoutAction, readAction, setPrefCookie } from '@/modules/auth/actions';

interface Hit { kind: string; title: string; sub: string; href: string }
export function CommandK({ slug, door, quick }: { slug: string; door: 'w' | 'p'; quick?: { label: string; href: string }[] }) {
  const t = useT(), router = useRouter(), [open, setOpen] = useState(false), [q, setQ] = useState(''), [hits, setHits] = useState<Hit[]>([]), [i, setI] = useState(0), [state, setState] = useState<'idle' | 'load' | 'done' | 'err'>('idle');
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); setState('idle'); return; }
    const ac = new AbortController(); setState('load');
    const id = setTimeout(() => { fetch('/api/search?ws=' + slug + '&door=' + door + '&q=' + encodeURIComponent(q), { signal: ac.signal }).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => { setHits(j.data); setI(0); setState('done'); }).catch((e) => { if (e?.name !== 'AbortError') setState('err'); }); }, 220);
    return () => { clearTimeout(id); ac.abort(); };
  }, [q, slug, door]);
  const list: Hit[] = q.trim().length < 2 ? (quick ?? []).map((x) => ({ kind: t('Đi tới'), title: t(x.label), sub: '', href: x.href })) : hits;
  const go = (h: string) => { setOpen(false); setQ(''); router.push(h); };
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger asChild><button type="button" className="press flex h-10 min-w-10 items-center justify-center gap-2 rounded-md text-muted hover:bg-sunken sm:w-full sm:max-w-64 sm:shrink sm:basis-64 sm:justify-start sm:border sm:border-line sm:bg-surface sm:px-3" aria-label={t('Tìm kiếm')}><Search size={17} /><span className="hidden flex-1 text-left sm:block">{t('Tìm kiếm')}</span><kbd className="num hidden rounded border border-line px-1 text-xs sm:block">Ctrl K</kbd></button></D.Trigger>
      <D.Portal><D.Overlay className="animate-fade fixed inset-0 z-50 bg-black/55" /><D.Content aria-describedby={undefined} className="animate-in fixed inset-x-3 top-[10dvh] z-50 mx-auto max-w-xl overflow-hidden rounded-xl bg-surface shadow-pop outline-none"><D.Title className="sr-only">{t('Tìm kiếm')}</D.Title>
        <div className="flex items-center gap-3 border-b border-line px-4"><Search size={18} className="text-muted" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Tìm dự án, sản phẩm, góp ý…')} aria-label={t('Tìm kiếm')} className="h-14 flex-1 bg-transparent text-lg outline-none" role="combobox" aria-expanded aria-controls="cmdk" aria-activedescendant={list[i] ? 'cmdk-' + i : undefined} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, list.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); } else if (e.key === 'Enter' && list[i]) go(list[i].href); }} /></div>
        <ul id="cmdk" role="listbox" aria-label={t('Kết quả')} className="max-h-[55dvh] overflow-y-auto p-2">
          {list.map((h, k) => <li key={k} id={'cmdk-' + k} role="option" aria-selected={k === i}><button type="button" tabIndex={-1} onMouseEnter={() => setI(k)} onClick={() => go(h.href)} className={cx('flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-1.5 text-left', k === i && 'bg-sunken')}><span className="w-20 flex-none text-xs text-muted">{h.kind}</span><span className="min-w-0 flex-1 truncate">{h.title}</span><span className="max-w-40 truncate text-sm text-muted">{h.sub}</span></button></li>)}
          {state === 'load' && !list.length && <li className="p-4 text-center text-muted">{t('Đang tìm…')}</li>}{state === 'done' && !hits.length && <li className="p-4 text-center text-muted">{t('Không thấy kết quả trong phạm vi của bạn')}</li>}{state === 'err' && <li className="p-4 text-center text-bad">{t('Không tìm được, thử lại.')}</li>}
        </ul></D.Content></D.Portal>
    </D.Root>
  );
}
interface N { id: string; title: string; body: string; href: string; at: string; read: boolean }
export function BellMenu({ slug, allHref }: { slug: string; allHref: string }) {
  const t = useT(), { locale } = useLocale(), router = useRouter(), [rows, set] = useState<N[] | null>(null), [n, setN] = useState(0), stop = useRef(false);
  const load = useCallback(async () => { try { const r = await fetch('/api/notifications?ws=' + slug, { cache: 'no-store' }); if (r.status === 401) { stop.current = true; return; } if (r.ok) { const j = (await r.json()).data; set(j.rows); setN(j.unread); } } catch { /* offline */ } }, [slug]);
  useEffect(() => { void load(); const id = setInterval(() => { if (!stop.current && document.visibilityState === 'visible') void load(); }, 30_000); return () => clearInterval(id); }, [load]);
  return (
    <Menu trigger={<button type="button" className={btn('ghost', 'icon', 'relative')} aria-label={n ? t('Thông báo, {n} chưa đọc', { n }) : t('Thông báo')}><Bell size={19} />{n > 0 && <span className="pin absolute top-0.5 right-0 grid h-[18px] min-w-[18px] place-items-center bg-mark px-1 text-[10px] leading-none font-bold text-on-mark">{n}</span>}</button>}>
      <div className="w-[min(22rem,90vw)]"><div className="flex items-center justify-between px-2.5 py-1.5"><span className="font-semibold">{t('Thông báo')}</span>{n > 0 && <button type="button" className={btn('ghost', 'sm')} onClick={async () => { await readAction(null, {}); void load(); }}><Check size={14} />{t('Đã đọc hết')}</button>}</div>
        {rows === null ? <p className="p-3 text-muted">{t('Đang tải…')}</p> : rows.length ? rows.map((r) => <MenuItem key={r.id} onSelect={() => { if (!r.read) { setN((x) => Math.max(0, x - 1)); void readAction(null, { id: r.id }); } if (r.href) router.push(r.href); }}><span className="flex min-w-0 flex-1 gap-2 py-1.5"><span className={cx('mt-1.5 size-2 flex-none rounded-full', r.read ? 'bg-transparent' : 'bg-mark')} /><span className="min-w-0"><span className={cx('block', !r.read && 'font-semibold')}>{r.title}</span>{r.body && <span className="block truncate text-sm text-muted">{r.body}</span>}<span className="text-xs text-muted">{relative(r.at, locale)}</span></span></span></MenuItem>) : <p className="p-4 text-center text-muted">{t('Chưa có thông báo')}</p>}
        <MenuSep /><MenuItem asChild><Link href={allHref}>{t('Xem tất cả và tuỳ chọn')}</Link></MenuItem></div>
    </Menu>
  );
}
export function ThemeToggle() {
  const t = useT(), router = useRouter();
  return <button type="button" className={btn('ghost', 'icon')} aria-label={t('Đổi sáng/tối')} title={t('Đổi sáng/tối')} onClick={async () => { const d = document.documentElement, n = d.dataset.theme === 'dark' ? 'light' : 'dark'; d.dataset.theme = n; await setPrefCookie('theme', n); router.refresh(); }}><Sun size={18} className="dark:hidden" /><Moon size={18} className="hidden dark:block" /></button>;
}
export function ProfileMenu({ name, email, avatar, admin }: { name: string; email: string; avatar: string | null; admin: boolean }) { const tr = useT();
  const t = useT(), router = useRouter(), { locale } = useLocale(), fx = useFx();
  return <Menu trigger={<button type="button" aria-label={t('Tài khoản')} className="press grid size-10 place-items-center rounded-full"><Avatar name={name} src={avatar} size={32} /></button>}><MenuLabel>{name}<br />{email}</MenuLabel><MenuSep /><MenuItem asChild><Link href="/account"><User size={15} />{t('Tài khoản')}</Link></MenuItem><MenuItem asChild><Link href="/app">{t('Chuyển không gian')}</Link></MenuItem>{admin && <MenuItem asChild><Link href="/admin">Platform admin</Link></MenuItem>}<MenuItem onSelect={async () => { await setPrefCookie('locale', locale === 'vi' ? 'en' : 'vi'); router.refresh(); }}>{locale === 'vi' ? 'English' : tr('Tiếng Việt')}</MenuItem><MenuItem onSelect={() => setFx(!fx)}>{fx ? t('Tắt hiệu ứng') : t('Bật hiệu ứng')}</MenuItem><MenuItem asChild><Link href="/support">{t('Hỗ trợ')}</Link></MenuItem><MenuSep /><MenuItem tone="bad" onSelect={() => { try { for (const k of Object.keys(sessionStorage)) if (k.startsWith('cs-draft:')) sessionStorage.removeItem(k); } catch { /* blocked */ } void logoutAction(); }}><LogOut size={15} />{t('Đăng xuất')}</MenuItem></Menu>;
}
export function QuickCreate({ items }: { items: { label: string; href: string }[] }) {
  const t = useT();
  return items.length ? <Menu trigger={<button type="button" aria-label={t('Tạo mới')} className={btn('primary', 'md', 'px-3')}><Plus size={17} /><span className="hidden sm:inline">{t('Tạo')}</span></button>}>{items.map((i) => <MenuItem key={i.href} asChild><Link href={i.href}>{t(i.label)}</Link></MenuItem>)}</Menu> : null;
}
export function DemoBar({ role, action }: { role: 'studio' | 'client'; action: (p: unknown, f: any) => Promise<any> }) { const tr = useT();
  const router = useRouter(), [busy, set] = useState(false);
  const go = async (as: string) => { set(true); const r = await action(null, { as }); set(false); if (r.ok) { router.push(r.redirectTo); router.refresh(); } else toast.bad(r.message); };
  return <div className="no-print flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-leaf px-4 py-2 text-sm text-on-leaf"><span><b>{tr('Bản demo riêng của bạn.')}</b>{' '}{tr('Dữ liệu tổng hợp, tự xoá sau 4 giờ.')}</span><button type="button" disabled={busy} className="font-semibold underline underline-offset-4" onClick={() => go(role === 'studio' ? 'client' : 'studio')}>{busy ? tr('Đang chuyển…') : role === 'studio' ? tr('Xem với vai khách hàng') : tr('Xem với vai studio')}</button><a className="underline underline-offset-4" href="/demo">{tr('Làm lại từ đầu')}</a><a className="underline underline-offset-4" href="/signup">{tr('Tạo tài khoản thật')}</a></div>;
}
