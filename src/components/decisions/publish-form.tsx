'use client';
import { PackageCheck } from 'lucide-react';
import { ActionForm, Submit } from '../ui/form';
import { useT } from '../i18n-client';
import { publishReleaseAction } from '@/app/w/decision-actions';
export function PublishForm({ slug, id, rev, disabled }: { slug: string; id: string; rev: number; disabled: boolean }) { const t = useT(); return <ActionForm action={publishReleaseAction.bind(null, slug)} opKey className="inline-flex"><input type="hidden" name="id" value={id} /><input type="hidden" name="rev" value={rev} /><Submit disabled={disabled}><PackageCheck size={16} />{t('Phát hành cho khách')}</Submit></ActionForm>; }
