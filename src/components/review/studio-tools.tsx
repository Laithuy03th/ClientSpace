'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, Captions, Copy, FileText, Link2, MoreHorizontal, PackageCheck, RotateCcw, Send, Sparkles, Trash2, Undo2, Upload } from 'lucide-react';
import { btn, Notice } from '../ui/display';
import { Dialog, Menu, MenuItem, MenuSep } from '../ui/overlay';
import { ActionButton, ActionForm, Check, CopyButton, Input, Select, Submit, Textarea } from '../ui/form';
import { Uploader } from '../upload';
import { useT } from '../i18n-client';
import { fmtDate } from '@/lib/time';
import { cancelCycleAction, changelogAction, deleteVersionAction, guestLinkAction, handoverAction, publishAction, reopenAction, requestReviewAction, restoreVersionAction, revokeGuestAction, subtitleAction, transcribeAction } from '@/modules/proofing/actions';
import { aiAcceptAction, aiSummaryAction } from '@/app/w/actions';
import type { RoomData } from './types';
import { toast } from '../ui/toast';

export interface ToolProps { slug: string; room: RoomData; approvers: { value: string; label: string }[]; multi: boolean; guest: boolean; email: boolean; media: boolean; transcribe: string; links: { id: string; label: string; expiresAt: string; uses: number }[]; threads: { id: string; number: number; text: string; status: string; visibility: string }[]; ai: boolean; linkDays: number; demo: boolean }
const ACCEPT = { image: 'image/jpeg,image/png,image/webp,image/gif,image/avif', video: 'video/mp4,video/quicktime,video/webm', raw: 'application/pdf,application/zip' };
export function RoomTools(p: ToolProps) {
  const t = useT(), router = useRouter(), { room, slug } = p, v = room.version, d = room.deliverable, can = room.right !== 'view', manage = room.right === 'manage';
  const [dlg, setDlg] = useState<null | 'review' | 'guest' | 'cancel' | 'reopen' | 'sub' | 'log' | 'ai'>(null), [url, setUrl] = useState(''), [vtt, setVtt] = useState<string | null>(null), [draft, setDraft] = useState<{ id: string; items: { thread: number; task: string }[] } | null>(null);
  const active = room.cycles.find((c) => c.status === 'requested'), latest = v && v.number === d.publishedNumber, ready = can && latest && !active && d.status !== 'approved';
  if (!can) return null;
  return (
    <>
      {v && !v.published && v.status === 'ready' && v.number > d.publishedNumber && <ActionButton action={publishAction.bind(null, slug)} data={{ deliverableId: d.id, number: v.number }} variant="primary" size="md"><Send size={16} /><span className="hidden sm:inline">{t('Gửi cho khách')}</span><span className="sm:hidden">{t('Gửi')}</span></ActionButton>}
      {ready && <button type="button" className={btn('primary', 'md')} onClick={() => setDlg('review')}><span className="hidden sm:inline">{t('Yêu cầu duyệt')}</span><span className="sm:hidden">{t('Duyệt')}</span></button>}
      <Menu trigger={<button type="button" className={btn('ghost', 'icon', 'flex-none')} aria-label={t('Thao tác khác')}><MoreHorizontal size={18} /></button>}>
        {v && !v.published && <MenuItem onSelect={() => setDlg('log')}><FileText size={15} />{t('Ghi chú phiên bản')}</MenuItem>}
        {active && <MenuItem onSelect={() => setDlg('cancel')}><Undo2 size={15} />{t('Thu hồi yêu cầu duyệt')}</MenuItem>}
        {d.status === 'approved' && manage && <><MenuItem onSelect={() => setDlg('reopen')}><RotateCcw size={15} />{t('Mở lại để duyệt tiếp')}</MenuItem><MenuItem onSelect={async () => { const r = await handoverAction(slug, null, { deliverableId: d.id }); if (r.ok) { toast.ok(r.message!); router.refresh(); } else toast.bad(r.message); }}><PackageCheck size={15} />{t('Báo khách tệp bàn giao')}</MenuItem></>}
        {manage && p.guest && d.publishedNumber > 0 && <MenuItem onSelect={() => setDlg('guest')}><Link2 size={15} />{t('Link cho khách mời')}</MenuItem>}
        {d.kind === 'video' && v && <MenuItem onSelect={() => setDlg('sub')}><Captions size={15} />{t('Phụ đề')}</MenuItem>}
        {p.ai && v && <MenuItem onSelect={() => setDlg('ai')}><Sparkles size={15} />{t('Tóm tắt góp ý (AI, bản nháp)')}</MenuItem>}
        {v?.assetId && <MenuItem asChild><a href={'/api/media/' + v.assetId + '/content?r=original&dl=1'}><Archive size={15} />{t('Tải tệp gốc v{n}', { n: v.number })}</a></MenuItem>}
        {room.cycles.length > 0 && <MenuItem asChild><Link href={'/w/' + slug + '/evidence/' + d.id}><FileText size={15} />{t('Biên bản duyệt')}</Link></MenuItem>}
        {v && <><MenuSep /><MenuItem onSelect={async () => { const r = await restoreVersionAction(slug, null, { deliverableId: d.id, number: v.number }); if (r.ok) { toast.ok(r.message!); router.refresh(); } else toast.bad(r.message); }}><RotateCcw size={15} />{t('Khôi phục v{n} thành bản mới', { n: v.number })}</MenuItem></>}
        {v && manage && v.number !== d.publishedNumber && <MenuItem tone="bad" onSelect={async () => { if (!confirm(t('Xoá bản v{n}? Bản ghi vẫn được giữ trong lịch sử.', { n: v.number }))) return; const r = await deleteVersionAction(slug, null, { deliverableId: d.id, number: v.number }); if (r.ok) { toast.ok(r.message!); router.push('/w/' + slug + '/projects/' + room.project.id + '/d/' + d.id); router.refresh(); } else toast.bad(r.message); }}><Trash2 size={15} />{t('Xoá bản v{n}', { n: v.number })}</MenuItem>}
      </Menu>
      <Dialog open={dlg === 'review'} onOpenChange={(o) => !o && setDlg(null)} title={t('Yêu cầu duyệt v{n}', { n: v?.number ?? 0 })} sub={t('Người duyệt thấy đúng phiên bản này. Đổi phiên bản sẽ huỷ vòng duyệt.')}>
        {p.approvers.length ? <ActionForm action={requestReviewAction.bind(null, slug)} className="space-y-4" onOk={() => setDlg(null)}>
          <input type="hidden" name="deliverableId" value={d.id} /><input type="hidden" name="versionNumber" value={v?.number ?? 0} />
          <fieldset><legend className="mb-1 font-medium">{t('Người duyệt')}</legend>{p.approvers.map((a, i) => <Check key={a.value} name="reviewers[]" value={a.value} label={a.label} defaultChecked={i === 0} disabled={!p.multi && p.approvers.length > 1 ? false : undefined} />)}{!p.multi && <p className="text-sm text-muted">{t('Gói hiện tại: một người duyệt mỗi vòng.')}</p>}</fieldset>
          {p.multi && p.approvers.length > 1 && <div className="grid gap-3 sm:grid-cols-2"><Select label={t('Cách tính')} name="policy" options={[{ value: 'any', label: t('Một người là đủ') }, { value: 'all', label: t('Cần tất cả') }, { value: 'named', label: t('Do một người quyết định') }]} /><Select label={t('Người quyết định')} name="namedId" options={[{ value: '', label: '—' }, ...p.approvers]} hint={t('Chỉ dùng với cách tính thứ ba.')} /></div>}
          <Input label={t('Hạn duyệt')} name="dueAt" type="date" optional hint={t('Quá hạn chỉ nhắc, không tự duyệt thay khách.')} />
          <Textarea label={t('Lời nhắn')} name="message" optional rows={2} placeholder={t('Ví dụ: đã xử lý 3 góp ý ở v1, xem giúp phần tiêu đề.')} />
          {d.revisionsUsed >= d.revisionCap && <Notice tone="warn">{t('Đã dùng hết {n} vòng sửa trong thoả thuận.', { n: d.revisionCap })}</Notice>}
          <Submit className="w-full" size="lg">{t('Gửi yêu cầu duyệt')}</Submit>
        </ActionForm> : <Notice tone="warn" title={t('Chưa có ai phía khách có quyền duyệt')} action={<Link className={btn('soft', 'sm')} href={'/w/' + slug + '/projects/' + room.project.id + '/people'}>{t('Mở phần Con người')}</Link>}>{t('Mời một liên hệ và bật quyền Duyệt. Họ cần nhận lời mời trước.')}</Notice>}
      </Dialog>
      <Dialog open={dlg === 'cancel'} onOpenChange={(o) => !o && setDlg(null)} title={t('Thu hồi yêu cầu duyệt')}><ActionForm action={cancelCycleAction.bind(null, slug)} className="space-y-4" onOk={() => setDlg(null)}><input type="hidden" name="cycleId" value={active?.id ?? ''} /><Textarea label={t('Lý do')} name="reason" rows={2} hint={t('Khách sẽ thấy lý do này.')} /><Submit variant="danger">{t('Thu hồi')}</Submit></ActionForm></Dialog>
      <Dialog open={dlg === 'reopen'} onOpenChange={(o) => !o && setDlg(null)} title={t('Mở lại để duyệt tiếp')} sub={t('Quyết định duyệt cũ được giữ nguyên trong lịch sử.')}><ActionForm action={reopenAction.bind(null, slug)} className="space-y-4" onOk={() => setDlg(null)}><input type="hidden" name="deliverableId" value={d.id} /><Textarea label={t('Lý do')} name="reason" rows={2} /><Submit>{t('Mở lại')}</Submit></ActionForm></Dialog>
      <Dialog open={dlg === 'log'} onOpenChange={(o) => !o && setDlg(null)} title={t('Ghi chú phiên bản')} sub={t('Khoá lại sau khi gửi cho khách.')}><ActionForm action={changelogAction.bind(null, slug)} className="space-y-4" onOk={() => setDlg(null)}><input type="hidden" name="deliverableId" value={d.id} /><input type="hidden" name="number" value={v?.number ?? 0} /><Textarea label={t('Thay đổi trong bản này')} name="changelog" defaultValue={v?.changelog} rows={5} /><Submit>{t('Lưu')}</Submit></ActionForm></Dialog>
      <Dialog open={dlg === 'sub'} onOpenChange={(o) => !o && setDlg(null)} title={t('Phụ đề')} sub={t('Dán nội dung VTT hoặc SRT. Chỉ lấy chữ, không nhận HTML.')} wide>{p.transcribe && d.kind === 'video' && <ActionForm action={transcribeAction.bind(null, slug)} closeDialog={false} className="mb-5 space-y-3 border-b border-line pb-5" onOk={(x) => setVtt(x.vtt)}><input type="hidden" name="deliverableId" value={d.id} /><input type="hidden" name="number" value={v?.number ?? 0} /><Select label={t('Ngôn ngữ trong video')} name="lang" options={[{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }]} /><Check name="consent" label={t('Gửi âm thanh của bản này tới {host} để gỡ lời. Tôi được phép làm việc này.', { host: p.transcribe })} /><Submit variant="soft"><Sparkles size={15} />{t('Gỡ lời tự động')}</Submit></ActionForm>}<ActionForm key={vtt ?? ''} action={subtitleAction.bind(null, slug)} className="space-y-4" onOk={() => setDlg(null)}><input type="hidden" name="deliverableId" value={d.id} /><input type="hidden" name="number" value={v?.number ?? 0} /><Select label={t('Ngôn ngữ')} name="lang" options={[{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }]} /><Textarea label={t('Nội dung')} name="vtt" rows={10} className="num" defaultValue={vtt ?? v?.subtitles?.cues.map((c) => ts(c.startMs) + ' --> ' + ts(c.endMs) + '\n' + c.text).join('\n\n') ?? ''} placeholder={'00:00:00.000 --> 00:00:02.000\nXin chào'} /><Submit>{t('Lưu phụ đề')}</Submit></ActionForm></Dialog>
      <Dialog open={dlg === 'guest'} onOpenChange={(o) => { if (!o) { setDlg(null); setUrl(''); } }} title={t('Link cho khách mời')} sub={t('Chỉ xem và góp ý sản phẩm này. Không thấy tiền, không duyệt, không tải tệp gốc.')}>
        {url ? <div className="space-y-3"><Notice tone="ok" title={t('Link chỉ hiện một lần')}>{t('Sao chép và gửi cho người cần góp ý.')}</Notice><div className="flex gap-2"><input readOnly aria-label="Link" className="field num" value={url} onFocus={(e) => e.target.select()} /><CopyButton text={url}><Copy size={14} />{t('Sao chép')}</CopyButton></div></div> : <ActionForm action={guestLinkAction.bind(null, slug)} closeDialog={false} className="space-y-4" onOk={(x) => setUrl(x.url)}><input type="hidden" name="deliverableId" value={d.id} /><Input label={t('Tên gợi nhớ')} name="label" placeholder={t('Ví dụ: Nhà in, đồng nghiệp của chị Phương')} /><Input label={t('Chỉ cho email này')} name="email" type="email" optional hint={p.email ? t('Người mở phải nhập mã gửi tới email.') : t('Cần cấu hình gửi email để dùng.')} disabled={!p.email} /><Input label={t('Số ngày hiệu lực')} name="days" type="number" min={1} max={p.linkDays} defaultValue={Math.min(7, p.linkDays)} /><Check name="comment" label={t('Cho phép góp ý')} defaultChecked /><Submit>{t('Tạo link')}</Submit></ActionForm>}
        {p.links.length > 0 && <div className="mt-6"><p className="mb-2 font-semibold">{t('Link đang hoạt động')}</p><ul className="divide-y divide-line">{p.links.map((l) => <li key={l.id} className="flex items-center justify-between gap-3 py-2"><span>{l.label}<span className="block text-sm text-muted">{t('Hết hạn')} {fmtDate(l.expiresAt)} · {l.uses} {t('lượt mở')}</span></span><ActionButton action={revokeGuestAction.bind(null, slug)} data={{ id: l.id }} variant="danger">{t('Thu hồi')}</ActionButton></li>)}</ul></div>}
      </Dialog>
      <Dialog open={dlg === 'ai'} onOpenChange={(o) => { if (!o) { setDlg(null); setDraft(null); } }} title={t('Tóm tắt góp ý')} sub={t('Bản nháp do AI tạo từ góp ý đang mở. Không có gì thay đổi cho đến khi bạn chấp nhận.')}>
        {draft ? <div className="space-y-3"><ul className="space-y-2">{draft.items.map((x, i) => <li key={i} className="rounded-md bg-sunken p-3">{x.task} <span className="text-sm text-muted">({t('nguồn')}: #{x.thread})</span></li>)}</ul><div className="flex gap-2"><ActionButton action={aiAcceptAction.bind(null, slug)} data={{ id: draft.id, accept: true }} variant="primary" size="md" onOk={() => setDlg(null)}>{t('Tạo việc từ bản nháp')}</ActionButton><ActionButton action={aiAcceptAction.bind(null, slug)} data={{ id: draft.id, accept: false }} size="md" variant="ghost" onOk={() => setDlg(null)}>{t('Bỏ')}</ActionButton></div></div> : <ActionButton action={aiSummaryAction.bind(null, slug)} data={{ deliverableId: d.id, number: v?.number ?? 0 }} variant="primary" size="md" onOk={setDraft}>{t('Tạo bản nháp')}</ActionButton>}
      </Dialog>
    </>
  );
}
const ts = (ms: number) => new Date(ms).toISOString().slice(11, 23);
export function VersionTools(p: ToolProps) {
  const t = useT(), router = useRouter(), { room, slug } = p, [log, setLog] = useState(''), [done, setDone] = useState<string[]>([]);
  if (room.right === 'view') return null;
  if (p.demo) return <Notice>{t('Bản demo không nhận tệp tải lên.')}</Notice>;
  const prev = p.threads.filter((x) => x.visibility === 'client');
  return (
    <div className="rounded-lg border border-line bg-surface p-3">
      <p className="mb-2 flex items-center gap-2 font-semibold"><Upload size={16} />{room.versions.length ? t('Tải phiên bản mới') : t('Tải phiên bản đầu tiên')}</p>
      {p.media ? <>
        {room.versions.length > 0 && <div className="mb-3 space-y-2"><textarea aria-label={t('Thay đổi trong bản này')} placeholder={t('Thay đổi trong bản này (khách sẽ đọc)')} rows={2} value={log} onChange={(e) => setLog(e.target.value)} className="field" />{prev.length > 0 && <details><summary className="cursor-pointer text-sm text-muted">{t('Góp ý đã xử lý trong bản này')} ({done.length})</summary><ul className="mt-1 max-h-40 overflow-y-auto">{prev.map((x) => <li key={x.id}><label className="flex items-start gap-2 py-1 text-sm"><input type="checkbox" className="mt-0.5 size-4" checked={done.includes(x.id)} onChange={(e) => setDone((l) => (e.target.checked ? [...l, x.id] : l.filter((y) => y !== x.id)))} /><span>#{x.number} {x.text}</span></label></li>)}</ul></details>}</div>}
        <Uploader compact target={{ door: 'w', slug, purpose: 'deliverable', deliverableId: room.deliverable.id }} accept={ACCEPT[room.deliverable.kind]} label={t('Kéo tệp vào đây')} hint={room.deliverable.kind === 'image' ? t('Ảnh tối đa 10 MB') : room.deliverable.kind === 'video' ? t('Video tối đa 50 MB') : 'PDF, ZIP'} extra={() => ({ changelog: log, resolved: done })} onDone={(u) => { setLog(''); setDone([]); toast.ok(t('Đã tạo bản v{n}. Khách chưa thấy cho tới khi bạn gửi.', { n: u.versionNumber ?? 0 })); router.push('/w/' + slug + '/projects/' + room.project.id + '/d/' + room.deliverable.id + '?v=' + u.versionNumber); router.refresh(); }} />
      </> : <Notice tone="warn">{t('Kho media chưa sẵn sàng nên chưa tải tệp được.')}</Notice>}
    </div>
  );
}
