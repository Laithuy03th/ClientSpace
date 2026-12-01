import { getT } from '@/lib/locale';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Logo, LinkButton } from '@/components/ui/display';
import { MarketingNav, Utm } from '@/components/marketing/nav';
import { LocaleSwitch } from '@/components/locale-switch';
import { FxToggle, Leaves, Twinkles } from '@/components/fx/fx';
import { getAuth } from '@/lib/session';

const NAV = [['/features', 'Tính năng'], ['/use-cases/design', 'Cho ai'], ['/pricing', 'Bảng giá'], ['/help', 'Hướng dẫn'], ['/blog', 'Nhật ký']] as const;
export default async function MarketingLayout({ children }: { children: ReactNode }) { const tr = await getT();
  const a = await getAuth();
  return (
    <div className="relative text-lg"><div aria-hidden className="scroll-line" />
      <Utm />
      <header className="runline glass sticky top-0 z-40"><div className="mx-auto flex h-[4.25rem] max-w-[1200px] items-center gap-2 px-4"><Link href="/" aria-label={tr('ClientSpace, trang chủ')}><Logo size={26} /></Link><nav aria-label={tr('Chính')} className="ml-6 hidden flex-1 gap-1 lg:flex">{NAV.map(([h, l]) => <Link key={h} href={h} className="group relative rounded-full px-3.5 py-2 text-base font-medium text-ink-2 transition-colors hover:bg-leaf-soft hover:text-leaf-2 dark:hover:text-leaf">{tr(l)}</Link>)}</nav><span className="flex-1 lg:hidden" />{a && !a.user.isDemo ? <LinkButton href="/app">{tr('Vào ClientSpace')}</LinkButton> : <><LinkButton href="/login" variant="ghost" className="hidden sm:inline-flex">{tr('Đăng nhập')}</LinkButton><LinkButton href="/demo" data-cta="nav-demo" variant="mark" className="rounded-full">{tr('Xem demo')}</LinkButton></>}<span className="hidden sm:block"><LocaleSwitch /></span><MarketingNav items={NAV.map(([href, label]) => ({ href, label: tr(label) }))} /></div></header>
      <div className="relative"><div aria-hidden className="absolute fade-b inset-x-0 top-0 h-[38rem] overflow-hidden"><div className="aurora opacity-70"><i /></div></div><main id="main" className="relative">{children}</main></div>
      <footer className="forest relative mt-40 text-base">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-[4.9rem] h-20 overflow-hidden"><svg className="wave wave-2 h-20 opacity-40" viewBox="0 0 2400 80" preserveAspectRatio="none"><path fill="#1f8a55" d="M0 46c200-60 400-60 600 0s400 60 600 0 400-60 600 0 400 60 600 0v40H0z" /></svg><svg className="wave h-20" viewBox="0 0 2400 80" preserveAspectRatio="none"><path fill="#0f5136" d="M0 52c150-44 300-44 450 0s300 40 450 0 300-44 450 0 300 40 450 0 300-44 600 0v40H0z" /></svg></div>
        <div className="relative overflow-hidden"><div className="aurora"><i /></div><Leaves n={14} fireflies={26} /><Twinkles n={12} className="text-[#d9ff9a]" />
          <div className="relative mx-auto max-w-[1200px] px-4 pt-16 pb-8">
            <div className="flex flex-wrap items-end justify-between gap-8 border-b border-white/15 pb-12"><p className="sheen max-w-[16ch] font-display text-5xl font-bold tracking-tight sm:text-6xl">{tr('Việc đúng chỗ, lá đúng mùa.')}</p><div className="flex flex-wrap gap-3"><LinkButton href="/signup" size="lg" variant="mark" className="rounded-full !bg-[#a3e635] !text-[#0a2417] hover:!bg-[#bef264]" data-cta="footer-signup">{tr('Tạo studio miễn phí')}</LinkButton><LinkButton href="/demo" size="lg" variant="ghost" className="rounded-full border border-white/40 !text-white hover:!bg-white/10" data-cta="footer-demo">{tr('Xem demo')}</LinkButton></div></div>
            <div className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]"><div><Logo size={26} className="[--leaf:#a3e635]" /><p className="mt-4 max-w-[38ch] text-[#cfeed6]">{tr('Cổng góp ý, duyệt và bàn giao cho freelancer và studio sáng tạo tại Việt Nam.')}</p><div className="mt-5 flex flex-wrap gap-2"><FxToggle className="!text-white hover:!bg-white/10" /></div></div>{[[tr('Sản phẩm'), [['/features', tr('Tính năng')], ['/pricing', tr('Bảng giá')], ['/demo', 'Demo'], ['/changelog', tr('Thay đổi')]]], [tr('Cho ai'), [['/use-cases/design', tr('Thiết kế')], ['/use-cases/video', tr('Dựng video')], ['/use-cases/web', 'Website']]], [tr('Hỗ trợ'), [['/help', tr('Hướng dẫn và FAQ')], ['/contact', tr('Liên hệ')], ['/legal/terms', tr('Điều khoản')], ['/legal/privacy', tr('Quyền riêng tư')]]]].map(([t, l]) => <div key={t as string}><p className="mb-3 font-display text-xl font-semibold text-white">{t as string}</p><ul className="space-y-2.5">{(l as string[][]).map(([h, x]) => <li key={h}><Link className="text-[#cfeed6] underline-offset-4 transition-[color,padding] hover:pl-1 hover:text-white hover:underline" href={h}>{x}</Link></li>)}</ul></div>)}</div>
            <p className="border-t border-white/15 pt-6 text-sm text-[#b5dcc0]">{tr('Hình và video trên trang là dữ liệu tổng hợp do ClientSpace tự vẽ.')}</p>
          </div></div>
      </footer>
    </div>
  );
}
