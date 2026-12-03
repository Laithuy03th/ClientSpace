import { CountUp, Leaves, Twinkles } from '@/components/fx/fx';
import { Cockpit } from '@/components/decisions/cockpit';
import { sayEvent } from '@/lib/say';
import { getT } from '@/lib/locale';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, AtSign, CheckCircle2, Circle, Clock, Eye, Inbox, MessageSquare, PencilLine, Wallet } from 'lucide-react';
import { pageMember } from '@/lib/page';
import { studioDashboard } from '@/modules/reporting/service';
import { feed } from '@/modules/projects/service';
import { Badge, Card, CardHead, cx, Empty, LinkButton, PageHead, Stat } from '@/components/ui/display';
import { fmtDate, fmtDay, relative } from '@/lib/time';
import { formatMoney } from '@/lib/money';
import { ActionButton } from '@/components/ui/form';
import { dismissOnboardingAction, nudgeAction, sampleAction } from '@/app/w/actions';
import { insights } from '@/modules/growth/insights';
import { has, tzOf } from '@/lib/context';

export const metadata = { title: 'Tổng quan' };
const STEPS = [['client', 'Thêm khách hàng đầu tiên', '/clients?new=1'], ['project', 'Tạo dự án', '/projects/new'], ['invite', 'Mời khách vào cổng', '/clients'], ['deliverable', 'Thêm sản phẩm', '/projects'], ['upload', 'Tải lên phiên bản đầu', '/projects'], ['publish', 'Gửi bản cho khách', '/projects'], ['feedback', 'Nhận góp ý thật từ khách', '/projects'], ['approval', 'Có bản được duyệt', '/projects']] as const;
export default async function Dashboard({ params }: { params: Promise<{ slug: string }> }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), b = '/w/' + slug, tz = tzOf(ctx);
  const [d, act, tips] = await Promise.all([studioDashboard(ctx), feed(ctx, { limit: 10 }), insights(ctx)]);
  const done = ctx.ws.onboarding.done, nDone = STEPS.filter(([k]) => done[k]).length, showSteps = !ctx.ws.onboarding.dismissed && nDone < STEPS.length && ctx.role !== 'member';
  type Q = { key: string; icon: React.ReactNode; title: string; sub: string; href: string; hot?: boolean; tag?: React.ReactNode };
  const queue: Q[] = [
    ...d.changes.map((x) => ({ key: 'c' + x.id, icon: <PencilLine size={17} />, title: x.title + tr(': khách yêu cầu sửa'), sub: x.project + tr(' · vòng ') + x.used + '/' + x.cap, href: b + '/projects/' + x.projectId + '/d/' + x.id, hot: true, tag: x.used > x.cap ? <Badge tone="bad">{tr('Quá số vòng')}</Badge> : null })),
    ...d.requests.map((x) => ({ key: 'r' + x.id, icon: <Inbox size={17} />, title: x.title, sub: tr('Yêu cầu mới #') + x.number + ' · ' + relative(x.at, ctx.user.locale), href: b + '/requests/' + x.id, hot: true })),
    ...(d.pendingPayments ? [{ key: 'pay', icon: <Wallet size={17} />, title: d.pendingPayments + tr(' khoản khách báo đã chuyển'), sub: tr('Đối chiếu với sao kê ngân hàng'), href: b + '/payments', hot: true }] : []),
    ...d.mentions.map((x) => ({ key: 'm' + x.id, icon: <AtSign size={17} />, title: x.title, sub: x.body, href: x.href, hot: true })),
    ...d.feedback.filter((f) => !d.changes.some((c) => c.id === f.id)).map((x) => ({ key: 'f' + x.id, icon: <MessageSquare size={17} />, title: x.n + tr(' góp ý đang mở ở ') + x.title, sub: x.project + ' · ' + relative(x.at, ctx.user.locale), href: b + '/projects/' + x.projectId + '/d/' + x.id })),
    ...d.tasks.filter((t) => t.overdue || (t.dueAt && +t.dueAt - Date.now() < 86_400_000)).map((x) => ({ key: 't' + x.id, icon: <Circle size={17} />, title: x.title, sub: x.project, href: b + '/projects/' + x.projectId + '/tasks', tag: <Badge tone={x.overdue ? 'bad' : 'warn'} icon={x.overdue ? <AlertTriangle size={11} /> : <Clock size={11} />}>{x.overdue ? tr('Quá hạn') : tr('Hôm nay')}</Badge> })),
  ];
  return (
    <>
      <section data-theme="dark" className="forest relative mb-6 overflow-hidden rounded-2xl px-5 py-7 [&_header_p]:text-[#d9f2de] [&>header]:relative [&>header]:mb-0 sm:px-8 sm:py-9"><div className="aurora"><i /></div><Leaves n={12} fireflies={16} /><Twinkles n={10} className="text-[#e8ffb0]" /><PageHead title={tr('Hôm nay ở ') + ctx.ws.name} sub={queue.length ? queue.filter((q) => q.hot).length + tr(' việc cần phản hồi, ') + d.waitingClient.length + tr(' việc đang chờ khách.') : tr('Không có việc gấp.')} /></section>
      {showSteps && (
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-4 py-3"><span className="mr-1 font-semibold">{tr('Bắt đầu')}{' '}<span className="font-normal text-muted">{nDone}/{STEPS.length}</span></span>{STEPS.filter(([k]) => !done[k]).slice(0, 4).map(([k, l, h], i) => <LinkButton key={k} size="sm" variant={i ? 'ghost' : 'primary'} href={b + h}>{tr(l)}</LinkButton>)}<span className="flex-1" /><ActionButton action={dismissOnboardingAction.bind(null, slug)} variant="ghost">{tr('Ẩn')}</ActionButton></div>
      )}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tr('Cần bạn phản hồi')} value={<CountUp value={queue.filter((q) => q.hot).length} />} tone={queue.some((q) => q.hot) ? 'mark' : undefined} />
        <Stat label={tr('Đang chờ khách')} value={<CountUp value={d.waitingClient.length} />} sub={d.waitingClient.filter((x) => x.overdue).length ? d.waitingClient.filter((x) => x.overdue).length + tr(' quá hạn duyệt') : undefined} />
        <Stat label={tr('Dự án đang chạy')} value={<CountUp value={d.activeProjects} />} href={b + '/projects'} />
        {d.money ? <Stat label={tr('Còn phải thu')} value={Object.keys(d.money).length ? Object.entries(d.money).map(([c, m]) => <span key={c} className="block text-2xl">{formatMoney(m.due, c)}</span>) : <span className="text-2xl">{formatMoney(0, ctx.ws.currency)}</span>} sub={Object.entries(d.money).filter(([, m]) => m.overdue).map(([c, m]) => formatMoney(m.overdue, c) + tr(' quá hạn')).join(', ') || undefined} tone={Object.values(d.money).some((m) => m.overdue) ? 'bad' : undefined} href={b + '/invoices'} /> : <Stat label={tr('Việc của tôi')} value={d.tasks.length} />}
      </div>
      {d.activeProjects === 0 && ctx.role !== 'member' && has(ctx, 'project.create') && <section className="mb-6 grid items-center gap-6 overflow-hidden rounded-xl border border-line bg-surface sm:grid-cols-[1.2fr_1fr]"><div className="p-6 sm:p-8"><h2 className="text-2xl">{tr('Xem phòng duyệt hoạt động trong một phút')}</h2><p className="mt-2 max-w-[52ch] text-ink-2">{tr('Tạo một dự án mẫu ngay trong studio của bạn: poster hai phiên bản, góp ý ghim sẵn, video có dòng thời gian. Không tốn dung lượng, không gửi thư cho ai, lưu trữ lúc nào cũng được.')}</p><div className="mt-5"><ActionButton action={sampleAction.bind(null, slug)} variant="mark" size="lg">{tr('Tạo dự án mẫu')}</ActionButton></div></div><div className="relative hidden h-full min-h-56 bg-[#2b2d2f] sm:block"><img src="/art/moctra-poster-v2.jpg" alt="" className="absolute inset-x-8 top-6 rounded-t-md shadow-pop" /><span className="pin absolute top-[42%] left-[40%] grid size-9 place-items-center border-2 border-white bg-[#c8380f] font-bold text-white">1</span></div></section>}
      {tips.length > 0 && <section aria-label={tr('Nên làm tiếp')} className="mb-6"><h2 className="mb-2 text-lg font-semibold">{tr('Nên làm tiếp')}</h2><ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{tips.slice(0, 3).map((x) => <li key={x.key} className={cx('flex flex-col rounded-lg border bg-surface p-4', x.level === 'mark' ? 'border-mark/50' : 'border-line')}><p className="flex items-start gap-2 font-semibold"><span aria-hidden className={cx('pin mt-1 size-3 flex-none', x.level === 'mark' ? 'bg-mark' : x.level === 'warn' ? 'bg-warn' : 'bg-info')} />{x.title}</p><p className="mt-1 flex-1 text-sm text-muted">{x.why}</p><div className="mt-3 flex flex-wrap gap-2"><LinkButton size="sm" variant="soft" href={x.href}>{x.action}</LinkButton>{x.nudge && <ActionButton action={nudgeAction.bind(null, slug)} data={{ cycleId: x.nudge }} variant="ghost">{tr('Nhắc khách')}</ActionButton>}</div></li>)}</ul></section>}
      <Cockpit ctx={ctx} tr={tr} />
      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <div className="space-y-6">
          <Card><CardHead title={tr('Cần bạn xử lý')} />{queue.length ? <ul className="divide-y divide-line">{queue.slice(0, 14).map((q) => <li key={q.key}><Link href={q.href} className="group flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-canvas sm:px-5"><span className={cx('pin grid size-8 flex-none place-items-center', q.hot ? 'bg-mark text-on-mark' : 'bg-sunken text-muted')}>{q.icon}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{q.title}</span><span className="block truncate text-sm text-muted">{q.sub}</span></span>{q.tag}<ArrowRight size={16} className="flex-none text-muted transition-transform group-hover:translate-x-0.5" /></Link></li>)}</ul> : <Empty icon={<CheckCircle2 size={20} />} title={tr('Bạn đã xử lý hết')} body={tr('Khi khách góp ý hoặc gửi yêu cầu, việc sẽ xuất hiện ở đây.')} />}</Card>
          <Card><CardHead title={tr('Đang chờ khách')} />{d.waitingClient.length ? <ul className="divide-y divide-line">{d.waitingClient.map((x) => <li key={x.id}><Link href={b + '/projects/' + x.projectId + '/d/' + x.deliverableId + '?v=' + x.v} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-canvas sm:px-5"><Eye size={17} className="flex-none text-muted" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{x.title} · v{x.v}</span><span className="block truncate text-sm text-muted">{x.project}{' '}{tr('· gửi')}{' '}{relative(x.since, ctx.user.locale)}</span></span>{x.dueAt && <Badge tone={x.overdue ? 'bad' : 'neutral'} icon={x.overdue ? <AlertTriangle size={11} /> : <Clock size={11} />}>{x.overdue ? tr('Quá hạn ') : tr('Hạn ')}{fmtDay(x.dueAt, tz, ctx.user.locale)}</Badge>}</Link></li>)}</ul> : <p className="px-5 py-6 text-muted">{tr('Không có vòng duyệt nào đang mở.')}</p>}</Card>
        </div>
        <div className="space-y-6">
          <Card><CardHead title={tr('Việc của tôi')} action={<LinkButton size="sm" variant="ghost" href={b + '/my-work'}>{tr('Tất cả')}</LinkButton>} />{d.tasks.length ? <ul className="divide-y divide-line">{d.tasks.slice(0, 7).map((x) => <li key={x.id}><Link href={b + '/projects/' + x.projectId + '/tasks'} className="flex items-center gap-3 px-5 py-2.5 hover:bg-canvas"><span className="min-w-0 flex-1"><span className="block truncate">{x.title}</span><span className="block truncate text-sm text-muted">{x.project}</span></span>{x.dueAt && <span className={cx('text-sm whitespace-nowrap', x.overdue ? 'font-semibold text-bad' : 'text-muted')}>{x.overdue && tr('Trễ ')}{fmtDay(x.dueAt, tz, ctx.user.locale)}</span>}</Link></li>)}</ul> : <p className="px-5 py-6 text-muted">{tr('Chưa có việc nào được giao cho bạn.')}</p>}</Card>
          <Card><CardHead title={tr('Hạn trong 7 ngày')} />{d.deadlines.length ? <ul className="divide-y divide-line">{d.deadlines.map((p) => <li key={p.id}><Link href={b + '/projects/' + p.id} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-canvas"><span className="truncate">{p.name}</span><span className={cx('text-sm whitespace-nowrap', p.overdue ? 'font-semibold text-bad' : 'text-muted')}>{p.overdue && tr('Trễ ')}{fmtDate(p.dueAt, tz, ctx.user.locale)}</span></Link></li>)}</ul> : <p className="px-5 py-6 text-muted">{tr('Không có dự án nào tới hạn.')}</p>}</Card>
          <Card><CardHead title={tr('Hoạt động')} action={<LinkButton size="sm" variant="ghost" href={b + '/activity'}>{tr('Xem thêm')}</LinkButton>} /><ul className="px-5 py-2">{act.rows.map((e) => <li key={String(e._id)} className="border-t border-line py-2 text-sm first:border-0"><span className="font-medium">{e.actor.name}</span> {sayEvent(ctx.user.locale, e.text)} <span className="whitespace-nowrap text-muted">{relative(e.createdAt, ctx.user.locale)}</span></li>)}{!act.rows.length && <li className="py-4 text-muted">{tr('Chưa có hoạt động.')}</li>}</ul></Card>
        </div>
      </div>
    </>
  );
}
