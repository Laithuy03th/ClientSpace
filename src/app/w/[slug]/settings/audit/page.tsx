import { redirect } from 'next/navigation';
import { one, pageMember, type SP } from '@/lib/page';
import { has } from '@/lib/context';
import { col } from '@/lib/db';
import { Card, CardHead, Empty, LinkButton, Table } from '@/components/ui/display';
import { fmtDateTime } from '@/lib/time';
export const metadata = { title: 'Nhật ký' };
export default async function Audit({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params, ctx = await pageMember(slug), p = Math.max(0, Math.min(100, Number(one((await searchParams).page)) || 0));
  if (!has(ctx, 'audit.read')) redirect('/denied');
  const rows = await (await col('auditEvents')).find({ workspaceId: ctx.ws._id, scope: 'workspace' }).sort({ createdAt: -1 }).skip(p * 50).limit(51).toArray();
  return <Card><CardHead title="Nhật ký thao tác" sub="Ứng dụng chỉ ghi thêm, không sửa. Người quản trị cơ sở dữ liệu vẫn có thể can thiệp." />{rows.length ? <><Table caption="Nhật ký" head={['Lúc', 'Ai', 'Thao tác', 'Đối tượng']}>{rows.slice(0, 50).map((r) => <tr key={String(r._id)}><td className="whitespace-nowrap">{fmtDateTime(r.createdAt, ctx.user.timezone)}</td><td data-label="Ai">{r.actorName}</td><td data-label="Thao tác" className="num">{r.action}</td><td data-label="Đối tượng" className="max-w-60 truncate">{r.target}</td></tr>)}</Table><div className="flex justify-center gap-2 p-3">{p > 0 && <LinkButton size="sm" variant="ghost" href={'?page=' + (p - 1)}>Mới hơn</LinkButton>}{rows.length > 50 && <LinkButton size="sm" variant="ghost" href={'?page=' + (p + 1)}>Cũ hơn</LinkButton>}</div></> : <Empty title="Chưa có mục nào" />}</Card>;
}
