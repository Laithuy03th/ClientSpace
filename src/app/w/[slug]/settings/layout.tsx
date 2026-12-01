import { getT } from '@/lib/locale';
import type { ReactNode } from 'react';
import { pageMember } from '@/lib/page';
import { has } from '@/lib/context';
import { PageHead } from '@/components/ui/display';
import { SettingsTabs } from '@/components/settings-ui';
export default async function SettingsLayout({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) { const tr = await getT();
  const { slug } = await params, ctx = await pageMember(slug), b = '/w/' + slug + '/settings', t = (key: string, label: string, ok: boolean) => (ok ? [{ key, label, href: b + (key ? '/' + key : '') }] : []);
  return <><PageHead title={tr('Cài đặt')} sub={ctx.ws.name} /><SettingsTabs base={b} items={[...t('', 'Chung', true), ...t('team', 'Nhóm', true), ...t('roles', 'Vai trò', has(ctx, 'member.role')), ...t('branding', 'Thương hiệu', has(ctx, 'branding.manage')), ...t('showcase', 'Trang giới thiệu', has(ctx, 'branding.manage')), ...t('forms', 'Mẫu và dịch vụ', has(ctx, 'template.manage')), ...t('billing', 'Gói dịch vụ', has(ctx, 'billing.manage')), ...t('usage', 'Mức sử dụng', true), ...t('automation', 'Tự động hoá', has(ctx, 'automation.manage')), ...t('integrations', 'Tích hợp', has(ctx, 'api.manage')), ...t('audit', 'Nhật ký', has(ctx, 'audit.read')), ...t('data', 'Dữ liệu', has(ctx, 'workspace.close'))]} />{children}</>;
}
