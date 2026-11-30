import type { evidence } from '@/modules/proofing/review';
import { PrintButton } from './print-button';
import { fmtBytes, fmtDateTime } from '@/lib/time';
import type { T } from '@/lib/i18n';
import { LinkButton } from './ui/display';
export function EvidenceDoc({ e, t, tz, locale, portal, back }: { e: Awaited<ReturnType<typeof evidence>>; t: T; tz: string; locale: string; portal: string; back: string }) {
  return (
    <article data-print className="mx-auto max-w-3xl rounded-lg border border-line bg-surface p-6 sm:p-10">
      <div className="no-print mb-6 flex justify-between"><LinkButton variant="ghost" href={back}>{t('Quay lại')}</LinkButton><PrintButton label={t('In / PDF')} /></div>
      <h1 className="text-3xl">{t('Biên bản duyệt')}</h1><p className="mt-1 text-xl">{e.d.title}</p><p className="text-muted">{e.p.name} · {portal}{e.org && ' · ' + e.org}</p>
      <h2 className="mt-8 mb-2 text-xl">{t('Các phiên bản đã gửi')}</h2><ul className="space-y-2">{e.versions.map((v) => <li key={String(v._id)} className="border-t border-line pt-2"><b>v{v.number}</b> · {fmtDateTime(v.publishedAt, tz, locale)} · {v.snapshot.format.toUpperCase()} {v.snapshot.width ? v.snapshot.width + '×' + v.snapshot.height : ''} · {fmtBytes(v.snapshot.bytes)}{v.snapshot.checksum && <span className="num block text-xs break-all text-muted">SHA/etag {v.snapshot.checksum}</span>}{v.changelog && <p className="text-sm whitespace-pre-line">{v.changelog}</p>}</li>)}</ul>
      <h2 className="mt-8 mb-2 text-xl">{t('Quyết định')}</h2>{e.decisions.length ? <ul className="space-y-4">{e.decisions.map((x) => { const s = x.snapshot as any; return <li key={String(x._id)} className="rounded-lg border border-line p-4"><p className="font-semibold">{x.decision === 'approve' ? t('Duyệt') : t('Yêu cầu sửa')} v{s.versionNumber}</p><p>{s.reviewerName} ({s.reviewerEmail}) · {fmtDateTime(s.at, tz, locale)}</p>{x.note && <p className="mt-1">“{x.note}”</p>}<p className="mt-2 text-sm text-muted">{s.terms.text}</p><p className="num mt-2 text-xs break-all text-muted">{t('Vòng')} {s.reviewCycleId} · {t('tệp')} {s.asset.providerAssetId} · {s.asset.checksum ?? ''} · {s.terms.version}</p></li>; })}</ul> : <p className="text-muted">{t('Chưa có quyết định nào.')}</p>}
      <h2 className="mt-8 mb-2 text-xl">{t('Dòng thời gian')}</h2><ul className="text-sm">{e.timeline.map((x) => <li key={String(x._id)} className="border-t border-line py-1.5">{fmtDateTime(x.createdAt, tz, locale)} · <b>{x.actor.name}</b> {x.text}</li>)}</ul>
      <p className="mt-8 border-t border-line pt-4 text-sm text-muted">{t('Đây là xác nhận nghiệp vụ được ClientSpace ghi lại tại thời điểm duyệt. Tài liệu này không phải chữ ký số và không thay thế chứng từ pháp lý.')}</p>
    </article>
  );
}
