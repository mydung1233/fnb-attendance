import type { AppRole } from '@/src/auth/rbac';
import { supabase } from '@/src/lib/supabase';
import { addDays, businessDate, businessMidnight } from '@/src/phase3/dates';
import { attendanceMonthRange, type AttendanceRecord, type AttendanceRow } from './history';
import { missedCheckout } from './checkout';

const PAGE_SIZE = 100;
type EmployeeLabel = { user_id: string; full_name: string | null; employee_code: string };

async function loadLabels<T>(
  ids: string[],
  read: (batch: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
  label: (row: T) => [string, string],
) {
  const labels = new Map<string, string>();
  for (let start = 0; start < ids.length; start += PAGE_SIZE) {
    const { data, error } = await read(ids.slice(start, start + PAGE_SIZE));
    if (error) throw error;
    for (const row of data ?? []) labels.set(...label(row));
  }
  return labels;
}

export async function listAttendanceHistory(month: string, role: AppRole, uid: string): Promise<AttendanceRecord[]> {
  const { start, end } = attendanceMonthRange(month);
  const rows = new Map<string, AttendanceRow>();
  let offset = 0;
  // Left embedding preserves a visible session when schedule RLS hides the related row.
  for (;;) {
    let query = supabase.from('attendance_sessions').select(
      'schedule_id,employee_id,branch_id,state,checked_in_at,checked_out_at,checkout_deadline_at,check_in_timing,check_out_timing,' +
      'schedule:work_schedules(work_date,shift_name_snapshot,scheduled_start_at,scheduled_end_at,department_id_snapshot)',
    ).gte('checked_in_at', businessMidnight(addDays(start.slice(0,10), -1)))
      .lt('checked_in_at', businessMidnight(addDays(end.slice(0,10), 1)));
    if (role === 'EMPLOYEE') query = query.eq('employee_id', uid);
    const { data, error } = await query.order('checked_in_at', { ascending: false })
      .order('schedule_id').range(offset, offset + PAGE_SIZE - 1).returns<AttendanceRow[]>();
    if (error) throw error;
    if (!data?.length) break;
    // The check-in window can cross a month boundary in either direction.
    for (const row of data) {
      const day = row.schedule?.work_date ?? businessDate(new Date(row.schedule?.scheduled_start_at ?? row.checked_in_at));
      if (day.slice(0, 7) === month) rows.set(row.schedule_id, row);
    }
    offset += data.length;
  }

  const visible = [...rows.values()];
  const [branches, employees] = await Promise.all([
    loadLabels([...new Set(visible.map((row) => row.branch_id))],
      (ids) => supabase.from('branches').select('id,name').in('id', ids),
      (row) => [row.id, row.name]),
    loadLabels(role === 'EMPLOYEE' ? [] : [...new Set(visible.map((row) => row.employee_id))],
      async (ids) => {
        const { data, error } = await supabase.rpc('list_employee_directory')
          .select('user_id,full_name,employee_code').in('user_id', ids);
        return { data: data as EmployeeLabel[] | null, error };
      },
      (row) => [row.user_id, row.full_name ? row.full_name + ' · ' + row.employee_code : row.employee_code]),
  ]);

  const now = Date.now();
  return visible.map((row) => ({
    ...row,
    state: row.state === 'OPEN' && row.checkout_deadline_at &&
      missedCheckout({ ...row, checkout_deadline_at: row.checkout_deadline_at }, now) ? 'MISSING_CHECKOUT' : row.state,
    branchName: branches.get(row.branch_id) ?? 'Chi nhánh · ' + row.branch_id.slice(0, 8),
    employeeName: row.employee_id === uid && role === 'EMPLOYEE' ? 'Tôi'
      : employees.get(row.employee_id) ?? 'Nhân viên · ' + row.employee_id.slice(0, 8),
  }));
}
