import { redirect } from 'next/navigation';
import { pageMember } from '@/lib/page';
import { has } from '@/lib/context';
import { Card, CardHead, QuotaState } from '@/components/ui/display';
import { ActionForm, Check, Input, Submit, Textarea } from '@/components/ui/form';
import { AccentPick, LogoPick } from '@/components/settings-ui';
import { brandingAction } from '@/app/w/actions';
export const metadata = { title: 'Thương hiệu' };
export default async function Branding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, ctx = await pageMember(slug), b = ctx.ws.branding;
  if (!has(ctx, 'branding.manage')) redirect('/denied');
  if (!ctx.ent.features.has('branding')) return <QuotaState title="Thương hiệu cổng khách có trong gói Solo trở lên" body="Đặt logo, màu và lời chào riêng cho khách của bạn." href={'/w/' + slug + '/settings/billing'} />;
  return <Card className="max-w-2xl"><CardHead title="Cổng khách hàng" sub="Áp dụng cho cổng và email gửi khách. Chỉ nhận logo, màu và chữ; không nhận HTML." /><ActionForm action={brandingAction.bind(null, slug)} className="space-y-5 p-5"><Input label="Tên cổng" name="portalName" defaultValue={b.portalName} /><LogoPick slug={slug} current={b.logoAssetId ? String(b.logoAssetId) : null} /><AccentPick value={b.accent} /><Textarea label="Lời chào" name="welcome" defaultValue={b.welcome} rows={2} optional /><Check name="hideBranding" label="Ẩn thương hiệu ClientSpace" hint={ctx.ent.features.has('white_label') ? 'Ở chân cổng khách và email. Địa chỉ web vẫn là của ClientSpace.' : 'Cần gói Studio trở lên.'} defaultChecked={b.hideBranding} disabled={!ctx.ent.features.has('white_label')} /><Submit>Lưu thương hiệu</Submit></ActionForm></Card>;
}
