import type { Role } from './schema';

/** Every workspace-level permission. Project-level rights are computed separately in projectRight(). */
export const PERMS = {
  'workspace.manage': 'Sửa cài đặt workspace',
  'workspace.transfer': 'Chuyển quyền sở hữu',
  'workspace.close': 'Đóng workspace',
  'billing.manage': 'Quản lý gói ClientSpace',
  'member.invite': 'Mời thành viên',
  'member.role': 'Đổi vai trò thành viên',
  'project.create': 'Tạo dự án',
  'project.readAll': 'Xem mọi dự án',
  'project.manageAll': 'Quản lý mọi dự án',
  'client.manage': 'Quản lý khách hàng',
  'client.notes': 'Xem ghi chú nội bộ về khách',
  'request.manage': 'Xử lý yêu cầu',
  'lead.manage': 'Quản lý lead',
  'finance.read': 'Xem tài chính studio',
  'finance.write': 'Lập báo giá, yêu cầu thanh toán',
  'finance.verify': 'Đối soát tiền về',
  'rate.read': 'Xem và đặt đơn giá giờ',
  'margin.read': 'Xem lợi nhuận ước tính',
  'time.approve': 'Duyệt giờ làm',
  'report.read': 'Xem báo cáo',
  'template.manage': 'Quản lý mẫu và dịch vụ',
  'branding.manage': 'Sửa thương hiệu cổng khách',
  'automation.manage': 'Quản lý tự động hoá',
  'api.manage': 'Quản lý API key và webhook',
  'audit.read': 'Xem nhật ký',
  'export.run': 'Xuất dữ liệu',
} as const;
export type Perm = keyof typeof PERMS;
export const ALL_PERMS = Object.keys(PERMS) as Perm[];
export const OWNER_ONLY: Perm[] = ['workspace.transfer', 'workspace.close'];
/** What may be handed out individually or through a custom role. Never the owner-only ones. */
export const GRANTABLE = ALL_PERMS.filter((p) => !OWNER_ONLY.includes(p));

const ADMIN: Perm[] = ['workspace.manage', 'member.invite', 'member.role', 'project.create', 'project.readAll', 'project.manageAll', 'client.manage', 'client.notes', 'request.manage', 'lead.manage', 'report.read', 'template.manage', 'branding.manage', 'automation.manage', 'audit.read', 'time.approve'];
const MANAGER: Perm[] = ['project.create', 'client.manage', 'client.notes', 'request.manage', 'lead.manage', 'report.read'];
export const ROLE_PERMS: Record<Role, Perm[]> = { owner: ALL_PERMS, admin: ADMIN, manager: MANAGER, member: [] };
export const ROLE_LABEL: Record<Role, string> = { owner: 'Chủ sở hữu', admin: 'Quản trị', manager: 'Quản lý dự án', member: 'Thành viên' };
export const ROLE_RANK: Record<Role, number> = { owner: 4, admin: 3, manager: 2, member: 1 };

export function effectivePerms(role: Role, grants: string[], custom?: { grants: string[] } | null): Set<Perm> {
  const s = new Set<Perm>(ROLE_PERMS[role]);
  if (role !== 'owner') for (const g of [...grants, ...(custom?.grants ?? [])]) if ((GRANTABLE as string[]).includes(g)) s.add(g as Perm);
  return s;
}
/** A person can only grant what they hold themselves. */
export const grantsWithin = (actor: Set<Perm>, wanted: string[]) => wanted.every((w) => (GRANTABLE as string[]).includes(w) && actor.has(w as Perm));
