import { Leaves, Twinkles } from '@/components/fx/fx';
import { decisionInbox } from '@/modules/decisions/inbox';
import { sayEvent } from '@/lib/say';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Eye, FileText, ListChecks, MessageSquareText, Receipt, SquarePen } from 'lucide-react';
import { pageClient } from '@/lib/page';
import { tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { clientTodos, type Todo } from '@/modules/reporting/service';
import { feed, listProjects, projectStats } from '@/modules/projects/service';
import { Badge, Card, cx, Empty, LinkButton, Progress, Status } from '@/components/ui/display';
import { fmtDate, relative } from '@/lib/time';

const ICON = { review: Eye, quote: FileText, change: SquarePen, invoice: Receipt, info: MessageSquareText, onboarding: ListChecks, feedback: MessageSquareText } as const;
export default async function PortalHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, ctx = await pageClient(slug), t = await getT(), l = ctx.user.locale, tz = tzOf(ctx), b = '/p/' + slug;
  const [todos, { rows }, act] = await Promise.all([clientTodos(ctx), listProjects(ctx), feed(ctx, { limit: 6 })]), st = await projectStats(ctx, rows.map((r) => r._id));
  const verb: Record<Todo['kind'], string> = { review: t('Xem và duyệt'), quote: t('Xem báo giá'), change: t('Xem đề nghị'), invoice: t('Xem khoản cần trả'), info: t('Bổ sung thông tin'), onboarding: t('Mở checklist'), feedback: t('Mở') };
  const what: Record<Todo['kind'], string> = { review: t('Chờ bạn duyệt'), quote: t('Báo giá chờ bạn'), change: t('Đề nghị phát sinh'), invoice: t('Cần thanh toán'), info: t('Studio cần thêm thông tin'), onboarding: t('Chuẩn bị khởi động'), feedback: '' };
  const picks = (await decisionInbox(ctx)).filter((x) => x.can), [first, ...rest] = todos;
  const due = (x: Todo) => x.dueAt && <Badge tone={x.overdue ? 'bad' : 'neutral'} icon={x.overdue ? <AlertTriangle size={11} /> : <Clock size={11} />}>{x.overdue ? t('Quá hạn') : t('Hạn')} {fmtDate(x.dueAt, tz, l)}</Badge>;
  return (
    <>
      <section className="forest relative overflow-hidden rounded-2xl px-5 py-8 sm:px-9 sm:py-11"><div className="aurora"><i /></div><Leaves n={12} fireflies={18} /><Twinkles n={10} className="text-[#e8ffb0]" /><div className="relative"><h1 className="text-3xl sm:text-5xl">{first ? t('{n} việc cần bạn', { n: todos.length }) : t('Bạn đã xong mọi việc')}</h1>{ctx.ws.branding.welcome && <p className="mt-2 max-w-[60ch] text-[#d9f2de]">{ctx.ws.branding.welcome}</p>}</div></section>
      {picks.length > 0 && <Link href={b + '/decisions'} className="lift press mt-5 flex items-center justify-between gap-4 rounded-2xl border-2 border-leaf bg-surface p-5"><span><span className="text-sm text-muted">{t('Cần bạn chốt')}</span><b className="block text-xl">{picks[0].title}</b>{picks.length > 1 && <span className="text-base text-muted">{t('và {n} việc nữa', { n: picks.length - 1 })}</span>}</span><ArrowRight size={22} /></Link>}
      {first ? (
        <section aria-label={t('Việc quan trọng nhất')} className={cx('mt-6 overflow-hidden rounded-xl border border-line bg-surface', (first.assetId || first.amount) && 'sm:grid sm:grid-cols-[1.15fr_1fr]')}>
          {first.assetId ? <div className="relative h-64 overflow-hidden bg-[#2b2d2f] sm:h-auto sm:min-h-80"><img src={'/api/media/' + first.assetId + '/content?r=preview&as=client'} alt="" className="absolute inset-0 size-full object-contain p-5" /></div>
            : first.amount && <div className="flex flex-col justify-end gap-1 border-b border-line bg-sunken p-6 sm:min-h-64 sm:border-r sm:border-b-0 sm:p-8"><p className="text-sm text-muted">{first.kind === 'invoice' ? t('Còn phải trả') : t('Giá trị')}</p><p className="num text-3xl font-semibold tracking-tight sm:text-5xl">{first.amount}</p></div>}
          <div className="flex flex-col p-6 sm:p-8"><p className="flex flex-wrap items-center gap-2"><span className="pin inline-block size-3 bg-mark" aria-hidden /><span className="font-semibold text-mark-ink">{what[first.kind]}</span>{due(first)}</p><h2 className="mt-3 text-2xl sm:text-3xl">{first.title}</h2><p className="mt-1 text-muted">{first.sub}</p><div className="mt-auto pt-6"><LinkButton href={first.href} variant="brand" size="lg" className="w-full sm:w-auto">{verb[first.kind]}<ArrowRight size={18} /></LinkButton></div></div>
        </section>
      ) : <Card className="mt-6"><Empty icon={<CheckCircle2 size={20} />} title={t('Không có việc nào chờ bạn')} body={t('Khi studio gửi bản mới, báo giá hoặc khoản cần thanh toán, chúng sẽ hiện ở đây.')} action={<LinkButton variant="soft" href={b + '/projects'}>{t('Xem dự án')}</LinkButton>} /></Card>}
      {rest.length > 0 && <ul className="mt-4 grid gap-3 sm:grid-cols-2">{rest.map((x, i) => { const I = ICON[x.kind]; return <li key={i}><Link href={x.href} className="press group flex h-full min-h-20 items-center gap-4 rounded-lg border border-line bg-surface p-3 hover:border-leaf">{x.assetId ? <img src={'/api/media/' + x.assetId + '/content?r=thumb&as=client'} alt="" className="size-16 flex-none rounded-md bg-[#2b2d2f] object-contain" /> : <span className="pin grid size-12 flex-none place-items-center bg-sunken"><I size={20} /></span>}<span className="min-w-0 flex-1"><span className="block text-sm text-muted">{what[x.kind]}</span><span className="block truncate font-semibold">{x.title}</span><span className="block truncate text-sm text-muted">{[x.amount, x.sub].filter(Boolean).join(' · ')}</span>{due(x)}</span><ArrowRight size={18} className="flex-none text-muted transition-transform group-hover:translate-x-1" /></Link></li>; })}</ul>}
      <div className="mt-10 grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <section><div className="mb-3 flex items-baseline justify-between"><h2 className="text-2xl">{t('Dự án')}</h2><Link href={b + '/projects'} className="text-base underline underline-offset-4">{t('Tất cả')}</Link></div><ul className="space-y-3">{rows.slice(0, 4).map((p) => { const s = st.get(String(p._id))!; return <li key={String(p._id)}><Link href={b + '/projects/' + p._id} className="lift press block rounded-xl border border-line bg-surface p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{p.name}</span><Status s={p.status} /></div>{s.progress != null && <><div className="mt-3"><Progress value={s.progress} label={p.name} tone={s.progress === 100 ? 'ok' : 'ink'} /></div><p className="mt-1.5 text-sm text-muted">{t('{a}/{b} mốc xong', { a: s.milestonesDone, b: s.milestones })}{p.dueAt && ' · ' + t('dự kiến') + ' ' + fmtDate(p.dueAt, tz, l)}</p></>}</Link></li>; })}{!rows.length && <li className="text-muted">{t('Studio chưa chia sẻ dự án nào với bạn.')}</li>}</ul></section>
        <section><h2 className="mb-3 text-2xl">{t('Mới đây')}</h2><ul className="space-y-3">{act.rows.map((e) => <li key={String(e._id)} className="text-base"><span className="font-semibold">{e.actor.name}</span> {sayEvent(ctx.user.locale, e.text)}<span className="block text-sm text-muted">{relative(e.createdAt, l)}</span></li>)}{!act.rows.length && <li className="text-muted">{t('Chưa có cập nhật.')}</li>}</ul></section>
      </div>
    </>
  );
}
