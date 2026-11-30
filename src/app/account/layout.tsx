import type { ReactNode } from 'react';
import Link from 'next/link';
import { pageAuth } from '@/lib/page';
import { Logo, LinkButton } from '@/components/ui/display';
import { AccountTabs } from '@/components/account-ui';
export default async function AccountLayout({ children }: { children: ReactNode }) {
  await pageAuth();
  return <div className="mx-auto max-w-3xl px-4 py-8"><div className="mb-8 flex items-center justify-between"><Link href="/app"><Logo size={24} /></Link><LinkButton href="/app" variant="ghost" size="sm">Quay lại làm việc</LinkButton></div><main id="main"><h1 className="mb-4 text-3xl">Tài khoản</h1><AccountTabs />{children}</main></div>;
}
