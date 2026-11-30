import { redirect } from 'next/navigation';
import { one, pageMember, safe, type SP } from '@/lib/page';
import { has } from '@/lib/context';
import { isOid } from '@/lib/db';
import { listOrgs } from '@/modules/clients/service';
import { listProjects } from '@/modules/projects/service';
import { loadInvoice } from '@/modules/invoices/service';
import { Card, PageHead } from '@/components/ui/display';
import { PricingEditor, type EditorValue } from '@/components/pricing-editor';
import { invoiceAction } from '@/app/w/actions';
import { CURRENCIES } from '@/lib/money';
import { addDays, ymd } from '@/lib/time';
export const metadata = { title: 'Yêu cầu thanh toán' };
const unit = (n: number, c: string) => (c === 'VND' ? String(n) : (n / 100).toFixed(2));
export default async function NewInvoice({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params, sp = await searchParams, ctx = await pageMember(slug);
  if (!has(ctx, 'finance.write')) redirect('/denied');
  const e = isOid(one(sp.id)) ? await safe(() => loadInvoice(ctx, one(sp.id))) : null, orgs = await listOrgs(ctx), ps = (await listProjects(ctx)).rows, c = e?.currency ?? ctx.ws.currency;
  const v: EditorValue = { id: e ? String(e._id) : undefined, orgId: e ? String(e.orgId) : one(sp.org), projectId: e?.projectId ? String(e.projectId) : '', title: e?.title ?? '', lines: e?.lines.map((l) => ({ description: l.description, qty: String(l.qtyMilli / 1000), unit: unit(l.unitMinor, c) })) ?? [{ description: '', qty: '1', unit: '' }], discountType: e?.discount.type ?? 'none', discountValue: e ? (e.discount.type === 'percent' ? String(e.discount.value / 100) : e.discount.type === 'fixed' ? unit(e.discount.value, c) : '') : '', taxPercent: String((e?.taxBp ?? 0) / 100), currency: c, dueAt: e?.dueAt ? ymd(e.dueAt, ctx.ws.timezone) : ymd(addDays(new Date(), 7), ctx.ws.timezone), notes: e?.notes };
  return <><PageHead title={e ? 'Sửa bản nháp ' + e.number : 'Yêu cầu thanh toán mới'} back={{ href: '/w/' + slug + '/invoices', label: 'Thanh toán' }} /><Card className="p-5"><PricingEditor mode="invoice" action={invoiceAction.bind(null, slug)} v={v} orgs={orgs.map((o) => ({ value: o.id, label: o.name }))} projects={ps.filter((p) => p.orgId).map((p) => ({ value: String(p._id), label: p.name, org: String(p.orgId) }))} currencies={Object.keys(CURRENCIES).map((x) => ({ value: x, label: x }))} /></Card></>;
}
