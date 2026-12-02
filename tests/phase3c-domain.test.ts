import { addDays, businessDate, isoWeek, shiftInterval, weekStart } from '@/src/phase3/dates';
import { activeEmployeeCount, canAssignFromShift, groupDailyShifts, groupSchedulesByEmployee, templateGroupKey } from '@/src/phase3/grouping';
import { personalDays, personalSummary, scheduleStatus } from '@/src/phase3/personal';
import type { PersonalSchedule, Shift, WorkSchedule } from '@/src/phase3/types';

const date = '2026-12-03';
const audit = { created_at: '', updated_at: '', created_by: null, updated_by: null };
const shift: Shift = {
  ...audit, id: 'shift', branch_id: 'branch', code: 'S', name: 'Ca mới', start_time: '21:00:00',
  end_time: '06:00:00', break_minutes: 30, is_active: true,
};
function schedule(id: string, overrides: Partial<WorkSchedule> = {}): WorkSchedule {
  return {
    ...audit, id, employee_id: 'employee', branch_id: 'branch', shift_id: 'shift', work_date: date,
    scheduled_start_at: '2026-12-03T14:00:00Z', scheduled_end_at: '2026-12-03T23:00:00Z',
    shift_code_snapshot: 'S', shift_name_snapshot: 'Ca mới', break_minutes_snapshot: 30,
    status: 'SCHEDULED', note: null, cancelled_at: null, cancelled_by: null, cancel_reason: null,
    ...overrides,
  };
}
const card = (row: WorkSchedule): PersonalSchedule => ({ row, branchName: 'Chi nhánh' });

test('uses Vietnam midnight and ISO week-year rollover', () => {
  expect(businessDate(new Date('2026-12-02T16:59:59Z'))).toBe('2026-12-02');
  expect(businessDate(new Date('2026-12-02T17:00:00Z'))).toBe(date);
  expect(weekStart(date)).toBe('2026-11-30');
  expect(isoWeek('2027-01-01')).toEqual({ year: 2026, number: 53 });
  expect(isoWeek('2027-01-04')).toEqual({ year: 2027, number: 1 });
  expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
});

test('groups seven days by original work date, including empty, historical and cancelled days', () => {
  const previous = card(schedule('previous', { work_date: '2026-11-30' }));
  const scheduled = card(schedule('one'));
  const cancelled = card(schedule('two', { status: 'CANCELLED' }));
  const days = personalDays('2026-11-30', [previous, scheduled, cancelled]);
  expect(days.map(({ date }) => date)).toEqual([
    '2026-11-30', '2026-12-01', '2026-12-02', date, '2026-12-04', '2026-12-05', '2026-12-06',
  ]);
  expect(days[0].cards).toEqual([previous]);
  expect(days[1].cards).toEqual([]);
  expect(days[3].cards).toEqual([scheduled, cancelled]);
});

test('chooses intersecting overnight, current interval and earliest upcoming even with a warning', () => {
  const overnight = card(schedule('overnight', {
    work_date: '2026-12-02', scheduled_start_at: '2026-12-02T15:00:00Z', scheduled_end_at: '2026-12-02T23:00:00Z',
  }));
  const next = { ...card(schedule('next')), warning: 'ASSIGNMENT_INVALID' as const };
  const later = card(schedule('later', { work_date: '2026-12-04', scheduled_start_at: '2026-12-04T14:00:00Z', scheduled_end_at: '2026-12-04T23:00:00Z' }));
  const cancelled = card(schedule('cancelled', { status: 'CANCELLED', scheduled_start_at: '2026-12-03T03:00:00Z' }));
  const result = personalSummary([later, cancelled, next, overnight], date, Date.parse('2026-12-02T18:00:00Z'));
  expect(result.today.map(({ row }) => row.id)).toEqual(['cancelled', 'next', 'overnight']);
  expect(result.current).toBe(overnight);
  expect(result.next).toBe(next);
  expect(personalSummary([cancelled], date, Date.parse('2026-12-03T04:00:00Z'))).toMatchObject({ current: undefined, next: undefined });
});

test('uses exact status boundaries and cancellation precedence', () => {
  const row = schedule('one');
  const start = Date.parse(row.scheduled_start_at);
  const end = Date.parse(row.scheduled_end_at);
  expect(scheduleStatus(row, start - 1)).toBe('Sắp tới');
  expect(scheduleStatus(row, start)).toBe('Trong giờ ca');
  expect(scheduleStatus(row, end - 1)).toBe('Trong giờ ca');
  expect(scheduleStatus(row, end)).toBe('Đã qua');
  expect(scheduleStatus({ ...row, status: 'CANCELLED' }, start)).toBe('Đã hủy');
});

test('separates snapshot and interval changes under one shift ID and includes empty active templates', () => {
  const rows = [
    schedule('current'), schedule('cancelled', { status: 'CANCELLED', employee_id: 'other' }),
    schedule('historical', { shift_name_snapshot: 'Ca cũ' }),
    schedule('different-interval', { scheduled_end_at: '2026-12-04T00:00:00Z' }),
    schedule('different-break', { break_minutes_snapshot: 10 }),
    schedule('other-branch', { branch_id: 'elsewhere' }),
  ];
  const groups = groupDailyShifts(rows, [shift, { ...shift, id: 'empty', code: 'E' }], 'branch', date);
  expect(groups).toHaveLength(5);
  expect(groups.filter(({ changed }) => changed)).toHaveLength(3);
  const current = groups.find(({ key }) => key === templateGroupKey(shift, date));
  expect(current?.rows).toHaveLength(2);
  expect(activeEmployeeCount(current?.rows ?? [])).toBe(1);
  expect(groups.find(({ code }) => code === 'E')?.rows).toEqual([]);
  expect(groupSchedulesByEmployee(rows).get('employee')?.get(date)).toHaveLength(5);
});

test('only allows adding from an active template with a future proposed start', () => {
  const { startAt } = shiftInterval(date, shift.start_time, shift.end_time);
  expect(canAssignFromShift(shift, date, startAt - 1)).toBe(true);
  expect(canAssignFromShift(shift, date, startAt)).toBe(false);
  expect(canAssignFromShift({ ...shift, is_active: false }, date, startAt - 1)).toBe(false);
  expect(canAssignFromShift(undefined, date, startAt - 1)).toBe(false);
  const groups = groupDailyShifts([schedule('historical')], [{ ...shift, is_active: false }], 'branch', date);
  expect(groups[0]).toMatchObject({ name: 'Ca mới', template: undefined });
  expect(templateGroupKey({ ...shift, start_time: '22:00' }, date)).not.toBe(templateGroupKey(shift, date));
});
