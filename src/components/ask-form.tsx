'use client';
import { useState } from 'react';
import { AiDraft } from './ai-draft';
import { Input } from './ui/form';
import type { ActionResult } from '@/lib/action';
export function AskForm({ action }: { action: (prev: unknown, d: Record<string, unknown>) => Promise<ActionResult> }) {
  const [q, setQ] = useState('');
  return <div className="max-w-2xl space-y-4"><Input label="Câu hỏi" name="q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="Ví dụ: khách góp ý gì về màu nền poster?" /><AiDraft action={action} data={{ q }} label="Tìm và trả lời" note="Kiểm tra lại ở nguồn bên dưới." /></div>;
}
