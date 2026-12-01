import Link from 'next/link';
import { pageClient, safe } from '@/lib/page';
import { loadProject, tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { listOffers } from '@/modules/decisions/offers';
import { BASELINE_TERMS, scopeView } from '@/modules/decisions/scope';
import { Badge, Card, CardHead, Empty, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionForm, Check, Submit, Textarea } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { ScopeTable } from '@/components/decisions/views';
import { decideBaselineAction } from '@/app/p/decision-actions';
import { fmtDateTime } from '@/lib/time';
import { FileCheck2 } from 'lucide-react';

export default async function PortalScope({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageClient(slug), p = await safe(() => loadProject(ctx, id)), t = await getT(), tz = tzOf(ctx), l = ctx.user.locale, b = '/p/' + slug + '/projects/' + id, v = await scopeView(ctx, p._id), offers = await listOffers(ctx, p._id);
  return (
    <div className="space-y-6"><PageHead back={{ href: b, label: p.name }} title={t('Phạm vi đã thống nhất')} sub={t('Căn cứ để biết việc nào nằm trong thoả thuận. Muốn đổi, studio gửi bạn các phương án để chọn.')} />
      {v.pending && <Card className="border-2 border-leaf"><CardHead title={t('Cần bạn chốt phạm vi r{n}', { n: v.pending.revision })} sub={v.pending.unconfirmed ? t('Studio lập từ dữ liệu cũ, chưa ai xác nhận.') : undefined} /><ScopeTable b={v.pending} tz={tz} l={l} tr={t} />{v.authority?.ok ? <div className="flex flex-wrap gap-3 border-t border-line p-5"><DialogButton label={t('Chốt phạm vi này')} variant="ok" size="lg" title={t('Chốt phạm vi r{n}', { n: v.pending.revision })}><ActionForm action={decideBaselineAction.bind(null, slug)} opKey className="space-y-4"><input type="hidden" name="id" value={String(v.pending._id)} /><input type="hidden" name="rev" value={v.pending.rev} /><input type="hidden" name="accept" value="true" /><p className="text-ink-2">{t(BASELINE_TERMS)}</p><Check name="confirm" label={t('Tôi đã xem đủ đầu ra, hạn và số vòng sửa')} /><Textarea label={t('Lời nhắn')} name="note" rows={2} optional /><Submit variant="ok" size="lg" className="w-full">{t('Chốt phạm vi')}</Submit></ActionForm></DialogButton><DialogButton label={t('Chưa đồng ý')} variant="soft" size="lg" title={t('Cần sửa điều gì?')}><ActionForm action={decideBaselineAction.bind(null, slug)} opKey className="space-y-4"><input type="hidden" name="id" value={String(v.pending._id)} /><input type="hidden" name="rev" value={v.pending.rev} /><input type="hidden" name="accept" value="false" /><Textarea label={t('Cần sửa điều gì?')} name="note" rows={4} /><Submit>{t('Gửi cho studio')}</Submit></ActionForm></DialogButton></div> : <div className="p-5"><Notice>{t(v.authority?.reason ?? '')}</Notice></div>}</Card>}
      {v.active ? <Card><CardHead title={t('Đang áp dụng') + ' · r' + v.active.revision} sub={v.active.acceptance ? t('{n} chốt lúc {d}', { n: v.active.acceptance.by.name, d: fmtDateTime(v.active.acceptance.at, tz, l) }) : undefined} /><ScopeTable b={v.active} tz={tz} l={l} tr={t} /></Card> : !v.pending && <Card><Empty icon={<FileCheck2 size={20} />} title={t('Chưa có phạm vi nào được chốt')} body={t('Studio sẽ gửi bạn khi sẵn sàng.')} /></Card>}
      {offers.length > 0 && <Card><CardHead title={t('Thay đổi và phương án')} /><ul className="divide-y divide-line">{offers.map((o) => <li key={String(o._id)}><Link href={b + '/offers/' + o._id} className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-canvas"><b>{o.title}</b><Status s={o.status} /></Link></li>)}</ul></Card>}
      {v.requirements.length > 0 && <Card><CardHead title={t('Yêu cầu')} /><ul className="divide-y divide-line">{v.requirements.map((r) => <li key={String(r._id)} id={'yc-' + r.number} className="scroll-mt-24 px-5 py-3"><span className="num mr-2 text-sm text-muted">YC-{r.number}</span><b>{r.text}</b> {r.agreedRevision ? <Badge tone="ok">{t('Đã chốt')}</Badge> : <Badge>{t('Studio ghi lại')}</Badge>}{r.criteria.length > 0 && <ul className="mt-1 list-disc pl-5 text-base text-ink-2">{r.criteria.map((c) => <li key={c}>{c}</li>)}</ul>}<Link className="text-base underline underline-offset-4" href={b + '/decisions?trail=requirement:' + r._id}>{t('Vì sao có yêu cầu này?')}</Link></li>)}</ul></Card>}
      {v.history.length > 0 && <Card><CardHead title={t('Các bản trước')} /><ul className="divide-y divide-line">{v.history.map((h) => <li key={String(h._id)}><details className="px-5 py-3"><summary className="cursor-pointer font-medium">r{h.revision} · {h.status === 'declined' ? t('chưa đồng ý') : t('đã thay')}</summary><ScopeTable b={h} tz={tz} l={l} tr={t} /></details></li>)}</ul></Card>}
    </div>
  );
}
