import { defaults, limitsFor, validateSettings } from '@/src/phase4/attendanceSettings';
import { attendanceQueryWindow, checkInWindow } from '@/src/phase4/checkIn';
import { buildTimesheet, effectiveAttendanceTiming } from '@/src/phase5/timesheet';
import type { WorkSchedule } from '@/src/phase3/types';
import { taskGroupsFor } from '@/src/hrm/taskNavigation';

import { readSettings } from '@/src/phase4/attendanceSettingsService';
import { supabase } from '@/src/lib/supabase';

jest.mock('@/src/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
it('uses legacy windows only for a missing read RPC and never simulates admin history', async () => {
  const rpc = supabase.rpc as jest.Mock;
  rpc.mockResolvedValue({ error: { code: 'PGRST202' } });
  expect((await readSettings()).rows[0]).toMatchObject(defaults);
  await expect(readSettings(true)).rejects.toMatchObject({ code: 'PGRST202' });
  rpc.mockResolvedValue({ error: { code: '42501' } });
  await expect(readSettings()).rejects.toMatchObject({ code: '42501' });
});
const today = '2027-01-01';
const tomorrow = '2027-01-02';
const zero = ['0','0','0','0','0'];
const limits = { ...defaults, revision: 2, effective_date: tomorrow, early_in_minutes: 35,
  last_in_minutes: 45, late_in_minutes: 10, early_out_minutes: 3, checkout_minutes: 75 };
const at = (time: string) => tomorrow + 'T' + time + '+07:00';
const shift = { id: 's', employee_id: 'e', status: 'SCHEDULED', scheduled_start_at: at('07:00:00'),
  scheduled_end_at: at('12:00:00'), break_minutes_snapshot: 0, limits } as WorkSchedule & { limits: typeof limits };

const morning = { ...shift, scheduled_start_at: at('08:00:00'), scheduled_end_at: at('13:00:00'),
  limits: { ...defaults, revision: 1, effective_date: '0001-01-01' } };

it('extends only the upper bound and never shortens the regular check-in window', () => {
  const window = (time: string) => checkInWindow({ ...morning, approvedLateUntil: at(time) });
  expect(window('08:30:00').last).toBe(Date.parse(at('09:00:00')));
  expect(window('09:15:00')).toEqual({ opens: Date.parse(at('07:45:00')),
    last: Date.parse(at('09:15:00')), end: Date.parse(at('13:00:00')) });
});

it('distinguishes approved late arrival from an overrun without adding credit', () => {
  const request = { kind: 'LATE' as const, status: 'APPROVED' as const, schedule_id: 's', employee_id: 'e',
    proposed_in: at('09:15:00'), proposed_out: null };
  const session = { schedule_id: 's', state: 'COMPLETED' as const,
    checked_in_at: at('09:15:00'), checked_out_at: at('14:00:00') };
  const [row] = buildTimesheet([morning], [session], [request]);
  expect(row.minutes).toBe(225);
  expect(effectiveAttendanceTiming(row)).toMatchObject({ late: true, excused: true });
  for (const change of [{ employee_id: 'other' }, { schedule_id: 'other' },
    { status: 'PENDING' as const }, { status: 'REJECTED' as const }]) {
    const [other] = buildTimesheet([morning], [session], [{ ...request, ...change }]);
    expect(effectiveAttendanceTiming(other).excused).toBe(false);
  }
  const [over] = buildTimesheet([morning], [{ ...session, checked_in_at: at('08:45:00') }],
    [{ ...request, proposed_in: at('08:30:00') }]);
  expect(effectiveAttendanceTiming(over)).toMatchObject({ late: true, excused: false });
});

it('keeps the recorded arrival for checkout-only supplements and uses pinned grace for edited arrivals', () => {
  const session = { schedule_id: 's', state: 'MISSING_CHECKOUT' as const, check_in_timing: 'ON_TIME' as const,
    checked_in_at: at('08:05:00'), checked_out_at: null, limits_revision: 1 };
  const request = { schedule_id: 's', kind: 'ADJUSTMENT' as const, proposed_in: at('08:05:00'),
    proposed_out: at('13:00:00'), supplemental_type: 'MISSING_OUT' as const };
  const [row] = buildTimesheet([morning], [session], [request]);
  expect(row.minutes).toBe(300);
  expect(effectiveAttendanceTiming(row).late).toBe(false);
  const pinned = limitsFor([limits, morning.limits], morning.scheduled_start_at, session.checked_in_at, 1)!;
  for (const [time, late] of [['08:04:00', false], ['08:06:00', true]] as const) {
    const [edited] = buildTimesheet([{ ...morning, limits: pinned } as typeof morning], [session],
      [{ ...request, supplemental_type: null, proposed_in: at(time) }]);
    expect(effectiveAttendanceTiming(edited).late).toBe(late);
  }
});

it('restricts settings to Admin', () => {
  for (const role of ['ADMIN','EMPLOYEE','MANAGER'] as const) {
    expect(taskGroupsFor(role).some(g => g.tasks.some(t => t.href === '/attendance-settings'))).toBe(role === 'ADMIN');
  }
});
it('allows zero and equal grace, rejects negatives, fractions, retroactive dates and excess grace', () => {
  expect(validateSettings(tomorrow,today,zero)).toBe('');
  expect(validateSettings(tomorrow,today,['1','5','5','0','0'])).toBe('');
  for (const date of [today,'2026-12-31','2027-02-29']) expect(validateSettings(date,today,zero)).toBeTruthy();
  for (const v of ['-1','0.5','','2147483648']) {
    for (let i=0;i<5;i++) expect(validateSettings(tomorrow,today,zero.map((x,j)=>i===j?v:x))).toBeTruthy();
  }
  expect(validateSettings(tomorrow,today,['1','6','5','0','0'])).toBeTruthy();
});
it('pins overnight and early check-in to the earlier Vietnam date', () => {
  const rows = [limits,{...defaults,revision:1,effective_date:'0001-01-01'}];
  const before = '2027-01-01T16:59:59.999Z';
  expect(limitsFor(rows,before)?.revision).toBe(1);
  expect(limitsFor(rows,at('00:00:00'),before)?.revision).toBe(1);
  expect(limitsFor(rows,at('00:00:00'))?.revision).toBe(2);
});
it('uses configured windows including the next day', () => {
  expect(checkInWindow(shift)).toMatchObject({ opens: Date.parse(at('06:25:00')), last: Date.parse(at('07:45:00')) });
  expect(attendanceQueryWindow(today,tomorrow,limits)).toEqual({
    start:'2026-12-31T15:45:00.000Z',end:'2027-01-01T17:35:00.000Z',
  });
});
it('caps each field and keeps a pinned revision when the planned date changes', () => {
  const max = ['240','60','240','720','60'];
  expect(validateSettings(tomorrow,today,max)).toBe('');
  max.forEach((v,i) => expect(validateSettings(tomorrow,today,max.map((x,j) =>
    i === j ? String(Number(v)+1) : x))).toBeTruthy());
  const rows = [limits,{...defaults,revision:1,effective_date:'0001-01-01'}];
  expect(limitsFor(rows,at('07:00:00'),at('07:03:00'),1)?.revision).toBe(1);
  expect(() => limitsFor(rows,at('07:00:00'),undefined,9)).toThrow();
});
it.each([['07:10:00','11:57:00',false,false,300],['07:10:01','11:56:59',false,true,296],
  ['07:11:00.001','11:56:59.999',true,true,285]] as const)(
  'applies configured minute grace to flags and credit for %s to %s', (start,end,late,early,minutes) => {
    const [row] = buildTimesheet([shift],[{schedule_id:'s',state:'COMPLETED',checked_in_at:at(start),checked_out_at:at(end)}],[]);
    expect(effectiveAttendanceTiming(row)).toMatchObject({ late, early });
    expect(row.minutes).toBe(minutes);
  });

