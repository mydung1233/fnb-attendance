import type { AppRole } from '@/src/auth/rbac';
import { businessDate, businessMidnight, formatInstant } from '@/src/phase3/dates';

export const attendanceStates = ['OPEN', 'COMPLETED', 'MISSING_CHECKOUT'] as const;
export type AttendanceState = (typeof attendanceStates)[number];

export type AttendanceRow = {
  schedule_id: string;
  employee_id: string;
  branch_id: string;
  state: AttendanceState;
  checked_in_at: string;
  checked_out_at: string | null;
  checkout_deadline_at?: string;
  check_in_timing: 'EARLY_IN' | 'ON_TIME' | 'LATE_IN';
  check_out_timing: 'EARLY_OUT' | 'ON_TIME' | 'LATE_OUT' | null;
  schedule: {
    work_date?: string;
    department_id_snapshot?: string | null;
    shift_name_snapshot: string;
    scheduled_start_at: string;
    scheduled_end_at: string;
  } | null;
};

export type AttendanceRecord = AttendanceRow & { branchName: string; employeeName: string };
export type HistoryFilters = { departmentId?: string; branchId: string; employeeId: string; state: AttendanceState | '' };

export const stateLabels: Record<AttendanceState, string> = {
  OPEN: 'Đang mở',
  COMPLETED: 'Hoàn tất',
  MISSING_CHECKOUT: 'Thiếu chấm công ra',
};

export const historyScopes: Record<AppRole, string> = {
  ADMIN: 'Tất cả chi nhánh',
  MANAGER: 'Chi nhánh đang được phân quyền',
  EMPLOYEE: 'Chấm công cá nhân',
};

export const canFilterPeople = (role: AppRole) => role !== 'EMPLOYEE';
export const currentAttendanceMonth = (now?: Date) => businessDate(now).slice(0, 7);

export function shiftMonth(month: string, offset: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function attendanceMonthRange(month: string) {
  return {
    start: businessMidnight(month + '-01'),
    end: businessMidnight(shiftMonth(month, 1) + '-01'),
  };
}

export const formatAttendanceMonth = (month: string) => month.slice(5) + '/' + month.slice(0, 4);
export const formatAttendanceTime = (instant: string | null) => instant ? formatInstant(instant) : 'Chưa ghi nhận';

export function scheduledTime(record: AttendanceRow) {
  if (!record.schedule) return 'Không có quyền xem hoặc không tìm thấy lịch ca';
  const { scheduled_start_at, scheduled_end_at } = record.schedule;
  return formatInstant(scheduled_start_at) + ' – ' + formatInstant(scheduled_end_at);
}

export function timingLabels(record: AttendanceRow) {
  const labels = [];
  if (record.check_in_timing === 'LATE_IN') labels.push('Vào muộn');
  if (record.check_out_timing === 'EARLY_OUT') labels.push('Ra sớm');
  return labels;
}

export function filterAttendance(rows: AttendanceRecord[], filters: HistoryFilters) {
  return rows.filter((row) =>
    (!filters.branchId || row.branch_id === filters.branchId)
    && (!filters.employeeId || row.employee_id === filters.employeeId)
    && (!filters.state || row.state === filters.state));
}

export function summarizeAttendance(rows: AttendanceRow[]) {
  const summary = { total: rows.length, OPEN: 0, COMPLETED: 0, MISSING_CHECKOUT: 0, lateIn: 0, earlyOut: 0 };
  for (const row of rows) {
    summary[row.state] += 1;
    if (row.check_in_timing === 'LATE_IN') summary.lateIn += 1;
    if (row.check_out_timing === 'EARLY_OUT') summary.earlyOut += 1;
  }
  return summary;
}

export type HistoryLabels = Pick<AttendanceRecord, 'branch_id' | 'branchName' | 'employee_id' | 'employeeName'>;

export function historyOptions(rows: HistoryLabels[], field: 'branch' | 'employee') {
  const options = new Map(rows.map((row) => field === 'branch'
    ? [row.branch_id, row.branchName]
    : [row.employee_id, row.employeeName]));
  return Array.from(options, ([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
}
