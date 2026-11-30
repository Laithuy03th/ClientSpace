import Link from 'next/link';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';
import { AlertTriangle, ArrowUpRight, Check, ChevronRight, Clock, Eye, Inbox, Info, Lock, PencilLine, X } from 'lucide-react';

export const cx = (...a: (string | false | null | undefined)[]) => twMerge(a.filter(Boolean).join(' '));

const BTN = 'press inline-flex items-center justify-center gap-2 rounded-md font-semibold whitespace-nowrap select-none disabled:opacity-50 aria-disabled:opacity-50 aria-disabled:pointer-events-none';
const VAR = {
  primary: 'bg-ink text-on-ink hover:bg-ink-2', brand: 'bg-brand text-on-brand hover:opacity-90', mark: 'bg-mark text-on-mark hover:bg-mark-ink', ok: 'bg-ok text-white dark:text-[#06170f] hover:opacity-90',
  soft: 'bg-surface text-ink border border-line-strong/70 hover:border-ink hover:bg-canvas', ghost: 'text-ink hover:bg-sunken', danger: 'bg-surface text-bad border border-bad/60 hover:bg-bad-soft', link: 'text-ink underline underline-offset-4 decoration-line-strong hover:decoration-ink',
} as const;
const SIZE = { sm: 'min-h-8 px-3 text-sm', md: 'min-h-10 px-4 text-base', lg: 'min-h-12 px-5 text-lg', icon: 'size-10' } as const;
export type Variant = keyof typeof VAR;
export type Size = keyof typeof SIZE;
export const btn = (v: Variant = 'primary', s: Size = 'md', extra = '') => cx(BTN, VAR[v], v === 'link' ? 'text-sm' : SIZE[s], extra);

export function LinkButton({ href, variant = 'primary', size = 'md', className, children, ...p }: { href: string; variant?: Variant; size?: Size; className?: string; children: ReactNode } & Omit<React.ComponentProps<typeof Link>, 'href'>) {
  return <Link href={href} className={btn(variant, size, className)} {...p}>{children}</Link>;
}

