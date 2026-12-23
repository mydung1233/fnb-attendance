import { matchesAttendance, attendanceActions, attendanceBlock, attendanceDays, attendanceEmployees } from '@/src/hrm/attendanceWeek';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import type { WorkSchedule } from '@/src/phase3/types';
import { summarizeTimesheet, buildTimesheet } from '@/src/phase5/timesheet';

jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));

const shift = {
  id: 'night', employee_id: 'employee', branch_id: 'branch', department_id_snapshot: 'kitchen',
  work_date: '2026-12-09', status: 'SCHEDULED', shift_name_snapshot: 'Ca đêm', break_minutes_snapshot: 30,
  scheduled_start_at: '2026-12-09T22:00:00+07:00', scheduled_end_at: '2026-12-10T06:00:00+07:00',
} as WorkSchedule;
const start = Date.parse(shift.scheduled_start_at);
const end = Date.parse(shift.scheduled_end_at);
const session = {
  schedule_id: shift.id, state: 'OPEN' as const, checked_in_at: shift.scheduled_start_at, checked_out_at: null,
  checkout_deadline_at: '2026-12-10T08:00:00+07:00',
};
const people = [
  { user_id: shift.employee_id, full_name: 'Nguyễn Văn An', employee_code: 'NV01', department_id: 'kitchen' },
  { user_id: 'empty', full_name: 'Trần Văn Bình', employee_code: 'NV02', department_id: 'kitchen' },
  { user_id: 'outside', full_name: 'Ngoài chi nhánh', employee_code: 'NV03', department_id: 'office' },
] as EmployeeDirectoryRow[];

test('shows Monday through Sunday and navigates the week across month boundaries', () => {
  expect(attendanceDays('2026-12-03')).toEqual([
    '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
  ]);
  expect(attendanceDays('2026-12-07')[6]).toBe('2026-12-13');
});

test('keeps scoped employees without shifts and multiple same-day shifts with department and code filters', () => {
  const rows = buildTimesheet([shift, { ...shift, id: 'extra' }], [], []);
  const scope = new Set(['employee', 'empty']);
  const visible = attendanceEmployees(people, scope, rows, 'kitchen', '');
  expect(visible.map(person => [person.code, person.rows.length]).sort()).toEqual([['NV01', 2], ['NV02', 0]]);
  expect(attendanceEmployees(people, scope, rows, 'office', '')).toEqual([]);
  expect(attendanceEmployees(people, scope, rows, '', 'nv02').map(person => person.id)).toEqual(['empty']);
});

test('maps overnight, missing, pending, overtime and approved supplemental blocks', () => {
  const [scheduled] = buildTimesheet([shift], [], []);
  expect(attendanceBlock(scheduled, start - 1)).toMatchObject({ state: 'upcoming', period: '22:00 – 06:00 (+1)' });
  expect(attendanceBlock(scheduled, end)).toMatchObject({ state: 'missing', label: 'Chờ xác nhận' });
  const [open] = buildTimesheet([shift], [session], []);
  expect(attendanceBlock(open, end)).toMatchObject({ state: 'working' });
  expect(attendanceBlock(open, Date.parse(session.checkout_deadline_at) + 1)).toMatchObject({ state: 'missing', label: 'Thiếu Check-out' });
  const [pending] = buildTimesheet([shift], [session], [
    { kind: 'ADJUSTMENT', schedule_id: shift.id, supplemental_type: 'MISSING_OUT', status: 'PENDING',
      proposed_in: shift.scheduled_start_at, proposed_out: shift.scheduled_end_at },
  ]);
  expect(attendanceBlock(pending, end).state).toBe('pending');
  expect(pending.minutes).toBe(0);
  const [completed] = buildTimesheet([shift], [{ ...session, state: 'COMPLETED', check_out_timing: 'LATE_OUT',
    checked_out_at: '2026-12-10T06:15:00+07:00' }], [
    { kind: 'ADJUSTMENT', schedule_id: shift.id, supplemental_type: 'OVERTIME',
      proposed_in: '2026-12-10T06:00:00+07:00', proposed_out: '2026-12-10T07:00:00+07:00' },
  ]);
  expect(attendanceBlock(completed, end)).toMatchObject({ state: 'onTime', label: 'Đúng giờ', icons: [{ label: 'Tăng ca' }] });
  expect(completed.minutes).toBe(510);
  const [supplemental] = buildTimesheet([], [], [], [{ id: 'request', employee_id: 'employee', branch_id: 'branch',
    department_id_snapshot: 'kitchen', work_date: shift.work_date, proposed_in: shift.scheduled_start_at,
    proposed_out: shift.scheduled_end_at }]);
  expect(attendanceBlock(supplemental, end)).toMatchObject({ label: 'Ca làm việc bổ sung', period: '22:00 – 06:00 (+1)' });
  expect(supplemental.session).toBeUndefined();
});

test('gates correction and soft cancellation actions without proxy attendance or removal of protected shifts', () => {
  const [row] = buildTimesheet([shift], [], []);
  expect(attendanceActions(row, 'employee', true, new Set(), start - 1)).toEqual({ supplement: false, cancel: true });
  expect(attendanceActions(row, 'employee', true, new Set([shift.id]), start - 1).cancel).toBe(false);
  expect(attendanceActions(row, 'employee', true, new Set(), end)).toEqual({ supplement: true, cancel: false });
  expect(attendanceActions(row, 'employee', false, new Set(), end).supplement).toBe(false);
  expect(attendanceActions(row, 'another', true, new Set(), end).supplement).toBe(false);
});

test('only explicit absences count and leave or valid corrections take precedence', () => {
  const [row] = buildTimesheet([shift], [], [], [], [], [], [], [{
    schedule_id: shift.id, resolved: true, absent: true, eligible: false, can_cancel: true,
    token: 'v1', reason: 'Không đến', actor: 'Manager', confirmed_at: null,
  }]);
  expect(attendanceBlock(row, end).label).toBe('Vắng không phép');
  expect(matchesAttendance(row, 'needs', end)).toBe(false);
  expect(matchesAttendance(row, 'ABSENT', end)).toBe(true);
  expect(summarizeTimesheet([row], end)).toMatchObject({ absent: 1, missingBoth: 0, credited: 0 });
  expect(matchesAttendance({ ...row, leave: true }, 'LEAVE', end)).toBe(true);
  expect(matchesAttendance({ ...row, start: shift.scheduled_start_at, end: shift.scheduled_end_at }, 'COMPLETED', end)).toBe(true);
  expect(matchesAttendance({ ...row, zero: undefined }, 'needs', end)).toBe(true);
  expect(matchesAttendance({ ...row, zero: undefined }, 'needs', start)).toBe(false);
});
