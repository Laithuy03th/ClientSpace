import { one, pageClient, safe, type SP } from '@/lib/page';
import { tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { col } from '@/lib/db';
import { loadDeliverable } from '@/modules/proofing/versions';
import { CLAIM_LABEL, matrix, METHOD_LABEL, RESULT_LABEL } from '@/modules/decisions/evidence';
import { Badge, Card, Empty, LinkButton, Notice, PageHead } from '@/components/ui/display';
import { FilterSelect } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { ConfirmForm } from '@/components/decisions/confirm-form';
import { confirmEvidenceAction } from '@/app/p/decision-actions';
import { fmtDateTime } from '@/lib/time';
import { ClipboardCheck } from 'lucide-react';

export default async function PortalVerify({ params, searchParams }: { params: Promise<{ slug: string; id: string; did: string }>; searchParams: SP }) {
  const { slug, id, did } = await params, ctx = await pageClient(slug), t = await getT(), tz = tzOf(ctx), l = ctx.user.locale, b = '/p/' + slug + '/projects/' + id, { d } = await safe(() => loadDeliverable(ctx, did)), vs = await (await col('assetVersions')).find({ workspaceId: ctx.ws._id, deliverableId: d._id, status: 'ready', publishedAt: { $ne: null } }).sort({ number: -1 }).toArray(), n = Number(one((await searchParams).v)) || vs[0]?.number || 1;
  if (!vs.length) return <Empty page icon={<ClipboardCheck size={20} />} title={t('Chưa có phiên bản nào')} />;
  const m = await safe(() => matrix(ctx, did, n)), done = m.rows.filter((r) => r.result === 'pass').length;
  return (
    <div className="space-y-6"><PageHead back={{ href: b + '/d/' + did + '?v=' + n, label: d.title }} title={t('Đã sửa những gì')} sub={t('{a}/{b} mục đạt ở v{n}. Studio khai đã sửa, bạn xác nhận từng mục.', { a: done, b: m.rows.length, n })} actions={<><FilterSelect name="v" label={t('Phiên bản')} value={String(n)} options={vs.map((v) => ({ value: String(v.number), label: 'v' + v.number }))} /><LinkButton variant="soft" href={b + '/d/' + did + '?v=' + n}>{t('Mở phòng duyệt')}</LinkButton></>} />
      <Card>{m.rows.length ? <ul className="divide-y divide-line">{m.rows.map((r) => <li key={String(r._id)} className="px-5 py-4"><div className="flex flex-wrap items-start justify-between gap-2"><p className="min-w-0 flex-1 basis-60 font-semibold">{r.label}</p><span className="flex flex-wrap gap-1.5">{r.claim && <Badge tone="info">{t('Studio')}: {t(CLAIM_LABEL[r.claim])}</Badge>}<Badge tone={r.result === 'pass' ? 'ok' : r.result === 'fail' ? 'bad' : 'neutral'}>{t(RESULT_LABEL[r.result])}</Badge>{r.needsReconfirm && <Badge tone="warn">{t('Cần kiểm lại')}</Badge>}</span></div>{r.reconfirmReason && <p className="mt-1 text-sm text-warn">{t(r.reconfirmReason)}</p>}{r.claimNote && <p className="mt-1">{r.claimNote}</p>}{r.confirmedBy && <p className="mt-1 text-sm text-muted">{r.confirmedBy.name} · {t(METHOD_LABEL[r.method as keyof typeof METHOD_LABEL] ?? '')}{r.coverage && ' · ' + t('đã xem') + ': ' + r.coverage} · {fmtDateTime(r.confirmedAt!, tz, l)}</p>}
        {m.canConfirm && <div className="mt-3"><DialogButton label={r.result === 'not_checked' ? t('Xác nhận') : t('Đổi kết quả')} size="sm" variant={r.result === 'not_checked' ? 'primary' : 'ghost'} title={r.label.slice(0, 90)}>{m.v && d.kind === 'image' && <div className="relative mb-4 inline-block"><img src={'/api/media/' + m.v.assetId + '/content?as=client&r=preview'} alt="" className="max-h-[45dvh] w-auto" />{r.regions.filter((g) => g.anchor.w != null).map((g, i) => <span key={i} aria-hidden className="absolute border-2 border-mark bg-mark/15" style={{ left: g.anchor.x! * 100 + '%', top: g.anchor.y! * 100 + '%', width: g.anchor.w! * 100 + '%', height: g.anchor.h! * 100 + '%' }} />)}</div>}<ConfirmForm action={confirmEvidenceAction.bind(null, slug)} id={String(r._id)} rev={r.rev} methods={Object.entries(METHOD_LABEL).map(([value, label]) => ({ value, label: t(label) }))} /></DialogButton></div>}</li>)}</ul> : <p className="px-5 py-6 text-muted">{t('Studio chưa lập danh sách cho bản này.')}</p>}</Card>
      <Notice>{t('Xác nhận từng mục không phải là duyệt sản phẩm. Duyệt vẫn làm trong phòng duyệt.')}</Notice>
    </div>
  );
}
