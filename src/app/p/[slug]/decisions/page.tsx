import Link from 'next/link';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { pageClient } from '@/lib/page';
import { tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { col, eq, ObjectId } from '@/lib/db';
import { decisionInbox, type Pick } from '@/modules/decisions/inbox';
import { listGrants } from '@/modules/decisions/authority';
import { Badge, Card, CardHead, Empty, LinkButton, PageHead } from '@/components/ui/display';
import { ActionButton, ActionForm, Input, Select, Submit } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { delegateAction, revokeDelegateAction } from '@/app/p/decision-actions';
import { fmtDate, relative } from '@/lib/time';

const KIND: Record<Pick['kind'], string> = { baseline: 'Phạm vi', offer: 'Chọn phương án', issue: 'Chốt vấn đề', release: 'Nhận bàn giao', rule: 'Tiêu chuẩn' };
export async function generateMetadata() { return { title: (await getT())('Cần bạn chốt') }; }
export default async function Inbox({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, ctx = await pageClient(slug), t = await getT(), tz = tzOf(ctx), l = ctx.user.locale, rows = await decisionInbox(ctx), mine = rows.filter((r) => r.can), look = rows.filter((r) => !r.can);
  const pids = [...ctx.access.keys()].map((x) => new ObjectId(x)), gs = (await Promise.all(pids.map(async (id) => (await listGrants(ctx, id)).map((g) => ({ ...g, projectId: String(id) }))))).flat().filter((g) => g.mine || g.gave), all = await (await col('projects')).find({ workspaceId: ctx.ws._id, _id: { $in: pids } }, { projection: { name: 1 } }).toArray();
  const own = gs.filter((g) => g.mine && g.kind === 'owner'), peers = own.length ? await (await col('clientContacts')).find({ workspaceId: ctx.ws._id, orgId: { $in: ctx.orgIds }, status: 'active' }).toArray() : [];
  const item = (r: Pick) => <li key={r.kind + r.id}><Link href={r.href} className="lift press group flex min-h-20 items-center gap-4 rounded-xl border border-line bg-surface p-4"><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 text-sm text-muted"><Badge tone={r.can ? 'mark' : 'neutral'}>{t(KIND[r.kind])}</Badge>{r.dueAt && <Badge tone={r.overdue ? 'bad' : 'neutral'}>{r.overdue ? t('Quá hạn') : t('Hạn')} {fmtDate(r.dueAt, tz, l)}</Badge>}<span>{relative(r.at, l)}</span></span><span className="mt-1 block text-xl font-semibold">{r.title}</span><span className="block text-base text-muted">{r.sub}{r.amount && ' · ' + r.amount}</span>{!r.can && <span className="block text-sm text-muted">{t(r.why)}</span>}</span><ArrowRight size={20} className="flex-none text-muted transition-transform group-hover:translate-x-1" /></Link></li>;
  return (
    <><PageHead title={mine.length ? t('{n} việc cần bạn chốt', { n: mine.length }) : t('Không có gì chờ bạn chốt')} sub={t('Chỉ những việc đúng quyền của bạn. Im lặng không được tính là đồng ý.')} actions={<LinkButton variant="soft" href={'/p/' + slug + '/rules'}>{t('Tiêu chuẩn thương hiệu')}</LinkButton>} />
      {mine.length ? <ul className="space-y-3">{mine.map(item)}</ul> : <Card><Empty icon={<CheckCircle2 size={20} />} title={t('Bạn đã chốt hết')} body={t('Khi studio gửi phạm vi, phương án hoặc vấn đề cần chọn, chúng hiện ở đây.')} /></Card>}
      {look.length > 0 && <section className="mt-10"><h2 className="mb-3 text-2xl">{t('Đang chờ người khác')}</h2><ul className="space-y-3">{look.map(item)}</ul></section>}
      {gs.length > 0 && <Card className="mt-10"><CardHead title={t('Quyền chốt của bạn')} />{<ul className="divide-y divide-line">{gs.map((g) => <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"><span><b>{g.topic}</b> · {all.find((p) => eq(p._id, g.projectId))?.name}<span className="block text-sm text-muted">{g.gave ? t('Bạn uỷ quyền cho {n}', { n: g.name }) : g.kind === 'owner' ? t('Bạn là người chốt') : t('Bạn được uỷ quyền')}{g.expiresAt && ' · ' + t('đến') + ' ' + fmtDate(g.expiresAt, tz, l)}</span></span>{g.gave ? <ActionButton action={revokeDelegateAction.bind(null, slug)} data={{ id: g.id }} variant="ghost">{t('Thu hồi')}</ActionButton> : g.kind === 'owner' && peers.length > 1 && <DialogButton label={t('Uỷ quyền')} size="sm" variant="soft" title={t('Uỷ quyền chốt: {t}', { t: g.topic })}><ActionForm action={delegateAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="projectId" value={g.projectId} /><input type="hidden" name="topic" value={g.topic} /><Select label={t('Cho ai')} name="contactId" options={peers.filter((c) => !eq(c.userId, ctx.user._id)).map((c) => ({ value: String(c._id), label: c.name }))} /><Input label={t('Trong bao nhiêu ngày')} name="days" type="number" min={1} max={60} defaultValue={7} /><Submit>{t('Uỷ quyền')}</Submit></ActionForm></DialogButton>}</li>)}</ul>}</Card>}
    </>
  );
}
