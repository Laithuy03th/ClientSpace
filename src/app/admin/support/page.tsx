import { getT } from '@/lib/locale';
import { one, pageAuth, type SP, safe } from '@/lib/page';
import { col } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { needPlatform } from '@/modules/billing/service';
import { supportView } from '@/modules/admin/service';
import { Card, CardHead, DL, Empty, Notice, PageHead, Status } from '@/components/ui/display';
import { ActionForm, Check, Submit, Textarea } from '@/components/ui/form';
import { ticketReplyAction } from '../actions';
import { fmtDateTime } from '@/lib/time';
export const metadata = { title: 'Hỗ trợ' };
export default async function Support({ searchParams }: { searchParams: SP }) { const tr = await getT();
  const { user } = await pageAuth(), ws = one((await searchParams).ws); await safe(async () => needPlatform(user, 'support'));
  let view: Awaited<ReturnType<typeof supportView>> | null = null, err = '';
  if (ws) try { view = await supportView({ user, requestId: 'page' }, ws); } catch (e) { err = e instanceof AppError ? e.message : tr('Lỗi'); }
  const ts = await (await col('supportTickets')).find({ status: { $ne: 'closed' } }).sort({ updatedAt: -1 }).limit(50).toArray(), us = await (await col('users')).find({ _id: { $in: ts.map((t) => t.userId) } }, { projection: { name: 1, email: 1 } }).toArray();
  return <><PageHead title={tr('Hỗ trợ')} />{ws && <div className="mb-6">{view ? <Card className="p-5"><Notice tone="warn" title={tr('Đang xem theo quyền chủ workspace cho phép đến ') + fmtDateTime(view.expiresAt, user.timezone)}>{tr('Lý do:')}{' '}{view.reason}{tr('. Lần xem này đã được ghi ở cả hai phía.')}</Notice><div className="mt-4"><DL rows={[[tr('Thành viên'), view.counts.members], [tr('Dự án'), view.counts.projects], [tr('Sản phẩm'), view.counts.deliverables], [tr('Tải tệp lỗi'), view.counts.failedUploads], [tr('Job thất bại'), view.counts.deadJobs]]} /></div>{view.projects.length > 0 && <ul className="mt-4 text-sm">{view.projects.map((p) => <li key={p.number}>DA-{p.number} {p.name} <Status s={p.status} /></li>)}</ul>}</Card> : <Notice tone="bad" title={tr('Không xem được')}>{err}</Notice>}</div>}<div className="space-y-4">{ts.map((t) => { const u = us.find((x) => x._id.equals(t.userId)); return <Card key={String(t._id)}><CardHead title={t.subject} sub={(u?.name ?? '') + ' · ' + (u?.email ?? '')} action={<Status s={t.status === 'open' ? 'pending' : 'waiting'} />} /><ul className="space-y-3 p-5">{t.messages.map((m, i) => <li key={i}><p className="text-sm text-muted"><b className="text-ink">{m.by}</b>{m.staff && tr(' (hỗ trợ)')} · {fmtDateTime(m.at, user.timezone)}</p><p className="whitespace-pre-wrap">{m.body}</p></li>)}</ul><ActionForm action={ticketReplyAction} reset className="space-y-2 border-t border-line p-4"><input type="hidden" name="id" value={String(t._id)} /><Textarea label={tr('Trả lời')} name="body" rows={2} /><div className="flex items-center gap-4"><Submit size="sm">{tr('Gửi')}</Submit><Check name="close" label={tr('Đóng yêu cầu')} /></div></ActionForm></Card>; })}{!ts.length && <Card><Empty title={tr('Không có yêu cầu nào đang mở')} /></Card>}</div></>;
}
