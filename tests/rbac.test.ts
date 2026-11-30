import { canManageUsers, getRoleSummary, isAppRole } from '../src/auth/rbac';

describe('Phase 1 RBAC rules', () => {
  test('accepts exactly the supported application roles', () => {
    expect(isAppRole('ADMIN')).toBe(true);
    expect(isAppRole('MANAGER')).toBe(true);
    expect(isAppRole('EMPLOYEE')).toBe(true);
    expect(isAppRole('OWNER')).toBe(false);
    expect(isAppRole(null)).toBe(false);
  });

  test('only ADMIN can manage users', () => {
    expect(canManageUsers('ADMIN')).toBe(true);
    expect(canManageUsers('MANAGER')).toBe(false);
    expect(canManageUsers('EMPLOYEE')).toBe(false);
  });

  test('provides a role-specific dashboard summary', () => {
    expect(getRoleSummary('ADMIN')).toBe('Quản trị hệ thống');
    expect(getRoleSummary('MANAGER')).toBe('Quản lý vận hành');
    expect(getRoleSummary('EMPLOYEE')).toBe('Nhân viên');
  });
});
