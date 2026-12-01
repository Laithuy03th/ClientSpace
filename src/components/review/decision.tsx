'use client';
import { useState } from 'react';
import { Check, Clock, Download, FileText, PencilLine, ShieldCheck } from 'lucide-react';
import { btn, cx, Notice, Status } from '../ui/display';
import { Dialog } from '../ui/overlay';
import { ActionForm, Check as CheckBox, Submit, Textarea } from '../ui/form';
import { useLocale, useT } from '../i18n-client';
import { fmtDateTime } from '@/lib/time';
import { decideAction } from '@/modules/proofing/actions';
import { mediaUrl, type RoomData } from './types';

export const decidable = (r: RoomData) => r.cycles.find((c) => c.canDecide && c.versionNumber === r.version?.number) ?? null;
export function DecisionButtons({ room, slug, onDone, big }: { room: RoomData; slug: string; onDone: (d: any) => void; big?: boolean }) {
  const t = useT(), c = decidable(room), [open, setOpen] = useState<null | 'approve' | 'request_changes'>(null);
  if (!c || !room.version) return null;
  const n = room.version.number, openCount = room.threads.filter((x) => x.status === 'open').length;
  return (
    <>
      <button type="button" className={btn('soft', big ? 'lg' : 'md', big ? 'min-w-0 flex-1 px-2' : '')} onClick={() => setOpen('request_changes')}><PencilLine size={16} className={big ? 'hidden sm:block' : ''} />{t('Cần sửa')}</button>
      <button type="button" aria-label={t('Duyệt bản v{n}', { n })} className={btn('ok', big ? 'lg' : 'md', big ? 'min-w-0 flex-1 px-2' : '')} onClick={() => setOpen('approve')}><Check size={18} strokeWidth={3} className="flex-none" />{big ? t('Duyệt v{n}', { n }) : t('Duyệt bản v{n}', { n })}</button>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open === 'approve' ? t('Duyệt bản v{n}', { n }) : t('Yêu cầu sửa bản v{n}', { n })} sub={room.deliverable.title + ' · ' + room.project.name}>
        <ActionForm action={decideAction.bind(null, slug)} opKey className="space-y-4" onOk={(d) => { setOpen(null); onDone(d); }}>
          <input type="hidden" name="cycleId" value={c.id} /><input type="hidden" name="versionNumber" value={n} /><input type="hidden" name="decision" value={open ?? ''} />
          <div className="flex gap-4 rounded-lg bg-sunken p-3">
            {room.version.assetId && room.deliverable.kind !== 'raw' && <img src={mediaUrl(room.version.assetId, 'thumb', room.kind)} alt="" className="h-24 w-24 flex-none rounded-md bg-[#2b2d2f] object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
            <div className="min-w-0"><p className="font-display text-2xl font-semibold">v{n}</p><p className="font-medium">{room.deliverable.title}</p>{c.message && <p className="mt-1 text-sm text-muted">“{c.message}”</p>}</div>
          </div>
          {open === 'approve' ? (
            <>
              {openCount > 0 && <Notice tone="warn" title={t('Còn {n} góp ý đang mở', { n: openCount })}>{t('Duyệt nghĩa là bạn chấp nhận bản này như hiện tại.')}</Notice>}
              <p className="text-sm text-ink-2">{c.terms}</p>
              <CheckBox name="accept" label={t('Tôi đã xem đúng bản v{n} và đồng ý duyệt', { n })} />
              <Textarea name="note" label={t('Lời nhắn')} optional rows={2} />
              <Submit variant="ok" size="lg" className="w-full"><Check size={18} strokeWidth={3} />{t('Duyệt bản v{n}', { n })}</Submit>
            </>
          ) : (
            <>
              <input type="hidden" name="accept" value="on" />
              <Textarea name="note" label={t('Cần sửa những gì?')} rows={4} hint={openCount ? t('{n} góp ý đang mở sẽ được gửi kèm. Tóm tắt điều quan trọng nhất.', { n: openCount }) : t('Tóm tắt điều quan trọng nhất.')} />
              <p className="text-sm text-muted">{t('Đã dùng {a}/{b} vòng sửa. Gửi yêu cầu này tính thêm một vòng.', { a: room.deliverable.revisionsUsed, b: room.deliverable.revisionCap })}</p>
              <Submit variant="primary" size="lg" className="w-full">{t('Gửi yêu cầu sửa')}</Submit>
            </>
          )}
        </ActionForm>
      </Dialog>
    </>
  );
}
export function Stamp({ n, on }: { n: number; on: boolean }) {
  const t = useT();
  return on ? <div aria-hidden className="pointer-events-none absolute inset-0 z-30 grid place-items-center"><div className="animate-stamp rounded-xl border-[6px] border-[#1fa56c] bg-[#0f7048]/85 px-8 py-4 text-center font-display text-4xl font-bold text-white uppercase">{t('Đã duyệt')} v{n}</div></div> : null;
}
export function CyclePanel({ room, evidenceHref, downloadHref }: { room: RoomData; evidenceHref?: string; downloadHref?: string | null }) {
  const t = useT(), { locale, tz } = useLocale(), d = room.deliverable, left = d.revisionCap - d.revisionsUsed;
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-surface p-4">
        <p className="text-sm text-muted">{t('Vòng sửa đã dùng')}</p>
        <p className="font-display text-2xl font-semibold">{d.revisionsUsed}<span className="text-muted">/{d.revisionCap}</span></p>
        <div className="mt-2 flex gap-1" aria-hidden>{Array.from({ length: Math.min(12, Math.max(d.revisionCap, d.revisionsUsed)) }, (_, i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full', i < d.revisionsUsed ? (i >= d.revisionCap ? 'bg-bad' : 'bg-ink') : 'bg-sunken')} />)}</div>
        {left <= 0 && <p className="mt-2 text-sm text-warn">{t('Đã dùng hết số vòng trong thoả thuận. Thay đổi thêm có thể cần một đề nghị phát sinh.')}</p>}
      </div>
      {room.gate.locked && room.kind !== 'guest' && <Notice tone="warn" title={t('Bản xem trước có dấu mờ')}>{t('Tệp gốc mở khi khoản còn lại được studio xác nhận.')}</Notice>}
      {downloadHref && <a className={btn('primary', 'md', 'w-full')} href={downloadHref}><Download size={16} />{t('Tải tệp bàn giao')}</a>}
      {!room.cycles.length && <p className="text-muted">{t('Chưa có vòng duyệt nào.')}</p>}
      <ol className="space-y-3">
        {room.cycles.map((c) => (
          <li key={c.id} className="rounded-lg border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{t('Bản')} v{c.versionNumber}</p><Status s={c.overdue ? 'overdue' : c.status} t={t} /></div>
            <p className="mt-1 text-sm text-muted">{c.requestedBy} · {fmtDateTime(c.at, tz, locale)}{c.dueAt && <> · <Clock size={12} className="mb-0.5 inline" /> {t('hạn')} {fmtDateTime(c.dueAt, tz, locale)}</>}</p>
            {c.message && <p className="mt-2 text-sm">“{c.message}”</p>}
            {c.canceledReason && <p className="mt-2 text-sm text-muted">{t('Lý do')}: {c.canceledReason}</p>}
            <ul className="mt-3 space-y-2">{c.reviewers.map((r, i) => <li key={i} className="flex items-start gap-2 text-sm">{r.decision === 'approve' ? <Check size={16} className="mt-0.5 flex-none text-ok" /> : r.decision ? <PencilLine size={16} className="mt-0.5 flex-none text-mark" /> : <Clock size={16} className="mt-0.5 flex-none text-muted" />}<span><span className="font-medium">{r.name}</span>{r.named && <span className="text-muted"> ({t('người quyết định')})</span>} {r.decision === 'approve' ? t('đã duyệt') : r.decision ? t('yêu cầu sửa') : t('chưa quyết định')}{r.at && <span className="text-muted"> · {fmtDateTime(r.at, tz, locale)}</span>}{r.note && <span className="block text-ink-2">“{r.note}”</span>}</span></li>)}</ul>
            {c.policy === 'all' && <p className="mt-2 text-xs text-muted">{t('Cần tất cả người duyệt đồng ý.')}</p>}
          </li>
        ))}
      </ol>
      {evidenceHref && room.cycles.some((c) => c.status === 'approved' || c.status === 'changes_requested') && <a className={btn('soft', 'md', 'w-full')} href={evidenceHref} target="_blank" rel="noreferrer"><FileText size={16} />{t('Biên bản duyệt')}</a>}
      <p className="flex gap-2 text-xs text-muted"><ShieldCheck size={14} className="mt-0.5 flex-none" />{t('Quyết định được lưu kèm đúng phiên bản và thời điểm, không sửa lại được. Đây là xác nhận nghiệp vụ, không phải chữ ký số.')}</p>
    </div>
  );
}
