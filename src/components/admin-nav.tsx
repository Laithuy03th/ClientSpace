'use client';
import { usePathname } from 'next/navigation';
import { TabLinks } from './ui/display';
const I = [['', 'Tổng quan'], ['billing', 'Đối soát gói'], ['workspaces', 'Workspace'], ['users', 'Người dùng'], ['plans', 'Gói và ưu đãi'], ['jobs', 'Job'], ['providers', 'Nhà cung cấp'], ['support', 'Hỗ trợ'], ['growth', 'Lead và báo cáo'], ['system', 'Hệ thống'], ['audit', 'Nhật ký']] as const;
export function AdminNav() { const p = usePathname(); return <TabLinks label="Quản trị" current={p.split('/')[2] ?? ''} items={I.map(([key, label]) => ({ key, label, href: '/admin' + (key && '/' + key) }))} />; }
