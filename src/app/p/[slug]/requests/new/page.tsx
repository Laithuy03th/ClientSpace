import { one, pageClient, safe, type SP } from '@/lib/page';
import { getT } from '@/lib/locale';
import { capabilities } from '@/lib/env';
import { col, isOid } from '@/lib/db';
import { DEFAULT_FIELDS, loadRequest, portalServices } from '@/modules/requests/service';
import { Card, Notice, PageHead } from '@/components/ui/display';
import { RequestForm } from '@/components/request-form';
import { draftAction, submitAction } from '@/app/p/actions';
export default async function NewRequest({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params, ctx = await pageClient(slug), t = await getT(), rid = one((await searchParams).id), r = isOid(rid) ? await safe(() => loadRequest(ctx, rid)) : null, orgs = await (await col('clientOrgs')).find({ workspaceId: ctx.ws._id, _id: { $in: ctx.orgIds } }).toArray(), files = r ? await (await col('mediaAssets')).find({ _id: { $in: r.attachments } }).toArray() : [];
  return <><PageHead back={{ href: '/p/' + slug + '/requests', label: t('Yêu cầu') }} title={r?.status === 'needs_info' ? t('Bổ sung yêu cầu') : t('Gửi yêu cầu')} sub={t('Studio xác nhận phạm vi và chi phí trước khi bắt đầu.')} />{r?.status === 'needs_info' && <div className="mb-4"><Notice tone="warn" title={t('Studio cần thêm thông tin')}>{r.decisionReason}</Notice></div>}<Card className="max-w-3xl p-5 sm:p-8"><RequestForm services={await portalServices(ctx.ws)} defaults={DEFAULT_FIELDS} save={draftAction.bind(null, slug)} submit={submitAction.bind(null, slug)} door="p" slug={slug} orgs={orgs.map((o) => ({ value: String(o._id), label: o.name }))} media={capabilities().media && !ctx.ws.isDemo} initial={r ? { id: String(r._id), serviceId: r.serviceId ? String(r.serviceId) : '', title: r.title, answers: r.answers, orgId: String(r.orgId), attachments: files.map((f) => ({ id: String(f._id), name: f.name })) } : undefined} /></Card></>;
}
