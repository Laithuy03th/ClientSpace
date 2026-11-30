import { pageClient, safe } from '@/lib/page';
import { getT } from '@/lib/locale';
import { col } from '@/lib/db';
import { loadRequest } from '@/modules/requests/service';
import { LinkButton, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionButton } from '@/components/ui/form';
import { Brief } from '@/components/request-detail';
import { closeAction } from '@/app/p/actions';
import { fmtDate } from '@/lib/time';
export default async function PortalRequest({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageClient(slug), r = await safe(() => loadRequest(ctx, id)), t = await getT(), files = await (await col('mediaAssets')).find({ workspaceId: ctx.ws._id, _id: { $in: r.snapshot?.attachments ?? r.attachments } }).toArray(), b = '/p/' + slug;
  return <><PageHead back={{ href: b + '/requests', label: t('Yêu cầu') }} title={r.title} meta={<Status s={r.status} t={t} />} sub={'#' + r.number + (r.dueAt ? ' · ' + t('dự kiến') + ' ' + fmtDate(r.dueAt, ctx.user.timezone, ctx.user.locale) : '')} actions={<>{r.status === 'needs_info' && <LinkButton variant="brand" href={b + '/requests/new?id=' + id}>{t('Bổ sung')}</LinkButton>}{r.status === 'draft' && <LinkButton variant="brand" href={b + '/requests/new?id=' + id}>{t('Viết tiếp')}</LinkButton>}{r.status === 'delivered' && <ActionButton action={closeAction.bind(null, slug)} data={{ id }} variant="ok" size="md">{t('Tôi đã nhận đủ')}</ActionButton>}{r.projectId && ctx.access.has(String(r.projectId)) && <LinkButton variant="soft" href={b + '/projects/' + r.projectId}>{t('Mở dự án')}</LinkButton>}</>} />{r.decisionReason && ['needs_info', 'rejected'].includes(r.status) && <div className="mb-4"><Notice tone={r.status === 'rejected' ? 'bad' : 'warn'} title={t('Phản hồi của studio')}>{r.decisionReason}</Notice></div>}<Brief r={r} t={t} as="&as=client" files={files.map((f) => ({ id: String(f._id), name: f.name, kind: f.kind }))} /></>;
}
