import { unassignedDepartment } from './departments';
import { supabase } from '@/src/lib/supabase';
import type { Branch, EmployeeDirectoryRow, EmploymentType } from '@/src/phase2/types';

export async function listBranches() {
  const result = await supabase.from('branches').select('id, branch_code, name, address, latitude, longitude, attendance_radius_m, is_active, wifi_public_ipv4, wifi_verification_enabled').order('branch_code');
  if (!result.error) return result;
  const legacy = await supabase.from('branches').select('id, branch_code, name, address, latitude, longitude, attendance_radius_m, is_active').order('branch_code');
  if (legacy.error) return result;
  return { ...legacy, data: (legacy.data ?? []).map((branch) => ({ ...branch, wifi_public_ipv4: null, wifi_verification_enabled: false })) };
}

export async function createBranch(input: Omit<Branch, 'id' | 'is_active'>) {
  return supabase.from('branches').insert(input).select().single();
}

export async function updateBranch(id: string, input: Partial<Pick<Branch, 'name' | 'address' | 'latitude' | 'longitude' | 'attendance_radius_m' | 'is_active' | 'wifi_public_ipv4' | 'wifi_verification_enabled'>>) {
  return supabase.from('branches').update(input).eq('id', id).select().single();
}

export async function listEmployees(filters: { searchText?: string; branchId?: string; role?: EmployeeDirectoryRow['role']; employmentType?: EmploymentType; active?: boolean; userId?: string; departmentId?: string } = {}, range?: { start: number; end: number }) {
  const query = supabase.rpc('list_employee_directory_departments', {
    search_text: filters.searchText || null,
    branch_filter: filters.branchId || null,
    role_filter: filters.role || null,
    employment_type_filter: filters.employmentType || null,
    active_filter: filters.active ?? null,
    user_filter: filters.userId || null,
    department_filter: filters.departmentId && filters.departmentId !== unassignedDepartment ? filters.departmentId : null,
    unassigned_filter: filters.departmentId === unassignedDepartment,
  });
  const result = await (range ? query.order('user_id').range(range.start, range.end) : query);
  return result as { data: EmployeeDirectoryRow[] | null; error: typeof result.error; status: number };
}

export async function createEmployee(input: {
  email: string;
  password: string;
  fullName: string;
  employeeCode: string;
  role: 'MANAGER' | 'EMPLOYEE';
  phone?: string;
  employmentType: EmploymentType;
  startDate: string;
  branchId?: string | null;
  departmentId?: string | null;
}) {
  return supabase.functions.invoke('admin-create-employee', { body: input });
}

export async function updateEmployee(userId: string, input: Pick<EmployeeDirectoryRow, 'full_name' | 'phone' | 'employment_type' | 'start_date' | 'is_active' | 'department_id'>) {
  return supabase.rpc('admin_update_employee_record', {
    requested_user_id: userId,
    requested_full_name: input.full_name,
    requested_phone: input.phone,
    requested_employment_type: input.employment_type,
    requested_start_date: input.start_date,
    requested_is_active: input.is_active,
    ...(input.department_id !== undefined ? { requested_department_id: input.department_id } : {}),
  });
}

export async function assignEmployeeToBranch(userId: string, branchId: string) {
  return supabase.rpc('admin_assign_user_to_branch', { requested_user_id: userId, requested_branch_id: branchId });
}

export async function adminResetEmployeePassword(
  userId: string,
  newPassword: string,
): Promise<{ error: { message: string } | null }> {
  const result = await supabase.functions.invoke('admin-reset-password', {
    body: { userId, newPassword },
  });
  if (result.error) {
    const context = (result.error as { context?: unknown }).context;
    let status: number | undefined;
    if (context && typeof context === 'object') {
      const response = context as { status?: number; json?: () => Promise<{ error?: unknown }> };
      status = response.status;
      if (typeof response.json === 'function') {
        try {
          const payload = await response.json();
          if (typeof payload?.error === 'string' && payload.error.trim()) {
            return { error: { message: payload.error } };
          }
        } catch {
          // Ignore malformed error body and fall through to safe status classification.
        }
      }
    }
    const name = (result.error as { name?: string }).name;
    if (status === 404 || name === 'FunctionsFetchError') {
      return {
        error: { message: 'Chức năng đặt lại mật khẩu chưa được triển khai trên máy chủ (admin-reset-password).' },
      };
    }
    return { error: { message: 'Không thể đặt lại mật khẩu. Vui lòng thử lại.' } };
  }
  if (result.data?.success === true) {
    return { error: null };
  }
  return { error: { message: 'Không thể đặt lại mật khẩu. Vui lòng thử lại.' } };
}
