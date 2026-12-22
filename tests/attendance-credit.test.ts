import { Workbook } from 'exceljs';
import { attendanceBlock } from '@/src/hrm/attendanceWeek';
import { attendanceState, buildTimesheet, previewCorrection, summarizeTimesheet } from '@/src/phase5/timesheet';
import { buildAttendanceWorkbook } from '@/src/phase5/attendanceWorkbook';
import type { WorkSchedule } from '@/src/phase3/types';

jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));
const at = (time: string, day = '2026-12-31') => day + 'T' + time + ':00+07:00';
const shift = {
  id: 'a', employee_id: 'e', branch_id: 'b', shift_name_snapshot: 'Sáng', work_date: '2026-12-31',
  scheduled_start_at: at('08:00'), scheduled_end_at: at('13:00'), break_minutes_snapshot: 0, status: 'SCHEDULED',
} as WorkSchedule;
const punch = (start: string, end: string) => ({
  schedule_id: 'a', state: 'COMPLETED' as const, checked_in_at: at(start), checked_out_at: at(end),
});
const request = { kind: 'ADJUSTMENT' as const, schedule_id: 'a', proposed_in: at('07:00'), proposed_out: at('14:00') };
const now = Date.parse(at('16:00'));
const cases: [string,string,number][] = [
  ['07:00','13:00',300], ['07:00','14:00',300], ['07:00','12:00',240], ['07:30','13:00',300],
  ['08:00','13:00',300], ['08:00','14:00',300], ['08:30','13:00',270], ['08:30','14:00',270],
  ['08:30','12:30',240], ['09:00','12:00',180], ['12:00','09:00',0], ['14:00','15:00',0],
];
it.each(cases)('%s to %s credits %i minutes', (start,end,minutes) => {
  const session = punch(start,end);
  const [row] = buildTimesheet([shift],[session],[]);
  expect(row).toMatchObject({ minutes, regularMinutes: minutes, overtimeMinutes: 0, session });
});
it('preserves the VN work date across midnight, month and year, deducting only available minutes', () => {
  const night = { ...shift, scheduled_start_at: at('22:00'), scheduled_end_at: at('03:00','2027-01-01') };
  const session = { ...punch('21:30','23:00'), checked_out_at: at('04:00','2027-01-01') };
  for (const rest of [0,30,350]) {
    expect(buildTimesheet([{ ...night, break_minutes_snapshot: rest }],[session],[])[0])
      .toMatchObject({ minutes: Math.max(0,300-rest), schedule: { work_date: shift.work_date }, beforeMs: 1800000, afterMs: 3600000 });
  }
});
it('deduplicates multiple shifts and duplicate supplemental work regardless of input order', () => {
  const second = { ...shift, id: 'b', scheduled_start_at: at('12:00'), scheduled_end_at: at('17:00') };
  const sessions = [punch('07:00','14:00'), { ...punch('12:00','17:00'), schedule_id: 'b' }];
  const extra = { ...shift, id: 'c', department_id_snapshot: null, proposed_in: at('16:00'), proposed_out: at('18:00') };
  const rows = buildTimesheet([second,shift],sessions,[],[extra,{ ...extra,id: 'd' }]);
  expect(summarizeTimesheet(rows,now)).toMatchObject({ credited: 600, sessions: 2, complete: 2, creditedShifts: 2 });
});
it('distinguishes both missing, missing in, active and overdue even before database cleanup', () => {
  const [empty] = buildTimesheet([shift],[],[]);
  expect(attendanceState(empty,Date.parse(at('12:00')))).toBe('NOT_STARTED');
  expect(attendanceState(empty,now)).toBe('MISSING_BOTH');
  expect(attendanceState({ ...empty, end: at('13:00') },now)).toBe('MISSING_IN');
  const session = { ...punch('08:00','13:00'), state: 'OPEN' as const, checked_out_at: null, checkout_deadline_at: at('15:00') };
  const [row] = buildTimesheet([shift],[session],[]);
  const deadline = Date.parse(session.checkout_deadline_at);
  expect(attendanceState(row,Date.parse(at('12:00')))).toBe('WORKING');
  expect(summarizeTimesheet([row],deadline).missing).toBe(0);
  expect(summarizeTimesheet([row],deadline+1)).toMatchObject({ missing: 1, sessions: 1, complete: 0, creditedShifts: 0, credited: 0 });
  expect(attendanceBlock(row,deadline+1).state).toBe('missing');
});
it.each(['PENDING','REJECTED','APPROVED'] as const)('only replaces the effective pair for approved corrections (%s)', status => {
  const direct = punch('09:00','12:00');
  const [row] = buildTimesheet([shift],[direct],[{ ...request,status },{ ...request,status }]);
  expect(row).toMatchObject({ session: direct, minutes: status === 'APPROVED' ? 420 : 180,
    outsideApprovedMinutes: status === 'APPROVED' ? 120 : 0, overtimeMinutes: 0 });
});
it('counts approved overtime once across a shift edge', () => {
  const ot = { ...request, proposed_in: at('12:00'), status: 'APPROVED' as const, supplemental_type: 'OVERTIME' as const };
  expect(buildTimesheet([shift],[punch('07:00','14:00')],[ot,ot])[0])
    .toMatchObject({ regularMinutes: 240, overtimeMinutes: 120, minutes: 360 });
});
it('uses server credit before local estimates and a closed snapshot before either', () => {
  const direct = punch('08:00','13:00');
  const live = [{ schedule_id: 'a', effective_in: direct.checked_in_at, effective_out: direct.checked_out_at,
    regular_minutes: 250, outside_minutes: 0, overtime_minutes: 10 }];
  expect(buildTimesheet([shift],[direct],[],[],[],[],live)[0].minutes).toBe(260);
  const closed = { ...live[0], row_id: 'a', month: '2026-12-01', version: 1, scheduled_minutes: 300,
    credited_minutes: 200, adjusted_minutes: 0, supplemental_minutes: 0, zero_credit_reason: null };
  expect(buildTimesheet([shift],[direct],[],[],[],[closed],live)[0].minutes).toBe(200);
});
it('matches dashboard totals and both XLSX sheets for a clipped direct session', async () => {
  const rows = buildTimesheet([shift],[punch('07:00','14:00')],[]);
  const totals = summarizeTimesheet(rows,now);
  expect(totals).toMatchObject({ original: 420, credited: 300, complete: 1 });
  for (const period of [{ kind: 'week', value: '2026-12-28' },{ kind: 'month', value: '2026-12' }] as const) {
    const report = await buildAttendanceWorkbook({ rows, now, period, labels: { employees: new Map(), branches: new Map() } });
    const book = new Workbook();
    await book.xlsx.load(report.bytes.buffer as ArrayBuffer);
    expect(book.getWorksheet(1)?.getCell('P6').value).toBe(totals.credited/60);
    expect(book.getWorksheet(2)?.getCell('R5').value).toBe(totals.credited/60);
  }
});

it('preserves second precision in evidence and never rounds up to a paid minute', () => {
  const [row] = buildTimesheet([shift],[{ ...punch('07:00','13:00'),
    checked_in_at: '2026-12-31T07:59:59.750+07:00', checked_out_at: '2026-12-31T12:59:59.999+07:00' }],[]);
  expect(row.beforeMs).toBe(250);
  expect(row.minutes).toBe(299);
  expect(row.end).toContain('59.999');
});
it('excludes approved OT from correction previews and uses effective times for lateness', () => {
  const [row] = buildTimesheet([shift],[punch('08:00','13:00')],[
    { ...request, status: 'APPROVED', proposed_in: at('08:30'), proposed_out: at('12:30') },
    { ...request, status: 'APPROVED', supplemental_type: 'OVERTIME', proposed_in: at('12:00') },
  ]);
  expect(previewCorrection(row,at('08:30'),at('12:30'),false)).toBe(210);
  expect(summarizeTimesheet([row],now)).toMatchObject({ lateMinutes: 30, earlyMinutes: 30, credited: 330 });
});
