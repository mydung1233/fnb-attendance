import { advanceDemo, demoShift, initialDemo, recordDemo } from '@/src/phase4/attendanceDemo';
import {
  attendanceAvailability, attendanceQueryWindow, buildShiftChoices, gpsPreview, isOvernight,
  selectAttendanceShift, verificationFactors, type AttendanceBranch, type AttendanceSchedule, type CheckInSession,
} from '@/src/phase4/checkIn';
import { gpsMessages } from '@/src/phase4/errors';

const branch: AttendanceBranch = {
  id: 'branch-a', name: 'Chi nhánh A', is_active: true, latitude: 10, longitude: 106, attendance_radius_m: 100,
};
const night: AttendanceSchedule = {
  id: 'night', status: 'SCHEDULED', branch_id: branch.id, shift_name_snapshot: 'Ca đêm',
  scheduled_start_at: '2026-12-31T22:00:00+07:00', scheduled_end_at: '2027-01-01T06:00:00+07:00',
};
const open: CheckInSession = {
  schedule_id: night.id, state: 'OPEN', branch_id: branch.id, checked_in_at: night.scheduled_start_at,
  checked_out_at: null, checkout_deadline_at: '2027-01-01T08:00:00+07:00',
};
const active = { employee: { is_active: true, start_date: '2026-01-01' }, assignments: [] };

it('includes overnight and near-midnight windows using Vietnam business days', () => {
  expect(attendanceQueryWindow('2027-01-01', '2027-01-02')).toEqual({
    start: '2026-12-31T15:00:00.000Z', end: '2027-01-01T17:15:00.000Z',
  });
  expect(isOvernight(night)).toBe(true);
});

it('prefers an open shift by default but honors a selected shift', () => {
  const day = { ...night, id: 'day' };
  const choices = buildShiftChoices([day, night], [open], [branch]);
  const now = Date.parse(night.scheduled_start_at);
  expect(selectAttendanceShift(choices, '', now)?.id).toBe(night.id);
  expect(selectAttendanceShift(choices, day.id, now)?.id).toBe(day.id);
  expect(selectAttendanceShift([], day.id, now)).toBeUndefined();
});

it('preserves the original branch on checkout and does not require a current assignment there', () => {
  const choices = buildShiftChoices([night], [open], [branch]);
  const atDeadline = Date.parse(open.checkout_deadline_at);
  expect(attendanceAvailability(choices[0], choices, active, atDeadline).checkOut)
    .toBe('Đang trong thời hạn chấm công ra.');
  expect(attendanceAvailability(choices[0], choices, active, atDeadline + 1).checkOut)
    .toBe('Đã quá hạn chấm công ra.');
  const hidden = buildShiftChoices([], [open], []);
  expect(hidden[0]).toMatchObject({ branchId: open.branch_id, branch: null, schedule: null, session: open });
  expect(attendanceAvailability(hidden[0], hidden, active, atDeadline).checkOut).toMatch(/Không xem được/);
});

it('respects the assignment and check-in time boundaries', () => {
  const choices = buildShiftChoices([night], [], [branch]);
  const scope = { ...active, assignments: [{ branch_id: branch.id, assigned_at: '2026-12-31' }] };
  const start = Date.parse(night.scheduled_start_at);
  const hint = (now: number) => attendanceAvailability(choices[0], choices, scope, now).checkIn;
  expect(hint(start - 15 * 60_000 - 1)).toMatch(/Ngoài khung/);
  expect(hint(start - 15 * 60_000)).toMatch(/Đang trong khung/);
  expect(hint(start + 60 * 60_000)).toMatch(/Đang trong khung/);
  expect(hint(start + 60 * 60_000 + 1)).toMatch(/Ngoài khung/);
  expect(attendanceAvailability(choices[0], choices, active, start).checkIn).toMatch(/Chưa có phân công/);
});

it('previews GPS locally and rejects stale or out-of-radius samples', () => {
  const sample = { latitude: 10, longitude: 106, accuracy: 10, timestamp: 1_001 };
  expect(gpsPreview(sample, 1_000, 1_010, branch)).toMatch(/tham khảo/);
  expect(gpsPreview(sample, 1_000, 31_002, branch)).toBe(gpsMessages.GPS_STALE);
  expect(gpsPreview({ ...sample, latitude: 11 }, 1_000, 1_010, branch)).toBe(gpsMessages.GPS_OUTSIDE_RADIUS);
});

it('requires a separate synthetic verification sequence for each demo action', () => {
  const simulate = (state: typeof initialDemo) => verificationFactors.reduce((value) => advanceDemo(value), state);
  expect(recordDemo(initialDemo)).toBe(initialDemo);
  const entered = recordDemo(simulate(initialDemo));
  expect(entered).toEqual({ step: 0, checkIn: demoShift.start, checkOut: null });
  expect(recordDemo(entered)).toBe(entered);
  const exited = recordDemo(simulate(entered));
  expect(exited).toEqual({ step: 0, checkIn: demoShift.start, checkOut: demoShift.end });
  expect(advanceDemo(exited)).toBe(exited);
  expect(initialDemo).toEqual({ step: 0, checkIn: null, checkOut: null });
});
