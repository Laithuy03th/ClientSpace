import { getT } from '@/lib/locale';
import { redirect } from 'next/navigation';
import { pageMember } from '@/lib/page';
import { has } from '@/lib/context';
import { env } from '@/lib/env';
import { Badge, Card, CardHead, LinkButton, QuotaState } from '@/components/ui/display';
import { ActionForm, Check, CopyButton, Input, Submit, Textarea } from '@/components/ui/form';
import { showcaseAction } from '@/app/w/actions';
import { showcaseCandidates } from '@/modules/growth/showcase';
export const metadata = { title: 'Trang giới thiệu' };
export default async function ShowcaseSettings({ params }: { params: Promise<{ slug: string }> }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), s = ctx.ws.showcase;
  if (!has(ctx, 'branding.manage')) redirect('/denied');
  if (!ctx.ent.features.has('branding')) return <QuotaState title={tr('Trang giới thiệu có trong gói Solo trở lên')} body={tr('Một trang công khai với sản phẩm đã duyệt, lời khách và form nhận dự án mới.')} href={'/w/' + slug + '/settings/billing'} />;
  const c = await showcaseCandidates(ctx), url = env().APP_URL.replace(/\/$/, '') + '/s/' + slug, picked = new Set((s?.items ?? []).map(String));
  return (
    <ActionForm action={showcaseAction.bind(null, slug)} className="grid items-start gap-6 xl:grid-cols-[1fr_1.2fr]">
      <Card className="space-y-5 p-5"><Check name="enabled" label={tr('Mở trang công khai')} hint={tr('Tắt là trang và mọi hình biến mất ngay.')} defaultChecked={s?.enabled} />{s?.enabled && <div className="flex gap-2"><input readOnly aria-label={tr('Địa chỉ trang')} className="field num" value={url} /><CopyButton text={url}>{tr('Sao chép')}</CopyButton><LinkButton variant="soft" href={'/s/' + slug}>Xem</LinkButton></div>}<Input label={tr('Câu giới thiệu')} name="headline" defaultValue={s?.headline} placeholder={tr('Ví dụ: Thương hiệu cho những thứ làm từ đất')} /><Textarea label={tr('Về studio')} name="about" rows={5} defaultValue={s?.about} optional /><Textarea label={tr('Dịch vụ, mỗi dòng một mục')} name="services" rows={4} defaultValue={s?.services?.join('\n')} optional /><Submit>{tr('Lưu trang')}</Submit></Card>
      <div className="space-y-6">
        <Card><CardHead title={tr('Sản phẩm trưng bày')} sub={tr('Chỉ sản phẩm đã duyệt. Sản phẩm của khách cần khách bật cho phép trong cổng của họ.')} />{c.pieces.length ? <ul className="divide-y divide-line">{c.pieces.map((p) => <li key={p.id} className="flex items-center gap-3 px-4 py-2.5"><img src={'/api/media/' + p.assetId + '/content?r=thumb'} alt="" className="size-14 flex-none rounded bg-[#2b2d2f] object-contain" /><div className="min-w-0 flex-1"><Check name="items[]" value={p.id} label={p.title} hint={p.project} defaultChecked={picked.has(p.id)} /></div>{!p.needsConsent ? <Badge>{tr('Không cần khách')}</Badge> : p.consent ? <Badge tone="ok">{p.consent.by}{' '}{tr('cho phép')}{p.consent.name ? tr(', kèm tên') : ''}</Badge> : <Badge tone="warn">{tr('Chờ khách cho phép')}</Badge>}</li>)}</ul> : <p className="px-5 py-6 text-muted">{tr('Chưa có sản phẩm nào được duyệt.')}</p>}</Card>
        <Card><CardHead title={tr('Lời khách')} sub={tr('Chỉ những lời khách đã đồng ý công khai.')} />{c.testimonials.length ? <ul className="divide-y divide-line px-5">{c.testimonials.map((x) => <li key={x.id} className="py-2"><Check name="testimonials[]" value={x.id} label={'“' + x.text + '”'} hint={x.name} defaultChecked={x.published} /></li>)}</ul> : <p className="px-5 py-6 text-muted">{tr('Chưa có. Khách gửi lời giới thiệu khi dự án hoàn thành.')}</p>}</Card>
      </div>
    </ActionForm>
  );
}
