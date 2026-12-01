'use client';
import { useT } from '../i18n-client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu as M } from 'lucide-react';
import { btn } from '../ui/display';
import { LocaleSwitch } from '../locale-switch';
import { Drawer } from '../ui/overlay';
import { consentUtmAction } from '@/app/actions';
export function MarketingNav({ items }: { items: { href: string; label: string }[] }) { const tr = useT();
  const [o, set] = useState(false);
  return <><button type="button" aria-label={tr('Mở menu')} className={btn('ghost', 'icon', 'lg:hidden')} onClick={() => set(true)}><M size={20} /></button><Drawer open={o} onOpenChange={set} title="Menu"><nav className="space-y-1 p-2 text-lg">{[...items, { href: '/login', label: tr('Đăng nhập') }, { href: '/signup', label: tr('Tạo tài khoản') }, { href: '/contact', label: tr('Liên hệ') }].map((i) => <Link key={i.href} href={i.href} onClick={() => set(false)} className="block rounded-md px-3 py-3 hover:bg-sunken">{i.label}</Link>)}<div className="px-1 pt-3 sm:hidden"><LocaleSwitch /></div></nav></Drawer></>;
}
/** First-party, allow-listed UTM fields and CTA names only. No third-party script, no visitor profile. */
export function Utm() {
  useEffect(() => {
    const q = new URLSearchParams(location.search), keep = new URLSearchParams([...q].filter(([k]) => /^utm_(source|medium|campaign|content|term)$/.test(k))), ref = q.get('ref') ?? '';
    if (keep.size || ref) void consentUtmAction(null, { q: keep.toString(), ref });
    const f = (e: MouseEvent) => { const at = (e.target as HTMLElement).closest<HTMLElement>('[data-cta]')?.dataset.cta; if (at) navigator.sendBeacon('/api/telemetry', new Blob([JSON.stringify({ e: 'cta_click', at, utm: keep.toString() })], { type: 'application/json' })); };
    addEventListener('click', f); return () => removeEventListener('click', f);
  }, []);
  return null;
}
