'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { AtSign, Check, ChevronDown, CircleDot, Flag, Loader2, Lock, MessageSquare, MoreHorizontal, Pencil, RotateCcw, Send, SquareCheckBig, Trash2, Users, X } from 'lucide-react';
import { Badge, btn, cx, Empty } from '../ui/display';
import { Menu, MenuItem, MenuLabel, MenuSep } from '../ui/overlay';
import { translateAction, voiceTextAction } from '@/app/w/decision-actions';
import { translationOkAction } from '@/app/p/decision-actions';
import { toast } from '../ui/toast';
import { useLocale, useT } from '../i18n-client';
import { fmtClock, fmtDateTime, fmtTimecode, relative } from '@/lib/time';
import { deleteCommentAction, editCommentAction, importantAction, intentAction, mentionsAction, reactAction, replyAction, resolveAction, toTaskAction } from '@/modules/proofing/actions';
import { mediaUrl, type Draft, type RoomData, type RThread } from './types';
import { Rich } from './rich';
import { VoiceButton, type Voice } from './voice';
import type { ActionResult } from '@/lib/action';
import { newOp } from '../ui/form';
import Link from 'next/link';

const EMOJI = ['👍', '❤️', '👀', '🎯', '❓'];
export function anchorLabel(a: RThread['anchor'], t: (s: string) => string) {
  if (a.type === 'time' || a.type === 'frame') return fmtTimecode(a.tMs!);
  if (a.type === 'range') return fmtTimecode(a.tMs!) + '–' + fmtTimecode(a.endMs!);
  if (a.type === 'page') return t('Trang') + ' ' + a.page;
  return a.type === 'general' ? t('Chung') : '';
}
const INTENT = { comment: 'Nhận xét', question: 'Câu hỏi', preference: 'Sở thích', change: 'Đề nghị sửa', approval_note: 'Lưu ý khi duyệt' } as const;
export function useAct(who: string, after: () => void) {
  const [pending, start] = useTransition();
  const run = (fn: (who: string, i: any) => Promise<ActionResult>, i: Record<string, unknown>, ok?: (d: any) => void) => start(async () => {
    let r: ActionResult;
    try { r = await fn(who, i); } catch { toast.bad('Không gửi được. Nội dung vẫn còn, hãy thử lại.'); return; }
    if (r.ok) { if (r.message) toast.ok(r.message); ok?.(r.data); after(); } else toast.bad(r.message);
  });
  return [pending, run] as const;
}
export function Thread({ t: th, who, on, onSelect, after, room, studio }: { t: RThread; who: string; on: boolean; onSelect: (id: string) => void; after: () => void; room: RoomData; studio?: { taskHref: (id: string) => string } }) {
  const t = useT(), { locale, tz } = useLocale(), [pending, run] = useAct(who, after), [text, setText] = useState(''), [op, setOp] = useState(newOp), [voice, setVoice] = useState<Voice | null>(null), [edit, setEdit] = useState<string | null>(null), [draft, setDraft] = useState(''), ref = useRef<HTMLElement>(null);
  const inner = th.visibility === 'internal', member = room.kind === 'member', label = anchorLabel(th.anchor, t), canResolve = member ? room.right !== 'view' : th.mine;
  const answer = () => run(replyAction, { threadId: th.id, body: text.trim() || t('Góp ý bằng giọng nói'), opKey: op, voice: voice ? { id: voice.id, ms: voice.ms } : null }, () => { setText(''); setVoice(null); setOp(newOp()); });
  useEffect(() => { if (on) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [on]);
  return (
    <article ref={ref} data-thread={th.number} aria-label={t('Góp ý số') + ' ' + th.number} className={cx('rounded-lg border bg-surface transition-colors', on ? 'border-ink' : 'border-line hover:border-line-strong', inner && 'border-l-4 border-l-inner')}>
      <button type="button" onClick={() => onSelect(th.id)} className="flex w-full items-start gap-3 px-3 pt-3 text-left" aria-expanded={on}>
        <span className={cx('pin grid size-7 flex-none place-items-center text-sm font-bold text-white', inner ? 'bg-[#6a3fc4]' : th.status === 'resolved' ? 'bg-[#0f7048]' : 'bg-[#c8380f]')}>{th.status === 'resolved' ? <Check size={14} strokeWidth={3} /> : th.number}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold">{th.author}</span><time suppressHydrationWarning className="text-sm text-muted" dateTime={th.at} title={fmtDateTime(th.at, tz, locale)}>{relative(th.at, locale)}</time>{label && <span className="num rounded bg-sunken px-1.5 text-xs">{label}</span>}{inner && <Badge tone="inner" icon={<Lock size={11} />}>{t('Nội bộ')}</Badge>}{th.intent && th.intent !== 'comment' && <Badge>{t(INTENT[th.intent])}</Badge>}{th.issue && <Badge tone={th.issue.status === 'packet' ? 'warn' : th.issue.status === 'open' ? 'neutral' : 'ok'}>VĐ-{th.issue.number}</Badge>}{th.important && <Badge tone="warn" icon={<Flag size={11} />}>{t('Quan trọng')}</Badge>}{th.status === 'resolved' && <Badge tone="ok" icon={<Check size={11} />}>{t('Đã xử lý')}</Badge>}</span>
        </span>
      </button>
      <div className="px-3 pb-3 pl-[3.25rem]">
        {th.comments.map((c, i) => (
          <div key={c.id} className={cx(i > 0 && 'mt-3 border-t border-line pt-2')}>
            {i > 0 && <p className="text-sm"><span className="font-semibold">{c.author}</span> <time suppressHydrationWarning className="text-muted" dateTime={c.at}>{relative(c.at, locale)}</time></p>}
            {c.deleted ? <p className="text-sm text-muted italic">{t('Bình luận đã xoá')}</p> : edit === c.id ? (
              <div className="mt-1"><textarea aria-label={t('Sửa bình luận')} className="field" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} /><div className="mt-1.5 flex gap-2"><button type="button" className={btn('primary', 'sm')} disabled={pending || !draft.trim()} onClick={() => run(editCommentAction, { commentId: c.id, body: draft }, () => setEdit(null))}>{t('Lưu')}</button><button type="button" className={btn('ghost', 'sm')} onClick={() => setEdit(null)}>{t('Huỷ')}</button></div></div>
            ) : (
              <><p className="mt-0.5 break-words whitespace-pre-wrap"><Rich text={c.body} />{c.edited && <span className="text-xs text-muted"> ({t('đã sửa')})</span>}</p>{c.translations.map((x) => <span key={x.id} className="mt-1 block rounded bg-sunken px-2 py-1 text-sm"><span className="text-muted">{t('Bản dịch')} {x.lang.toUpperCase()} · {x.by}{x.confirmed ? ' · ' + t('người viết đã xác nhận') : ''}</span><span className="block whitespace-pre-wrap">{x.text}</span>{c.mine && !x.confirmed && room.kind === 'client' && <button type="button" className="font-semibold underline underline-offset-4" onClick={() => { void translationOkAction(who.split(':')[1], null, { id: x.id }).then(after); }}>{t('Đúng ý tôi')}</button>}</span>)}{c.voice && <><span className="num mt-1 block text-xs text-muted">{fmtClock(c.voice.ms)}</span><audio controls preload="none" src={mediaUrl(c.voice.id, 'stream', room.kind)} className="mt-0.5 h-9 w-full max-w-xs" aria-label={t('Ghi âm của') + ' ' + c.author} /></>}
                {(on || c.reactions.length > 0) && <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {c.reactions.map((r) => <button key={r.emoji} type="button" aria-pressed={r.me} disabled={!room.canComment} onClick={() => run(reactAction, { commentId: c.id, emoji: r.emoji })} className={cx('min-h-7 rounded-full border px-2 text-sm', r.me ? 'border-ink bg-sunken' : 'border-line')}>{r.emoji} {r.n}</button>)}
                  {on && room.canComment && <Menu align="start" trigger={<button type="button" aria-label={t('Thêm biểu cảm')} className="min-h-7 rounded-full border border-line px-2 text-sm text-muted hover:border-ink">＋</button>}><div className="flex">{EMOJI.map((e) => <MenuItem key={e} onSelect={() => run(reactAction, { commentId: c.id, emoji: e })}><span className="text-lg">{e}</span></MenuItem>)}</div></Menu>}
                  {on && c.mine && <><button type="button" aria-label={t('Sửa bình luận')} className="grid size-7 place-items-center rounded text-muted hover:text-ink" onClick={() => { setEdit(c.id); setDraft(c.body); }}><Pencil size={13} /></button><button type="button" aria-label={t('Xoá bình luận')} className="grid size-7 place-items-center rounded text-muted hover:text-bad" onClick={() => { if (confirm(t('Xoá bình luận này?'))) run(deleteCommentAction, { commentId: c.id }); }}><Trash2 size={13} /></button></>}
                </div>}</>
            )}
          </div>
        ))}
        {on && (
          <div className="mt-3 space-y-2">
            {room.canComment && <div className="flex flex-wrap items-end gap-2"><textarea aria-label={t('Trả lời')} placeholder={inner ? t('Trả lời nội bộ…') : t('Trả lời…')} rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && (text.trim() || voice)) answer(); }} className={cx('field min-h-10 flex-1 resize-y', inner && 'bg-inner-soft')} /><VoiceButton who={who} projectId={room.project.id} value={voice} onChange={setVoice} /><button type="button" aria-label={t('Gửi trả lời')} disabled={pending || (!text.trim() && !voice)} className={btn('primary', 'icon', 'flex-none')} onClick={answer}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}</button></div>}
            <div className="flex flex-wrap items-center gap-2">
              {canResolve && <button type="button" disabled={pending} className={btn('soft', 'sm')} onClick={() => run(resolveAction, { threadId: th.id, status: th.status === 'open' ? 'resolved' : 'open' })}>{th.status === 'open' ? <><Check size={14} />{t('Đã xử lý')}</> : <><RotateCcw size={14} />{t('Mở lại')}</>}</button>}
              {member && room.right !== 'view' && (th.taskId ? <a className={btn('ghost', 'sm')} href={studio?.taskHref(th.taskId)}><SquareCheckBig size={14} />{t('Xem việc')}</a> : <button type="button" disabled={pending} className={btn('ghost', 'sm')} onClick={() => run(toTaskAction, { threadId: th.id })}><SquareCheckBig size={14} />{t('Tạo việc')}</button>)}
              {room.canComment && <Menu trigger={<button type="button" aria-label={t('Thêm thao tác')} className={btn('ghost', 'icon', 'size-8')}><MoreHorizontal size={16} /></button>}><MenuItem onSelect={() => run(importantAction, { threadId: th.id, important: !th.important })}><Flag size={15} />{th.important ? t('Bỏ đánh dấu quan trọng') : t('Đánh dấu quan trọng')}</MenuItem>{(th.mine || member) && <><MenuLabel>{t('Góp ý này là')}</MenuLabel>{(Object.keys(INTENT) as (keyof typeof INTENT)[]).map((k) => <MenuItem key={k} onSelect={() => run(intentAction, { threadId: th.id, intent: k })}>{(th.intent ?? 'comment') === k ? <Check size={14} /> : <span className="w-3.5" />}{t(INTENT[k])}</MenuItem>)}</>}{member && room.right !== 'view' && <><MenuSep />{th.comments[0] && <MenuItem onSelect={() => { const lang = locale === 'vi' ? 'en' : 'vi', text = window.prompt(t('Bản dịch của góp ý này')); if (text) void translateAction(who.split(':')[1], null, { commentId: th.comments[0].id, lang, text }).then(after); }}>{t('Thêm bản dịch')}</MenuItem>}{th.comments[0]?.voice && <MenuItem onSelect={() => { const text = window.prompt(t('Nội dung lời nhắn (nhập tay)')); if (text) void translateAction(who.split(':')[1], null, { commentId: th.comments[0].id, lang: locale, text }).then(after); }}>{t('Nhập nội dung lời nhắn')}</MenuItem>}{th.comments[0]?.voice && room.transcribe && <MenuItem onSelect={() => { if (confirm(t('Gửi bản ghi âm này tới {host} để gỡ lời?', { host: room.transcribe }))) void voiceTextAction(who.split(':')[1], null, { commentId: th.comments[0].id, lang: locale, consent: true }).then((r) => { if (!r.ok) toast.bad(r.message); after(); }); }}>{t('Gỡ lời tự động')}</MenuItem>}{room.right === 'manage' && !inner && <MenuItem asChild><Link href={'/w/' + who.split(':')[1] + '/projects/' + room.project.id + '/offers/new?thread=' + th.id}>{t('Lập phương án thay đổi')}</Link></MenuItem>}</>}</Menu>}
            </div>
            {th.resolvedBy && th.status === 'resolved' && <p className="text-xs text-muted">{t('Xử lý bởi')} {th.resolvedBy}</p>}
          </div>
        )}
      </div>
    </article>
  );
}
export function Composer({ draft, set, onSend, onCancel, pending, room, who, video }: { draft: Draft; set: (d: Draft) => void; onSend: () => void; onCancel: () => void; pending: boolean; room: RoomData; who: string; video?: { now: () => number; duration: () => number } }) {
  const t = useT(), ref = useRef<HTMLTextAreaElement>(null), member = room.kind === 'member', a = draft.anchor, [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const canClient = !!room.version?.published, pct = (n?: number) => String(Math.round((n ?? 0) * 1000) / 10);
  const spot = a.type === 'point' ? a : null;
  return (
    <section aria-label={t('Góp ý mới')} className={cx('rounded-lg border-2 p-3', draft.visibility === 'internal' ? 'border-inner bg-inner-soft' : 'border-mark bg-surface')}>
      <div className="mb-2 flex items-center justify-between gap-2"><p className="font-semibold">{a.type === 'general' ? t('Góp ý chung') : a.type === 'range' ? fmtTimecode(a.tMs!) + ' – ' + fmtTimecode(a.endMs!) : a.tMs != null ? t('Góp ý tại') + ' ' + fmtTimecode(a.tMs) : t('Góp ý mới')}</p><button type="button" aria-label={t('Bỏ góp ý này')} className={btn('ghost', 'icon', 'size-8')} onClick={onCancel}><X size={16} /></button></div>
      <textarea ref={ref} aria-label={t('Nội dung góp ý')} rows={3} maxLength={4000} value={draft.body} onChange={(e) => set({ ...draft, body: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && (draft.body.trim() || draft.voice)) onSend(); if (e.key === 'Escape') { e.stopPropagation(); if (!draft.body.trim()) onCancel(); } }} placeholder={t('Bạn muốn thay đổi điều gì ở đây?')} className="field" />
      {draft.mentions.length > 0 && <p className="mt-1 text-sm text-muted">{t('Sẽ nhắc')}: {draft.mentions.map((m) => m.name).join(', ')}</p>}
      {video && (a.type === 'time' || a.type === 'range') && <div className="mt-2 flex flex-wrap items-center gap-2 text-sm"><button type="button" className={btn('soft', 'sm')} onClick={() => set({ ...draft, anchor: { type: 'time', tMs: video.now() } })}>{t('Đặt tại')} {fmtTimecode(video.now())}</button><button type="button" className={btn('soft', 'sm')} onClick={() => { const e = video.now(); if (e > a.tMs! + 40) set({ ...draft, anchor: { type: 'range', tMs: a.tMs!, endMs: Math.min(e, Math.round(video.duration())) } }); else toast.info(t('Tua tới sau điểm đầu rồi bấm lại để chọn đoạn.')); }}>{t('Kết thúc đoạn ở đây')}</button>{a.type === 'range' && <button type="button" className={btn('ghost', 'sm')} onClick={() => set({ ...draft, anchor: { type: 'time', tMs: a.tMs! } })}>{t('Bỏ đoạn')}</button>}</div>}
      {spot && <details className="mt-2 text-sm"><summary className="cursor-pointer text-muted">{t('Đặt ghim bằng số')}</summary><div className="mt-2 flex gap-3">{(['x', 'y'] as const).map((k) => <label key={k} className="flex items-center gap-2">{k === 'x' ? t('Ngang %') : t('Dọc %')}<input type="number" min={0} max={100} step={0.1} className="field w-24" value={pct(a[k])} onChange={(e) => set({ ...draft, anchor: { ...a, [k]: Math.min(1, Math.max(0, Number(e.target.value) / 100)) } })} /></label>)}</div></details>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {member && <div role="radiogroup" aria-label={t('Ai thấy góp ý này')} className="flex rounded-md border border-line-strong p-0.5">{([['client', t('Khách thấy'), Users], ['internal', t('Nội bộ'), Lock]] as const).map(([k, l, I]) => <button key={k} type="button" role="radio" aria-checked={draft.visibility === k} disabled={k === 'client' && !canClient} title={k === 'client' && !canClient ? t('Bản này chưa gửi cho khách') : undefined} onClick={() => set({ ...draft, visibility: k, mentions: [] })} className={cx('press flex min-h-8 items-center gap-1.5 rounded px-2.5 text-sm font-medium disabled:opacity-40', draft.visibility === k ? (k === 'internal' ? 'bg-inner text-white dark:text-black' : 'bg-ink text-on-ink') : 'text-muted')}><I size={13} />{l}</button>)}</div>}
        {room.kind !== 'guest' && <Menu align="start" trigger={<button type="button" aria-label={t('Nhắc tên')} className={btn('ghost', 'icon', 'size-8')} onPointerDown={() => { if (!people) void mentionsAction(who, { deliverableId: room.deliverable.id, visibility: draft.visibility }).then((r) => setPeople(r.ok ? (r.data as any) : [])); }}><AtSign size={16} /></button>}>{people === null ? <p className="px-3 py-2 text-sm text-muted">{t('Đang tải…')}</p> : people.length ? people.map((p) => <MenuItem key={p.id} onSelect={() => set({ ...draft, body: draft.body + (draft.body && !draft.body.endsWith(' ') ? ' ' : '') + '@' + p.name + ' ', mentions: [...draft.mentions.filter((m) => m.id !== p.id), p] })}>{p.name}</MenuItem>) : <p className="px-3 py-2 text-sm text-muted">{t('Chưa có ai để nhắc')}</p>}</Menu>}
        <button type="button" aria-pressed={draft.important} aria-label={t('Đánh dấu quan trọng')} title={t('Đánh dấu quan trọng')} className={cx(btn('ghost', 'icon', 'size-8'), draft.important && 'bg-warn-soft text-warn')} onClick={() => set({ ...draft, important: !draft.important })}><Flag size={16} /></button>
        <VoiceButton who={who} projectId={room.project.id} value={draft.voice ?? null} onChange={(voice) => set({ ...draft, voice })} />
        <span className="flex-1" />
        <button type="button" disabled={pending || (!draft.body.trim() && !draft.voice)} aria-busy={pending} className={btn(draft.visibility === 'internal' ? 'primary' : 'mark', 'md')} onClick={onSend}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}{draft.visibility === 'internal' ? t('Lưu nội bộ') : t('Gửi góp ý')}</button>
      </div>
    </section>
  );
}
export interface Filter { status: 'open' | 'resolved' | 'all'; author: string; vis: 'all' | 'client' | 'internal' }
export function FilterBar({ f, set, threads, member }: { f: Filter; set: (f: Filter) => void; threads: RThread[]; member: boolean }) {
  const t = useT(), n = (s: string) => threads.filter((x) => s === 'all' || x.status === s).length, authors = [...new Set(threads.map((x) => x.author))];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div role="tablist" aria-label={t('Lọc trạng thái')} className="flex rounded-md bg-sunken p-0.5">{([['open', t('Đang mở')], ['resolved', t('Đã xử lý')], ['all', t('Tất cả')]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={f.status === k} onClick={() => set({ ...f, status: k })} className={cx('press min-h-8 rounded px-2.5 text-sm font-medium', f.status === k ? 'bg-surface text-ink shadow-sm' : 'text-muted')}>{l} {n(k)}</button>)}</div>
      {(authors.length > 1 || member) && <Menu trigger={<button type="button" className={cx(btn('ghost', 'sm'), (f.author || f.vis !== 'all') && 'bg-sunken')}>{f.author || (f.vis === 'all' ? t('Lọc') : f.vis === 'internal' ? t('Nội bộ') : t('Khách thấy'))}<ChevronDown size={14} /></button>}>
        <MenuItem onSelect={() => set({ ...f, author: '', vis: 'all' })}>{t('Mọi người')}</MenuItem>{authors.map((a) => <MenuItem key={a} onSelect={() => set({ ...f, author: a })}>{a}</MenuItem>)}{member && <><MenuItem onSelect={() => set({ ...f, vis: 'client' })}><Users size={14} />{t('Khách thấy')}</MenuItem><MenuItem onSelect={() => set({ ...f, vis: 'internal' })}><Lock size={14} />{t('Nội bộ')}</MenuItem></>}
      </Menu>}
    </div>
  );
}
export function NoThreads({ any, canComment, kind, onClear }: { any: boolean; canComment: boolean; kind: string; onClear: () => void }) {
  const t = useT();
  return any ? <Empty icon={<CircleDot size={20} />} title={t('Không có góp ý nào khớp')} action={<button type="button" className={btn('soft', 'sm')} onClick={onClear}>{t('Bỏ lọc')}</button>} /> : <Empty icon={<MessageSquare size={20} />} title={t('Chưa có góp ý ở bản này')} body={canComment ? (kind === 'video' ? t('Dừng video ở chỗ cần sửa rồi bấm Góp ý.') : t('Bấm vào đúng chỗ muốn thay đổi trên ảnh.')) : t('Bạn đang xem ở chế độ chỉ đọc.')} />;
}
