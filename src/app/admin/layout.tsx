import { getT } from '@/lib/locale';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { pageAuth } from '@/lib/page';
import { Badge, LinkButton, Logo } from '@/components/ui/display';
import { AdminNav } from '@/components/admin-nav';
export const metadata = { title: { default: 'Quản trị nền tảng', template: '%s · Platform' }, robots: { index: false } };
export default async function AdminLayout({ children }: { children: ReactNode }) { const tr = await getT();
  const { user: u } = await pageAuth();
  if (!u.platformRoles?.length) notFound();
  return <div><header className="border-b border-line bg-surface"><div className="mx-auto flex h-14 max-w-[1360px] items-center gap-4 px-4"><Link href="/admin"><Logo size={22} /></Link><Badge tone="bad" className="min-w-0 truncate">{tr('Nền tảng ·')}{' '}{u.platformRoles.join(', ')}</Badge><span className="flex-1" /><LinkButton href="/app" size="sm" variant="ghost">{tr('Thoát')}</LinkButton></div></header><div className="mx-auto max-w-[1360px] px-4 py-6"><AdminNav /><main id="main">{children}</main></div></div>;
}
