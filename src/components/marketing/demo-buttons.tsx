'use client';
import { useT } from '../i18n-client';
import { useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2 } from 'lucide-react';
import { demoAction, resetDemoAction } from '@/app/actions';
import { toast } from '../ui/toast';
import { btn } from '../ui/display';
export function DemoButtons({ inDemo, icons }: { inDemo: boolean; icons: [ReactNode, ReactNode] }) { const tr = useT();
  const router = useRouter(), [busy, start] = useTransition(), [which, setW] = useState('');
  const go = (as: string) => { setW(as); start(async () => { const r = await demoAction(null, { as }); if (r.ok) { router.push(r.redirectTo!); router.refresh(); } else toast.bad(r.message); }); };
  return <><div className="mt-10 grid max-w-3xl gap-4 sm:grid-cols-2">{([['studio', tr('Vào với vai studio'), tr('Xem việc đang chờ, đọc góp ý, gửi bản mới.')], ['client', tr('Vào với vai khách hàng'), tr('Góp ý, duyệt, chấp thuận phát sinh và thanh toán.')]] as const).map(([k, t, d], i) => <button key={k} type="button" disabled={busy} data-cta={'demo-' + k} onClick={() => go(k)} className="press group rounded-xl border border-line bg-surface p-6 text-left hover:border-leaf disabled:opacity-60">{icons[i]}<span className="mt-4 flex items-center gap-2 font-display text-2xl font-semibold">{t}{busy && which === k ? <Loader2 size={20} className="animate-spin" /> : <ArrowRight size={20} className="transition-transform group-hover:translate-x-1" />}</span><span className="mt-1 block text-base text-muted">{busy && which === k ? tr('Đang chuẩn bị dữ liệu của riêng bạn…') : d}</span></button>)}</div>{inDemo && <button type="button" disabled={busy} className={btn('ghost', 'md', 'mt-4')} onClick={() => start(async () => { const r = await resetDemoAction(null, {}); if (r.ok) toast.ok(tr('Đã xoá bản demo cũ. Chọn vai để tạo bản mới.')); else toast.bad(r.message); router.refresh(); })}>{tr('Xoá bản demo hiện tại và làm lại từ đầu')}</button>}</>;
}
