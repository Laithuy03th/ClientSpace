import type { T } from '@/lib/i18n';
import type { ReleaseGate } from '@/lib/schema.v2';
import { Check, HelpCircle, X } from 'lucide-react';
import { Badge } from '../ui/display';
export function Gates({ gates, tr }: { gates: ReleaseGate[]; tr: T }) {
  return <ul className="divide-y divide-line">{gates.map((g) => { const I = g.state === 'pass' ? Check : g.state === 'fail' ? X : HelpCircle; return <li key={g.key} className="flex items-start gap-3 px-5 py-3"><span aria-hidden className={'mt-0.5 grid size-7 flex-none place-items-center rounded-full ' + (g.state === 'pass' ? 'bg-ok-soft text-ok' : g.state === 'fail' ? 'bg-bad-soft text-bad' : 'bg-sunken text-muted')}><I size={16} /></span><span className="min-w-0 flex-1"><b>{tr(g.label)}</b> <span className="text-sm text-muted">{g.required ? tr('bắt buộc') : tr('tham khảo')}</span>{g.reason && <span className="block text-ink-2">{tr(g.reason)}</span>}{g.state !== 'pass' && <span className="block text-sm text-muted">{g.who === 'studio' ? tr('Studio xử lý') : tr('Phía khách xử lý')}</span>}</span><Badge tone={g.state === 'pass' ? 'ok' : g.state === 'fail' ? 'bad' : 'neutral'}>{g.state === 'pass' ? tr('Đạt') : g.state === 'fail' ? tr('Chưa đạt') : tr('Chưa rõ')}</Badge></li>; })}</ul>;
}
