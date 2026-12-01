import Link from 'next/link';
import { pageClient, safe } from '@/lib/page';
import { clientRole, loadProject, tzOf } from '@/lib/context';
import { getT } from '@/lib/locale';
import { packetView } from '@/modules/decisions/consensus';
import { Badge, Card, CardHead, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionForm, Check, Submit, Textarea } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { SessionDraft } from '@/components/decisions/widgets';
import { ballotAction, decideIssueAction } from '@/app/p/decision-actions';
import { fmtDate, fmtDateTime } from '@/lib/time';

export default async function PortalIssue({ params }: { params: Promise<{ slug: string; id: string; xid: string }> }) {
  const { slug, id, xid } = await params, ctx = await pageClient(slug), p = await safe(() => loadProject(ctx, id)), t = await getT(), tz = tzOf(ctx), l = ctx.user.locale, x = await safe(() => packetView(ctx, xid)), b = '/p/' + slug + '/projects/' + id, comment = clientRole(ctx, p._id, 'comment');
  return (
    <div className="space-y-6"><PageHead back={{ href: '/p/' + slug + '/decisions', label: t('Cần bạn chốt') }} title={x.title} meta={<Status s={x.status} />} sub={<>{x.deliverable} v{x.versionNumber} · {p.name}{x.dueAt && ' · ' + t('chốt trước') + ' ' + fmtDate(x.dueAt, tz, l)}</>} />
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6">{x.assetId && x.kind !== 'raw' && <Link href={b + '/d/' + x.deliverableId + '?v=' + x.versionNumber} className="relative block overflow-hidden rounded-2xl bg-[#2b2d2f]"><img src={'/api/media/' + x.assetId + '/content?as=client&r=' + (x.kind === 'video' ? 'thumb' : 'preview')} alt={x.deliverable} className="mx-auto max-h-[60dvh] w-auto" /><span className="absolute right-3 bottom-3 rounded-full bg-black/70 px-4 py-2 text-base font-medium text-white">{t('Mở đúng chỗ góp ý')}</span></Link>}
          <Card><CardHead title={t('Các ý kiến')} sub={x.conflict ? t('Những ý kiến này trái nhau nên cần bạn chốt một hướng.') : undefined} /><ul className="divide-y divide-line">{x.sources.map((s) => <li key={s.id} className="px-5 py-3"><b>{s.author}</b> <span className="text-sm text-muted">v{s.version}</span><p>{s.excerpt}</p><Link className="text-base underline underline-offset-4" href={b + '/d/' + x.deliverableId + '?v=' + s.version + '&thread=' + s.id}>{t('Xem tại chỗ')}</Link></li>)}</ul></Card></div>
        <div className="space-y-6"><section className="rounded-2xl border border-line bg-surface p-5 sm:p-6"><h2 className="text-2xl">{x.question}</h2>{x.recommendation && <p className="mt-2 rounded-lg bg-info-soft px-3 py-2"><b>{t('Studio đề xuất')}:</b> {x.recommendation}</p>}
          <ul className="mt-4 space-y-3">{x.options.map((o) => { const won = x.decision?.selected === o.key, votes = x.ballots.filter((y) => y.key === o.key); return <li key={o.key} className={'rounded-xl border p-4 ' + (won ? 'border-ok ring-2 ring-ok' : 'border-line')}><p className="text-xl font-semibold"><span className="num mr-2">{o.key}</span>{o.label} {won && <Badge tone="ok">{t('Đã chốt')}</Badge>}</p>{o.consequence && <p className="text-muted">{o.consequence}</p>}{votes.length > 0 && <p className="mt-1 text-sm text-muted">{t('Ý kiến tham khảo')}: {votes.map((y) => y.name).join(', ')}</p>}</li>; })}</ul>
          {x.decision ? <div className="mt-4"><Notice tone="ok" title={'QĐ-' + x.decision.number + ' · ' + x.decision.by}>“{x.decision.rationale}” · {fmtDateTime(x.decision.at, tz, l)}</Notice></div> : x.canDecide ? <ActionForm action={decideIssueAction.bind(null, slug)} opKey className="mt-5 space-y-4 border-t border-line pt-5"><input type="hidden" name="id" value={xid} /><input type="hidden" name="rev" value={x.rev} /><fieldset><legend className="mb-1 font-medium">{t('Bạn chốt')}</legend>{x.options.map((o) => <label key={o.key} className="flex min-h-11 items-center gap-3"><input type="radio" name="key" value={o.key} className="size-5" />{o.key} · {o.label}</label>)}</fieldset><Textarea label={t('Lý do')} name="rationale" rows={3} hint={t('Người góp ý và studio sẽ đọc được lý do này.')} /><SessionDraft k={String(ctx.user._id) + ':' + slug + ':issue:' + xid} name="rationale" /><Check name="confirm" label={t('Đây là quyết định của phía chúng tôi')} /><Submit variant="ok" size="lg" className="w-full">{t('Chốt')}</Submit></ActionForm> : x.status === 'packet' && <div className="mt-4 space-y-3"><Notice>{t(x.why)}</Notice>{comment && <DialogButton label={t('Gửi ý kiến tham khảo')} variant="soft" title={t('Ý kiến của bạn')} sub={t('Ý kiến này giúp người chốt, không thay cho quyết định.')}><ActionForm action={ballotAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="id" value={xid} />{x.options.map((o) => <label key={o.key} className="flex min-h-11 items-center gap-3"><input type="radio" name="key" value={o.key} className="size-5" />{o.key} · {o.label}</label>)}<Textarea label={t('Ghi chú')} name="note" rows={2} optional /><Submit>{t('Gửi')}</Submit></ActionForm></DialogButton>}</div>}</section></div>
      </div>
    </div>
  );
}
