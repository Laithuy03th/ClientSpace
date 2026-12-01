import { one, pageAuth, type SP, safe } from '@/lib/page';
import { col } from '@/lib/db';
import { needPlatform } from '@/modules/billing/service';
import { Card, Empty, PageHead, Status, Table, TabLinks } from '@/components/ui/display';
import { ActionButton } from '@/components/ui/form';
import { replayAction, runJobsAction } from '../actions';
import { fmtDateTime } from '@/lib/time';
export const metadata = { title: 'Job' };
export default async function Jobs({ searchParams }: { searchParams: SP }) {
  const { user } = await pageAuth(); await safe(async () => needPlatform(user));
  const st = one((await searchParams).s) || 'dead_letter', rows = await (await col('jobs')).find({ status: st as any }).sort({ updatedAt: -1 }).limit(100).toArray();
  return <><PageHead title="Hàng đợi" sub="Chạy bằng nút này, bằng npm run jobs:run, hoặc POST /api/jobs/run có khoá. Host miễn phí có thể ngủ nên lịch có thể trễ." actions={<ActionButton action={runJobsAction} variant="primary" size="md">Chạy ngay</ActionButton>} /><TabLinks label="Trạng thái" current={st} items={[['dead_letter', 'Thất bại'], ['retry_wait', 'Chờ thử lại'], ['pending', 'Đang chờ'], ['running', 'Đang chạy'], ['succeeded', 'Đã xong']].map(([key, label]) => ({ key, label, href: '?s=' + key }))} /><Card>{rows.length ? <Table caption="Job" head={['Loại', 'Trạng thái', 'Lần', 'Lỗi', 'Chạy lúc', '']}>{rows.map((j) => <tr key={String(j._id)}><td className="num">{j.type}<span className="block text-xs text-muted">{String(j._id)}</span></td><td data-label="Trạng thái"><Status s={j.status} /></td><td data-label="Lần">{j.attempt}/{j.maxAttempts}</td><td data-label="Lỗi" className="num">{j.lastErrorCode ?? '—'}</td><td data-label="Chạy lúc">{fmtDateTime(j.runAt, user.timezone)}</td><td>{['dead_letter', 'retry_wait'].includes(j.status) && <ActionButton action={replayAction} data={{ id: String(j._id) }}>Chạy lại</ActionButton>}</td></tr>)}</Table> : <Empty title="Trống" />}</Card></>;
}
