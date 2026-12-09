import { attendanceAction, type AttendanceScope, type ShiftChoice } from '@/src/phase4/checkIn';
import { resolveDashboardAttendance } from '@/src/phase4/dashboardAttendance';
import { checkoutSupplementStatus, missedCheckout } from '@/src/phase4/checkout';
import type { UnresolvedCheckout } from '@/src/phase4/checkoutService';
import { buildCheckoutReminders, localIdentifier, localPlan } from '@/src/notifications/reminders';

const end = '2026-12-10T05:00:00+07:00';
const deadline = '2026-12-10T07:00:00+07:00';
const limit = Date.parse(deadline);
const session: UnresolvedCheckout = {
  schedule_id: 'night', state: 'OPEN', checked_in_at: '2026-12-09T22:00:00+07:00',
  checked_out_at: null, checkout_deadline_at: deadline,
  schedule: { work_date: '2026-12-09', shift_name_snapshot: 'Ca đêm', scheduled_end_at: end,
    status: 'SCHEDULED', branch: { name: 'Chi nhánh thử' } },
};
const branch = { id: 'branch', name: 'Chi nhánh thử', is_active: true, latitude: 10, longitude: 106, attendance_radius_m: 50 };
const scope: AttendanceScope = { employee: { is_active: true, start_date: '2026-12-01' },
  assignments: [{ branch_id: branch.id, assigned_at: '2026-12-01' }] };
const night: ShiftChoice = { id: 'night', branchId: branch.id, branch, session: { ...session, state: 'OPEN', branch_id: branch.id },
  schedule: { id: 'night', branch_id: branch.id, status: 'SCHEDULED', shift_name_snapshot: 'Ca đêm',
    scheduled_start_at: session.checked_in_at, scheduled_end_at: end } };
const next: ShiftChoice = { id: 'next', branchId: branch.id, branch, session: null,
  schedule: { id: 'next', branch_id: branch.id, status: 'SCHEDULED', shift_name_snapshot: 'Ca sáng',
    scheduled_start_at: deadline, scheduled_end_at: '2026-12-10T13:00:00+07:00' } };

it('allows checkout exactly at +120 minutes and switches to the next check-in immediately after', () => {
  expect(missedCheckout(session, limit)).toBe(false);
  expect(attendanceAction(night, [night, next], scope, limit)).toMatchObject({ enabled: true, action: 'CHECK_OUT' });
  expect(resolveDashboardAttendance([night, next], scope, limit).checkout?.id).toBe('night');
  expect(missedCheckout(session, limit + 1)).toBe(true);
  expect(attendanceAction(night, [night, next], scope, limit + 1).enabled).toBe(false);
  const expired = resolveDashboardAttendance([night, next], scope, limit + 1);
  expect(expired.checkout).toBeUndefined();
  expect(expired.checkin?.id).toBe('next');
  expect(expired.warnings).toMatchObject([{ id: 'night', type: 'MISSING_OUT' }]);
  expect(attendanceAction(next, [night, next], scope, limit + 1)).toMatchObject({ enabled: true, action: 'CHECK_IN' });
});

it('uses stable identifiers and the actual overnight end and deadline', () => {
  const now = Date.parse(end) - 60_000;
  const reminders = buildCheckoutReminders('employee', [session], now);
  expect(reminders.map(({ at }) => at)).toEqual([Date.parse(end), limit - 900_000, limit + 1]);
  expect(reminders.map(localIdentifier)).toEqual(buildCheckoutReminders('employee', [session], now).map(localIdentifier));
  expect(buildCheckoutReminders('employee', [session], limit + 1).map(item => item.type)).toEqual(['CHECKOUT_MISSING']);
  expect(localPlan([], [], new Set(reminders.map(localIdentifier)), now)).toEqual([]);
});

it('suppresses reminders after biometric checkout or an applicable approved correction', () => {
  const now = Date.parse(end);
  expect(buildCheckoutReminders('employee', [{ ...session, checked_out_at: end }], now)).toEqual([]);
  expect(buildCheckoutReminders('employee', [{ ...session, correction: 'APPROVED' }], now)).toEqual([]);
  const correction = { kind: 'ADJUSTMENT', supplemental_type: 'MISSING_OUT', proposed_out: end };
  expect(checkoutSupplementStatus([{ ...correction, status: 'PENDING' }])).toBe('PENDING');
  expect(checkoutSupplementStatus([{ ...correction, status: 'APPROVED' }])).toBe('APPROVED');
  expect(checkoutSupplementStatus([{ ...correction, status: 'REJECTED' }])).toBeUndefined();
});
