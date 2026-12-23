import { defaults, type Limits } from './attendanceSettings';
import type { AppRole } from '@/src/auth/rbac';
import { businessDate } from '@/src/phase3/dates';
import type { WorkSchedule } from '@/src/phase3/types';
import { gpsMessages } from './errors';
import { GPS_POLICY_V1, validateGeofence, validateGpsSample } from './gpsValidation';
import type { AttendanceRow } from './history';
import type { Coordinates, GpsSample } from './types';

export const attendanceRoles: AppRole[] = ['EMPLOYEE', 'MANAGER'];
export const verificationFactors = ['GPS', 'PUBLIC_IPV4', 'FACE_1_TO_1', 'LIVENESS'] as const;
export const verificationLabels = {
  GPS: 'Vị trí GPS',
  PUBLIC_IPV4: 'IPv4 công cộng',
  FACE_1_TO_1: 'Nhận diện khuôn mặt 1:1',
  LIVENESS: 'Xác minh người thật (Liveness)',
};

export type AttendanceSchedule = Pick<WorkSchedule, 'id' | 'branch_id' | 'status' | 'shift_name_snapshot' |
  'scheduled_start_at' | 'scheduled_end_at'> & { work_date?: string; limits?: Limits; approvedLateUntil?: string };
export type AttendanceBranch = Coordinates & {
  id: string; name: string; is_active: boolean; attendance_radius_m: number;
};
export type CheckInSession = Pick<AttendanceRow, 'schedule_id' | 'branch_id' | 'state' |
  'checked_in_at' | 'checked_out_at'> & { checkout_deadline_at: string };
export type ShiftChoice = {
  id: string;
  branchId: string;
  schedule: AttendanceSchedule | null;
  branch: AttendanceBranch | null;
  session: CheckInSession | null;
};
export type AttendanceScope = {
  employee: { is_active: boolean; start_date: string } | null;
  assignments: { branch_id: string; assigned_at: string }[];
};

const MINUTE = 60_000;

export function attendanceQueryWindow(date: string, nextDate: string, limits = defaults) {
  const midnight = Date.parse(date + 'T00:00:00+07:00');
  const nextMidnight = Date.parse(nextDate + 'T00:00:00+07:00');
  return {
    start: new Date(midnight - limits.checkout_minutes * MINUTE).toISOString(),
    end: new Date(nextMidnight + limits.early_in_minutes * MINUTE).toISOString(),
  };
}

export function isOvernight(schedule: AttendanceSchedule) {
  return businessDate(new Date(schedule.scheduled_start_at)) !== businessDate(new Date(schedule.scheduled_end_at));
}

export function buildShiftChoices(
  schedules: AttendanceSchedule[],
  sessions: CheckInSession[],
  branches: AttendanceBranch[],
): ShiftChoice[] {
  const scheduleMap = new Map(schedules.map((schedule) => [schedule.id, schedule]));
  const sessionMap = new Map(sessions.map((session) => [session.schedule_id, session]));
  const branchMap = new Map(branches.map((branch) => [branch.id, branch]));
  return [...new Set([...scheduleMap.keys(), ...sessionMap.keys()])].map((id) => {
    const schedule = scheduleMap.get(id) ?? null;
    const session = sessionMap.get(id) ?? null;
    const branchId = session?.branch_id ?? schedule?.branch_id ?? '';
    return { id, schedule, session, branchId, branch: branchMap.get(branchId) ?? null };
  });
}

export function selectAttendanceShift(choices: ShiftChoice[], selectedId: string, now: number) {
  return choices.find(({ id }) => id === selectedId)
    ?? choices.find(({ session }) => session?.state === 'OPEN' && now <= Date.parse(session.checkout_deadline_at))
    ?? choices.find(({ schedule }) => schedule && Date.parse(schedule.scheduled_end_at) > now)
    ?? choices[0];
}

// The camera picker keeps its existing fallbacks for manually inspecting a shift.
export function selectDashboardAttendance(choices: ShiftChoice[], scope: AttendanceScope, now: number) {
  const date = businessDate(new Date(now));
  const relevant = choices.filter(({ schedule }) => schedule?.status === 'SCHEDULED'
    && businessDate(new Date(schedule.scheduled_start_at)) <= date
    && businessDate(new Date(schedule.scheduled_end_at)) >= date);
  return choices.find(choice => choice.session?.state === 'OPEN' && attendanceAction(choice, choices, scope, now).enabled)
    ?? choices.find(choice => attendanceAction(choice, choices, scope, now).enabled)
    ?? relevant.filter(({ session }) => session?.state === 'COMPLETED')
      .sort((a, b) => Date.parse(b.session?.checked_out_at ?? '') - Date.parse(a.session?.checked_out_at ?? ''))[0]
    ?? selectAttendanceShift(relevant.filter(({ session }) => !session ||
      (session.state === 'OPEN' && now <= Date.parse(session.checkout_deadline_at))), '', now);
}

