import { getT } from '@/lib/locale';
import { pageMember, safe } from '@/lib/page';
import { loadProject, tzOf } from '@/lib/context';
import { gates, loadBundle, ready, receipts, RECEIPT_LABEL } from '@/modules/decisions/release';
import { Badge, Card, CardHead, LinkButton, Notice, PageHead, Status, Table } from '@/components/ui/display';
import { ActionButton } from '@/components/ui/form';
import { Gates } from '@/components/decisions/gates';
import { PublishForm } from '@/components/decisions/publish-form';
import { cancelBundleAction } from '@/app/w/decision-actions';
import { fmtBytes, fmtDateTime } from '@/lib/time';

export default async function Release({ params }: { params: Promise<{ slug: string; id: string; rid: string }> }) { const tr = await getT();
  const { slug, id, rid } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id)), x = await safe(() => loadBundle(ctx, rid)), tz = tzOf(ctx), l = ctx.user.locale, b = '/w/' + slug + '/projects/' + id, gs = await gates(x), rc = await receipts(ctx, x._id), ok = ready(gs), manage = p.right === 'manage' && ctx.ws.status === 'active';
  return (
    <div className="space-y-6"><PageHead inner back={{ href: b + '/release', label: tr('Bàn giao') }} title={<><span className="num mr-2 text-muted">BG-{x.number}</span>{x.title}</>} meta={<Status s={x.status} />} sub={x.notes} actions={<>{x.manifest && <LinkButton variant="soft" href={'/api/release/' + rid + '/manifest'} prefetch={false}>{tr('Xuất manifest')}</LinkButton>}{manage && x.status === 'draft' && <><PublishForm slug={slug} id={rid} rev={x.rev} disabled={!ok} /><ActionButton action={cancelBundleAction.bind(null, slug)} data={{ id: rid }} variant="danger" size="md" confirm={tr('Huỷ gói này?')}>{tr('Huỷ')}</ActionButton></>}</>} />
      {x.status === 'superseded' && x.supersededBy && <Notice tone="warn" title={tr('Gói này đã được thay')} action={<LinkButton size="sm" variant="soft" href={b + '/release/' + x.supersededBy}>{tr('Mở bản mới')}</LinkButton>}>{tr('Người đã tải bản cũ vẫn có thể giữ tệp. Lịch sử và biên nhận được giữ nguyên.')}</Notice>}
      <Card><CardHead title={tr('Điều kiện bàn giao')} sub={x.status === 'draft' ? (ok ? tr('Đủ điều kiện phát hành.') : tr('Còn điều kiện bắt buộc chưa đạt hoặc chưa rõ, nên chưa phát hành được.')) : tr('Tình trạng hiện tại. Thanh toán và quyền được kiểm lại ở mỗi lượt tải.')} /><Gates gates={gs} tr={tr} /></Card>
      <Card><CardHead title={tr('Tệp trong gói')} /><Table caption={tr('Tệp trong gói')} head={[tr('Tên khi giao'), tr('Phiên bản'), tr('Dung lượng'), tr('Mã kiểm'), tr('Duyệt')]}>{x.lines.map((n) => <tr key={n.key}><td><b>{n.displayName}</b><span className="block text-sm text-muted">{n.title}</span></td><td data-label={tr('Phiên bản')}>v{n.versionNumber}</td><td data-label={tr('Dung lượng')}>{fmtBytes(n.bytes)}</td><td data-label={tr('Mã kiểm')} className="num max-w-56 truncate text-sm" title={n.checksum.value}>{n.checksum.method === 'not_computed' ? tr('chưa tính') : n.checksum.method + ' ' + n.checksum.value.slice(0, 16)}</td><td data-label={tr('Duyệt')}>{n.approval.at ? fmtDateTime(n.approval.at, tz, l) : '—'}</td></tr>)}</Table>{x.manifest && <p className="border-t border-line px-5 py-3 text-sm text-muted">{tr('Digest manifest')} <span className="num">{x.manifest.digest.slice(0, 32)}…</span></p>}</Card>
      <Card><CardHead title={tr('Biên nhận')} sub={tr('Mỗi loại chỉ nói đúng điều nó biết.')} />{rc.length ? <ul className="divide-y divide-line">{rc.map((r) => <li key={String(r._id)} className="px-5 py-3"><Badge tone={r.kind === 'acknowledged' ? 'ok' : 'neutral'}>{tr(RECEIPT_LABEL[r.kind])}</Badge> {r.actor.name} · {fmtDateTime(r.at, tz, l)}<span className="block text-sm text-muted">{tr(r.limits)}</span></li>)}</ul> : <p className="px-5 py-5 text-muted">{tr('Chưa có biên nhận.')}</p>}</Card>
    </div>
  );
}
