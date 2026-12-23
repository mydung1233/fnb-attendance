import { addDays, businessDate, formatClock, weekStart } from '@/src/phase3/dates';
import { matchesDepartment } from '@/src/phase2/departments';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import { attendanceState, effectiveAttendanceTiming, type TimesheetRow } from '@/src/phase5/timesheet';
import { canEditSchedule } from '@/src/phase3/validation';
import { theme } from '@/src/styles/theme';

const { colors } = theme;

export const attendanceStates = {
  onTime: { label: 'Đúng giờ', backgroundColor: colors.successSoft, color: colors.successText },
  irregular: { label: 'Không đúng giờ', backgroundColor: colors.accentSoft, color: colors.accentText },
  missing: { label: 'Quên chấm công', backgroundColor: colors.dangerSoft, color: colors.dangerText },
  upcoming: { label: 'Chưa đến giờ', backgroundColor: colors.surfaceSubtle, color: colors.muted },
  pending: { label: 'Chờ duyệt', backgroundColor: colors.infoSoft, color: colors.info },
  absent: { label: 'Vắng không phép', backgroundColor: '#fee2e2', color: '#991b1b' },
  zero: { label: 'Đã xác nhận không tính công', backgroundColor: '#e2e8f0', color: '#334155' },
  leave: { label: 'Nghỉ có phép', backgroundColor: colors.warningSoft, color: colors.warningText },
  working: { label: 'Đang làm việc', backgroundColor: '#D4F3E5', color: '#0F514C' },
} as const;

export const attendanceIcons = [
  { name: 'create-outline', label: 'Đã chỉnh sửa' },
  { name: 'time-outline', label: 'Tăng ca' },
  { name: 'calendar-outline', label: 'Ca làm việc bổ sung' },
] as const;

export function attendanceDays(date: string) {
  const monday = weekStart(date);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export function workingPeriod(start: string | null | undefined, end: string | null | undefined) {
  const overnight = start && end && businessDate(new Date(start)) !== businessDate(new Date(end));
  const clock = (value: string | null | undefined) => value ? formatClock(value) : 'Chưa ghi nhận';
  return start || end ? `${clock(start)} – ${clock(end)}${overnight ? ' (+1)' : ''}` : 'Chưa ghi nhận';
}

export function attendanceBlock(row: TimesheetRow, now: number) {
  const { schedule } = row;
  const result = attendanceState(row, now);
  const effective = result === 'COMPLETED';
  const overtimeOnly = !effective && row.correction?.correction_type === 'OVERTIME' && row.overtimeMinutes > 0;
  const timing = effectiveAttendanceTiming(row, now);
  const recordedTimings = [
    timing.late && timing.lateLabel,
    timing.early && 'Ra sớm',
    timing.lateOut && 'Ra muộn',
  ].filter(Boolean).join(' · ');
  const state: keyof typeof attendanceStates = row.leave ? 'leave' : result === 'ABSENT' ? 'absent' : result === 'ZERO' ? 'zero' : row.pendingSupplement && !row.adjustment ? 'pending'
    : effective ? (recordedTimings ? 'irregular' : 'onTime') : overtimeOnly ? 'irregular'
    : result === 'WORKING' ? 'working' : result === 'NOT_STARTED' ? 'upcoming' : 'missing';
  const label = row.requestId ? 'Ca làm việc bổ sung' : row.adjustment && effective ? [row.status, recordedTimings].filter(Boolean).join(' · ') : overtimeOnly ? 'Làm thêm đã duyệt'
    : state === 'missing' ? (result === 'MISSING_BOTH' ? 'Chờ xác nhận'
      : result === 'INVALID' ? 'Giờ không hợp lệ' : result === 'MISSING_OUT' ? 'Thiếu Check-out' : 'Thiếu Check-in')
      : state === 'irregular' ? recordedTimings : attendanceStates[state].label;
  return { state, label,
    period: effective ? workingPeriod(row.start, row.end) : overtimeOnly ? workingPeriod(row.correction?.proposed_in, row.correction?.proposed_out)
      : workingPeriod(schedule.scheduled_start_at, schedule.scheduled_end_at),
    icons: attendanceIcons.filter((_, index) => [!!(row.adjustment || row.correction), row.overtimeMinutes > 0, !!row.requestId][index]),
  };
}

export function attendanceEmployees(directory: Pick<EmployeeDirectoryRow, 'user_id' | 'full_name' | 'employee_code' | 'department_id'>[],
  eligible: Set<string>, rows: TimesheetRow[],
  department: string, search: string) {
  const people = new Map(directory.map(person => [person.user_id, person]));
  const entries = new Map<string, { id: string; name: string; code: string; rows: TimesheetRow[] }>();
  function add(id: string) {
    const person = people.get(id);
    if (!entries.has(id)) entries.set(id, { id, name: person?.full_name || 'Nhân viên', code: person?.employee_code ?? '—', rows: [] });
    return entries.get(id)!;
  }
  for (const person of directory) {
    if (eligible.has(person.user_id) && matchesDepartment(department, person.department_id)) add(person.user_id);
  }
  for (const row of rows) {
    if (matchesDepartment(department, row.schedule.department_id_snapshot)) add(row.schedule.employee_id).rows.push(row);
  }
  const query = search.trim().toLocaleLowerCase('vi');
  return [...entries.values()].filter(person => `${person.name} ${person.code}`.toLocaleLowerCase('vi').includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi') || a.code.localeCompare(b.code));
}

export function attendanceActions(row: TimesheetRow, uid: string, isManager: boolean, protectedIds: Set<string>, now: number) {
  const schedule = row.assignment;
  return {
    supplement: !!schedule && isManager && schedule.employee_id === uid && !row.leave
      && schedule.status === 'SCHEDULED' && Date.parse(schedule.scheduled_end_at) <= now && !row.pendingSupplement && !row.adjustment,
    cancel: !!schedule && !row.session && !row.adjustment && !row.leave && !protectedIds.has(schedule.id)
      && canEditSchedule(schedule, now),
  };
}

export const statusFilters = [
  ['all', 'Tất cả'], ['needs', 'Cần xử lý'], ['MISSING_IN', 'Thiếu Check-in'], ['MISSING_OUT', 'Thiếu Check-out'],
  ['MISSING_BOTH', 'Thiếu cả Check-in và Check-out'], ['ABSENT', 'Vắng không phép'], ['LEAVE', 'Nghỉ có phép'],
  ['late', 'Đi muộn'], ['early', 'Về sớm'], ['COMPLETED', 'Hoàn tất'],
].map(([id, label]) => ({ id, label }));

export function matchesAttendance(row: TimesheetRow, filter: string, now: number) {
  const state = attendanceState(row, now);
  if (filter === 'needs') return !row.closing && (state.startsWith('MISSING') || state === 'INVALID' || !!row.pendingSupplement);
  if (filter === 'late' || filter === 'early') return effectiveAttendanceTiming(row, now)[filter];
  return filter === 'all' || state === filter;
}
