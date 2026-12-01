import { getT } from '@/lib/locale';
import { pageAuth, safe } from '@/lib/page';
import { col } from '@/lib/db';
import { needPlatform } from '@/modules/billing/service';
import { Card, CardHead, PageHead, Table } from '@/components/ui/display';
import { fmtDateTime } from '@/lib/time';
export const metadata = { title: 'Nhật ký' };
export default async function Audit() { const tr = await getT();
  const { user } = await pageAuth(); await safe(async () => needPlatform(user));
  const rows = await (await col('auditEvents')).find({ scope: 'platform' }).sort({ createdAt: -1 }).limit(150).toArray();
  return <><PageHead title={tr('Nhật ký nền tảng')} /><Card><CardHead title={tr('Gần đây')} sub={tr('Ứng dụng chỉ ghi thêm. Không chống được người có quyền sửa cơ sở dữ liệu.')} /><Table caption={tr('Nhật ký')} head={[tr('Lúc'), 'Ai', tr('Thao tác'), tr('Đối tượng'), tr('Mã yêu cầu')]}>{rows.map((r) => <tr key={String(r._id)}><td>{fmtDateTime(r.createdAt, user.timezone)}</td><td data-label="Ai">{r.actorName}</td><td data-label={tr('Thao tác')} className="num">{r.action}</td><td data-label={tr('Đối tượng')} className="max-w-60 truncate">{r.target}</td><td data-label={tr('Mã')} className="num text-xs">{r.requestId}</td></tr>)}</Table></Card></>;
}
