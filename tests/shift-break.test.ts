import { breakLabel, breakWindow, clockAfter } from '@/src/phase3/shiftBreak';
import { validateShift } from '@/src/phase3/validation';
import { scheduleGroupKey, templateGroupKey } from '@/src/phase3/grouping';
import type { Shift, WorkSchedule } from '@/src/phase3/types';
import { buildTimesheet, periodCreditMinutes, previewCorrection, summarizeTimesheet } from '@/src/phase5/timesheet';

const at = (time: string, day = '2026-12-31') => day + 'T' + time + ':00+07:00';
const template = {
  id: 'day', code: 'D', name: 'Ca ngày', branch_id: 'b', start_time: '08:00', end_time: '17:00',
  ...breakWindow('08:00', '12:00', '13:00', false),
} as Shift;
const shift = {
  id: 's', employee_id: 'e', branch_id: 'b', status: 'SCHEDULED', work_date: '2026-12-31',
  shift_id: 'day', shift_code_snapshot: 'D', shift_name_snapshot: template.name,
  scheduled_start_at: at('08:00'), scheduled_end_at: at('17:00'),
  break_minutes_snapshot: 60, break_offset_snapshot: 240, break_paid_snapshot: false,
} as WorkSchedule;
const session = (start: string, end: string) => ({
  schedule_id: 's', state: 'COMPLETED' as const, checked_in_at: at(start), checked_out_at: at(end),
});

it.each([
  ['08:00', '17:00', 480], ['09:00', '17:00', 420], ['08:00', '12:00', 240],
  ['08:00', '12:30', 240], ['08:00', '14:00', 300], ['10:00', '15:00', 240],
  ['13:00', '17:00', 240], ['12:00', '13:00', 0], ['07:45', '17:30', 480],
] as const)('unpaid noon break, %s–%s gives %i minutes', (start, end, minutes) => {
  const [row] = buildTimesheet([shift], [session(start, end)], []);
  expect(row).toMatchObject({ minutes, scheduledMinutes: 480, overtimeMinutes: 0 });
  expect(periodCreditMinutes(at(start), at(end), 60, undefined, shift)).toBe(minutes);
  expect(summarizeTimesheet([row], Date.parse(at('18:00'))).credited).toBe(minutes);
});

it('keeps paid breaks, no breaks and duration-only legacy breaks distinct', () => {
  const paid = { ...shift, break_paid_snapshot: true };
  const legacy = { ...shift, break_offset_snapshot: null };
  expect(buildTimesheet([paid], [session('08:00', '17:00')], [])[0])
    .toMatchObject({ minutes: 540, scheduledMinutes: 540 });
  expect(buildTimesheet([legacy], [session('08:00', '12:00')], [])[0].minutes).toBe(180);
  expect(buildTimesheet([{ ...legacy, break_minutes_snapshot: 0 }], [session('08:00', '12:00')], [])[0].minutes).toBe(240);
  expect(breakLabel(legacy)).toBe('Nghỉ 1 giờ');
});

it('validates and deducts a partial overnight break across the year boundary', () => {
  const night = { ...template, start_time: '22:00', end_time: '06:00',
    ...breakWindow('22:00', '23:45', '00:30', false) };
  expect(validateShift(night)).toBeNull();
  expect(clockAfter('22:00', night.break_offset + night.break_minutes)).toBe('00:30');
  for (const [from, to] of [['21:00','22:30'], ['05:30','06:01'], ['22:00','06:00'], ['01:00','01:00']]) {
    expect(validateShift({ ...night, ...breakWindow('22:00', from, to, true) })).toBeTruthy();
  }
  const schedule = { ...shift, scheduled_start_at: at('22:00'), scheduled_end_at: at('06:00','2027-01-01'),
    break_minutes_snapshot: night.break_minutes, break_offset_snapshot: night.break_offset };
  expect(breakLabel(schedule)).toBe(breakLabel(night));
  const [row] = buildTimesheet([schedule], [{ ...session('22:00','23:00'), checked_out_at: at('00:15','2027-01-01') }], []);
  expect(row).toMatchObject({ minutes: 105, scheduledMinutes: 435 });
});

it('unions leave with the break and keeps approved overtime separate from corrections', () => {
  const [row] = buildTimesheet([shift], [], [
    { schedule_id: 's', kind: 'ADJUSTMENT', proposed_in: at('08:00'), proposed_out: at('17:00') },
    { schedule_id: 's', kind: 'TEMPORARY_LEAVE', proposed_in: at('11:30'), proposed_out: at('12:30') },
    { schedule_id: 's', kind: 'ADJUSTMENT', supplemental_type: 'OVERTIME', proposed_in: at('17:00'), proposed_out: at('18:00') },
  ]);
  expect(row).toMatchObject({ minutes: 510, regularMinutes: 450, overtimeMinutes: 60 });
  expect(previewCorrection(row, at('08:00'), at('12:45'), false)).toBe(210);
  expect(previewCorrection(row, at('12:30'), at('13:00'), true)).toBe(30);
});

it('keeps assigned shifts separate from a template whose break was moved or paid', () => {
  const key = scheduleGroupKey(shift);
  expect(templateGroupKey(template, shift.work_date)).toBe(key);
  expect(templateGroupKey({ ...template, break_offset: 180 }, shift.work_date)).not.toBe(key);
  expect(templateGroupKey({ ...template, break_paid: true }, shift.work_date)).not.toBe(key);
});
