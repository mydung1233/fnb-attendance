import { readFileSync } from 'node:fs';
import { adminResetEmployeePassword } from '@/src/phase2/service';
import {
  canResetEmployeePassword,
  generateTemporaryPassword,
  validateAdminResetPassword,
} from '@/src/phase2/validation';

const mockInvoke = jest.fn();

jest.mock('@/src/lib/supabase', () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
    rpc: jest.fn(),
    from: jest.fn(),
  },
}));

beforeEach(() => {
  mockInvoke.mockReset();
});

describe('Admin reset employee password', () => {
  it.each([
    ['ADMIN', 'MANAGER', true],
    ['ADMIN', 'EMPLOYEE', true],
    ['ADMIN', 'ADMIN', false],
    ['MANAGER', 'EMPLOYEE', false],
    ['EMPLOYEE', 'EMPLOYEE', false],
    [undefined, 'EMPLOYEE', false],
    ['ADMIN', undefined, false],
  ] as const)('evaluates permission for caller=%s target=%s -> %s', (role, targetRole, expected) => {
    expect(canResetEmployeePassword(role, targetRole)).toBe(expected);
  });

  it('validates password strength and confirmation', () => {
    expect(validateAdminResetPassword('abc1234', 'abc1234')).toBe('Mật khẩu mới phải có từ 8 đến 128 ký tự.');
    expect(validateAdminResetPassword('a'.repeat(129) + '1', 'a'.repeat(129) + '1'))
      .toBe('Mật khẩu mới phải có từ 8 đến 128 ký tự.');
    expect(validateAdminResetPassword('onlyletters', 'onlyletters'))
      .toBe('Mật khẩu mới phải gồm cả chữ cái và chữ số.');
    expect(validateAdminResetPassword('12345678', '12345678'))
      .toBe('Mật khẩu mới phải gồm cả chữ cái và chữ số.');
    expect(validateAdminResetPassword('Pass1234', 'Pass1235')).toBe('Xác nhận mật khẩu mới không khớp.');
    expect(validateAdminResetPassword('Pass1234', 'Pass1234')).toBeNull();
  });

  it('generates valid temporary passwords without ambiguous characters', () => {
    for (let i = 0; i < 20; i++) {
      const password = generateTemporaryPassword();
      expect(password.length).toBe(10);
      expect(validateAdminResetPassword(password, password)).toBeNull();
      expect(password).not.toMatch(/[0O1lI]/);
    }
  });

  it('invokes admin-reset-password and classifies responses cleanly', async () => {
    mockInvoke.mockResolvedValueOnce({ data: { success: true, userId: 'emp-1' }, error: null });
    await expect(adminResetEmployeePassword('emp-1', 'TempPass9')).resolves.toEqual({ error: null });
    expect(mockInvoke).toHaveBeenCalledWith('admin-reset-password', {
      body: { userId: 'emp-1', newPassword: 'TempPass9' },
    });

    mockInvoke.mockResolvedValueOnce({
      data: null,
      error: {
        name: 'FunctionsHttpError',
        context: {
          status: 403,
          json: async () => ({ error: 'Chỉ quản trị viên (ADMIN) mới có quyền đặt lại mật khẩu.' }),
        },
      },
    });
    await expect(adminResetEmployeePassword('emp-1', 'TempPass9')).resolves.toEqual({
      error: { message: 'Chỉ quản trị viên (ADMIN) mới có quyền đặt lại mật khẩu.' },
    });

    mockInvoke.mockResolvedValueOnce({
      data: null,
      error: { name: 'FunctionsHttpError', context: { status: 404 } },
    });
    await expect(adminResetEmployeePassword('emp-1', 'TempPass9')).resolves.toEqual({
      error: { message: 'Chức năng đặt lại mật khẩu chưa được triển khai trên máy chủ (admin-reset-password).' },
    });
  });

  it('enforces ADMIN, role scope, no-store, and zero password logging in Edge Function source', () => {
    const fn = readFileSync('supabase/functions/admin-reset-password/index.ts', 'utf8');
    expect(fn).toContain('admin.auth.getUser(token)');
    expect(fn).toContain("callerProfile?.role !== 'ADMIN'");
    expect(fn).toContain('userId === callerData.user.id');
    expect(fn).toContain("targetProfile.role !== 'MANAGER' && targetProfile.role !== 'EMPLOYEE'");
    expect(fn).toContain('admin.auth.admin.updateUserById(userId, { password: newPassword })');
    expect(fn).toContain("'Cache-Control': 'no-store'");
    expect(fn).not.toMatch(/console\.(log|info|warn|error)\([^)]*newPassword/);
  });
});
