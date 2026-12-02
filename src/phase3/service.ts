import { supabase } from '@/src/lib/supabase';
import { listBranches, listEmployees } from '@/src/phase2/service';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import type { AppRole } from '@/src/auth/rbac';
import { businessDate, isWorkDate } from './dates';
import type { BulkScheduleEntry, ScheduleValidity, Shift, ShiftCreateInput, ShiftUpdateInput, WorkSchedule, WorkScheduleCreateInput, WorkScheduleStatus, WorkScheduleUpdateInput } from './types';

type BackendError = { code?: string; details?: string; status?: number };
const messages: Record<string, string> = {
  '23P01': 'Nhân viên đã có ca trùng giờ.',
  '23505': 'Mã ca hoặc cặp nhân viên và ngày bị trùng.',
  '23514': 'Dữ liệu không hợp lệ hoặc đối tượng đã ngừng hoạt động.',
  '42501': 'Bạn không có quyền hoặc nhân viên không thuộc chi nhánh.',
  '22023': 'Dữ liệu hoặc thời điểm phân lịch không hợp lệ.',
  '40001': 'Dữ liệu vừa thay đổi. Hãy kiểm tra lại rồi thử lại.',
  PGRST301: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  PGRST303: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  '401': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  '403': 'Bạn không có quyền thực hiện thao tác này.',
};

export class SchedulingError extends Error {
  readonly entry?: Pick<BulkScheduleEntry, 'employee_id' | 'work_date'>;
  readonly uncertain: boolean;
  readonly concurrent: boolean;

  constructor(error: BackendError, status?: number) {
    const http = status ?? error.status;
    const message = messages[error.code ?? ''] ?? messages[String(http)];
    const uncertain = !message && (http === undefined || http === 0 || http >= 500);
    super(message ??
      (uncertain ? 'Lỗi kết nối hoặc máy chủ. Hãy kiểm tra dữ liệu trước khi thử lại.' : 'Không thể hoàn tất thao tác.'));
    this.uncertain = uncertain;
    this.concurrent = error.code === '40001';
    try {
      const detail = JSON.parse(error.details ?? '');
      if (/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(detail?.employee_id) &&
          typeof detail.work_date === 'string' && isWorkDate(detail.work_date)) {
        this.entry = { employee_id: detail.employee_id, work_date: detail.work_date };
      }
    } catch { /* Responses without structured entry information need no extra label. */ }
  }
}

function unwrap<T>({ data, error, status }: { data: T; error: BackendError | null; status?: number }): T {
  if (error) throw new SchedulingError(error, status);
  return data;
}

async function pages<T>(fetch: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: BackendError | null; status?: number }>) {
  const result: T[] = [];
  const size = 500;
  for (let start = 0; ; start += size) {
    const rows = unwrap(await fetch(start, start + size - 1)) ?? [];
    result.push(...rows);
    if (rows.length < size) return result;
  }
}

export async function managementBranches(role: AppRole) {
  if (role === 'EMPLOYEE') return [];
  const branches = unwrap(await listBranches()) ?? [];
  if (role === 'ADMIN') return branches;
  const active = branches.filter((branch) => branch.is_active);
  const permitted = await Promise.all(active.map(async (branch) =>
    unwrap(await supabase.rpc('phase3_can_manage_branch', { requested_branch_id: branch.id })) === true));
  return active.filter((_, index) => permitted[index]);
}

export async function schedulingEmployees(branchId: string) {
  const [employees, assignments] = await Promise.all([
    pages((start, end) => listEmployees({}, { start, end })), pages((start, end) => supabase.from('branch_assignments').select('user_id')
      .eq('branch_id', branchId).is('ended_at', null).lte('assigned_at', businessDate()).order('user_id').range(start, end)),
  ]);
  const eligibleIds = new Set(assignments.map((row) => row.user_id));
  return { employees, eligible: employees.filter((row: EmployeeDirectoryRow) => row.is_active && eligibleIds.has(row.user_id)) };
}

export function listShifts(branchId?: string, active?: boolean): Promise<Shift[]> {
  return pages((start, end) => {
    let query = supabase.from('shifts').select('*').order('code').order('id');
    if (branchId) query = query.eq('branch_id', branchId);
    if (active !== undefined) query = query.eq('is_active', active);
    return query.range(start, end);
  });
}

function shiftArgs(input: ShiftUpdateInput | ShiftCreateInput) {
  return {
    requested_code: input.code.trim().toUpperCase(), requested_name: input.name.trim(),
    requested_start_time: input.start_time, requested_end_time: input.end_time, requested_break_minutes: input.break_minutes,
  };
}

export async function createShift(input: ShiftCreateInput): Promise<string> {
  return unwrap(await supabase.rpc('phase3_shift_create', { ...shiftArgs(input), requested_branch_id: input.branch_id }));
}
export async function updateShift(input: ShiftUpdateInput): Promise<void> {
  unwrap(await supabase.rpc('phase3_shift_update', { ...shiftArgs(input), requested_shift_id: input.id }));
}
export async function setShiftActive(id: string, active: boolean): Promise<void> {
  unwrap(await supabase.rpc('phase3_shift_set_active', { requested_shift_id: id, requested_is_active: active }));
}

export function listSchedules(filters: { start: string; end: string; branchId?: string; employeeId?: string; status?: WorkScheduleStatus }): Promise<WorkSchedule[]> {
  return pages((start, end) => {
    let query = supabase.from('work_schedules').select('*').gte('work_date', filters.start).lte('work_date', filters.end)
      .order('scheduled_start_at').order('id');
    if (filters.branchId) query = query.eq('branch_id', filters.branchId);
    if (filters.employeeId) query = query.eq('employee_id', filters.employeeId);
    if (filters.status) query = query.eq('status', filters.status);
    return query.range(start, end);
  });
}

function scheduleArgs(input: WorkScheduleCreateInput) {
  return {
    requested_branch_id: input.branch_id, requested_employee_id: input.employee_id, requested_shift_id: input.shift_id,
    requested_work_date: input.work_date, requested_note: input.note?.trim() || null,
  };
}

export async function createSchedule(input: WorkScheduleCreateInput): Promise<string> {
  return unwrap(await supabase.rpc('phase3_work_schedule_create', scheduleArgs(input)));
}
export async function updateSchedule(input: WorkScheduleUpdateInput): Promise<void> {
  unwrap(await supabase.rpc('phase3_work_schedule_update', { ...scheduleArgs(input), requested_schedule_id: input.id }));
}
export async function bulkCreateSchedules(branchId: string, shiftId: string, entries: BulkScheduleEntry[]): Promise<number> {
  return unwrap(await supabase.rpc('phase3_work_schedule_bulk_create', {
    requested_branch_id: branchId, requested_shift_id: shiftId, requested_entries: entries,
  }));
}
export async function cancelSchedule(id: string, reason: string): Promise<void> {
  unwrap(await supabase.rpc('phase3_work_schedule_cancel', { requested_schedule_id: id, requested_cancel_reason: reason.trim() }));
}
export function listValidity(): Promise<ScheduleValidity[]> {
  return pages((start, end) => supabase.rpc('phase3_list_schedule_validity').order('schedule_id').range(start, end));
}
