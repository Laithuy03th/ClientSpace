'use client';
import Link from 'next/link';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { ActionButton, type FormAction } from './ui/form';
import { Status } from './ui/display';
import { useT } from './i18n-client';
/** Reordering by buttons: works the same with touch, keyboard and mouse. */
export function QueueList({ items, action, canMove = true }: { items: { id: string; title: string; href: string; status: string }[]; action: FormAction; canMove?: boolean }) {
  const t = useT();
  return <ol className="space-y-2">{items.map((x, i) => <li key={x.id} className="flex items-center gap-2 rounded-md bg-sunken px-3 py-1.5"><span className="num w-6 text-muted">{i + 1}</span><Link href={x.href} className="min-w-0 flex-1 truncate font-medium hover:underline">{x.title}</Link><Status s={x.status} t={t} />{canMove && <><ActionButton action={action} data={{ id: x.id, before: items[i - 1]?.id ?? '' }} variant="ghost" size="icon" className="!size-9" disabled={i === 0} label={t('Đưa lên')}><ArrowUp size={15} /></ActionButton><ActionButton action={action} data={{ id: x.id, before: items[i + 2]?.id ?? '' }} variant="ghost" size="icon" className="!size-9" disabled={i === items.length - 1} label={t('Đưa xuống')}><ArrowDown size={15} /></ActionButton></>}</li>)}</ol>;
}
