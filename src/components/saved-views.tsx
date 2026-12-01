'use client';
import { useT } from './i18n-client';
import Link from 'next/link';
import { Bookmark, X } from 'lucide-react';
import { btn } from './ui/display';
import { DialogButton, Menu, MenuItem } from './ui/overlay';
import { ActionForm, Input, Submit } from './ui/form';
import { viewAction, viewDeleteAction } from '@/app/w/actions';
import { useRouter } from 'next/navigation';

/** A saved view is only a stored filter; it can never show more than the viewer may already see. */
export function SavedViews({ slug, scope, views, base, current }: { slug: string; scope: string; views: { id: string; name: string; query: string }[]; base: string; current: string }) { const tr = useT();
  const router = useRouter();
  return <>{views.length > 0 && <Menu align="start" trigger={<button type="button" className={btn('ghost', 'sm')}><Bookmark size={15} />{tr('Bộ lọc đã lưu')}</button>}>{views.map((v) => <MenuItem key={v.id} asChild><span className="flex"><Link className="flex-1" href={base + '?' + v.query}>{v.name}</Link><button type="button" aria-label={tr('Xoá ') + v.name} onClick={async (e) => { e.stopPropagation(); await viewDeleteAction(slug, null, { id: v.id }); router.refresh(); }}><X size={14} /></button></span></MenuItem>)}</Menu>}{current && <DialogButton label={tr('Lưu bộ lọc')} variant="ghost" size="sm" title={tr('Lưu bộ lọc này')}><ActionForm action={viewAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="scope" value={scope} /><input type="hidden" name="query" value={current} /><Input label={tr('Tên')} name="name" /><Submit>{tr('Lưu')}</Submit></ActionForm></DialogButton>}</>;
}