export function checkInWindow(schedule: Pick<AttendanceSchedule, 'scheduled_start_at' | 'scheduled_end_at' | 'limits' | 'approvedLateUntil'>) {
  const start = Date.parse(schedule.scheduled_start_at);
  const limits = schedule.limits ?? defaults;
  const normalLast = start + limits.last_in_minutes * MINUTE;
  const approved = Date.parse(schedule.approvedLateUntil ?? '');
  const last = approved > normalLast ? approved : normalLast;
  return { opens: start - limits.early_in_minutes * MINUTE, last, end: Date.parse(schedule.scheduled_end_at) };
}

const canCheckIn = 'Đang trong khung giờ chấm công vào.';
const canCheckOut = 'Đang trong thời hạn chấm công ra.';

export function attendanceAction(choice: ShiftChoice, choices: ShiftChoice[], scope: AttendanceScope, now: number) {
  const availability = attendanceAvailability(choice, choices, scope, now);
  const action = choice.session ? 'CHECK_OUT' as const : 'CHECK_IN' as const;
  const reason = action === 'CHECK_IN' ? availability.checkIn : availability.checkOut;
  return {
    action,
    enabled: reason === canCheckIn || reason === canCheckOut,
    reason: choice.session?.state === 'COMPLETED' ? 'Đã hoàn thành chấm công'
      : choice.session?.state === 'MISSING_CHECKOUT' ? 'Đã quá hạn chấm công ra.' : reason,
  };
}

// The transaction applies the authoritative time and session rules.
export function attendanceAvailability(choice: ShiftChoice, choices: ShiftChoice[], scope: AttendanceScope, now: number) {
  const { schedule, session, branch, branchId } = choice;
  const date = businessDate(new Date(now));
  const noCheckout = 'Chưa có phiên chấm công mở.';
  if (!schedule || schedule.status !== 'SCHEDULED') {
    const reason = schedule ? 'Ca đã bị hủy.' : 'Không xem được lịch ca theo quyền hiện tại.';
    return { checkIn: reason, checkOut: reason };
  }

  if (!scope.employee?.is_active || !branch?.is_active) {
    const reason = 'Không xác nhận được nhân viên và chi nhánh đang hoạt động.';
    return { checkIn: reason, checkOut: reason };
  }

  if (session) {
    const checkIn = 'Ca đã có bản ghi chấm công vào.';
    if (session.state === 'COMPLETED') return { checkIn, checkOut: 'Ca đã chấm công ra.' };
    if (session.state === 'MISSING_CHECKOUT' || now > Date.parse(session.checkout_deadline_at)) {
      return { checkIn, checkOut: 'Đã quá hạn chấm công ra.' };
    }
    return { checkIn, checkOut: now <= Date.parse(session.checked_in_at)
      ? 'Giờ ra phải sau giờ vào.' : canCheckOut };
  }

  if (scope.employee.start_date > date || !scope.assignments.some((assignment) =>
    assignment.branch_id === branchId && assignment.assigned_at <= date)) {
    return { checkIn: 'Chưa có phân công hiệu lực cho ca này.', checkOut: noCheckout };
  }
  if (choices.some((item) => item.session?.state === 'OPEN' && now <= Date.parse(item.session.checkout_deadline_at))) {
    return { checkIn: 'Đang có phiên chấm công khác chưa đóng.', checkOut: noCheckout };
  }
  const { opens, last, end } = checkInWindow(schedule);
  const inWindow = now >= opens && now <= last && now < end;
  return { checkIn: inWindow ? canCheckIn : 'Ngoài khung giờ chấm công vào.', checkOut: noCheckout };
}

export function gpsPreview(sample: GpsSample, requestedAt: number, now: number, branch: AttendanceBranch) {
  const error = validateGpsSample(sample, GPS_POLICY_V1, requestedAt, now)
    ?? validateGeofence(sample, branch, branch.attendance_radius_m);
  return error ? gpsMessages[error] : 'Trong bán kính chấm công (tham khảo).';
}
