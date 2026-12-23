import { businessDate } from '@/src/phase3/dates';
import { attendanceAction, checkInWindow, type AttendanceScope, type ShiftChoice } from '@/src/phase4/checkIn';
import { resolveDashboardAttendance, type DashboardDecision } from '@/src/phase4/dashboardAttendance';

export function dashboardShifts(choices: ShiftChoice[], scope: AttendanceScope, now: number,
  decisions: ReadonlyMap<string, DashboardDecision>) {
  const today = businessDate(new Date(now));
  const resolved = resolveDashboardAttendance(choices, scope, now, decisions);
  const warnings = new Map(resolved.warnings.map(item => [item.id, item]));
  const ordered = choices.flatMap(choice => {
    const { id, schedule, session } = choice;
    if (!schedule || schedule.status !== 'SCHEDULED') return [];
    const decision = decisions.get(id);
    const start = decision?.start ?? session?.checked_in_at;
    const end = decision?.end ?? session?.checked_out_at;
    const date = schedule.work_date ?? businessDate(new Date(schedule.scheduled_start_at));
    const window = checkInWindow(schedule);
    const warning = warnings.get(id);
    const working = session?.state === 'OPEN' && !end && !warning && !decision?.zeroStatus && !decision?.leave;
    const complete = !!start && !!end && !decision?.leave;
    const checkin = resolved.checkin?.id === id;
    const upcoming = !decision?.leave && !session && !start && !end && now < window.opens;
    const relevant = date === today || working || checkin ||
      (date < today && (now < window.end || (!!end && businessDate(new Date(end)) === today)));
    return [{ id, schedule, branch: choice.branch?.name, date, start, end, warning, working, complete,
      zeroStatus: decision?.zeroStatus, leave: decision?.leave, upcoming, relevant, checkin, checkout: resolved.checkout?.id === id,
      reason: attendanceAction(choice, choices, scope, now).reason }];
  }).sort((a, b) => Date.parse(a.schedule.scheduled_start_at) - Date.parse(b.schedule.scheduled_start_at));

  const shifts = ordered.filter(item => item.relevant);
  const main = shifts.find(item => item.checkout) ?? shifts.find(item => item.working)
    ?? shifts.find(item => item.checkin) ?? shifts.find(item => item.upcoming)
    ?? shifts.find(item => item.warning) ?? shifts.find(item => !item.complete && !item.leave)
    ?? shifts.find(item => item.id === resolved.completed?.choice.id) ?? shifts[0];
  const todayShifts = shifts.filter(item => item.date === today && !item.leave);
  const allComplete = todayShifts.length > 0 && todayShifts.every(item => item.complete) &&
    !shifts.some(item => item.working || item.warning || item.checkin);
  const next = ordered.find(item => item.upcoming && item.id !== main?.id);
  const others = shifts.filter(item => item.id !== main?.id && !item.warning && item.id !== next?.id);
  return { main, next, others, allComplete, nextBoundary: resolved.nextBoundary,
    warnings: resolved.warnings.filter(item => item.id !== main?.id) };
}

export type DashboardShift = NonNullable<ReturnType<typeof dashboardShifts>['main']>;
