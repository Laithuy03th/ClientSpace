import { getT } from '@/lib/locale';
import { one, pageAuth, type SP, safe } from '@/lib/page';
import { listUsers } from '@/modules/admin/service';
import { Badge, Card, PageHead, Table } from '@/components/ui/display';
import { FilterSearch } from '@/components/ui/form';
import { fmtDate } from '@/lib/time';
export const metadata = { title: 'Người dùng' };
export default async function Users({ searchParams }: { searchParams: SP }) { const tr = await getT();
  const { user } = await pageAuth(), q = one((await searchParams).q), rows = await safe(() => listUsers({ user, requestId: 'page' }, q));
  return <><PageHead title={tr('Người dùng')} sub={tr('Vai trò nền tảng chỉ đổi bằng lệnh admin:grant trên máy chủ.')} /><div className="mb-4"><FilterSearch placeholder={tr('Tên hoặc email')} value={q} /></div><Card><Table caption={tr('Người dùng')} head={[tr('Tên'), 'Email', tr('Trạng thái'), tr('Tạo')]}>{rows.map((u) => <tr key={u.id}><td>{u.name}{u.roles.length > 0 && <Badge tone="bad" className="ml-2">{u.roles.join(', ')}</Badge>}</td><td data-label="Email">{u.email}</td><td data-label={tr('Trạng thái')}>{u.verified ? <Badge tone="ok">{tr('Đã xác minh')}</Badge> : <Badge tone="warn">{tr('Chưa xác minh')}</Badge>} {u.mfa && <Badge>MFA</Badge>} {u.status !== 'active' && <Badge tone="bad">{u.status}</Badge>}</td><td data-label={tr('Tạo')}>{fmtDate(u.createdAt)}</td></tr>)}</Table></Card></>;
}
