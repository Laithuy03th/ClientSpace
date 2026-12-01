'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, MessagesSquare, Send } from 'lucide-react';
import { Avatar, Badge, btn, Card, cx, Empty } from './ui/display';
import { useAct } from './review/panel';
import { newOp } from './ui/form';
import { useLocale, useT } from './i18n-client';
import { relative } from '@/lib/time';
import { replyAction, startDiscussionAction } from '@/modules/proofing/actions';
import type { DiscussionVM } from '@/modules/proofing/discussion';

export function Discussion({ who, projectId, threads, canPost, member, people, openId }: { who: string; projectId: string; threads: DiscussionVM[]; canPost: boolean; member?: boolean; people: { id: string; name: string }[]; openId?: string }) {
  const t = useT(), { locale } = useLocale(), router = useRouter(), [open, setOpen] = useState(openId || threads[0]?.id || ''), [title, setTitle] = useState(''), [body, setBody] = useState(''), [vis, setVis] = useState<'client' | 'internal'>('client'), [op, setOp] = useState(newOp), [text, setText] = useState<Record<string, string>>({}), [mention, setMention] = useState<string[]>([]);
  const [pending, run] = useAct(who, () => router.refresh());
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        {threads.length ? threads.map((th) => (
          <Card key={th.id} className={cx(th.visibility === 'internal' && 'border-l-4 border-l-inner')}>
            <button type="button" aria-expanded={open === th.id} onClick={() => setOpen(open === th.id ? '' : th.id)} className="flex w-full flex-wrap items-center gap-2 px-5 py-3 text-left"><span className="text-lg font-semibold">{th.title}</span>{th.visibility === 'internal' && <Badge tone="inner" icon={<Lock size={11} />}>{t('Nội bộ')}</Badge>}<span suppressHydrationWarning className="ml-auto text-sm text-muted">{th.comments.length} {t('tin')} · {relative(th.comments[th.comments.length - 1]?.at ?? th.at, locale)}</span></button>
            {open === th.id && <div className="border-t border-line px-5 py-4"><ul className="space-y-4">{th.comments.map((c) => <li key={c.id} className="flex gap-3"><Avatar name={c.author} size={30} /><div className="min-w-0"><p className="text-sm"><span className="font-semibold">{c.author}</span> <span suppressHydrationWarning className="text-muted">{c.kind === 'client' ? t('Khách') + ' · ' : ''}{relative(c.at, locale)}</span></p><p className="break-words whitespace-pre-wrap">{c.deleted ? <i className="text-muted">{t('Bình luận đã xoá')}</i> : c.body}</p></div></li>)}</ul>
              {canPost && <div className="mt-4 flex items-end gap-2"><textarea aria-label={t('Trả lời')} rows={2} className={cx('field flex-1', th.visibility === 'internal' && 'bg-inner-soft')} placeholder={t('Trả lời…')} value={text[th.id] ?? ''} onChange={(e) => setText({ ...text, [th.id]: e.target.value })} /><button type="button" aria-label={t('Gửi')} disabled={pending || !text[th.id]?.trim()} className={btn('primary', 'icon')} onClick={() => run(replyAction, { threadId: th.id, body: text[th.id], opKey: op }, () => { setText({ ...text, [th.id]: '' }); setOp(newOp()); })}><Send size={16} /></button></div>}</div>}
          </Card>)) : <Card><Empty icon={<MessagesSquare size={20} />} title={t('Chưa có trao đổi nào')} body={t('Dùng cho lịch, tài liệu và câu hỏi chung. Góp ý về hình hãy ghim trực tiếp lên sản phẩm.')} /></Card>}
      </div>
      {canPost && <Card className={cx('h-fit p-4', vis === 'internal' && 'border-inner bg-inner-soft')}><h2 className="mb-3 text-lg font-semibold">{t('Chủ đề mới')}</h2><div className="space-y-3"><input aria-label={t('Tiêu đề')} placeholder={t('Tiêu đề')} className="field" value={title} onChange={(e) => setTitle(e.target.value)} /><textarea aria-label={t('Nội dung')} placeholder={t('Nội dung')} rows={4} className="field" value={body} onChange={(e) => setBody(e.target.value)} />
        {member && <select aria-label={t('Ai thấy')} className="field" value={vis} onChange={(e) => setVis(e.target.value as 'client')}><option value="client">{t('Khách và studio thấy')}</option><option value="internal">{t('Chỉ nội bộ studio')}</option></select>}
        {member && people.length > 0 && <select multiple aria-label={t('Nhắc tên')} className="field h-20" value={mention} onChange={(e) => setMention([...e.target.selectedOptions].map((o) => o.value))}>{people.map((x) => <option key={x.id} value={x.id}>@{x.name}</option>)}</select>}
        <button type="button" disabled={pending || !title.trim() || !body.trim()} className={btn('primary', 'md', 'w-full')} onClick={() => run(startDiscussionAction, { projectId, title, body, visibility: vis, opKey: op, mentions: mention }, (d) => { setTitle(''); setBody(''); setOp(newOp()); setOpen(d.id); setMention([]); })}>{vis === 'internal' ? t('Đăng nội bộ') : t('Đăng')}</button></div></Card>}
    </div>
  );
}
