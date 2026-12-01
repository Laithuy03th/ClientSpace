import Link from 'next/link';
import type { T } from '@/lib/i18n';
import type { MemberCtx } from '@/lib/context';
import { relative } from '@/lib/time';
import { cockpit } from '@/modules/decisions/inbox';
import { Badge, Card, CardHead } from '../ui/display';

/** Nothing here is a score. Each line is one thing to open, with who it waits for or what is missing. */
export async function Cockpit({ ctx, tr }: { ctx: MemberCtx; tr: T }) {
  const c = await cockpit(ctx), l = ctx.user.locale;
  if (!c.waiting.length && !c.toDo.length && !c.releases.length && !c.evidence.length) return null;
  const row = (k: string, href: string, title: string, sub: string, tag?: React.ReactNode) => <li key={k}><Link href={href} className="flex min-h-12 items-center gap-3 px-5 py-2.5 hover:bg-canvas"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{title}</span><span className="block truncate text-sm text-muted">{sub}</span></span>{tag}</Link></li>;
  return <div className="mb-6 grid gap-6 lg:grid-cols-3">
    <Card><CardHead title={tr('Đang chờ khách chốt')} />{c.waiting.length ? <ul className="divide-y divide-line">{c.waiting.slice(0, 5).map((x) => row(x.id, x.href, x.scope ? tr('Chốt phạm vi r{n}', { n: x.scope }) : x.title, x.sub + ' · ' + relative(x.at, l), x.overdue ? <Badge tone="bad">{tr('Quá hạn')}</Badge> : undefined))}</ul> : <p className="px-5 py-5 text-muted">{tr('Không có việc nào.')}</p>}</Card>
    <Card><CardHead title={tr('Thay đổi và mâu thuẫn cần xử lý')} />{c.toDo.length || c.evidence.length ? <ul className="divide-y divide-line">{c.toDo.slice(0, 4).map((x) => row(x.id, x.href, x.title, x.sub, x.stale ? <Badge tone="warn">{tr('Cần rà lại')}</Badge> : undefined))}{c.evidence.slice(0, 3).map((x) => row(x.id, x.href, x.title, x.sub, <Badge tone={x.fail ? 'bad' : 'warn'}>{x.fail ? tr('Chưa đạt') : tr('Cần kiểm lại')}</Badge>))}</ul> : <p className="px-5 py-5 text-muted">{tr('Không có việc nào.')}</p>}</Card>
    <Card><CardHead title={tr('Bàn giao còn thiếu gì')} />{c.releases.length ? <ul className="divide-y divide-line">{c.releases.slice(0, 5).map((x) => row(x.id, x.href, x.title, x.missing.length ? tr('Thiếu') + ': ' + x.missing.map((m) => tr(m)).join(', ') : x.sub, x.missing.length ? undefined : <Badge tone="ok">{tr('Đủ điều kiện')}</Badge>))}</ul> : <p className="px-5 py-5 text-muted">{tr('Chưa có gói nào đang lập.')}</p>}</Card>
  </div>;
}
