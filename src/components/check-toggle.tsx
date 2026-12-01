'use client';
import { useOptimistic, useTransition } from 'react';
import { Check } from 'lucide-react';
import { cx } from './ui/display';
import { useResult, type FormAction } from './ui/form';
/** Optimistic tick; falls back to the server value if the action fails. */
export function CheckToggle({ action, data, on, label }: { action: FormAction; data: Record<string, unknown>; on: boolean; label: string }) {
  const [v, set] = useOptimistic(on), [, start] = useTransition(), handle = useResult({ quiet: true });
  return <button type="button" role="checkbox" aria-checked={v} aria-label={label} onClick={() => start(async () => { set(!v); const r = await action(null, { ...data, done: !v }); handle(r); })} className={cx('press relative grid size-6 flex-none place-items-center rounded-md border-2 before:absolute before:-inset-2', v ? 'border-ok bg-ok text-white dark:text-black' : 'border-line-strong bg-surface hover:border-leaf')}>{v && <Check size={15} strokeWidth={3} />}</button>;
}
