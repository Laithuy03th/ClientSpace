import Link from 'next/link';
import { Check, Circle, FileVideo2, Layers } from 'lucide-react';
import { pageClient, safe } from '@/lib/page';
import { PresentButton } from '@/components/review/present';
import { loadProject, tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { col, eq } from '@/lib/db';
import { feed } from '@/modules/projects/service';
import { Card, CardHead, Empty, LinkButton, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionForm, Check as CheckBox, Input, Select, Submit, Textarea } from '@/components/ui/form';
import { InviteBox } from '@/components/invite-box';
import { DialogButton } from '@/components/ui/overlay';
import { CheckToggle } from '@/components/check-toggle';
import { checklistAction, inviteAction, surveyAction } from '@/app/p/actions';
import { fmtDate, isOverdue, relative } from '@/lib/time';

export default async function PortalProject({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageClient(slug), p = await safe(() => loadProject(ctx, id)), t = await getT(), tz = tzOf(ctx), l = ctx.user.locale, b = '/p/' + slug + '/projects/' + id, w = { workspaceId: ctx.ws._id, projectId: p._id };
  const [ds, ms, act, crs, disc] = [await (await col('deliverables')).find({ ...w, deletedAt: null, publishedVersionNumber: { $gt: 0 } }).sort({ order: 1 }).toArray(), await (await col('milestones')).find({ ...w, clientVisible: true }).sort({ order: 1, dueAt: 1 }).toArray(), await feed(ctx, { projectId: p._id, limit: 10 }), await (await col('changeRequests')).countDocuments({ ...w, status: 'sent' }), await (await col('threads')).countDocuments({ ...w, scope: 'project', visibility: 'client', deletedAt: null })];
  const vs = await (await col('assetVersions')).find({ _id: { $in: ds.map((d) => d.publishedVersionId!).filter(Boolean) } }).toArray();
  const me = ctx.contacts.find((c) => eq(c._id, ctx.access.get(id)?.contactId)), canInvite = ctx.ws.policies.clientCanInvite && !!me?.canInvite && ctx.ws.status === 'active', mine = [...(ctx.access.get(id)?.roles ?? [])], survey = p.status === 'completed' ? await (await col('surveys')).findOne({ projectId: p._id, contactId: me?._id }) : null;
  return (
    <>
      <PageHead back={{ href: '/p/' + slug + '/projects', label: t('Dự án') }} title={p.name} meta={<Status s={p.status} t={t} />} sub={p.clientSummary} actions={<><LinkButton variant="soft" href={b + '/discussion'}>{t('Trao đổi')}{disc ? ' (' + disc + ')' : ''}</LinkButton>{crs > 0 && <LinkButton variant="mark" href={b + '/changes'}>{t('{n} phát sinh chờ bạn', { n: crs })}</LinkButton>}</>} />
      {p.status === 'completed' && !survey && <div className="mb-6"><Notice tone="ok" title={t('Dự án đã hoàn thành')} action={<DialogButton label={t('Đánh giá')} size="sm" variant="soft" title={t('Đánh giá dự án')}><ActionForm action={surveyAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="projectId" value={id} /><Select label={t('Mức hài lòng')} name="score" options={[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: n + '/5' }))} /><Textarea label={t('Nhận xét cho studio')} name="comment" optional /><CheckBox name="testimonialConsent" label={t('Cho phép studio dùng đoạn dưới đây làm lời giới thiệu')} hint={t('Đây là đồng ý riêng. Không chọn thì nhận xét chỉ studio đọc.')} /><Textarea label={t('Lời giới thiệu')} name="testimonialText" optional rows={2} /><Submit variant="brand">{t('Gửi đánh giá')}</Submit></ActionForm></DialogButton>} /></div>}
      <section className="mb-10"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-2xl">{t('Sản phẩm')}</h2><PresentButton title={p.name} slides={ds.filter((d) => d.kind !== 'raw').flatMap((d) => { const v = vs.find((x) => eq(x._id, d.publishedVersionId)); return v ? [{ title: d.title, version: v.number, src: '/api/media/' + v.assetId + '/content?as=client&r=' + (d.kind === 'video' ? 'stream' : 'preview'), video: d.kind === 'video', poster: '/api/media/' + v.assetId + '/content?r=thumb&as=client' }] : []; })} /></div>
        {ds.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{ds.map((d) => { const v = vs.find((x) => eq(x._id, d.publishedVersionId)); return <li key={String(d._id)}><Link href={b + '/d/' + d._id} className="press block overflow-hidden rounded-lg border border-line bg-surface hover:border-ink"><div className="relative grid aspect-[4/3] place-items-center bg-[#2b2d2f] text-white/60">{v && d.kind === 'raw' ? <Layers /> : v ? <img src={'/api/media/' + v.assetId + '/content?r=thumb&as=client'} alt="" loading="lazy" className="size-full object-contain" /> : <Layers />}{d.kind === 'video' && <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white"><FileVideo2 size={13} />Video</span>}</div><div className="p-4"><div className="flex justify-between gap-2"><span className="font-semibold">{d.title}</span><span className="num text-muted">v{d.publishedVersionNumber}</span></div><div className="mt-2"><Status s={d.status === 'draft' ? 'new' : d.status} t={t} /></div></div></Link></li>; })}</ul> : <Card><Empty icon={<Layers size={20} />} title={t('Chưa có bản nào để xem')} body={t('Studio sẽ gửi bản đầu tiên cho bạn ở đây.')} /></Card>}
      </section>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card><CardHead title={t('Các mốc')} />{ms.length ? <ol className="px-5 py-2">{ms.map((m) => <li key={String(m._id)} className="flex items-center gap-3 py-2.5">{m.status === 'done' ? <Check size={20} className="flex-none text-ok" /> : <Circle size={20} className="flex-none text-line-strong" />}<span className={m.status === 'done' ? 'flex-1 text-muted' : 'flex-1 font-medium'}>{m.title}<span className="sr-only">, {m.status === 'done' ? t('đã xong') : t('chưa xong')}</span></span>{m.dueAt && <span className={m.status === 'open' && isOverdue(m.dueAt) ? 'text-base font-semibold text-bad' : 'text-base text-muted'}>{fmtDate(m.dueAt, tz, l)}</span>}</li>)}</ol> : <p className="px-5 py-6 text-muted">{t('Studio chưa đặt mốc.')}</p>}</Card>
        <div className="space-y-6">
          {p.checklist.some((c) => c.client) && <Card><CardHead title={t('Chuẩn bị')} sub={t('Đánh dấu những gì bạn đã gửi đủ.')} /><ul className="px-5 py-2">{p.checklist.filter((c) => c.client).map((c) => <li key={c.key} className="flex items-center gap-3 py-2"><CheckToggle action={checklistAction.bind(null, slug)} data={{ projectId: id, key: c.key }} on={c.done} label={c.label} /><span className={c.done ? 'text-muted line-through' : ''}>{c.label}</span></li>)}</ul></Card>}
          <Card><CardHead title={t('Cập nhật')} /><ul className="px-5 py-2">{act.rows.map((e) => <li key={String(e._id)} className="border-t border-line py-2.5 text-base first:border-0"><span className="font-semibold">{e.actor.name}</span> {e.text}<span className="block text-sm text-muted">{relative(e.createdAt, l)}</span></li>)}</ul></Card>
          {canInvite && <Card className="p-5"><h2 className="text-lg font-semibold">{t('Mời đồng nghiệp')}</h2><p className="mb-3 text-base text-muted">{t('Họ chỉ thấy dự án này.')}</p><InviteBox action={inviteAction.bind(null, slug)} label={t('Mời')} title={t('Mời đồng nghiệp')}><input type="hidden" name="projectId" value={id} /><Input label={t('Tên')} name="name" /><Input label="Email" name="email" type="email" /><fieldset><legend className="font-medium">{t('Được làm gì')}</legend>{mine.filter((r) => r !== 'view').map((r) => <CheckBox key={r} name="roles[]" value={r} label={r === 'comment' ? t('Góp ý') : t('Duyệt')} defaultChecked={r === 'comment'} />)}</fieldset></InviteBox></Card>}
        </div>
      </div>
    </>
  );
}