const TONE = { neutral: 'bg-sunken text-ink-2', mark: 'bg-mark-soft text-mark-ink', ok: 'bg-ok-soft text-ok', inner: 'bg-inner-soft text-inner', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', info: 'bg-info-soft text-info' } as const;
export type Tone = keyof typeof TONE;
export function Badge({ tone = 'neutral', icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONE[tone], className)}>{icon}{children}</span>;
}
const S = 12;
/** One place that decides colour + icon + wording for every status, so none relies on colour alone. */
const STATUS: Record<string, [Tone, ReactNode, string]> = {
  planned: ['neutral', <Clock key="i" size={S} />, 'Lên kế hoạch'], active: ['info', <ChevronRight key="i" size={S} />, 'Đang làm'], waiting_client: ['warn', <Clock key="i" size={S} />, 'Chờ khách'], on_hold: ['neutral', <Lock key="i" size={S} />, 'Tạm dừng'], completed: ['ok', <Check key="i" size={S} />, 'Hoàn thành'], archived: ['neutral', <Inbox key="i" size={S} />, 'Lưu trữ'],
  draft: ['neutral', <PencilLine key="i" size={S} />, 'Nháp'], in_review: ['warn', <Eye key="i" size={S} />, 'Đang chờ duyệt'], changes_requested: ['mark', <PencilLine key="i" size={S} />, 'Cần sửa'], approved: ['ok', <Check key="i" size={S} />, 'Đã duyệt'], requested: ['warn', <Clock key="i" size={S} />, 'Chờ quyết định'], canceled: ['neutral', <X key="i" size={S} />, 'Đã thu hồi'], expired: ['neutral', <Clock key="i" size={S} />, 'Hết hạn'],
  submitted: ['mark', <Inbox key="i" size={S} />, 'Mới gửi'], needs_info: ['warn', <Info key="i" size={S} />, 'Cần bổ sung'], accepted: ['ok', <Check key="i" size={S} />, 'Đã nhận'], rejected: ['bad', <X key="i" size={S} />, 'Từ chối'], in_progress: ['info', <ChevronRight key="i" size={S} />, 'Đang làm'], delivered: ['ok', <Check key="i" size={S} />, 'Đã giao'], closed: ['neutral', <Check key="i" size={S} />, 'Đã đóng'],
  sent: ['warn', <Clock key="i" size={S} />, 'Chờ khách'], superseded: ['neutral', <X key="i" size={S} />, 'Đã thay bản mới'], issued: ['warn', <Clock key="i" size={S} />, 'Chờ thanh toán'], partially_paid: ['info', <ChevronRight key="i" size={S} />, 'Trả một phần'], paid: ['ok', <Check key="i" size={S} />, 'Đã thanh toán'], overdue: ['bad', <AlertTriangle key="i" size={S} />, 'Quá hạn'], void: ['neutral', <X key="i" size={S} />, 'Đã huỷ'],
  pending_verification: ['warn', <Clock key="i" size={S} />, 'Chờ đối soát'], confirmed: ['ok', <Check key="i" size={S} />, 'Đã xác nhận'], created: ['neutral', <Clock key="i" size={S} />, 'Chờ chuyển khoản'], refunded: ['bad', <X key="i" size={S} />, 'Đã hoàn'], unmatched: ['warn', <AlertTriangle key="i" size={S} />, 'Chưa khớp'], reversed: ['bad', <X key="i" size={S} />, 'Đã đảo'],
  open: ['mark', <PencilLine key="i" size={S} />, 'Đang mở'], resolved: ['ok', <Check key="i" size={S} />, 'Đã xử lý'], done: ['ok', <Check key="i" size={S} />, 'Xong'], todo: ['neutral', <Clock key="i" size={S} />, 'Cần làm'], doing: ['info', <ChevronRight key="i" size={S} />, 'Đang làm'], review: ['warn', <Eye key="i" size={S} />, 'Chờ kiểm tra'],
  free: ['neutral', null, 'Miễn phí'], trialing: ['info', <Clock key="i" size={S} />, 'Dùng thử'], grace: ['warn', <AlertTriangle key="i" size={S} />, 'Gia hạn thêm'], suspended: ['bad', <Lock key="i" size={S} />, 'Tạm ngưng'], closing: ['bad', <Clock key="i" size={S} />, 'Đang đóng'], left: ['neutral', null, 'Đã rời'],
  pending: ['warn', <Clock key="i" size={S} />, 'Đang chờ'], running: ['info', <ChevronRight key="i" size={S} />, 'Đang chạy'], succeeded: ['ok', <Check key="i" size={S} />, 'Xong'], retry_wait: ['warn', <Clock key="i" size={S} />, 'Chờ thử lại'], dead_letter: ['bad', <AlertTriangle key="i" size={S} />, 'Thất bại'], invited: ['warn', <Clock key="i" size={S} />, 'Đã mời'], none: ['neutral', null, 'Chưa mời'], revoked: ['neutral', <X key="i" size={S} />, 'Đã thu hồi'], failed: ['bad', <AlertTriangle key="i" size={S} />, 'Lỗi'], ready: ['ok', <Check key="i" size={S} />, 'Sẵn sàng'], processing: ['info', <Clock key="i" size={S} />, 'Đang xử lý'], deletion_pending: ['bad', <Clock key="i" size={S} />, 'Chờ xoá'],
  skipped: ['neutral', null, 'Không gửi'], queued: ['warn', null, 'Đang chờ'], suppressed: ['neutral', null, 'Bị chặn'], delivered_wh: ['ok', null, 'Đã giao'], new: ['mark', null, 'Mới'], waiting: ['info', null, 'Chờ người dùng'], finalized: ['ok', <Check key="i" size={S} />, 'Xong'], unpublished: ['neutral', <Lock key="i" size={S} />, 'Chưa gửi khách'],
};
export function Status({ s, t }: { s: string; t?: (x: string) => string }) {
  const [tone, icon, label] = STATUS[s] ?? ['neutral', null, s];
  return <Badge tone={tone} icon={icon}>{t ? t(label) : label}</Badge>;
}
export const statusLabel = (s: string) => STATUS[s]?.[2] ?? s;

