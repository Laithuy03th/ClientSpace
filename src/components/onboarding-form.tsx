'use client';
import { useState } from 'react';
import { ActionForm, Input, Select, Submit } from './ui/form';
import { createWorkspaceAction } from '@/app/w/actions';
type O = { value: string; label: string }[];
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
export function CreateWorkspaceForm({ industries, currencies, timezones }: { industries: O; currencies: O; timezones: O }) {
  const [name, setName] = useState(''), [s, setS] = useState<string | null>(null);
  return <ActionForm action={createWorkspaceAction} className="space-y-4"><Input label="Tên studio" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Studio Bàn Duyệt" /><Input label="Địa chỉ riêng" name="slug" value={s ?? slug(name)} onChange={(e) => setS(e.target.value)} hint={'Khách vào bằng /p/' + (s ?? (slug(name) || 'ten-studio'))} /><Select label="Ngành chính" name="industry" options={industries} /><div className="grid grid-cols-2 gap-3"><Select label="Múi giờ" name="timezone" options={timezones} /><Select label="Tiền tệ" name="currency" options={currencies} /></div><Submit size="lg" className="w-full">Tạo studio</Submit></ActionForm>;
}
