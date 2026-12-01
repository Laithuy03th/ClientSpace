'use client';
import { useState } from 'react';
import { ActionForm, Input, Select, Submit } from '../ui/form';
import { useT } from '../i18n-client';
import type { ActionResult } from '@/lib/action';
export function EdgeFormClient({ slug, id, nodes, rels, action }: { slug: string; id: string; nodes: { value: string; label: string }[]; rels: { value: string; label: string }[]; action: (slug: string, p: unknown, f: FormData | Record<string, unknown>) => Promise<ActionResult> }) {
  const t = useT(), [a, setA] = useState(nodes[0]?.value ?? ''), [b, setB] = useState(nodes[1]?.value ?? ''), [at, ai] = a.split(':'), [bt, bi] = b.split(':');
  return <ActionForm action={action.bind(null, slug)} className="space-y-4"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="fromType" value={at} /><input type="hidden" name="fromId" value={ai} /><input type="hidden" name="toType" value={bt} /><input type="hidden" name="toId" value={bi} /><Select label={t('Từ')} name="$a" value={a} onChange={(e) => setA(e.target.value)} options={nodes} /><Select label={t('Quan hệ')} name="rel" defaultValue="affects" options={rels} /><Select label={t('Tới')} name="$b" value={b} onChange={(e) => setB(e.target.value)} options={nodes} /><Select label={t('Ai thấy')} name="visibility" options={[{ value: 'client', label: t('Khách và studio') }, { value: 'internal', label: t('Chỉ nội bộ') }]} /><Input label={t('Ghi chú')} name="note" optional /><Submit>{t('Tạo liên kết')}</Submit></ActionForm>;
}
