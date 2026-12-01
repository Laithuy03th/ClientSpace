import Link from 'next/link';
import type { ReactNode } from 'react';
import { LocaleSwitch } from './locale-switch';
import { Logo } from './ui/display';

export function AuthShell({ title, sub, children, foot }: { title: string; sub?: ReactNode; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <main id="main" className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between"><Link href="/" className="inline-flex w-fit"><Logo size={26} /></Link><LocaleSwitch /></div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10"><h1 className="text-3xl">{title}</h1>{sub && <p className="mt-2 text-muted">{sub}</p>}<div className="mt-6">{children}</div>{foot && <div className="mt-6 text-sm text-muted">{foot}</div>}</div>
      </main>
      <aside aria-hidden className="relative hidden overflow-hidden bg-[#2b2d2f] lg:block">
        <div className="absolute inset-0 grid place-items-center p-14"><div className="relative w-full max-w-md"><img src="/art/moctra-poster-v2.jpg" alt="" className="w-full shadow-pop" /><span className="pin absolute top-[33%] left-[36%] grid size-9 -translate-y-full place-items-center border-2 border-white bg-[#c8380f] font-bold text-white">1</span><div className="absolute top-[36%] left-[44%] w-60 rounded-lg bg-white p-3 text-sm text-[#17181a] shadow-pop"><b>Lan Phương</b><p className="mt-0.5">Dòng này đang đè lên mép mặt trời, nhìn hơi vướng.</p></div><div className="absolute -right-4 -bottom-5 rounded-lg bg-[#0f7048] px-4 py-2 font-semibold text-white shadow-pop">Duyệt bản v2</div></div></div>
      </aside>
    </div>
  );
}
