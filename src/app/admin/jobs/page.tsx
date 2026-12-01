import { getT } from '@/lib/locale';
import { one, pageAuth, type SP, safe } from '@/lib/page';
import { col } from '@/lib/db';
import { needPlatform } from '@/modules/billing/service';
import { Card, Empty, PageHead, Status, Table, TabLinks } from '@/components/ui/display';
import { ActionButton } from '@/components/ui/form';
import { replayAction, runJobsAction } from '../actions';
import { fmtDateTime } from '@/lib/time';
export const metadata = { title: 'Job' };
export default async function Jobs({ searchParams }: { searchParams: SP }) { const tr = await getT();
  const { user } = await pageAuth(); await safe(async () => needPlatform(user));
  const st = one((await searchParams).s) || 'dead_letter', rows = await (await col('jobs')).find({ status: st as any }).sort({ updatedAt: -1 }).limit(100).toArray();
  return <><PageHead title={tr('Hàng đợi')} sub={tr('Chạy bằng nút này, bằng npm run jobs:run, hoặc POST /api/jobs/run có khoá. Host miễn phí có thể ngủ nên lịch có thể trễ.')} actions={<ActionButton action={runJobsAction} variant="primary" size="md">{tr('Chạy ngay')}</ActionButton>} /><TabLinks label={tr('Trạng thái')} current={st} items={[['dead_letter', tr('Thất bại')], ['retry_wait', tr('Chờ thử lại')], ['pending', tr('Đang chờ')], ['running', tr('Đang chạy')], ['succeeded', tr('Đã xong')]].map(([key, label]) => ({ key, label, href: '?s=' + key }))} /><Card>{rows.length ? <Table caption="Job" head={[tr('Loại'), tr('Trạng thái'), tr('Lần'), tr('Lỗi'), tr('Chạy lúc'), '']}>{rows.map((j) => <tr key={String(j._id)}><td className="num">{j.type}<span className="block text-xs text-muted">{String(j._id)}</span></td><td data-label={tr('Trạng thái')}><Status s={j.status} /></td><td data-label={tr('Lần')}>{j.attempt}/{j.maxAttempts}</td><td data-label={tr('Lỗi')} className="num">{j.lastErrorCode ?? '—'}</td><td data-label={tr('Chạy lúc')}>{fmtDateTime(j.runAt, user.timezone)}</td><td>{['dead_letter', 'retry_wait'].includes(j.status) && <ActionButton action={replayAction} data={{ id: String(j._id) }}>{tr('Chạy lại')}</ActionButton>}</td></tr>)}</Table> : <Empty title={tr('Trống')} />}</Card></>;
}
