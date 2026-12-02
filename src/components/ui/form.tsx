'use client';
import { useT } from '../i18n-client';
import { createContext, useActionState, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useFormStatus } from 'react-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import type { ActionResult } from '@/lib/action';
import { btn, cx, type Size, type Variant } from './display';
import { toast } from './toast';
import { DialogCloseContext, useReauth } from './overlay';

export type FormAction = (prev: unknown, form: any) => Promise<ActionResult>;
const Ctx = createContext<{ errors: Record<string, string>; pending: boolean }>({ errors: {}, pending: false });
export const newOp = () => 'op_' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + Date.now());

/** Shared result handling: toast, field errors, redirect, re-authentication, dialog close. */
export function useResult(o: { onOk?: (r: any) => void; closeDialog?: boolean; quiet?: boolean } = {}) {
  const t = useT(), router = useRouter(), close = useContext(DialogCloseContext), reauth = useReauth();
  return (r: ActionResult | null | undefined, retry?: () => void) => {
    if (!r) return;
    if (r.ok) {
      if (r.message && !o.quiet) toast.ok(t(r.message));
      o.onOk?.(r.data);
      if (o.closeDialog !== false) close?.();
      if (r.redirectTo) router.push(r.redirectTo); else router.refresh();
    } else if (r.code === 'REAUTH_REQUIRED') reauth(retry);
    else if (r.code === 'UNAUTHENTICATED') router.push('/login?next=' + encodeURIComponent(location.pathname + location.search));
    else toast.bad(t(r.message), r.code === 'INTERNAL' ? t('Mã yêu cầu') + ': ' + r.requestId : undefined);
  };
}
export function ActionForm({ action, children, className, reset, onOk, closeDialog, opKey, id }: { action: FormAction; children: ReactNode; className?: string; reset?: boolean; onOk?: (d: any) => void; closeDialog?: boolean; opKey?: boolean; id?: string }) { const tr = useT();
  const ref = useRef<HTMLFormElement>(null), [op, setOp] = useState(''), [, start] = useTransition();
  const handle = useResult({ onOk: (d) => { if (reset) ref.current?.reset(); if (opKey) setOp(newOp()); onOk?.(d); }, closeDialog });
  const again = useRef<(f: FormData) => void>(() => {});
  const h = useRef(handle); useEffect(() => { h.current = handle; });
  useEffect(() => { if (opKey) setOp(newOp()); }, [opKey]);
  const [state, run, pending] = useActionState(async (p: unknown, f: FormData): Promise<ActionResult> => {
    let r: ActionResult;
    try { r = await action(p, f); } catch { r = { ok: false, code: 'INTERNAL', message: navigator.onLine ? tr('Không gửi được. Nội dung vẫn còn trong ô, hãy thử lại.') : tr('Bạn đang ngoại tuyến. Nội dung vẫn còn trong ô.'), requestId: '', ts: Date.now() }; }
    // Handled here rather than in an effect: the refreshed page may already have removed this form.
    setTimeout(() => h.current(r, () => again.current(f)), 0);
    return r;
  }, null as ActionResult | null);
  useEffect(() => { again.current = (f) => start(() => run(f)); }, [run]);
  useEffect(() => {
    if (state && !state.ok && state.fields) { const k = Object.keys(state.fields)[0]; ref.current?.querySelector<HTMLElement>('[name="' + CSS.escape(k) + '"],[name="' + CSS.escape(k) + '[]"]')?.focus(); }
  }, [state]);
  return (
    // onSubmit + startTransition keeps what the person typed: a server error must not clear the form.
    <form id={id} ref={ref} method="post" className={className} noValidate onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); start(() => run(f)); }}>
      {opKey && <input type="hidden" name="opKey" value={op} />}
      <Ctx.Provider value={{ errors: state && !state.ok ? state.fields ?? {} : {}, pending }}>{children}</Ctx.Provider>
    </form>
  );
}
export function Submit({ children, variant = 'primary', size = 'md', className, name, value, disabled }: { children: ReactNode; variant?: Variant; size?: Size; className?: string; name?: string; value?: string; disabled?: boolean }) {
  const { pending } = useContext(Ctx), s = useFormStatus(), busy = pending || s.pending;
  return <button type="submit" name={name} value={value} disabled={busy || disabled} aria-busy={busy} className={btn(variant, size, className)}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{children}</button>;
}
export function Field({ label, name, hint, children, className, optional }: { label: ReactNode; name: string; hint?: ReactNode; children: (p: { id: string; name: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode; className?: string; optional?: boolean }) { const tr = useT();
  const t = useT(), id = useId(), { errors } = useContext(Ctx), raw = errors[name] ?? errors[name.replace('[]', '')], err = raw && t(raw);
  const d = cx(!!hint && id + 'h', !!err && id + 'e') || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-base font-medium">{label}{optional && <span className="font-normal text-muted">{' '}{tr('(không bắt buộc)')}</span>}</label>
      {children({ id, name, 'aria-invalid': err ? true : undefined, 'aria-describedby': d })}
      {hint && <p id={id + 'h'} className="mt-1 text-sm text-muted">{hint}</p>}
      {err && <p id={id + 'e'} role="alert" className="mt-1 text-sm font-medium text-bad">{err}</p>}
    </div>
  );
}
type Base = { label: ReactNode; name: string; hint?: ReactNode; optional?: boolean; wrap?: string };
export function Input({ label, name, hint, optional, wrap, className, ...p }: Base & React.ComponentProps<'input'>) { return <Field label={label} name={name} hint={hint} optional={optional} className={wrap}>{(f) => (p.type === 'password' ? <Secret className={className} {...p} {...f} /> : <input className={cx('field', className)} {...p} {...f} />)}</Field>; }
/** A password field with an eye to show or hide what was typed. It goes back to hidden after submit, and never autofills as plain text. */
export function Secret({ className, ...p }: React.ComponentProps<'input'>) {
  const t = useT(), [show, set] = useState(false), { pending } = useFormStatus();
  useEffect(() => { if (pending) set(false); }, [pending]);
  return <div className="relative"><input {...p} type={show ? 'text' : 'password'} autoCapitalize="off" autoCorrect="off" spellCheck={false} className={cx('field pr-12', className)} /><button type="button" onClick={() => set(!show)} aria-pressed={show} aria-controls={p.id} title={show ? t('Ẩn ký tự') : t('Hiện ký tự')} aria-label={show ? t('Ẩn ký tự') : t('Hiện ký tự')} className="press absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-lg text-muted hover:text-ink focus-visible:text-ink">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>;
}
export function Textarea({ label, name, hint, optional, wrap, className, rows = 4, ...p }: Base & React.ComponentProps<'textarea'>) { return <Field label={label} name={name} hint={hint} optional={optional} className={wrap}>{(f) => <textarea rows={rows} className={cx('field resize-y', className)} {...p} {...f} />}</Field>; }
export function Select({ label, name, hint, optional, wrap, className, options, ...p }: Base & React.ComponentProps<'select'> & { options: { value: string; label: string }[] }) {
  return <Field label={label} name={name} hint={hint} optional={optional} className={wrap}>{(f) => <select className={cx('field pr-8', className)} {...p} {...f}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>}</Field>;
}
export function Check({ label, name, hint, className, ...p }: { label: ReactNode; name: string; hint?: ReactNode; className?: string } & Omit<React.ComponentProps<'input'>, 'type'>) {
  const id = useId(), { errors } = useContext(Ctx), err = errors[name];
  return <div className={className}><label className="flex min-h-9 cursor-pointer items-start gap-3 py-1"><input id={id} type="checkbox" name={name} className="mt-0.5 size-5 flex-none accent-[var(--ink)]" aria-invalid={err ? true : undefined} aria-describedby={err ? id + 'e' : undefined} {...p} /><span><span className="font-medium">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span></label>{err && <p id={id + 'e'} role="alert" className="text-sm font-medium text-bad">{err}</p>}</div>;
}
/** One-click mutation with pending state and a double-click guard. */
export function ActionButton({ action, data, children, variant = 'soft', size = 'sm', className, onOk, confirm, label, disabled }: { action: FormAction; data?: Record<string, unknown>; children: ReactNode; variant?: Variant; size?: Size; className?: string; onOk?: (d: any) => void; confirm?: string; label?: string; disabled?: boolean }) { const tr = useT();
  const [pending, start] = useTransition(), handle = useResult({ onOk, closeDialog: false });
  const go = () => start(async () => {
    let r: ActionResult;
    try { r = await action(null, data ?? {}); } catch { toast.bad(tr('Không gửi được. Kiểm tra kết nối rồi thử lại.')); return; }
    handle(r, go);
  });
  return <button type="button" aria-label={label} title={label} disabled={pending || disabled} aria-busy={pending} className={btn(variant, size, className)} onClick={() => { if (!confirm || window.confirm(confirm)) go(); }}>{pending && <Loader2 size={14} className="animate-spin" aria-hidden />}{children}</button>;
}
/** Filter select that writes to the URL (shareable, back button works). */
export function FilterSelect({ name, value, options, label }: { name: string; value: string; options: { value: string; label: string }[]; label: string }) {
  const router = useRouter();
  return <select aria-label={label} className={cx('field w-auto min-w-36 pr-8', value && 'border-ink font-medium')} value={value} onChange={(e) => { const u = new URL(location.href); if (e.target.value) u.searchParams.set(name, e.target.value); else u.searchParams.delete(name); u.searchParams.delete('cursor'); router.push(u.pathname + u.search); }}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}
export function FilterSearch({ placeholder, value }: { placeholder: string; value: string }) {
  const router = useRouter();
  return <form role="search" onSubmit={(e) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q') ?? ''); const u = new URL(location.href); if (q) u.searchParams.set('q', q); else u.searchParams.delete('q'); u.searchParams.delete('cursor'); router.push(u.pathname + u.search); }}><input name="q" type="search" defaultValue={value} placeholder={placeholder} aria-label={placeholder} className="field w-56 max-w-full" /></form>;
}
export function CopyButton({ text, children, className }: { text: string; children: ReactNode; className?: string }) { const tr = useT();
  return <button type="button" className={btn('soft', 'sm', className)} onClick={async () => { try { await navigator.clipboard.writeText(text); toast.ok(tr('Đã sao chép')); } catch { toast.bad(tr('Trình duyệt không cho sao chép. Hãy chọn và sao chép thủ công.')); } }}>{children}</button>;
}
