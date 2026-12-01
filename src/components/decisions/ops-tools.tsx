'use client';
import { useState } from 'react';
import { ActionForm, Input, Submit } from '../ui/form';
import { ActionButton } from '../ui/form';
import { useT } from '../i18n-client';
import { replayAction, traceAction } from '@/app/w/decision-actions';
export function TraceTool({ slug }: { slug: string }) {
  const t = useT(), [r, set] = useState<{ events: { type: string; aggregate: string; revision: number; projected: string }[]; audit: { action: string; by: string }[] } | null>(null);
  return <><ActionForm action={traceAction.bind(null, slug)} closeDialog={false} className="flex flex-wrap items-end gap-3" onOk={(d) => set(d)}><Input label={t('Mã thao tác')} name="operationId" wrap="flex-1 min-w-56" hint={t('Mã hiện trong thông báo lỗi và nhật ký.')} /><Submit>{t('Tra')}</Submit></ActionForm>{r && <div role="status" className="mt-3 space-y-1 text-sm">{r.events.map((e, i) => <p key={i} className="num">{e.type} · {e.aggregate} r{e.revision} · {e.projected}</p>)}{r.audit.map((a, i) => <p key={'a' + i} className="num text-muted">{a.action} · {a.by}</p>)}{!r.events.length && !r.audit.length && <p className="text-muted">{t('Không thấy thao tác nào với mã này.')}</p>}</div>}</>;
}
export function ReplayTool({ slug, projects }: { slug: string; projects: { value: string; label: string }[] }) {
  const t = useT(), [p, setP] = useState(projects[0]?.value ?? ''), [r, set] = useState<{ events: number; same: boolean; matchesState: boolean; partial: boolean; baselineRevision: number } | null>(null);
  return <div className="space-y-3"><div className="flex flex-wrap items-end gap-3"><label className="block flex-1"><span className="mb-1 block font-medium">{t('Dự án')}</span><select className="field" value={p} onChange={(e) => { setP(e.target.value); set(null); }}>{projects.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label><ActionButton action={replayAction.bind(null, slug)} data={{ projectId: p }} size="md" onOk={(d) => set(d)} disabled={!p}>{t('Đối chiếu')}</ActionButton></div>{r && <div role="status" className="text-base"><p>{t('{n} sự kiện, phạm vi r{r}', { n: r.events, r: r.baselineRevision })}. {r.same ? t('Bản đọc khớp nhật ký.') : t('Bản đọc khác nhật ký.')} {r.matchesState ? t('Phạm vi khớp dữ liệu.') : t('Phạm vi khác dữ liệu.')}{r.partial && ' ' + t('Quá nhiều sự kiện nên chỉ kiểm một phần.')}</p>{!r.same && <ActionButton action={replayAction.bind(null, slug)} data={{ projectId: p, apply: true }} onOk={(d) => set({ ...d, same: true })}>{t('Dựng lại bản đọc')}</ActionButton>}</div>}</div>;
}
