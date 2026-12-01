import type { T } from '@/lib/i18n';
import type { ScopeBaseline } from '@/lib/schema.v2';
import type { Hop, Node } from '@/modules/decisions/graph';
import Link from 'next/link';
import { Badge, DL, Table } from '../ui/display';
import { fmtDate } from '@/lib/time';

export function ScopeTable({ b, tz, l, tr }: { b: Pick<ScopeBaseline, 'items' | 'requirements' | 'revisionCap' | 'deadline' | 'notes'>; tz: string; l: 'vi' | 'en'; tr: T }) {
  return <div><Table caption={tr('Đầu ra trong phạm vi')} head={[tr('Đầu ra'), tr('Khổ'), tr('Số lượng'), tr('Thời lượng'), tr('Ngôn ngữ'), tr('Quyền dùng')]}>{b.items.map((x) => <tr key={x.key}><td className="font-medium">{x.name}</td><td data-label={tr('Khổ')}>{x.format || '—'}</td><td data-label={tr('Số lượng')} className="num">{x.quantity}</td><td data-label={tr('Thời lượng')}>{x.durationSec == null ? '—' : x.durationSec + 's'}</td><td data-label={tr('Ngôn ngữ')}>{x.languages.join(', ') || '—'}</td><td data-label={tr('Quyền dùng')}>{x.license || '—'}</td></tr>)}</Table>
    <div className="grid gap-5 px-5 py-4 md:grid-cols-2"><DL rows={[[tr('Số vòng sửa'), b.revisionCap], [tr('Hạn bàn giao'), b.deadline ? fmtDate(b.deadline, tz, l) : ''], [tr('Ghi chú'), b.notes]]} />{b.requirements.length > 0 && <div><p className="mb-1 text-muted">{tr('Yêu cầu nằm trong phạm vi')}</p><ul className="space-y-1">{b.requirements.map((r) => <li key={String(r.id)}><span className="num text-sm text-muted">YC-{r.number} r{r.revision}</span> {r.text}</li>)}</ul></div>}</div></div>;
}
/** A list, not only a picture: grouped by distance, readable on a phone and by a screen reader. */
export function Trail({ root, hops, partial, relLabel, nodeLabel, tr }: { root: Node; hops: Hop[]; partial: boolean; relLabel: Record<string, string>; nodeLabel: Record<string, string>; tr: T }) {
  const far = [...new Set(hops.map((h) => h.depth))];
  return <div><p className="mb-3 rounded-lg bg-leaf-soft px-4 py-3"><Badge>{tr(nodeLabel[root.type])}</Badge> <b>{root.title}</b></p>{hops.length ? <ol className="space-y-4 border-l-2 border-leaf/40 pl-5">{far.map((d) => <li key={d}><p className="mb-1.5 text-sm text-muted">{d === 1 ? tr('Liên quan trực tiếp') : tr('Cách {n} bước', { n: d })}</p><ul className="space-y-1.5">{hops.filter((h) => h.depth === d).map((h) => <li key={h.id + h.node.id} className="flex flex-wrap items-baseline gap-x-2"><span className="text-sm text-muted">{h.dir === 'out' ? '→' : '←'} {tr(relLabel[h.rel])}</span><Badge tone={h.node.internal ? 'inner' : 'neutral'}>{tr(nodeLabel[h.node.type])}</Badge><Link className="font-medium underline underline-offset-4" href={h.node.href}>{h.node.title}</Link></li>)}</ul></li>)}</ol> : <p className="text-muted">{tr('Chưa có liên kết nào bạn xem được.')}</p>}{partial && <p className="mt-3 text-sm text-warn">{tr('Chuỗi liên kết dài hơn giới hạn, nên danh sách này chưa phải tất cả.')}</p>}</div>;
}
