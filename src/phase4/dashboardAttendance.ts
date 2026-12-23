import { businessDate } from '@/src/phase3/dates';
import type { SupplementalType } from '@/src/phase5/supplementalAttendance';
import { attendanceAction, checkInWindow, type AttendanceSchedule, type AttendanceScope, type ShiftChoice } from './checkIn';

export type DashboardDecision = {
  start?: string | null;
  end?: string | null;
  zeroStatus?: string;
  leave?: boolean;
  pending?: boolean;
};

export function resolveDashboardAttendance(choices: ShiftChoice[], scope: AttendanceScope, now: number,
  decisions: ReadonlyMap<string, DashboardDecision> = new Map()) {
  const date = businessDate(new Date(now));
  const ordered = [...choices].sort((a, b) =>
    Date.parse(a.schedule?.scheduled_start_at ?? a.session?.checked_in_at ?? '') -
    Date.parse(b.schedule?.scheduled_start_at ?? b.session?.checked_in_at ?? ''));
  const applicable = ordered.filter(({ id, session }) =>
    !decisions.get(id)?.zeroStatus && !decisions.get(id)?.leave && !decisions.get(id)?.end && !session?.checked_out_at);
  const scheduled = ordered.filter((choice): choice is ShiftChoice & { schedule: AttendanceSchedule } =>
    choice.schedule?.status === 'SCHEDULED');
  const checkout = applicable.find(choice => choice.session?.state === 'OPEN'
    && attendanceAction(choice, applicable, scope, now).enabled);
  const checkin = applicable.find(choice => !choice.session && !decisions.get(choice.id)?.start
    && attendanceAction(choice, applicable, scope, now).enabled);
  const upcoming = scheduled.find(({ id, schedule, session }) => !session && !decisions.get(id)?.leave
    && !decisions.get(id)?.start && !decisions.get(id)?.end && now < checkInWindow(schedule).opens);
  const completed = scheduled.flatMap(choice => {
    const start = decisions.get(choice.id)?.start ?? choice.session?.checked_in_at;
    const end = decisions.get(choice.id)?.end ?? choice.session?.checked_out_at;
    const workDate = choice.schedule.work_date ?? businessDate(new Date(choice.schedule.scheduled_start_at));
    return start && end && !decisions.get(choice.id)?.leave && (workDate === date || businessDate(new Date(end)) === date)
      ? [{ choice, start, end }] : [];
  }).sort((a, b) => Date.parse(b.end) - Date.parse(a.end))[0];
  const hasWorkToday = scheduled.some(({ schedule }) => (schedule.work_date
    ?? businessDate(new Date(schedule.scheduled_start_at))) === date);

  const boundaries: number[] = [];
  const warnings = scheduled.flatMap(({ id, schedule, session }) => {
    const decision = decisions.get(id);
    if (decision?.leave || decision?.zeroStatus) return [];
    const { opens, last, end: plannedEnd } = checkInWindow(schedule);
    const closes = Math.min(last + 1, plannedEnd);
    const deadline = session ? Date.parse(session.checkout_deadline_at) + 1 : plannedEnd;
    const start = decision?.start ?? session?.checked_in_at;
    const end = decision?.end ?? session?.checked_out_at;
    boundaries.push(opens, closes, plannedEnd, deadline);
    if (session?.checked_in_at) boundaries.push(Date.parse(session.checked_in_at) + 1);
    const missingIn = !start && now >= (end ? closes : plannedEnd);
    const missingOut = !end && (session?.state === 'MISSING_CHECKOUT' || now >= deadline);
    if (!missingIn && !missingOut) return [];
    const type: Extract<SupplementalType, 'MISSING_IN' | 'MISSING_OUT' | 'MISSING_BOTH'> =
      missingIn ? (missingOut ? 'MISSING_BOTH' : 'MISSING_IN') : 'MISSING_OUT';
    return [{ id, schedule, type, pending: !!decision?.pending }];
  });
  return { checkout, checkin, upcoming, completed, hasWorkToday, warnings: warnings.reverse(),
    nextBoundary: Math.min(...boundaries.filter(time => time > now)) };
}
