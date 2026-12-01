import { getT } from '@/lib/locale';
import { redirect } from 'next/navigation';
import { one, pageMember, safe, type SP } from '@/lib/page';
import { has } from '@/lib/context';
import { col, oid, isOid } from '@/lib/db';
import { listOrgs } from '@/modules/clients/service';
import { loadQuote } from '@/modules/quotes/service';
import { Card, LinkButton, PageHead } from '@/components/ui/display';
import { PricingEditor, type EditorValue } from '@/components/pricing-editor';
import { quoteAction } from '@/app/w/actions';
import { CURRENCIES } from '@/lib/money';
import { ymd, addDays } from '@/lib/time';
import type { Quote } from '@/lib/schema';

export const metadata = { title: 'Soạn báo giá' };
const unit = (n: number, c: string) => (c === 'VND' ? String(n) : (n / 100).toFixed(2));
export default async function NewQuote({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) { const tr = await getT();
  const { slug } = await params, sp = await searchParams, ctx = await pageMember(slug);
  if (!has(ctx, 'finance.write')) redirect('/denied');
  const orgs = await listOrgs(ctx), tpls = await (await col('quoteTemplates')).find({ workspaceId: ctx.ws._id, current: true }).toArray(), svc = await (await col('services')).find({ workspaceId: ctx.ws._id, active: true }).toArray();
  const edit = isOid(one(sp.id)) ? await safe(() => loadQuote(ctx, one(sp.id))) : null, tpl = isOid(one(sp.tpl)) ? tpls.find((t) => t._id.equals(oid(one(sp.tpl)))) : null, src: Partial<Quote> | null = edit ?? (tpl ? ({ ...tpl.body, title: tpl.name } as Partial<Quote>) : null), cur = src?.currency ?? ctx.ws.currency;
  const v: EditorValue = { id: edit ? String(edit._id) : undefined, orgId: edit ? String(edit.orgId) : one(sp.org), title: src?.title ?? '', lines: src?.lines?.map((l) => ({ description: l.description, qty: String(l.qtyMilli / 1000), unit: unit(l.unitMinor, cur) })) ?? [{ description: '', qty: '1', unit: '' }], discountType: src?.discount?.type ?? 'none', discountValue: src?.discount ? (src.discount.type === 'percent' ? String(src.discount.value / 100) : src.discount.type === 'fixed' ? unit(src.discount.value, cur) : '') : '', taxPercent: String((src?.taxBp ?? 0) / 100), currency: cur, scope: src?.scope, timeline: src?.timeline, terms: src?.terms ?? tr('Gồm số vòng sửa nêu trên. Thay đổi ngoài phạm vi được báo giá riêng trước khi làm.'), revisionCap: src?.revisionCap ?? ctx.ws.policies.revisionCap, validUntil: edit?.validUntil ? ymd(edit.validUntil, ctx.ws.timezone) : ymd(addDays(new Date(), 14), ctx.ws.timezone), schedule: src?.schedule?.map((s) => ({ label: s.label, percent: String(s.percentBp / 100), dueDays: String(s.dueDays) })) ?? [{ label: tr('Đặt cọc'), percent: '50', dueDays: '3' }, { label: tr('Khi bàn giao'), percent: '50', dueDays: '30' }] };
  return <><PageHead title={edit ? tr('Sửa báo giá') : tr('Báo giá mới')} back={{ href: '/w/' + slug + '/quotes', label: tr('Báo giá') }} sub={edit && edit.status !== 'draft' ? tr('Báo giá này đã gửi. Lưu sẽ tạo phiên bản v') + (edit.version + 1) + tr(' và thay thế bản cũ.') : undefined} />{!edit && tpls.length > 0 && <div className="mb-4 flex flex-wrap items-center gap-2"><span className="text-sm text-muted">{tr('Dùng mẫu:')}</span>{tpls.map((t) => <LinkButton key={String(t._id)} size="sm" variant="soft" href={'?tpl=' + t._id}>{t.name} v{t.version}</LinkButton>)}</div>}<Card className="p-5"><PricingEditor key={one(sp.tpl) + one(sp.id)} mode="quote" action={quoteAction.bind(null, slug)} v={v} orgs={orgs.map((o) => ({ value: o.id, label: o.name }))} currencies={Object.keys(CURRENCIES).map((c) => ({ value: c, label: c }))} services={svc.map((s) => ({ name: s.name, unit: s.priceMinor ? String(s.priceMinor) : '' }))} /></Card></>;
}