export function Card({ children, className, ...p }: React.ComponentProps<'section'>) { return <section className={cx('rounded-lg border border-line bg-surface', className)} {...p}>{children}</section>; }
export function CardHead({ title, action, sub }: { title: ReactNode; action?: ReactNode; sub?: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3 sm:px-5"><div className="min-w-0"><h2 className="text-lg font-semibold">{title}</h2>{sub && <p className="text-sm text-muted">{sub}</p>}</div>{action && <div className="flex flex-wrap items-center gap-2">{action}</div>}</div>;
}
export function PageHead({ title, sub, actions, back, meta }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: { href: string; label: string }; meta?: ReactNode }) {
  return (
    <header className="mb-6">
      {back && <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ChevronRight size={14} className="rotate-180" />{back.label}</Link>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl sm:text-3xl break-words">{title}</h1>{meta}</div>{sub && <p className="mt-1 max-w-[68ch] text-muted">{sub}</p>}</div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
export function Empty({ icon, title, body, action, page }: { page?: boolean; icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-col items-center px-6 py-12 text-center">{icon && <div className="pin mb-4 grid size-12 place-items-center bg-sunken text-muted" aria-hidden>{icon}</div>}{page ? <h1 className="text-2xl">{title}</h1> : <p className="font-display text-xl font-semibold">{title}</p>}{body && <div className="mt-1 max-w-md text-muted">{body}</div>}{action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}</div>;
}
export function Notice({ tone = 'info', title, children, action }: { tone?: Tone; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const I = tone === 'bad' || tone === 'warn' ? AlertTriangle : tone === 'ok' ? Check : tone === 'inner' ? Lock : Info;
  return <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('flex flex-wrap items-start gap-3 rounded-lg px-4 py-3', TONE[tone])}><I size={18} className="mt-0.5 flex-none" aria-hidden /><div className="min-w-0 flex-1 basis-52 text-ink">{title && <p className="font-semibold">{title}</p>}{children && <div className="text-sm text-ink-2">{children}</div>}</div>{action}</div>;
}
export function Stat({ label, value, sub, tone, href }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'mark' | 'bad' | 'ok'; href?: string }) {
  const body = <><p className="text-sm text-muted">{label}</p><p className={cx('mt-1 font-display text-3xl font-semibold tabular-nums', tone === 'mark' && 'text-mark', tone === 'bad' && 'text-bad', tone === 'ok' && 'text-ok')}>{value}</p>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</>;
  const c = 'rounded-lg border border-line bg-surface p-4';
  return href ? <Link href={href} className={cx(c, 'press block hover:border-ink')}>{body}</Link> : <div className={c}>{body}</div>;
}
export function Progress({ value, label, tone = 'ink' }: { value: number; label: string; tone?: 'ink' | 'ok' | 'mark' | 'bad' }) {
  const v = Math.max(0, Math.min(100, value));
  return <div role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-1.5 w-full overflow-hidden rounded-full bg-sunken"><div className={cx('h-full rounded-full transition-[width] duration-300', { ink: 'bg-ink', ok: 'bg-ok', mark: 'bg-mark', bad: 'bg-bad' }[tone])} style={{ width: v + '%' }} /></div>;
}
export function Avatar({ name, size = 28, src }: { name: string; size?: number; src?: string | null }) {
  const ini = name.trim().split(/\s+/).slice(-2).map((x) => x[0]).join('').toUpperCase();
  return src ? <img src={src} alt="" width={size} height={size} className="flex-none rounded-full object-cover" style={{ width: size, height: size }} /> : <span aria-hidden className="inline-grid flex-none place-items-center rounded-full bg-sunken font-semibold text-ink-2" style={{ width: size, height: size, fontSize: size * 0.38 }}>{ini || '?'}</span>;
}
export function Count({ n, label }: { n: number; label?: string }) { return n ? <span className="pin inline-grid min-w-5 place-items-center bg-mark px-1.5 text-xs font-semibold text-on-mark" aria-label={label}>{n > 99 ? '99+' : n}</span> : null; }
export function Logo({ size = 22, className }: { size?: number; className?: string }) {
  return <span className={cx('inline-flex items-center gap-2 font-display font-bold tracking-tight', className)} style={{ fontSize: size * 0.82 }}><svg width={size} height={size} viewBox="0 0 24 24" aria-hidden><path d="M12 1.5A10.5 10.5 0 1 1 12 22.5H3A1.5 1.5 0 0 1 1.5 21V12A10.5 10.5 0 0 1 12 1.5Z" fill="var(--mark)" /><path d="m7.4 12.3 3.1 3.1 6.2-6.6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>ClientSpace</span>;
}
export function TabLinks({ items, current, label }: { items: { href: string; label: string; key: string; count?: number }[]; current: string; label: string }) {
  return <nav aria-label={label} className="scroll-x -mx-4 mb-6 border-b border-line px-4 sm:mx-0 sm:px-0"><ul className="flex min-w-max gap-1">{items.map((i) => <li key={i.key}><Link href={i.href} aria-current={i.key === current ? 'page' : undefined} className={cx('relative flex min-h-11 items-center gap-2 px-3 text-base font-medium transition-colors', i.key === current ? 'text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-ink' : 'text-muted hover:text-ink')}>{i.label}{i.count ? <span className="rounded-full bg-sunken px-1.5 text-xs text-ink-2">{i.count}</span> : null}</Link></li>)}</ul></nav>;
}
export function Table({ head, children, caption }: { head: ReactNode[]; children: ReactNode; caption: string }) {
  return <div className="scroll-x" tabIndex={0} role="region" aria-label={caption}><table className="rtable w-full text-left text-base"><caption className="sr-only">{caption}</caption><thead><tr className="text-sm text-muted">{head.map((h, i) => <th key={i} scope="col" className="px-4 py-2.5 font-medium first:pl-5 last:pr-5">{h}</th>)}</tr></thead><tbody className="[&_td]:border-t [&_td]:border-line [&_td]:px-4 [&_td]:py-3 [&_td:first-child]:pl-5 [&_td:last-child]:pr-5">{children}</tbody></table></div>;
}
export function Skeleton({ className }: { className?: string }) { return <div aria-hidden className={cx('animate-pulse-soft rounded-md bg-sunken', className)} />; }
export function PageSkeleton() { return <div role="status" aria-label="Đang tải"><Skeleton className="mb-2 h-9 w-64" /><Skeleton className="mb-8 h-5 w-96 max-w-full" /><div className="grid gap-4 sm:grid-cols-3"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div><Skeleton className="mt-6 h-72" /></div>; }
export function QuotaState({ title, body, href }: { title: string; body: string; href?: string }) { return <Notice tone="warn" title={title} action={href ? <LinkButton href={href} size="sm" variant="soft">Xem gói <ArrowUpRight size={14} /></LinkButton> : undefined}>{body}</Notice>; }
export function DL({ rows }: { rows: [string, ReactNode][] }) { return <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-2">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words">{v || '—'}</dd></div>)}</dl>; }
export function Pager({ next, base }: { next: string | number | null; base: string }) { return next == null ? null : <div className="border-t border-line p-3 text-center"><LinkButton href={base + (base.includes('?') ? '&' : '?') + 'cursor=' + next} variant="ghost" size="sm">Xem thêm</LinkButton></div>; }
