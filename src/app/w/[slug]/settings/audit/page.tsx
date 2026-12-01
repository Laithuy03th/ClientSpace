import { getT } from '@/lib/locale';
import { redirect } from 'next/navigation';
import { one, pageMember, type SP } from '@/lib/page';
import { has, projectScope } from '@/lib/context';
import { ReplayTool, TraceTool } from '@/components/decisions/ops-tools';
import { col } from '@/lib/db';
import { Card, CardHead, Empty, LinkButton, Table } from '@/components/ui/display';
import { fmtDateTime } from '@/lib/time';
export const metadata = { title: 'Nhật ký' };
export default async function Audit({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), p = Math.max(0, Math.min(100, Number(one((await searchParams).page)) || 0));
  if (!has(ctx, 'audit.read')) redirect('/denied');
  const rows = await (await col('auditEvents')).find({ workspaceId: ctx.ws._id, scope: 'workspace' }).sort({ createdAt: -1 }).skip(p * 50).limit(51).toArray();
  const pj = await (await col('projects')).find({ ...projectScope(ctx), status: { $ne: 'archived' } }, { projection: { name: 1 } }).sort({ createdAt: -1 }).limit(60).toArray();
  return <><div className="mb-6 grid gap-6 xl:grid-cols-2"><Card className="p-5"><h2 className="mb-2 text-lg font-semibold">{tr('Tra theo mã thao tác')}</h2><TraceTool slug={slug} /></Card><Card className="p-5"><h2 className="mb-2 text-lg font-semibold">{tr('Đối chiếu nhật ký sự kiện')}</h2><p className="mb-3 text-sm text-muted">{tr('Dựng lại trong bộ nhớ rồi so. Không gửi thư, không tính tiền, không giao tệp.')}</p><ReplayTool slug={slug} projects={pj.map((x) => ({ value: String(x._id), label: x.name }))} /></Card></div><Card><CardHead title={tr('Nhật ký thao tác')} sub={tr('Ứng dụng chỉ ghi thêm, không sửa. Người quản trị cơ sở dữ liệu vẫn có thể can thiệp.')} />{rows.length ? <><Table caption={tr('Nhật ký')} head={[tr('Lúc'), 'Ai', tr('Thao tác'), tr('Đối tượng')]}>{rows.slice(0, 50).map((r) => <tr key={String(r._id)}><td className="whitespace-nowrap">{fmtDateTime(r.createdAt, ctx.user.timezone, ctx.user.locale)}</td><td data-label="Ai">{r.actorName}</td><td data-label={tr('Thao tác')} className="num">{r.action}</td><td data-label={tr('Đối tượng')} className="max-w-60 truncate">{r.target}</td></tr>)}</Table><div className="flex justify-center gap-2 p-3">{p > 0 && <LinkButton size="sm" variant="ghost" href={'?page=' + (p - 1)}>{tr('Mới hơn')}</LinkButton>}{rows.length > 50 && <LinkButton size="sm" variant="ghost" href={'?page=' + (p + 1)}>{tr('Cũ hơn')}</LinkButton>}</div></> : <Empty title={tr('Chưa có mục nào')} />}</Card></>;
}
