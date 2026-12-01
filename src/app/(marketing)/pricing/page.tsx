import { getT } from '@/lib/locale';
import type { Metadata } from 'next';
import { Check, Minus } from 'lucide-react';
import { activePlans } from '@/modules/billing/service';
import { FEATURE_LABEL, LIMIT_LABEL, PRICING_POLICY } from '@/modules/billing/plans';
import type { Feature } from '@/lib/schema';
import { Closing, Wrap } from '@/components/marketing/parts';
import { LinkButton } from '@/components/ui/display';
import { formatMoney } from '@/lib/money';
import { fmtBytes } from '@/lib/time';
export const metadata: Metadata = { title: 'Bảng giá', description: 'So sánh gói, hạn mức và chu kỳ của ClientSpace.', alternates: { canonical: '/pricing' } };
export const dynamic = 'force-dynamic';
export default async function Pricing() { const tr = await getT();
  const plans = await activePlans(), feats = Object.keys(FEATURE_LABEL) as Feature[];
  return (
    <><Wrap className="relative pt-14"><h1 className="relative text-5xl sm:text-6xl">{tr('Bảng giá')}</h1><p className="mt-5 max-w-[60ch] text-xl text-ink-2">{tr('Giá dưới đây là')}{' '}<b>{tr('giá thử nghiệm')}</b>{' '}{tr('để kiểm tra quy trình, chưa phải giá bán chính thức. Chưa gồm thuế nếu có. Thanh toán bằng chuyển khoản, không tự gia hạn.')}</p>
      <ul className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">{plans.map((p) => <li key={p.code} className="flex flex-col rounded-xl border border-line bg-surface p-6"><h2 className="text-2xl">{p.name}</h2><p className="text-base text-muted">{tr(p.tagline)}</p><p className="mt-5 font-display text-4xl font-semibold">{p.prices[0] ? formatMoney(p.prices[0].amountMinor, p.prices[0].currency) : tr('Miễn phí')}</p><p className="text-base text-muted">{p.prices[0] ? tr('mỗi tháng') : tr('không giới hạn thời gian')}{p.prices[1] && tr(', hoặc ') + formatMoney(p.prices[1].amountMinor, p.prices[1].currency) + tr(' mỗi năm')}</p>{p.priceLabel && <p className="mt-1 text-base font-medium text-warn">{tr(p.priceLabel)}</p>}<ul className="mt-5 space-y-1.5 text-base">{Object.entries(LIMIT_LABEL).map(([k, l]) => <li key={k} className="flex justify-between gap-3"><span className="text-muted">{tr(l)}</span><b>{k === 'storageBytes' ? fmtBytes(p.limits.storageBytes) : p.limits[k as 'seats']}</b></li>)}</ul><div className="mt-auto pt-6"><LinkButton href="/signup" variant={p.code === 'studio' ? 'primary' : 'soft'} className="w-full" data-cta={'pricing-' + p.code}>{p.trialDays ? tr('Dùng thử ') + p.trialDays + tr(' ngày') : tr('Bắt đầu')}</LinkButton></div></li>)}</ul></Wrap>
      <Wrap className="mt-20"><h2 className="mb-6 text-3xl">{tr('So sánh tính năng')}</h2><div className="scroll-x" tabIndex={0} role="region" aria-label={tr('So sánh tính năng')}><table className="w-full min-w-[44rem] text-left text-base"><caption className="sr-only">{tr('So sánh tính năng theo gói')}</caption><thead><tr><th className="py-3 font-medium text-muted">{tr('Tính năng')}</th>{plans.map((p) => <th key={p.code} className="w-32 py-3 text-center font-semibold">{p.name}</th>)}</tr></thead><tbody>{feats.map((f) => <tr key={f} className="border-t border-line"><td className="py-3">{tr(FEATURE_LABEL[f])}</td>{plans.map((p) => <td key={p.code} className="text-center">{p.features.includes(f) ? <Check size={18} className="inline text-ok" aria-label={tr('Có')} /> : <Minus size={16} className="inline text-line-strong" aria-label={tr('Không')} />}</td>)}</tr>)}</tbody></table></div></Wrap>
      <Wrap className="mt-16"><h2 className="mb-4 text-3xl">{tr('Cách tính hạn mức')}</h2><ul className="max-w-[70ch] list-disc space-y-2 pl-5 text-ink-2">{PRICING_POLICY.rules.map((r) => <li key={r}>{tr(r)}</li>)}<li>{tr('Khi hạ gói hoặc hết hạn, dữ liệu không bị xoá. Bạn vẫn xem và xuất được; chỉ tạo mới bị tạm dừng.')}</li></ul></Wrap><Closing /></>
  );
}
