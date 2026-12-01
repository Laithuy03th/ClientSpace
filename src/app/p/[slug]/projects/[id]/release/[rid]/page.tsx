import { pageClient, safe } from '@/lib/page';
import { clientRole, loadProject, tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { gates, loadBundle, receipts, RECEIPT_LABEL } from '@/modules/decisions/release';
import { eq } from '@/lib/db';
import { Badge, Card, CardHead, LinkButton, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionForm, Check, Submit } from '@/components/ui/form';
import { Gates } from '@/components/decisions/gates';
import { ReleaseDownload } from '@/components/decisions/widgets';
import { ackReleaseAction } from '@/app/p/decision-actions';
import { fmtBytes, fmtDateTime } from '@/lib/time';

export default async function PortalRelease({ params }: { params: Promise<{ slug: string; id: string; rid: string }> }) {
  const { slug, id, rid } = await params, ctx = await pageClient(slug), p = await safe(() => loadProject(ctx, id)), x = await safe(() => loadBundle(ctx, rid)), t = await getT(), tz = tzOf(ctx), l = ctx.user.locale, gs = (await gates(x)).filter((g) => g.required), open = gs.filter((g) => ['payment', 'rights', 'approval'].includes(g.key)).every((g) => g.state === 'pass'), rc = (await receipts(ctx, x._id)).filter((r) => r.kind === 'acknowledged' || eq(r.actor.userId, ctx.user._id)), acked = rc.some((r) => r.kind === 'acknowledged' && eq(r.actor.userId, ctx.user._id));
  return (
    <div className="space-y-6"><PageHead back={{ href: '/p/' + slug + '/projects/' + id, label: p.name }} title={x.title} meta={<Status s={x.status} />} sub={x.notes} actions={<LinkButton variant="soft" href={'/api/release/' + rid + '/manifest?as=client'} prefetch={false}>{t('Tải hồ sơ bàn giao')}</LinkButton>} />
      {x.status === 'superseded' && x.supersededBy && <Notice tone="warn" title={t('Đã có bản mới, hãy dùng bản mới')} action={<LinkButton size="sm" href={'/p/' + slug + '/projects/' + id + '/release/' + x.supersededBy}>{t('Mở bản mới')}</LinkButton>}>{t('Tệp bạn đã tải trước đây vẫn ở máy bạn.')}</Notice>}
      <Card><CardHead title={t('Tệp trong gói')} sub={x.publishedAt ? t('Phát hành') + ' ' + fmtDateTime(x.publishedAt, tz, l) : undefined} /><ul className="divide-y divide-line">{x.lines.map((n) => <li key={n.key} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><span className="min-w-0"><b className="break-all">{n.displayName}</b><span className="block text-base text-muted">{n.title} v{n.versionNumber} · {fmtBytes(n.bytes)}{n.approval.at && ' · ' + t('duyệt') + ' ' + fmtDateTime(n.approval.at, tz, l)}</span></span>{x.status === 'published' && open && <ReleaseDownload slug={slug} bundleId={rid} lineKey={n.key} label={t('Tải')} />}</li>)}</ul></Card>
      {!open && x.status === 'published' && <Card><CardHead title={t('Chưa mở tải')} sub={t('Điều kiện được kiểm lại mỗi lượt tải.')} /><Gates gates={gs} tr={t} /></Card>}
      {x.status === 'published' && clientRole(ctx, p._id, 'approve') && !acked && <Card className="border-2 border-leaf p-5"><h2 className="text-xl">{t('Xác nhận đã nhận gói')}</h2><p className="mt-1 text-muted">{t('Bấm tải chưa phải là đã nhận. Hãy xác nhận khi bạn đã có đủ tệp.')}</p><ActionForm action={ackReleaseAction.bind(null, slug)} opKey className="mt-3 space-y-3"><input type="hidden" name="id" value={rid} /><Check name="confirm" label={t('Tôi đã nhận đủ tệp trong gói này')} /><Submit variant="ok">{t('Xác nhận')}</Submit></ActionForm></Card>}
      {rc.length > 0 && <Card><CardHead title={t('Biên nhận')} /><ul className="divide-y divide-line">{rc.map((r) => <li key={String(r._id)} className="px-5 py-3"><Badge tone={r.kind === 'acknowledged' ? 'ok' : 'neutral'}>{t(RECEIPT_LABEL[r.kind])}</Badge> {r.actor.name} · {fmtDateTime(r.at, tz, l)}<span className="block text-sm text-muted">{t(r.limits)}</span></li>)}</ul></Card>}
    </div>
  );
}
