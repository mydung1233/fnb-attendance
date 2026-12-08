jest.mock('@/src/lib/supabase', () => ({
  supabase: {
    rpc: jest.fn(),
    functions: { invoke: jest.fn() },
  },
}));

import { readFileSync } from 'node:fs';
import { supabase } from '@/src/lib/supabase';
import { createEmployee, listEmployees, updateEmployee } from '@/src/phase2/service';

const mockRpc = supabase.rpc as jest.Mock;
const mockInvoke = supabase.functions.invoke as jest.Mock;
const updateMigration = readFileSync('supabase/migrations/202612010005_phase2_employee_update_rpc.sql', 'utf8');

describe('Phase 2 employee CRUD service contract', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockInvoke.mockReset();
  });

  test('creates a managed employee through the server-only Edge Function', async () => {
    mockInvoke.mockResolvedValue({ data: { userId: 'new-user' }, error: null });
    const input = {
      email: 'employee@example.com',
      password: 'not-recorded-in-tests',
      fullName: 'Employee A',
      employeeCode: 'EMP-A',
      role: 'EMPLOYEE' as const,
      phone: '0900000000',
      employmentType: 'FULL_TIME' as const,
      startDate: '2026-12-01',
      branchId: 'branch-a',
      departmentId: 'department-a',
    };

    await createEmployee(input);

    expect(mockInvoke).toHaveBeenCalledWith('admin-create-employee', { body: input });
  });

  test('reads the protected employee directory with explicit filters', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });

    await listEmployees({ userId: 'employee-a', active: true, departmentId: 'department-a' });

    expect(mockRpc).toHaveBeenCalledWith('list_employee_directory_departments', {
      search_text: null,
      branch_filter: null,
      role_filter: null,
      employment_type_filter: null,
      active_filter: true,
      user_filter: 'employee-a',
      department_filter: 'department-a',
      unassigned_filter: false,
    });
  });

  test('updates full name and employee business data through the ADMIN RPC', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    const input = {
      full_name: 'Employee A Updated',
      phone: '0911111111',
      employment_type: 'PART_TIME' as const,
      start_date: '2026-12-02',
      is_active: true,
      department_id: 'department-a',
    };

    await updateEmployee('employee-a', input);

    expect(mockRpc).toHaveBeenCalledWith('admin_update_employee_record', {
      requested_user_id: 'employee-a',
      requested_full_name: 'Employee A Updated',
      requested_phone: '0911111111',
      requested_employment_type: 'PART_TIME',
      requested_start_date: '2026-12-02',
      requested_is_active: true,
      requested_department_id: 'department-a',
    });
  });

  test('uses the same ADMIN RPC contract to deactivate an employee', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });

    await updateEmployee('employee-a', {
      full_name: 'Employee A',
      phone: null,
      employment_type: 'FULL_TIME',
      start_date: '2026-12-01',
      is_active: false,
    });

    expect(mockRpc.mock.calls[0][1].requested_is_active).toBe(false);
  });

  test('defines the ADMIN-only authorization and authenticated EXECUTE grant', () => {
    expect(updateMigration).toContain("if not public.has_role('ADMIN') then");
    expect(updateMigration).toContain("using errcode = '42501'");
    expect(updateMigration).toContain('from public, anon, authenticated');
    expect(updateMigration).toContain('to authenticated;');
  });

  test('keeps the full-name and employee updates in one RPC transaction', () => {
    expect(updateMigration).toContain('update public.profiles');
    expect(updateMigration).toContain('update public.employees');
    expect(updateMigration.indexOf('update public.profiles')).toBeLessThan(updateMigration.indexOf('update public.employees'));
    expect(updateMigration).toContain('set full_name = trim(requested_full_name)');
    expect(updateMigration).toContain('set phone = nullif(trim(requested_phone), \'\')');
  });

  test('does not provide a client-side path for MANAGER or EMPLOYEE authorization bypass', () => {
    expect(updateMigration).toContain("public.has_role('ADMIN')");
    expect(updateMigration).not.toContain("public.has_role('MANAGER')");
    expect(updateMigration).not.toContain("public.has_role('EMPLOYEE')");
  });
});
