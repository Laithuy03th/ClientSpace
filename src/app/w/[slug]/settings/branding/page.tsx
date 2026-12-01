import { getT } from '@/lib/locale';
import { redirect } from 'next/navigation';
import { pageMember } from '@/lib/page';
import { has } from '@/lib/context';
import { Card, CardHead, QuotaState } from '@/components/ui/display';
import { ActionForm, Check, Input, Submit, Textarea } from '@/components/ui/form';
import { AccentPick, LogoPick } from '@/components/settings-ui';
import { brandingAction } from '@/app/w/actions';
export const metadata = { title: 'Thương hiệu' };
export default async function Branding({ params }: { params: Promise<{ slug: string }> }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), b = ctx.ws.branding;
  if (!has(ctx, 'branding.manage')) redirect('/denied');
  if (!ctx.ent.features.has('branding')) return <QuotaState title={tr('Thương hiệu cổng khách có trong gói Solo trở lên')} body={tr('Đặt logo, màu và lời chào riêng cho khách của bạn.')} href={'/w/' + slug + '/settings/billing'} />;
  return <Card className="max-w-2xl"><CardHead title={tr('Cổng khách hàng')} sub={tr('Áp dụng cho cổng và email gửi khách. Chỉ nhận logo, màu và chữ; không nhận HTML.')} /><ActionForm action={brandingAction.bind(null, slug)} className="space-y-5 p-5"><Input label={tr('Tên cổng')} name="portalName" defaultValue={b.portalName} /><LogoPick slug={slug} current={b.logoAssetId ? String(b.logoAssetId) : null} /><AccentPick value={b.accent} /><Textarea label={tr('Lời chào')} name="welcome" defaultValue={b.welcome} rows={2} optional /><Check name="hideBranding" label={tr('Ẩn thương hiệu ClientSpace')} hint={ctx.ent.features.has('white_label') ? tr('Ở chân cổng khách và email. Địa chỉ web vẫn là của ClientSpace.') : tr('Cần gói Studio trở lên.')} defaultChecked={b.hideBranding} disabled={!ctx.ent.features.has('white_label')} /><Submit>{tr('Lưu thương hiệu')}</Submit></ActionForm></Card>;
}
