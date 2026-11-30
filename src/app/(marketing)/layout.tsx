import type { ReactNode } from 'react';
import Link from 'next/link';
import { Logo, LinkButton } from '@/components/ui/display';
import { MarketingNav, Utm } from '@/components/marketing/nav';
import { getAuth } from '@/lib/session';

const NAV = [['/features', 'Tính năng'], ['/use-cases/design', 'Cho ai'], ['/pricing', 'Bảng giá'], ['/help', 'Hướng dẫn'], ['/blog', 'Nhật ký']] as const;
export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const a = await getAuth();
  return (
    <div className="text-lg">
      <Utm />
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur-sm"><div className="mx-auto flex h-16 max-w-[1200px] items-center gap-2 px-4"><Link href="/" aria-label="ClientSpace, trang chủ"><Logo size={26} /></Link><nav aria-label="Chính" className="ml-6 hidden flex-1 gap-1 lg:flex">{NAV.map(([h, l]) => <Link key={h} href={h} className="rounded-md px-3 py-2 text-base font-medium text-ink-2 hover:bg-sunken hover:text-ink">{l}</Link>)}</nav><span className="flex-1 lg:hidden" />{a && !a.user.isDemo ? <LinkButton href="/app">Vào ClientSpace</LinkButton> : <><LinkButton href="/login" variant="ghost" className="hidden sm:inline-flex">Đăng nhập</LinkButton><LinkButton href="/demo" data-cta="nav-demo">Xem demo</LinkButton></>}<MarketingNav items={NAV.map(([href, label]) => ({ href, label }))} /></div></header>
      <main id="main">{children}</main>
      <footer className="mt-24 border-t border-line"><div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 text-base sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]"><div><Logo size={24} /><p className="mt-3 max-w-[36ch] text-muted">Cổng góp ý, duyệt và bàn giao cho freelancer và studio sáng tạo tại Việt Nam.</p></div>{[['Sản phẩm', [['/features', 'Tính năng'], ['/pricing', 'Bảng giá'], ['/demo', 'Demo'], ['/changelog', 'Thay đổi']]], ['Cho ai', [['/use-cases/design', 'Thiết kế'], ['/use-cases/video', 'Dựng video'], ['/use-cases/web', 'Website']]], ['Hỗ trợ', [['/help', 'Hướng dẫn và FAQ'], ['/contact', 'Liên hệ'], ['/legal/terms', 'Điều khoản'], ['/legal/privacy', 'Quyền riêng tư']]]].map(([t, l]) => <div key={t as string}><p className="mb-2 font-semibold">{t as string}</p><ul className="space-y-1.5">{(l as string[][]).map(([h, x]) => <li key={h}><Link className="text-muted hover:text-ink hover:underline" href={h}>{x}</Link></li>)}</ul></div>)}</div></footer>
    </div>
  );
}
