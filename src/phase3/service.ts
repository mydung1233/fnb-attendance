import { supabase } from '@/src/lib/supabase';
import { listBranches, listEmployees } from '@/src/phase2/service';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import type { AppRole } from '@/src/auth/rbac';
import { addDays, businessDate, businessMidnight, isWorkDate } from './dates';
import type { BulkScheduleEntry, PersonalSchedule, ScheduleValidity, Shift, ShiftCreateInput, ShiftUpdateInput, WorkSchedule, WorkScheduleCreateInput, WorkScheduleStatus, WorkScheduleUpdateInput } from './types';

type BackendError = { code?: string; details?: string; status?: number; message?: string };
const messages: Record<string, string> = {
  FN001: 'Không thể xếp ca trước ngày bắt đầu làm việc của nhân viên.',
  '55000': 'Bảng công tháng này đã chốt. Quản trị viên cần mở khóa trước khi thay đổi.',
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

  constructor(error: BackendError, status?: number, displayMessage?: string) {
    const http = status ?? error.status;
    const message = error.message === 'SHIFT_DEPARTMENT_INELIGIBLE' ? 'Bộ phận của nhân viên không đủ điều kiện cho ca này.'
      : error.message === 'DEPARTMENT_INACTIVE' ? 'Bộ phận đã ngừng hoạt động hoặc không tồn tại.'
        : error.message === 'AVAILABILITY_PERIOD_CLOSED' ? 'Đã hết hạn đăng ký lịch rảnh. Tuần đăng ký đã được khóa.'
          : error.message === 'Invalid or unavailable shift template' ? 'Ca đã bắt đầu, mẫu ca đã ngừng hoặc dữ liệu lịch rảnh không còn hợp lệ.'
        : messages[error.code ?? ''] ?? messages[String(http)];
    const uncertain = !message && (http === undefined || http === 0 || http >= 500);
    super(displayMessage ?? message ??
      (uncertain ? 'Lỗi kết nối hoặc máy chủ. Hãy kiểm tra dữ liệu trước khi thử lại.' : 'Không thể hoàn tất thao tác.'));
    this.uncertain = uncertain;
    this.concurrent = error.code === '40001' || error.message === 'AVAILABILITY_PERIOD_CLOSED';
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

export async function schedulingEmployees(branchId: string, date = businessDate()) {
  const [employees, assignments] = await Promise.all([
    pages((start, end) => listEmployees({}, { start, end })), pages((start, end) => supabase.from('branch_assignments').select('user_id')
      .eq('branch_id', branchId).is('ended_at', null).lte('assigned_at', date).order('user_id').range(start, end)),
  ]);
  const eligibleIds = new Set(assignments.map((row) => row.user_id));
  return { employees, eligible: employees.filter((row: EmployeeDirectoryRow) => row.is_active && eligibleIds.has(row.user_id)) };
}

export async function resolveBranchActorLabels(branchId: string, userIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (!unique.length) return new Map();
  const labels = new Map<string, string>();
  for (let offset = 0; offset < unique.length; offset += 500) {
    const batch = unique.slice(offset, offset + 500);
    const { data, error, status } = await supabase.rpc('phase3_branch_actor_labels', {
      p_branch: branchId,
      p_user_ids: batch,
    });
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') return new Map();
      throw new SchedulingError(error, status);
    }
    for (const row of (data ?? []) as { user_id: string; full_name: string | null; employee_code: string | null }[]) {
      const label = [row.full_name, row.employee_code].filter(Boolean).join(' · ');
      if (label) labels.set(row.user_id, label);
    }
  }
  return labels;
}

export async function listShifts(branchId?: string, active?: boolean): Promise<Shift[]> {
  const rows = await pages<Shift & { shift_departments: { department_id: string }[] }>((start, end) => {
    let query = supabase.from('shifts').select('*,shift_departments(department_id)').order('code').order('id');
    if (branchId) query = query.eq('branch_id', branchId);
    if (active !== undefined) query = query.eq('is_active', active);
    return query.range(start, end);
  });
  return rows.map(({ shift_departments, ...shift }) => ({ ...shift, department_ids: shift_departments.map(item => item.department_id) }));
}

function shiftArgs(input: ShiftUpdateInput | ShiftCreateInput) {
  return {
    requested_code: input.code.trim().toUpperCase(), requested_name: input.name.trim(),
    requested_start_time: input.start_time, requested_end_time: input.end_time, requested_break_minutes: input.break_minutes,
  };
}

async function saveShiftDepartments(input: ShiftCreateInput | ShiftUpdateInput, branch: string | null, id: string | null) {
  const args = shiftArgs(input);
  const timed = input.break_offset !== undefined;
  return unwrap(await supabase.rpc(timed ? 'phase3_shift_save_with_break' : 'phase3_shift_save_with_departments', {
    ...(timed ? { p_offset: input.break_offset, p_paid: !!input.break_paid } : {}),
    p_branch: branch, p_shift: id, p_code: args.requested_code, p_name: args.requested_name,
    p_start: args.requested_start_time, p_end: args.requested_end_time,
    p_break: args.requested_break_minutes, p_departments: input.department_ids ?? [],
  }));
}
export async function createShift(input: ShiftCreateInput): Promise<string> {
  if (input.department_ids || input.break_offset !== undefined) return saveShiftDepartments(input, input.branch_id, null);
  return unwrap(await supabase.rpc('phase3_shift_create', { ...shiftArgs(input), requested_branch_id: input.branch_id }));
}
export async function updateShift(input: ShiftUpdateInput): Promise<void> {
  if (input.department_ids || input.break_offset !== undefined) { await saveShiftDepartments(input, null, input.id); return; }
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

export async function createSchedule(input: WorkScheduleCreateInput, expectedShiftVersion?: string): Promise<string> {
  if (expectedShiftVersion) {
    const checked = await supabase.rpc('phase3_work_schedule_create_checked', {
      ...scheduleArgs(input),
      requested_shift_version: expectedShiftVersion,
    });
    if (!checked.error) return checked.data as string;
    if (checked.error.code !== 'PGRST202' && checked.error.code !== '42883') {
      if (checked.error.code === '40001' || checked.error.message === 'Schedule template changed') {
        throw new SchedulingError(checked.error, checked.status, 'Mẫu ca đã thay đổi trong lúc thao tác. Vui lòng tải lại và kiểm tra khung giờ trước khi lưu.');
      }
      throw new SchedulingError(checked.error, checked.status);
    }
  }
  return unwrap(await supabase.rpc('phase3_work_schedule_create', scheduleArgs(input)));
}

export async function readCreatedSchedule(id: string, branchId: string): Promise<WorkSchedule | null> {
  return unwrap(await supabase.from('work_schedules').select('*').eq('id', id).eq('branch_id', branchId).maybeSingle());
}
export async function updateSchedule(input: WorkScheduleUpdateInput): Promise<void> {
  unwrap(await supabase.rpc('phase3_work_schedule_update', { ...scheduleArgs(input), requested_schedule_id: input.id }));
}
export async function bulkCreateSchedules(
  branchId: string,
  shiftId: string,
  entries: BulkScheduleEntry[],
  expectedShiftVersion?: string,
): Promise<number> {
  if (expectedShiftVersion) {
    const checked = await supabase.rpc('phase3_work_schedule_bulk_create_checked', {
      requested_branch_id: branchId,
      requested_shift_id: shiftId,
      requested_shift_version: expectedShiftVersion,
      requested_entries: entries,
    });
    if (!checked.error) return checked.data as number;
    if (checked.error.code !== 'PGRST202' && checked.error.code !== '42883') {
      if (checked.error.code === '40001' || checked.error.message === 'Schedule template changed') {
        throw new SchedulingError(checked.error, checked.status, 'Mẫu ca đã thay đổi trong lúc thao tác. Vui lòng tải lại và kiểm tra khung giờ trước khi lưu.');
      }
      throw new SchedulingError(checked.error, checked.status);
    }
  }
  return unwrap(await supabase.rpc('phase3_work_schedule_bulk_create', {
    requested_branch_id: branchId, requested_shift_id: shiftId, requested_entries: entries,
  }));
}
export async function cancelSchedule(id: string, reason: string): Promise<void> {
  unwrap(await supabase.rpc('phase3_work_schedule_cancel', { requested_schedule_id: id, requested_cancel_reason: reason.trim() }));
}
export async function protectedScheduleIds(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const protectedIds = new Set<string>();
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = ids.slice(offset, offset + 50);
    const [attendance, tasks, requests] = await Promise.all([
      supabase.from('attendance_sessions').select('schedule_id').in('schedule_id', batch),
      supabase.from('shift_tasks').select('schedule_id').in('schedule_id', batch),
      supabase.from('employee_requests').select('schedule_id,counterpart_schedule_id').in('status', ['APPROVED','PENDING'])
        .or('schedule_id.in.(' + batch.join(',') + '),counterpart_schedule_id.in.(' + batch.join(',') + ')'),
    ]);
    for (const row of [...(unwrap(attendance) ?? []), ...(unwrap(tasks) ?? [])]) protectedIds.add(row.schedule_id);
    for (const row of unwrap(requests) ?? []) {
      protectedIds.add(row.schedule_id);
      if (row.counterpart_schedule_id) protectedIds.add(row.counterpart_schedule_id);
    }
  }
  return protectedIds;
}

export async function saveScheduleCell(branch: string, shift: Shift, date: string, expected: WorkSchedule[], add: string[], remove: string[]) {
  const { error, status } = await supabase.rpc('phase3_save_schedule_cell', {
    p_branch: branch, p_shift: shift.id, p_date: date, p_shift_version: shift.updated_at,
    p_expected: expected.map(({ id, employee_id, updated_at }) => ({ id, employee_id, updated_at })),
    p_add: add, p_remove: remove,
  });
  if (error) throw new SchedulingError(error, status, error.message === 'SCHEDULE_CELL_PROTECTED'
    ? 'Không thể bỏ phân ca có chấm công, công việc hoặc yêu cầu đang xử lý hay đã duyệt.' : undefined);
}

export function listValidity(): Promise<ScheduleValidity[]> {
  return pages((start, end) => supabase.rpc('phase3_list_schedule_validity').order('schedule_id').range(start, end));
}

async function personalUid(scopeUid: string) {
  const { data, error } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (error || !uid || uid !== scopeUid) throw new SchedulingError({ status: 401 });
  const employee = unwrap(await supabase.from('employees').select('is_active').eq('user_id', uid).maybeSingle());
  if (!employee?.is_active) throw new SchedulingError({ status: 403 });
  return uid;
}

async function personalCards(rows: WorkSchedule[]): Promise<PersonalSchedule[]> {
  if (!rows.length) return [];
  const [branches, validity] = await Promise.all([
    listBranches().then(unwrap),
    personalValidity(rows.filter(({ status }) => status === 'SCHEDULED').map(({ id }) => id)),
  ]);
  const names = new Map(branches?.map(({ id, name }) => [id, name]));
  const warnings = new Map(validity.map(({ schedule_id, validity_warning }) => [schedule_id, validity_warning]));
  return rows.map((row) => ({
    row,
    branchName: names.get(row.branch_id) ?? 'Chi nhánh không khả dụng',
    warning: warnings.get(row.id) ?? undefined,
  }));
}

async function personalValidity(ids: string[]) {
  const result: ScheduleValidity[] = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = ids.slice(offset, offset + 50);
    const rows: ScheduleValidity[] = unwrap(await supabase.rpc('phase3_list_schedule_validity').in('schedule_id', batch)) ?? [];
    const allowed = new Set(batch);
    result.push(...rows.filter(({ schedule_id }) => allowed.has(schedule_id)));
  }
  return result;
}

export async function listPersonalWeek(scopeUid: string, monday: string) {
  const employeeId = await personalUid(scopeUid);
  return personalCards(await listSchedules({ employeeId, start: monday, end: addDays(monday, 6) }));
}

export async function listPersonalSummary(scopeUid: string, date: string) {
  const uid = await personalUid(scopeUid);
  const end = businessMidnight(addDays(date, 1));
  const [today, future] = await Promise.all([
    pages<WorkSchedule>((start, stop) => supabase.from('work_schedules').select('*').eq('employee_id', uid)
      .lt('scheduled_start_at', end).gt('scheduled_end_at', businessMidnight(date))
      .order('scheduled_start_at').order('id').range(start, stop)),
    supabase.from('work_schedules').select('*').eq('employee_id', uid).eq('status', 'SCHEDULED')
      .gte('scheduled_start_at', end).order('scheduled_start_at').order('id').limit(1),
  ]);
  return personalCards([...today, ...(unwrap(future) ?? [])]);
}
