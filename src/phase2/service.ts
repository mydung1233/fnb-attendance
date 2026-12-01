import { supabase } from '@/src/lib/supabase';
import type { Branch, EmployeeDirectoryRow, EmploymentType } from '@/src/phase2/types';

export async function listBranches() {
  return supabase.from('branches').select('id, branch_code, name, address, latitude, longitude, attendance_radius_m, is_active').order('branch_code');
}

export async function createBranch(input: Omit<Branch, 'id' | 'is_active'>) {
  return supabase.from('branches').insert(input).select().single();
}

export async function updateBranch(id: string, input: Partial<Pick<Branch, 'name' | 'address' | 'latitude' | 'longitude' | 'attendance_radius_m' | 'is_active'>>) {
  return supabase.from('branches').update(input).eq('id', id).select().single();
}

export async function listEmployees(filters: { searchText?: string; branchId?: string; role?: EmployeeDirectoryRow['role']; employmentType?: EmploymentType; active?: boolean; userId?: string } = {}) {
  const result = await supabase.rpc('list_employee_directory', {
    search_text: filters.searchText || null,
    branch_filter: filters.branchId || null,
    role_filter: filters.role || null,
    employment_type_filter: filters.employmentType || null,
    active_filter: filters.active ?? null,
    user_filter: filters.userId || null,
  });
  return result as { data: EmployeeDirectoryRow[] | null; error: typeof result.error };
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
}) {
  return supabase.functions.invoke('admin-create-employee', { body: input });
}

export async function assignEmployeeToBranch(userId: string, branchId: string) {
  return supabase.rpc('admin_assign_user_to_branch', { requested_user_id: userId, requested_branch_id: branchId });
}
