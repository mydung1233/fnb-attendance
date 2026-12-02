import { businessDate, addDays, formatInstant, shiftDuration, shiftPreview, weekStart } from '@/src/phase3/dates';
import { buildBulkEntries, canEditSchedule, refreshesSnapshot, scopedBranchId, validateReason, validateSchedule, validateShift } from '@/src/phase3/validation';
import { Snapshot } from '@/src/components/scheduling/Snapshot';
import type { Shift, WorkSchedule } from '@/src/phase3/types';

const shift = {
  id: 'shift', branch_id: 'a', code: ' N1 ', name: ' Ca tối ', start_time: '22:00', end_time: '06:00',
  break_minutes: 30, is_active: true,
} as Shift;
const schedule = {
  id: 'schedule', employee_id: 'employee', branch_id: 'a', shift_id: 'shift', work_date: '2030-12-24',
  scheduled_start_at: '2030-12-24T15:00:00Z', scheduled_end_at: '2030-12-24T23:00:00Z',
  shift_code_snapshot: 'OLD', shift_name_snapshot: 'Ca trước', break_minutes_snapshot: 15,
  status: 'SCHEDULED', note: null,
} as WorkSchedule;
const before = Date.parse('2030-12-24T14:59:59Z');

test('uses Vietnam dates at 17:00 UTC and formats server timestamps in Vietnam', () => {
  expect(businessDate(new Date('2026-12-31T16:59:59Z'))).toBe('2026-12-31');
  expect(businessDate(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
  expect(formatInstant(schedule.scheduled_end_at)).toContain('06:00');
});

test('navigates Monday-based weeks across month and year boundaries', () => {
  expect(weekStart('2027-01-03')).toBe('2026-12-28');
  expect(addDays(weekStart('2027-01-03'), 7)).toBe('2027-01-04');
  expect(addDays(weekStart('2028-03-01'), 6)).toBe('2028-03-05');
});

test('validates shift time, overnight duration, breaks and trimmed fields', () => {
  expect(shiftDuration('22:00', '06:00')).toBe(480);
  expect(shiftPreview('2026-12-31', '22:00', '06:00')).toEqual({
    startAt: Date.parse('2026-12-31T15:00:00Z'), endDate: '2027-01-01',
  });
  expect(validateShift(shift)).toBeNull();
  for (const invalid of [
    { start_time: '24:00' }, { end_time: '22:00' }, { break_minutes: -1 }, { break_minutes: 480 },
    { break_minutes: 1.5 }, { code: ' ' }, { code: 'x'.repeat(33) }, { name: ' ' }, { name: 'x'.repeat(121) },
  ]) expect(validateShift({ ...shift, ...invalid })).toBeTruthy();
});

test('validates dates, start cutoffs, branch and notes and preserves note/employee edits', () => {
  expect(validateSchedule(schedule, shift, undefined, before)).toBeNull();
  expect(validateSchedule({ ...schedule, branch_id: 'b' }, shift, undefined, before)).toBeTruthy();
  expect(validateSchedule({ ...schedule, work_date: '2030-02-30' }, shift, undefined, before)).toBeTruthy();
  expect(validateSchedule({ ...schedule, note: 'x'.repeat(501) }, shift, undefined, before)).toBeTruthy();
  expect(validateSchedule(schedule, shift, undefined, before + 1000)).toBeTruthy();
  for (const change of [{ note: 'new' }, { employee_id: 'other' }]) {
    expect(refreshesSnapshot({ ...schedule, ...change }, schedule)).toBe(false);
    expect(validateSchedule({ ...schedule, ...change }, undefined, schedule, before)).toBeNull();
  }
  expect(refreshesSnapshot({ ...schedule, work_date: '2030-12-25' }, schedule)).toBe(true);
  expect(validateSchedule({ ...schedule, work_date: '2030-12-25' }, { ...shift, is_active: false }, schedule, before)).toBeTruthy();
  expect(canEditSchedule({ ...schedule, status: 'CANCELLED' }, before)).toBe(false);
});

test('builds unique combinations and caps a single atomic batch at 200', () => {
  expect(buildBulkEntries(['a', 'b', 'a'], ['2030-12-02', '2030-12-01', '2030-12-02'], ' x ')).toEqual([
    { employee_id: 'a', work_date: '2030-12-01', note: 'x' },
    { employee_id: 'a', work_date: '2030-12-02', note: 'x' },
    { employee_id: 'b', work_date: '2030-12-01', note: 'x' },
    { employee_id: 'b', work_date: '2030-12-02', note: 'x' },
  ]);
  const employees = Array.from({ length: 200 }, (_, index) => String(index));
  expect(buildBulkEntries(employees, ['2030-12-01'], '')).toHaveLength(200);
  expect(() => buildBulkEntries(employees, ['2030-12-01', '2030-12-02'], '')).toThrow('200');
  expect(() => buildBulkEntries([], ['2030-12-01'], '')).toThrow();
});

test('resolves branch selection without allowing a manager to override scope', () => {
  expect(scopedBranchId('ADMIN', ['a', 'b'], 'b')).toBe('b');
  expect(scopedBranchId('MANAGER', ['a'], 'b')).toBe('a');
  expect(scopedBranchId('MANAGER', [], 'b')).toBe('');
  expect(scopedBranchId('MANAGER', ['a', 'b'], 'b')).toBe('');
  expect(scopedBranchId('EMPLOYEE', ['a'], 'a')).toBe('');
});

test('requires a trimmed cancellation reason within the length limit', () => {
  expect(validateReason('  lý do  ')).toBeNull();
  expect(validateReason('   ')).toBeTruthy();
  expect(validateReason('x'.repeat(500))).toBeNull();
  expect(validateReason('x'.repeat(501))).toBeTruthy();
});

test('renders stored code, name, break and timestamps on schedule cards', () => {
  const rendered = JSON.stringify(Snapshot({ row: schedule }));
  expect(rendered).toContain('OLD');
  expect(rendered).toContain('Ca trước');
  expect(rendered).toContain('22:00');
  expect(rendered).toContain('06:00');
  expect(rendered).toContain('Nghỉ ');
  expect(rendered).toContain('15');
  expect(rendered).not.toContain(shift.name);
});
