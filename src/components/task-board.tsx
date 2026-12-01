'use client';
import { useT } from './i18n-client';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckSquare, ChevronLeft, ChevronRight, GripVertical, Link2, Lock, Plus, Timer } from 'lucide-react';
import { Avatar, Badge, btn, Card, cx, Empty, Status, Table } from './ui/display';
import { Dialog } from './ui/overlay';
import { ActionButton, ActionForm, Input, Select, Submit, Textarea, useResult } from './ui/form';
import { CheckToggle } from './check-toggle';
import { toast } from './ui/toast';
import { bulkAction, checkAction, deleteTaskAction, depsAction, moveTaskAction, taskAction, timerStartAction } from '@/app/w/actions';
import { fmtDay } from '@/lib/time';
import type { ActionResult } from '@/lib/action';

type St = 'todo' | 'doing' | 'review' | 'done';
export interface TaskVM { id: string; title: string; description: string; status: St; assigneeId: string; priority: string; startAt: string; dueAt: string; late: boolean; labels: string[]; checklist: { id: string; label: string; done: boolean }[]; order: number; milestoneId: string; estimate: string; blockedBy: string[]; blocked: boolean; revision: number; custom: Record<string, string>; source: { href: string; internal: boolean } | null }
type O = { value: string; label: string };
interface P { slug: string; projectId: string; tasks: TaskVM[]; can: boolean; list: boolean; openId: string; people: O[]; milestones: O[]; all: O[]; fields: { key: string; label: string; type: string; options: string[] }[]; statuses: Record<St, string>; tz: string; filtered: boolean; timer: boolean }
const PR: Record<string, ['bad' | 'warn' | 'neutral', string]> = { urgent: ['bad', 'Gấp'], high: ['warn', 'Cao'], normal: ['neutral', 'Thường'], low: ['neutral', 'Thấp'] };
export function TaskBoard(p: P) { const tr = useT();
  const [tasks, setTasks] = useState(p.tasks), [open, setOpen] = useState<TaskVM | 'new' | null>(p.tasks.find((t) => t.id === p.openId) ?? null), [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<{ st: St; before: string | null } | null>(null), [sel, setSel] = useState<string[]>([]), [preset, setPreset] = useState<St>('todo');
  const [, start] = useTransition(), handle = useResult({ quiet: true, closeDialog: false });
  useEffect(() => { setTasks(p.tasks); }, [p.tasks]);
  const cols = Object.keys(p.statuses) as St[], by = useMemo(() => Object.fromEntries(cols.map((c) => [c, tasks.filter((t) => t.status === c).sort((a, b) => a.order - b.order)])) as Record<St, TaskVM[]>, [tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = (id: string) => p.people.find((x) => x.value === id)?.label ?? '';
  function move(id: string, st: St, before: string | null) {
    const cur = tasks.find((t) => t.id === id); if (!cur) return;
    const col = by[st].filter((t) => t.id !== id), i = before ? col.findIndex((t) => t.id === before) : col.length, prev = col[i - 1]?.order, next = col[i]?.order;
    const order = prev == null ? (next ?? 1000) - 1000 : next == null ? prev + 1000 : (prev + next) / 2, snapshot = tasks;
    if (cur.status === st && cur.order === order) return;
    // Move now, save after; anything the server refuses snaps back with the reason.
    setTasks((l) => l.map((t) => (t.id === id ? { ...t, status: st, order, revision: t.revision + 1 } : t)));
    start(async () => { let r: ActionResult; try { r = await moveTaskAction(p.slug, null, { id, status: st, order, revision: cur.revision }); } catch { setTasks(snapshot); toast.bad(tr('Mất kết nối. Đã đưa việc về chỗ cũ.')); return; } if (!r.ok) setTasks(snapshot); else if (r.data?.hint) toast.info(r.data.hint); handle(r); });
  }
  const colRef = useRef<HTMLDivElement>(null);
  const card = (t: TaskVM) => (
    <li key={t.id} draggable={p.can} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); setDrag(t.id); }} onDragEnd={() => { setDrag(null); setOver(null); }} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver({ st: t.status, before: t.id }); }}
      className={cx('group rounded-lg border bg-surface transition-[opacity,transform,border-color]', drag === t.id ? 'rotate-1 border-dashed border-ink opacity-40' : 'border-line hover:border-line-strong', over?.before === t.id && drag && drag !== t.id && 'border-t-4 border-t-ink')}>
      <div className="flex items-start gap-1 p-3"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(t)}><span className={cx('block font-medium break-words', t.status === 'done' && 'text-muted line-through')}>{t.title}</span></button>{p.can && <GripVertical size={16} className="mt-0.5 hidden flex-none cursor-grab text-line-strong lg:block" aria-hidden />}</div>
      <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3 text-sm text-muted">
        {['urgent', 'high'].includes(t.priority) && <Badge tone={PR[t.priority][0]} icon={<AlertTriangle size={11} />}>{PR[t.priority][1]}</Badge>}{t.blocked && t.status !== 'done' && <Badge tone="warn" icon={<Link2 size={11} />}>{tr('Đang chờ')}</Badge>}{t.source && <Badge tone={t.source.internal ? 'inner' : 'mark'} icon={t.source.internal ? <Lock size={11} /> : undefined}>{tr('Từ góp ý')}</Badge>}{t.labels.map((l) => <Badge key={l}>{l}</Badge>)}
        {t.dueAt && <span className={t.late ? 'font-semibold text-bad' : ''}>{t.late && tr('Trễ ')}{fmtDay(t.dueAt + 'T12:00:00Z')}</span>}{t.checklist.length > 0 && <span className="flex items-center gap-1"><CheckSquare size={13} />{t.checklist.filter((c) => c.done).length}/{t.checklist.length}</span>}{t.assigneeId && <span className="ml-auto" title={name(t.assigneeId)}><Avatar name={name(t.assigneeId)} size={22} /></span>}
      </div>
      {/* Touch and keyboard path for the same move. */}
      {p.can && <div className="flex justify-between border-t border-line px-1 lg:hidden"><button type="button" disabled={t.status === 'todo'} aria-label={tr('Chuyển sang cột trước')} className="grid size-10 place-items-center disabled:opacity-30" onClick={() => move(t.id, cols[cols.indexOf(t.status) - 1], null)}><ChevronLeft size={18} /></button><button type="button" disabled={t.status === 'done'} aria-label={tr('Chuyển sang cột sau')} className="grid size-10 place-items-center disabled:opacity-30" onClick={() => move(t.id, cols[cols.indexOf(t.status) + 1], null)}><ChevronRight size={18} /></button></div>}
    </li>
  );
  return (
    <>
      {p.can && <div className="mb-3 flex flex-wrap items-center gap-2"><button type="button" className={btn('primary', 'sm')} onClick={() => { setPreset('todo'); setOpen('new'); }}><Plus size={15} />{tr('Thêm việc')}</button>{sel.length > 0 && <div className="animate-fade flex flex-wrap items-center gap-2 rounded-md bg-sunken px-3 py-1"><span className="text-sm font-medium">{sel.length}{' '}{tr('việc')}</span><select aria-label={tr('Đổi trạng thái hàng loạt')} className="field w-auto py-1" value="" onChange={async (e) => { const r = await bulkAction(p.slug, null, { ids: sel, op: 'status', value: e.target.value }); handle(r); if (r.ok) toast.ok(r.message!); setSel([]); }}><option value="">{tr('Trạng thái…')}</option>{cols.map((c) => <option key={c} value={c}>{p.statuses[c]}</option>)}</select><select aria-label={tr('Giao hàng loạt')} className="field w-auto py-1" value="" onChange={async (e) => { const r = await bulkAction(p.slug, null, { ids: sel, op: 'assign', value: e.target.value === 'none' ? '' : e.target.value }); handle(r); if (r.ok) toast.ok(r.message!); setSel([]); }}><option value="">Giao cho…</option><option value="none">{tr('Bỏ giao')}</option>{p.people.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select><button type="button" className={btn('ghost', 'sm')} onClick={() => setSel([])}>{tr('Bỏ chọn')}</button></div>}</div>}
      {!tasks.length ? <Card><Empty icon={<CheckSquare size={20} />} title={p.filtered ? tr('Không có việc nào khớp') : tr('Chưa có việc nào')} body={p.filtered ? tr('Thử bỏ bớt điều kiện lọc.') : tr('Thêm việc, hoặc chuyển góp ý của khách thành việc trong phòng duyệt.')} /></Card>
        : p.list ? <Card><Table caption={tr('Danh sách việc')} head={[p.can ? <span key="s" className="sr-only">{tr('Chọn')}</span> : '', tr('Việc'), tr('Trạng thái'), tr('Người làm'), tr('Ưu tiên'), tr('Hạn')]}>{cols.flatMap((c) => by[c]).map((t) => <tr key={t.id} className="hover:bg-canvas"><td>{p.can && <input type="checkbox" aria-label={tr('Chọn ') + t.title} className="size-4" checked={sel.includes(t.id)} onChange={(e) => setSel((l) => (e.target.checked ? [...l, t.id] : l.filter((x) => x !== t.id)))} />}</td><td data-label={tr('Việc')}><button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(t)}>{t.title}</button></td><td data-label={tr('Trạng thái')}><Status s={t.status} /></td><td data-label={tr('Người làm')}>{name(t.assigneeId) || '—'}</td><td data-label={tr('Ưu tiên')}>{PR[t.priority][1]}</td><td data-label={tr('Hạn')} className={t.late ? 'font-semibold text-bad' : ''}>{t.dueAt ? (t.late ? tr('Trễ ') : '') + fmtDay(t.dueAt + 'T12:00:00Z') : '—'}</td></tr>)}</Table></Card>
        : <div ref={colRef} className="scroll-x -mx-4 px-4 pb-4 sm:mx-0 sm:px-0"><div className="grid min-w-[68rem] grid-cols-4 gap-3 max-lg:min-w-0 max-lg:grid-cols-1 max-lg:gap-6 md:max-lg:grid-cols-2">{cols.map((c) => <section key={c} aria-label={p.statuses[c]} onDragOver={(e) => { e.preventDefault(); if (e.target === e.currentTarget || !over || over.st !== c) setOver({ st: c, before: null }); }} onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain') || drag; if (id) move(id, c, over?.st === c ? over.before : null); setDrag(null); setOver(null); }} className={cx('rounded-lg p-2 transition-colors', over?.st === c && drag ? 'bg-sunken ring-2 ring-ink' : 'bg-sunken/60')}><h3 className="mb-2 flex items-center justify-between px-1 text-base font-semibold"><span>{p.statuses[c]} <span className="font-normal text-muted">{by[c].length}</span></span>{p.can && <button type="button" aria-label={tr('Thêm việc vào ') + p.statuses[c]} className="grid size-8 place-items-center rounded-md hover:bg-line" onClick={() => { setPreset(c); setOpen('new'); }}><Plus size={15} /></button>}</h3><ul className="min-h-12 space-y-2">{by[c].map(card)}</ul></section>)}</div></div>}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open === 'new' ? tr('Việc mới') : open?.title ?? ''} wide>{open && <TaskForm p={p} t={open === 'new' ? null : tasks.find((x) => x.id === open.id) ?? open} preset={preset} close={() => setOpen(null)} />}</Dialog>
    </>
  );
}
function TaskForm({ p, t, close }: { p: P; t: TaskVM | null; preset: St; close: () => void }) { const tr = useT();
  const ro = !p.can;
  return (
    <div className="grid gap-6 md:grid-cols-[1.6fr_1fr]">
      <ActionForm action={taskAction.bind(null, p.slug)} className="space-y-4" onOk={close}>
        <fieldset disabled={ro} className="space-y-4"><input type="hidden" name="projectId" value={p.projectId} />{t && <><input type="hidden" name="id" value={t.id} /><input type="hidden" name="revision" value={t.revision} /></>}
          <Input label={tr('Việc cần làm')} name="title" defaultValue={t?.title} autoFocus={!t} /><Textarea label={tr('Chi tiết')} name="description" defaultValue={t?.description} rows={4} optional />
          <div className="grid gap-4 sm:grid-cols-2"><Select label={tr('Người làm')} name="assigneeId" defaultValue={t?.assigneeId ?? ''} options={[{ value: '', label: tr('Chưa giao') }, ...p.people]} /><Select label={tr('Ưu tiên')} name="priority" defaultValue={t?.priority ?? 'normal'} options={Object.entries(PR).reverse().map(([value, [, label]]) => ({ value, label }))} /><Input label={tr('Bắt đầu')} name="startAt" type="date" defaultValue={t?.startAt} optional /><Input label={tr('Hạn')} name="dueAt" type="date" defaultValue={t?.dueAt} optional /><Select label={tr('Mốc')} name="milestoneId" defaultValue={t?.milestoneId ?? ''} options={[{ value: '', label: tr('Không') }, ...p.milestones]} /><Input label={tr('Ước tính (giờ)')} name="estimate" inputMode="decimal" defaultValue={t?.estimate} optional /></div>
          <Input label={tr('Nhãn')} name="labels" defaultValue={t?.labels.join(', ')} optional hint={tr('Cách nhau bằng dấu phẩy.')} /><Textarea label="Checklist" name="checklist" defaultValue={t?.checklist.map((c) => c.label).join('\n')} rows={3} optional hint={tr('Mỗi dòng một mục.')} />
          {p.fields.length > 0 && <CustomFields fields={p.fields} v={t?.custom ?? {}} />}
          {!ro && <Submit>{t ? tr('Lưu việc') : tr('Thêm việc')}</Submit>}</fieldset>
      </ActionForm>
      {t && <aside className="space-y-5">
        {t.source && <Link href={t.source.href} className={btn('soft', 'sm', 'w-full')}>{tr('Mở góp ý gốc')}</Link>}
        {t.checklist.length > 0 && <div><p className="mb-1 font-semibold">Checklist</p><ul className="space-y-1">{t.checklist.map((c) => <li key={c.id} className="flex items-center gap-3 py-0.5">{ro ? <Status s={c.done ? 'done' : 'todo'} /> : <CheckToggle action={checkAction.bind(null, p.slug)} data={{ id: t.id, item: c.id }} on={c.done} label={c.label} />}<span className={c.done ? 'text-muted line-through' : ''}>{c.label}</span></li>)}</ul></div>}
        <ActionForm action={depsAction.bind(null, p.slug)} className="space-y-2" closeDialog={false}><input type="hidden" name="id" value={t.id} /><fieldset disabled={ro}><legend className="mb-1 font-semibold">{tr('Chờ việc khác xong trước')}</legend><select multiple name="blockedBy[]" defaultValue={t.blockedBy} aria-label={tr('Phụ thuộc')} className="field h-32">{p.all.filter((x) => x.value !== t.id).map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>{!ro && <Submit variant="soft" size="sm" className="mt-2">{tr('Lưu phụ thuộc')}</Submit>}</fieldset></ActionForm>
        {!ro && p.timer && <ActionButton action={timerStartAction.bind(null, p.slug)} data={{ projectId: p.projectId, taskId: t.id, note: t.title.slice(0, 180), billable: true }} className="w-full"><Timer size={15} />{tr('Bấm giờ cho việc này')}</ActionButton>}
        {!ro && <ActionButton action={deleteTaskAction.bind(null, p.slug)} data={{ id: t.id }} variant="danger" className="w-full" confirm={tr('Xoá việc “') + t.title + '”?'} onOk={close}>{tr('Xoá việc')}</ActionButton>}
      </aside>}
    </div>
  );
}
export function CustomFields({ fields, v }: { fields: P['fields']; v: Record<string, string> }) {
  const [val, set] = useState(v);
  return <div className="grid gap-4 sm:grid-cols-2"><input type="hidden" name="_json" value={JSON.stringify({ custom: val })} />{fields.map((f) => <label key={f.key} className="block"><span className="mb-1.5 block font-medium">{f.label}</span>{f.type === 'select' ? <select className="field" value={val[f.key] ?? ''} onChange={(e) => set({ ...val, [f.key]: e.target.value })}><option value="">—</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select> : <input className="field" type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'number' ? 'decimal' : undefined} value={val[f.key] ?? ''} onChange={(e) => set({ ...val, [f.key]: e.target.value })} />}</label>)}</div>;
}
