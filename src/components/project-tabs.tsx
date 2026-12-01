'use client';
import { useT } from './i18n-client';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { Status, TabLinks } from './ui/display';
import { Menu, MenuItem, MenuLabel } from './ui/overlay';
import { projectStatusAction } from '@/app/w/actions';
import { toast } from './ui/toast';
/** The review room covers the screen and brings its own heading. */
export function HideInRoom({ children }: { children: React.ReactNode }) { return usePathname().includes('/d/') ? null : <>{children}</>; }
export function ProjectTabs({ items, base }: { items: { href: string; label: string; key: string; count?: number }[]; base: string }) { const tr = useT();
  const p = usePathname();
  return <TabLinks label={tr('Mục trong dự án')} items={items} current={p.slice(base.length + 1).split('/')[0] ?? ''} />;
}
export function StatusMenu({ slug, id, status, next }: { slug: string; id: string; status: string; next: { value: string; label: string }[] }) { const tr = useT();
  const router = useRouter();
  return <Menu align="start" trigger={<button type="button" className="press flex items-center gap-1 rounded-full" aria-label={tr('Đổi trạng thái dự án')}><Status s={status} /><ChevronDown size={14} /></button>}><MenuLabel>{tr('Chuyển sang')}</MenuLabel>{next.map((n) => <MenuItem key={n.value} onSelect={async () => { const r = await projectStatusAction(slug, null, { id, status: n.value }); if (r.ok) { toast.ok(r.message!); router.refresh(); } else toast.bad(r.message); }}>{n.label}</MenuItem>)}</Menu>;
}
