import { pageAuth, safe } from '@/lib/page';
import { col } from '@/lib/db';
import { needPlatform } from '@/modules/billing/service';
import { Card, CardHead, PageHead, Table } from '@/components/ui/display';
import { fmtDateTime } from '@/lib/time';
export const metadata = { title: 'Nhật ký' };
export default async function Audit() {
  const { user } = await pageAuth(); await safe(async () => needPlatform(user));
  const rows = await (await col('auditEvents')).find({ scope: 'platform' }).sort({ createdAt: -1 }).limit(150).toArray();
  return <><PageHead title="Nhật ký nền tảng" /><Card><CardHead title="Gần đây" sub="Ứng dụng chỉ ghi thêm. Không chống được người có quyền sửa cơ sở dữ liệu." /><Table caption="Nhật ký" head={['Lúc', 'Ai', 'Thao tác', 'Đối tượng', 'Mã yêu cầu']}>{rows.map((r) => <tr key={String(r._id)}><td>{fmtDateTime(r.createdAt, user.timezone)}</td><td data-label="Ai">{r.actorName}</td><td data-label="Thao tác" className="num">{r.action}</td><td data-label="Đối tượng" className="max-w-60 truncate">{r.target}</td><td data-label="Mã" className="num text-xs">{r.requestId}</td></tr>)}</Table></Card></>;
}
