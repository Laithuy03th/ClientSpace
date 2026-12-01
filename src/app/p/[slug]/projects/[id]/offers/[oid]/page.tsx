import { pageClient, safe } from '@/lib/page';
import { loadProject, tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { col } from '@/lib/db';
import { loadOffer, offerAuthority, offerForClient } from '@/modules/decisions/offers';
import { delta } from '@/modules/decisions/scope';
import { Badge, Notice, PageHead, Status } from '@/components/ui/display';
import { OfferChoice } from '@/components/decisions/widgets';
import { fmtDate, fmtDateTime } from '@/lib/time';

export default async function PortalOffer({ params }: { params: Promise<{ slug: string; id: string; oid: string }> }) {
  const { slug, id, oid } = await params, ctx = await pageClient(slug), p = await safe(() => loadProject(ctx, id)), t = await getT(), tz = tzOf(ctx), l = ctx.user.locale, raw = await safe(() => loadOffer(ctx, oid)), o = offerForClient(raw), a = (await offerAuthority(ctx, raw))!, base = await (await col('scopeBaselines')).findOne({ _id: raw.baseBaselineId, workspaceId: ctx.ws._id }), live = o.status === 'sent';
  return (
    <><PageHead back={{ href: '/p/' + slug + '/projects/' + id + '/scope', label: p.name }} title={o.title} meta={<Status s={o.status} />} sub={<>{t('Bạn muốn')}: “{o.ask}”{o.expiresAt && live && <span className="mt-1 block">{t('Có hiệu lực đến')} {fmtDate(o.expiresAt, tz, l)}</span>}</>} />
      <div className="mb-5 flex flex-wrap items-center gap-2 text-base">{o.classification && <Badge tone={o.classification === 'out_of_scope' ? 'warn' : 'ok'}>{o.classification === 'out_of_scope' ? t('Ngoài phạm vi r{n}', { n: o.baseRevision }) : t('Trong phạm vi r{n}', { n: o.baseRevision })}</Badge>}<span className="text-muted">{t('Mỗi phương án ghi rõ phần được thêm, bớt và đổi.')}</span></div>
      {o.status === 'stale' && <div className="mb-5"><Notice tone="warn" title={t('Phương án cần rà lại')}>{t('Phạm vi hoặc lịch đã đổi từ lúc gửi. Studio sẽ gửi bản mới, bạn không cần làm gì.')}</Notice></div>}{o.status === 'expired' && <div className="mb-5"><Notice tone="warn" title={t('Phương án đã hết hạn')}>{t('Nhắn studio nếu bạn vẫn muốn thay đổi này.')}</Notice></div>}{o.acceptance && <div className="mb-5"><Notice tone="ok" title={t('{n} chốt phương án {k}', { n: o.acceptance.by, k: o.acceptance.optionKey })}>{fmtDateTime(o.acceptance.at, tz, l)}{o.acceptance.note && ' · “' + o.acceptance.note + '”'}</Notice></div>}
      <OfferChoice slug={slug} id={oid} rev={o.rev} currency={o.currency} baseDue={base?.deadline ? base.deadline.toISOString() : null} chosen={o.acceptance?.optionKey ?? null} can={live ? Object.fromEntries(o.options.map((x) => [x.key, (x.feeMinor > 0 ? a.paid : a.free).ok])) : {}} why={live ? a.paid.reason || a.free.reason : ''} options={o.options.map((x) => ({ key: x.key, name: x.name, outputs: x.outputs, feeMinor: x.feeMinor, dueAt: x.dueAt ? x.dueAt.toISOString() : null, extraRevisions: x.extraRevisions, conditions: x.conditions, tradeoff: x.tradeoff, delta: base ? delta(base.items, x.items) : [] }))} /></>
  );
}
