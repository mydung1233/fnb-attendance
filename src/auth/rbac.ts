export const APP_ROLES = ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const;
export type AppRole = (typeof APP_ROLES)[number];

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (APP_ROLES as readonly string[]).includes(value);
}

export function canManageUsers(role: AppRole): boolean {
  return role === 'ADMIN';
}

export function getRoleSummary(role: AppRole): string {
  if (role === 'ADMIN') return 'Quản trị hệ thống';
  if (role === 'MANAGER') return 'Quản lý vận hành';
  return 'Nhân viên';
}
