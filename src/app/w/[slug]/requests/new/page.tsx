import { getT } from '@/lib/locale';
import { redirect } from 'next/navigation';
import { pageMember } from '@/lib/page';
import { has } from '@/lib/context';
import { capabilities } from '@/lib/env';
import { DEFAULT_FIELDS, portalServices } from '@/modules/requests/service';
import { listOrgs } from '@/modules/clients/service';
import { Card, Empty, LinkButton, PageHead } from '@/components/ui/display';
import { RequestForm } from '@/components/request-form';
import { reqDraftAction, reqSubmitAction } from '@/app/w/actions';
export const metadata = { title: 'Nhập yêu cầu' };
export default async function NewRequest({ params }: { params: Promise<{ slug: string }> }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), orgs = await listOrgs(ctx);
  if (!has(ctx, 'request.manage')) redirect('/denied');
  return <><PageHead title={tr('Nhập yêu cầu thay khách')} back={{ href: '/w/' + slug + '/requests', label: tr('Yêu cầu') }} />{orgs.length ? <Card className="max-w-3xl p-5"><RequestForm services={await portalServices(ctx.ws)} defaults={DEFAULT_FIELDS} save={reqDraftAction.bind(null, slug)} submit={reqSubmitAction.bind(null, slug)} door="w" slug={slug} orgs={orgs.map((o) => ({ value: o.id, label: o.name }))} media={capabilities().media && !ctx.ws.isDemo} /></Card> : <Card><Empty title={tr('Cần có khách hàng trước')} action={<LinkButton href={'/w/' + slug + '/clients?new=1'}>{tr('Thêm khách hàng')}</LinkButton>} /></Card>}</>;
}
