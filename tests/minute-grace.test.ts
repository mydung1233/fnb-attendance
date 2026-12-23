import type { WorkSchedule } from '@/src/phase3/types';
import { defaults } from '@/src/phase4/attendanceSettings';
import { attendanceBlock } from '@/src/hrm/attendanceWeek';
import { buildTimesheet, effectiveAttendanceTiming, previewCorrection, summarizeTimesheet } from '@/src/phase5/timesheet';

jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));

const at = (clock: string, day = '2026-12-31') => day + 'T' + clock + '+07:00';
const limits = { ...defaults, late_in_minutes:5, early_out_minutes:5, revision:2, effective_date:'2026-12-01' };
const shift = { id:'s', employee_id:'e', scheduled_start_at:at('09:00'), scheduled_end_at:at('16:00'),
  break_minutes_snapshot:0, work_date:'2026-12-31', limits } as WorkSchedule & { limits: typeof limits };
const session = (start: string, end: string) => ({ schedule_id:'s', state:'COMPLETED' as const,
  checked_in_at:at(start), checked_out_at:at(end), limits_revision:2 });
const now = Date.parse(at('18:00'));

it.each([
  ['08:45','16:00',420,0,0], ['09:00','16:00',420,0,0], ['09:02','16:00',420,0,0],
  ['09:05','16:00',420,0,0], ['09:05:59.999','16:00',420,0,0], ['09:06','16:00',414,6,0],
  ['09:30','16:00',390,30,0], ['09:00','15:55',420,0,0], ['09:00','15:54',414,0,6],
  ['09:03','15:57',420,0,0], ['09:10','15:50',400,10,10], ['09:30','16:30',390,30,0],
  ['08:45','16:30',420,0,0], ['09:06:45','16:00',414,6,0],
] as const)('%s to %s gives %i minutes', (start,end,minutes,lateMinutes,earlyMinutes) => {
  const source = session(start,end);
  const [row] = buildTimesheet([shift],[source],[]);
  expect(row).toMatchObject({minutes,start:source.checked_in_at,end:source.checked_out_at});
  expect(summarizeTimesheet([row],now)).toMatchObject({credited:minutes,lateMinutes,earlyMinutes});
  expect(effectiveAttendanceTiming(row)).toMatchObject({late:lateMinutes>0,early:earlyMinutes>0});
  expect(attendanceBlock(row,now).state).toBe(lateMinutes || earlyMinutes ? 'irregular' : 'onTime');
  expect(previewCorrection(row,at(start),at(end),false)).toBe(minutes);
  expect(buildTimesheet([shift],[],[{schedule_id:'s',kind:'ADJUSTMENT',proposed_in:at(start),proposed_out:at(end)}])[0].minutes).toBe(minutes);
});
it('uses the pinned zero tolerance and never credits incomplete or invalid intervals', () => {
  const zero = {...shift,limits:{...limits,late_in_minutes:0,early_out_minutes:0}};
  expect(buildTimesheet([zero],[session('09:02:59','15:59:59')],[])[0].minutes).toBe(417);
  for (const pair of [session('09:05','09:03'),session('09:01:10','09:01:50'),
    {...session('09:02','16:00'),checked_out_at:null}]) {
    expect(buildTimesheet([shift],[pair],[])[0].minutes).toBe(0);
  }
});
it('preserves a legacy closed snapshot and recomputes an existing open month from its evidence', () => {
  const source = {...session('09:05:59','16:00'),check_in_timing:'LATE_IN' as const};
  const [open] = buildTimesheet([shift],[source],[]);
  const [closed] = buildTimesheet([shift],[source],[],[],[],[{
    row_id:'s', version:1, month:'2026-12-01', scheduled_minutes:420, credited_minutes:414,
    supplemental_minutes:0, adjusted_minutes:0, overtime_minutes:0, zero_credit_reason:null,
    effective_in:source.checked_in_at,effective_out:source.checked_out_at,
  }]);
  expect(open.minutes).toBe(420);
  expect(open.originalMinutes).toBe(415);
  expect(closed.originalMinutes).toBe(414);
  expect(effectiveAttendanceTiming(open).late).toBe(false);
  expect(closed.minutes).toBe(414);
  expect(effectiveAttendanceTiming(closed).late).toBe(true);
});
it('applies grace before overnight breaks and leave and keeps OT separate', () => {
  const next = (time:string) => at(time,'2027-01-01');
  const night = {...shift,scheduled_start_at:at('22:00'),scheduled_end_at:next('06:00'),
    break_offset_snapshot:120,break_minutes_snapshot:60};
  for (const paid of [false,true]) {
    const [row] = buildTimesheet([{...night,break_paid_snapshot:paid}],
      [{...session('22:04:59','23:00'),checked_out_at:next('05:55')}],[
        {schedule_id:'s',kind:'TEMPORARY_LEAVE',proposed_in:next('00:30'),proposed_out:next('01:30')},
        {schedule_id:'s',kind:'ADJUSTMENT',supplemental_type:'OVERTIME',proposed_in:next('06:00'),proposed_out:next('07:00')},
      ]);
    expect(row).toMatchObject({regularMinutes:paid ? 420 : 390, overtimeMinutes:60, minutes:paid ? 480 : 450});
  }
});
