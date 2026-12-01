'use client';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Dialog as D, DropdownMenu as M, Tooltip as T } from 'radix-ui';
import { X } from 'lucide-react';
import { useT } from '../i18n-client';
import { btn, cx, type Size, type Variant } from './display';

export const DialogCloseContext = createContext<(() => void) | null>(null);
/** Accessible dialog (focus trap, Esc, scroll lock from Radix). Bottom sheet on phones. */
export function Dialog({ trigger, title, sub, children, open, onOpenChange, wide }: { trigger?: ReactNode; title: string; sub?: ReactNode; children: ReactNode; open?: boolean; onOpenChange?: (o: boolean) => void; wide?: boolean }) {
  const t = useT(), [inner, setInner] = useState(false), isOpen = open ?? inner, set = onOpenChange ?? setInner;
  return (
    <D.Root open={isOpen} onOpenChange={set}>
      {trigger && <D.Trigger asChild>{trigger}</D.Trigger>}
      <D.Portal>
        <D.Overlay className="animate-fade fixed inset-0 z-50 bg-black/55" />
        <D.Content aria-describedby={undefined} className={cx('animate-sheet sm:animate-in fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-xl bg-surface shadow-pop outline-none sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100vw-3rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4"><div><D.Title className="text-xl font-semibold">{title}</D.Title>{sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}</div><D.Close className={btn('ghost', 'icon', '-mr-2 -mt-1')} aria-label={t('Đóng')}><X size={18} /></D.Close></div>
          <div className="overflow-y-auto px-5 py-5"><DialogCloseContext.Provider value={() => set(false)}>{children}</DialogCloseContext.Provider></div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
export function DialogButton({ label, title, sub, children, variant = 'primary', size = 'md', wide, className }: { label: ReactNode; title: string; sub?: ReactNode; children: ReactNode; variant?: Variant; size?: Size; wide?: boolean; className?: string }) {
  return <Dialog trigger={<button type="button" className={btn(variant, size, className)}>{label}</button>} title={title} sub={sub} wide={wide}>{children}</Dialog>;
}
export function Drawer({ open, onOpenChange, title, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode }) {
  return <D.Root open={open} onOpenChange={onOpenChange}><D.Portal><D.Overlay className="animate-fade fixed inset-0 z-50 bg-black/55" /><D.Content aria-describedby={undefined} className="animate-drawer fixed inset-y-0 left-0 z-50 w-[min(20rem,86vw)] overflow-y-auto bg-canvas p-3 shadow-pop outline-none"><D.Title className="sr-only">{title}</D.Title>{children}</D.Content></D.Portal></D.Root>;
}
export function Menu({ trigger, children, align = 'end' }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end' }) {
  return <M.Root modal={false}><M.Trigger asChild>{trigger}</M.Trigger><M.Portal><M.Content align={align} sideOffset={6} className="animate-in z-50 max-h-[70dvh] min-w-52 overflow-y-auto rounded-lg border border-line bg-raised p-1 shadow-pop">{children}</M.Content></M.Portal></M.Root>;
}
export const MenuItem = ({ children, onSelect, asChild, tone }: { children: ReactNode; onSelect?: () => void; asChild?: boolean; tone?: 'bad' }) => <M.Item asChild={asChild} onSelect={onSelect} className={cx('flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2.5 text-base outline-none data-[highlighted]:bg-sunken data-[disabled]:opacity-50', tone === 'bad' && 'text-bad')}>{children}</M.Item>;
export const MenuSep = () => <M.Separator className="my-1 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2.5 pt-2 pb-1 text-xs text-muted">{children}</M.Label>;
export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return <T.Provider delayDuration={350}><T.Root><T.Trigger asChild>{children}</T.Trigger><T.Portal><T.Content sideOffset={6} className="animate-fade z-[70] rounded-md bg-ink px-2 py-1 text-xs text-on-ink">{label}</T.Content></T.Portal></T.Root></T.Provider>;
}
// ── Re-authentication for sensitive actions ────────────────────────────────
const Re = createContext<(retry?: () => void) => void>(() => {});
export const useReauth = () => useContext(Re);
export function ReauthProvider({ children, form }: { children: ReactNode; form: (done: () => void) => ReactNode }) {
  const t = useT(), [ask, setAsk] = useState<{ retry?: () => void } | null>(null);
  const open = useCallback((retry?: () => void) => setAsk({ retry }), []);
  const done = () => { const r = ask?.retry; setAsk(null); r?.(); };
  return <Re.Provider value={open}>{children}<Dialog open={!!ask} onOpenChange={(o) => !o && setAsk(null)} title={t('Xác minh lại')} sub={t('Thao tác này nhạy cảm nên cần chắc chắn đúng là bạn.')}>{ask && form(done)}</Dialog></Re.Provider>;
}
