'use client';
import { useT } from '../i18n-client';
import { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { btn, cx } from '../ui/display';
import { poster } from '@/lib/art';
const P = [{ n: 1, x: 33, y: 10, t: 'Tiêu đề hơi nhỏ, đứng xa 2 mét không đọc được.' }, { n: 2, x: 50, y: 38, t: 'Tổng thể nhạt quá. Ô long nên đậm và ấm hơn.' }, { n: 3, x: 48, y: 83, t: 'Hộp trà rõ rồi, giữ nguyên chữ trên hộp.' }];
/** A working miniature of the real review room, on the same synthetic artwork the demo uses. */
export function HeroDemo() { const tr = useT();
  const [v, setV] = useState<1 | 2>(1), [on, setOn] = useState(1), [ok, setOk] = useState(false), cur = P.find((p) => p.n === on)!;
  return (
    <div className="overflow-hidden rounded-xl bg-[#2b2d2f] shadow-pop">
      <div className="flex items-center gap-2 bg-[#17181a] px-3 py-2 text-base text-white"><span className="min-w-0 flex-1 truncate font-semibold">{tr('Poster ra mắt')}</span><div role="radiogroup" aria-label={tr('Chọn phiên bản')} className="flex rounded-md bg-white/10 p-0.5">{([1, 2] as const).map((n) => <button key={n} type="button" role="radio" aria-checked={v === n} onClick={() => { setV(n); setOk(false); }} className={cx('press min-h-9 rounded px-3 font-semibold', v === n ? 'bg-white text-black' : 'text-white')}>v{n}</button>)}</div></div>
      <div className="relative mx-auto aspect-[4/5] w-full max-w-[26rem] overflow-hidden py-5">
        {([1, 2] as const).map((n) => <img key={n} {...poster(n, '(max-width: 640px) 80vw, 24rem')} alt={n === v ? tr('Poster trà Mộc Trà, phiên bản ') + n : ''} width={1600} height={2000} fetchPriority={n === 1 ? 'high' : 'low'} className={cx('absolute inset-5 size-[calc(100%-2.5rem)] object-contain transition-opacity duration-300', n === v ? 'opacity-100' : 'opacity-0')} />)}
        <div className="absolute inset-5">{v === 1 && P.map((p) => <button key={p.n} type="button" aria-pressed={on === p.n} aria-label={tr('Góp ý ') + p.n + ': ' + tr(p.t)} onClick={() => setOn(p.n)} className={cx('pin absolute grid size-9 place-items-center border-2 border-white bg-[#c8380f] font-bold text-white shadow-[0_2px_8px_rgb(0_0_0/.5)] transition-transform before:absolute before:-inset-2', on === p.n ? 'z-10' : 'hover:scale-110')} style={{ left: p.x + '%', top: p.y + '%', transform: 'translate(-2px,-100%)' + (on === p.n ? ' scale(1.2)' : ''), transformOrigin: '0 100%' }}>{p.n}</button>)}</div>
        {ok && <div aria-hidden className="absolute inset-0 grid place-items-center"><div className="animate-stamp rounded-xl border-[6px] border-[#1fa56c] bg-[#0f7048]/90 px-6 py-3 font-display text-3xl font-bold text-white uppercase">{tr('Đã duyệt v2')}</div></div>}
      </div>
      <div aria-live="polite" className="min-h-[6.5rem] bg-white p-4 text-base text-[#17181a]">
        {v === 1 ? <div className="flex gap-3"><span className="pin grid size-8 flex-none place-items-center bg-[#c8380f] font-bold text-white">{cur.n}</span><div><p className="font-semibold">{tr('Lan Phương, khách hàng')}</p><p>{tr(cur.t)}</p></div></div>
          : ok ? <div className="flex items-center justify-between gap-3"><p><b>{tr('Đã ghi lại:')}</b>{' '}{tr('đúng bản v2, đúng người, đúng thời điểm. Bản này không sửa được nữa.')}</p><button type="button" className={btn('soft', 'sm', 'flex-none !bg-white !text-black')} onClick={() => { setOk(false); setV(1); }}><RotateCcw size={14} />{tr('Thử lại')}</button></div>
          : <div className="flex flex-wrap items-center justify-between gap-3"><p className="flex-1 basis-52"><b>{tr('Bản v2')}</b>{tr(': chữ lớn gần gấp đôi, nền xanh đậm, giữ chữ trên hộp.')}</p><button type="button" className="press inline-flex min-h-11 items-center gap-2 rounded-md bg-[#0f7048] px-5 font-semibold text-white" onClick={() => setOk(true)}><Check size={18} strokeWidth={3} />{tr('Duyệt bản v2')}</button></div>}
      </div>
    </div>
  );
}
