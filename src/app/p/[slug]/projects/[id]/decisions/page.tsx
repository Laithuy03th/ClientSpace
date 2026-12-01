import Link from 'next/link';
import { one, pageClient, safe, type SP } from '@/lib/page';
import { loadProject, tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { NODE_LABEL, REL_LABEL, trail } from '@/modules/decisions/graph';
import { decisions } from '@/modules/decisions/records';
import { sessions } from '@/modules/decisions/consensus';
import { Card, CardHead, PageHead, Status } from '@/components/ui/display';
import { WhyBox } from '@/components/decisions/assist';
import { capabilities } from '@/lib/env';
import { Trail } from '@/components/decisions/views';
import { fmtDateTime } from '@/lib/time';

export default async function PortalDecisions({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: SP }) {
  const { slug, id } = await params, ctx = await pageClient(slug), p = await safe(() => loadProject(ctx, id)), t = await getT(), tz = tzOf(ctx), l = ctx.user.locale, ds = await decisions(ctx, p._id), ss = await sessions(ctx, p._id), [a, b] = one((await searchParams).trail).split(':'), tl = a && b ? await trail(ctx, id, a, b, { depth: 4 }).catch(() => null) : null;
  return (
    <div className="space-y-6"><PageHead back={{ href: '/p/' + slug + '/projects/' + id, label: p.name }} title={t('Đã thống nhất điều gì')} sub={t('Mỗi quyết định có người chốt, lý do và thời điểm. Không có quyết định nào bị sửa lại sau.')} />
      {tl && <Card><CardHead title={t('Vì sao?')} /><div className="p-5"><Trail {...tl} relLabel={REL_LABEL} nodeLabel={NODE_LABEL} tr={t} /></div></Card>}
      {capabilities().ai && ctx.ent.features.has('ai') && <Card><WhyBox slug={slug} projectId={id} portal /></Card>}
      <Card>{ds.length ? <ol className="divide-y divide-line">{ds.map((d) => <li key={String(d._id)} id={'qd-' + d.number} className="scroll-mt-24 px-5 py-4"><div className="flex flex-wrap items-start justify-between gap-2"><b className="text-lg">{d.question}</b><Status s={d.status} /></div><p className="mt-1">{d.options.find((o) => o.key === d.selected)?.label ?? d.selected} · “{d.rationale}”</p><p className="mt-1 text-base text-muted">QĐ-{d.number} · {d.by.name} · {fmtDateTime(d.createdAt, tz, l)} · <Link className="underline underline-offset-4" href={'?trail=decision:' + d._id}>{t('Liên quan tới gì?')}</Link></p></li>)}</ol> : <p className="px-5 py-6 text-muted">{t('Chưa có quyết định nào.')}</p>}</Card>
      {ss.length > 0 && <Card><CardHead title={t('Biên bản buổi duyệt')} /><ul className="divide-y divide-line">{ss.map((s) => <li key={String(s._id)} className="px-5 py-3"><b>{s.title}</b><p className="whitespace-pre-line text-ink-2">{s.minutes}</p></li>)}</ul></Card>}
    </div>
  );
}
