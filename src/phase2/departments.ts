import { supabase } from '@/src/lib/supabase';
import type { Department } from './types';

export async function listDepartments() {
  const { data, error } = await supabase.from('departments').select('id,code,name,description,is_active,created_at,updated_at')
    .order('name').returns<Department[]>();
  if (error) throw error;
  return data;
}

export async function saveDepartment(id: string | undefined, draft: Pick<Department, 'code' | 'name' | 'description' | 'is_active'>) {
  const input = {
    code: draft.code.trim().toUpperCase(),
    name: draft.name.trim(),
    description: draft.description?.trim() || null,
    is_active: draft.is_active,
  };
  const write = id ? supabase.from('departments').update(input).eq('id', id) : supabase.from('departments').insert(input);
  const { error } = await write.select('id').single();
  if (error) throw error;
}

export function departmentOptions(rows: Department[]) {
  return rows.map(row => ({ id: row.id, label: row.name + (row.is_active ? '' : ' · Đã ngừng') }));
}

export const unassignedDepartment = 'unassigned';
export const departmentFilters = (rows: Department[]) => [
  { id: '', label: 'Tất cả bộ phận' }, { id: unassignedDepartment, label: 'Chưa có thông tin bộ phận' }, ...departmentOptions(rows),
];

export function matchesDepartment(filter: string, id?: string | null) {
  return !filter || (filter === unassignedDepartment ? !id : filter === id);
}

export function departmentAllows(eligible: string[] | undefined, departmentId: string | null | undefined, departments: Department[]) {
  return !eligible?.length || (!!departmentId && eligible.includes(departmentId)
    && departments.some(department => department.id === departmentId && department.is_active));
}
