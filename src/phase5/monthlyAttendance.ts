import { matchesAttendance } from '../hrm/attendanceWeek';
import { attendanceState, effectiveAttendanceTiming, summarizeTimesheet, type Labels, type TimesheetRow } from './timesheet';

export function monthlyGroups(rows: TimesheetRow[], labels: Labels, now: number) {
  const byEmployee = new Map<string, TimesheetRow[]>();
  for (const row of rows) {
    const id = row.schedule.employee_id;
    const group = byEmployee.get(id);
    if (group) group.push(row);
    else byEmployee.set(id, [row]);
  }
  return Array.from(byEmployee, ([id, shifts]) => {
    shifts.sort((a, b) => b.schedule.work_date.localeCompare(a.schedule.work_date)
      || Date.parse(a.schedule.scheduled_start_at) - Date.parse(b.schedule.scheduled_start_at));
    const code = labels.employeeCodes?.get(id) ?? '';
    return { id, code, name: labels.employees.get(id) || code || id.slice(0, 8), shifts,
      needs: shifts.filter(row => matchesAttendance(row, 'needs', now)).length,
      totals: summarizeTimesheet(shifts, now) };
  }).sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }) || a.name.localeCompare(b.name, 'vi'));
}

export function monthlyStatus(row: TimesheetRow, now: number) {
  const state = attendanceState(row, now);
  if (state === 'ABSENT') return 'Vắng không phép';
  if (state === 'ZERO' || row.status === 'Đã xác nhận không tính công') return 'Không tính công';
  if (state === 'LEAVE') return 'Nghỉ có phép';
  if (row.pendingSupplement && !row.closing) return 'Chờ xác nhận';
  if (state === 'MISSING_IN') return 'Thiếu giờ vào';
  if (state === 'MISSING_OUT') return 'Thiếu giờ ra';
  if (state !== 'COMPLETED') return row.status.split(' · ')[0];
  if (row.adjustment || row.requestId || row.supplementalMinutes) return 'Đã bổ sung';
  const timing = effectiveAttendanceTiming(row, now);
  return timing.late ? 'Đi muộn' : timing.early ? 'Về sớm' : 'Hoàn tất';
}
