'use client';
import { usePathname } from 'next/navigation';
import { useT } from './i18n-client';
import { TabLinks } from './ui/display';
const I = [['', 'Tổng quan'], ['billing', 'Đối soát gói'], ['workspaces', 'Workspace'], ['users', 'Người dùng'], ['plans', 'Gói và ưu đãi'], ['jobs', 'Job'], ['providers', 'Nhà cung cấp'], ['support', 'Hỗ trợ'], ['growth', 'Lead và báo cáo'], ['system', 'Hệ thống'], ['audit', 'Nhật ký']] as const;
export function AdminNav() { const tr = useT(); const p = usePathname(); return <TabLinks label={tr('Quản trị')} current={p.split('/')[2] ?? ''} items={I.map(([key, label]) => ({ key, label: tr(label), href: '/admin' + (key && '/' + key) }))} />; }
