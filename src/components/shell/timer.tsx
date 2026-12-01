'use client';
import { useT } from '../i18n-client';
import { useEffect, useState } from 'react';
import { Square } from 'lucide-react';
import { ActionButton } from '../ui/form';
import { fmtClock } from '@/lib/time';
import { timerStopAction } from '@/app/w/actions';
/** Elapsed time is derived from the stored start, so a reload or restart never loses it. */
export function TimerChip({ slug, startedAt, project }: { slug: string; startedAt: string; project: string }) { const tr = useT();
  const [now, set] = useState<number | null>(null);
  useEffect(() => { const f = () => set(Date.now()); f(); const id = setInterval(f, 1000); return () => clearInterval(id); }, []);
  return <div className="flex items-center gap-2 rounded-full border border-line bg-surface py-0.5 pr-1 pl-3"><span className="hidden max-w-32 truncate text-sm text-muted md:block">{project}</span><span className="num text-sm font-medium">{now ? fmtClock(now - Date.parse(startedAt)) : '0:00'}</span><ActionButton action={timerStopAction.bind(null, slug)} data={{ discard: false }} variant="primary" size="sm" className="!min-h-8 rounded-full !px-2" label={tr('Dừng và ghi giờ')}><Square size={12} fill="currentColor" /></ActionButton></div>;
}
