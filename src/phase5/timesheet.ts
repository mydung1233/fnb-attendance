import { defaults, type Revision } from '@/src/phase4/attendanceSettings';
import type { AttendanceState, AttendanceRow } from '@/src/phase4/history';
import type { WorkSchedule } from '@/src/phase3/types';
import type { RequestKind } from './requestPolicy';
import type { SupplementalType } from './supplementalAttendance';
import { checkoutCorrection, checkoutSupplementLabels } from '@/src/phase4/checkout';
import type { AttendanceCorrection } from './attendanceCorrections';
import type { ClosingStatus, FinalizedRow } from './timesheetClosing';

export const correctionSource = (role: AttendanceCorrection['actor_role']) =>
  role === 'ADMIN' ? 'Quản trị viên bổ sung công' : 'Quản lý bổ sung công';

export type TimesheetSession = { schedule_id: string; state: AttendanceState; checked_in_at: string; checked_out_at: string | null; checkout_deadline_at?: string; limits_revision?: number } & Partial<Pick<AttendanceRow, 'check_in_timing' | 'check_out_timing'>>;
type CreditRequest = { employee_id?: string; schedule_id: string | null; kind: RequestKind; proposed_in: string | null; proposed_out: string | null;
  supplemental_type?: SupplementalType | null; status?: 'PENDING' | 'APPROVED' | 'REJECTED'; correction?: AttendanceCorrection;
  id?: string; original_in?: string | null; original_out?: string | null; reason?: string; attachment_path?: string | null;
  decided_by?: string | null; decided_at?: string | null };
type ReportSchedule = Pick<WorkSchedule, 'id' | 'employee_id' | 'branch_id' | 'work_date' | 'scheduled_start_at'
  | 'scheduled_end_at' | 'shift_name_snapshot' | 'break_minutes_snapshot' | 'break_offset_snapshot' | 'break_paid_snapshot' | 'department_id_snapshot'> & { limits?: Revision };
export const supplementalShiftLabel = 'Ca làm việc bổ sung';
export type UnassignedCredit = { id: string; employee_id: string; branch_id: string; work_date: string; correction?: AttendanceCorrection;
  department_id_snapshot: string | null; proposed_in: string; proposed_out: string; decided_by?: string | null; decided_at?: string | null; supplemental_type?: SupplementalType };
const minute = 60_000;
type Period = { from: number; to: number };
const period = (start: string, end: string) => ({ from: Date.parse(start), to: Date.parse(end) });
function availablePeriods(base: Period, exclusions: Period[]) {
  if (!(base.to > base.from)) return [];
  let cursor = base.from;
  const remaining: Period[] = [];
  for (const item of [...exclusions].sort((a, b) => a.from - b.from)) {
    if (!(item.to > item.from) || item.to <= cursor || item.from >= base.to) continue;
    if (item.from > cursor) remaining.push({ from: cursor, to: item.from });
    cursor = Math.min(base.to, item.to);
  }
  if (base.to > cursor) remaining.push({ from: cursor, to: base.to });
  return remaining;
}
const duration = (periods: Period[]) => periods.reduce((sum, item) => sum + item.to - item.from, 0);

type Window = Pick<ReportSchedule, 'scheduled_start_at' | 'scheduled_end_at' | 'break_offset_snapshot' | 'break_paid_snapshot' | 'limits'>;

// Mirror attendance_credit_parts for previews. Legacy breaks have no known position.
function withoutBreak(ranges: Period[], schedule: Window, minutes: number) {
  const offset = schedule.break_offset_snapshot;
  if (schedule.break_paid_snapshot) return { ranges, fixed: 0 };
  if (offset == null) return { ranges, fixed: minutes };
  const from = planned(schedule).from + offset * minute;
  const pause = { from, to: from + minutes * minute };
  return { ranges: ranges.flatMap(r => availablePeriods(r, [pause])), fixed: 0 };
}
const minuteStart = (instant: number) => Math.floor(instant / minute) * minute;
const planned = (s: Window) => ({
  from: minuteStart(Date.parse(s.scheduled_start_at)), to: minuteStart(Date.parse(s.scheduled_end_at)),
});

// Normalize the pair once, before splitting for breaks, leave, OT or other rows.
function regularPeriod(raw: Period, schedule: Window): Period {
  const bounds = planned(schedule);
  const from = minuteStart(raw.from), to = minuteStart(raw.to);
  if (!(from < to && from < bounds.to && to > bounds.from)) return { from: bounds.from, to: bounds.from };
  const limits = schedule.limits ?? defaults;
  return {
    from: from <= bounds.from + limits.late_in_minutes * minute ? bounds.from : from,
    to: to >= bounds.to - limits.early_out_minutes * minute ? bounds.to : to,
  };
}

const wholeMinutes = (ms: number) => Math.floor(ms / minute);
function splitCredit(ranges: Period[], schedule: Window, rest: number) {
  const net = withoutBreak(ranges, schedule, rest);
  const regularMinutes = Math.max(0, wholeMinutes(duration(net.ranges)) - net.fixed);
  return { regularMinutes, outsideApprovedMinutes: 0 };
}

export function periodCreditMinutes(start: string, end: string, breakMinutes: number, away?: CreditRequest, schedule?: Window) {
  const exclusions = away?.proposed_in && away?.proposed_out ? [period(away.proposed_in, away.proposed_out)] : [];
  const raw = period(start, end);
  const base = schedule ? regularPeriod(raw, schedule) : raw;
  if (schedule) {
    const parts = splitCredit(availablePeriods(base, exclusions), schedule, breakMinutes);
    return parts.regularMinutes + parts.outsideApprovedMinutes;
  }
  return Math.max(0, wholeMinutes(duration(availablePeriods(base, exclusions))) - breakMinutes);
}

export type ZeroDecision = {
  schedule_id: string; resolved: boolean; absent: boolean; eligible: boolean; can_cancel: boolean;
  token: string | null; actor: string | null; confirmed_at: string | null; reason: string | null;
};

export type LiveCredit = {
  schedule_id: string; effective_in: string | null; effective_out: string | null;
  regular_minutes: number; outside_minutes: number; overtime_minutes: number;
};

export function buildTimesheet(schedules: WorkSchedule[], sessions: TimesheetSession[], requests: CreditRequest[], unassigned: UnassignedCredit[] = [],
  corrections: AttendanceCorrection[] = [], finalized: FinalizedRow[] = [], live: LiveCredit[] = [], decisionsZero: ZeroDecision[] = []) {
  const zeros = new Map(decisionsZero.map(item => [item.schedule_id, item]));
  const official = new Map(live.map(item => [item.schedule_id, item]));
  const snapshots = new Map(finalized.map(row => [row.row_id, row]));
  const effective = corrections.filter(row => row.status === 'EFFECTIVE');
  const administrative: CreditRequest[] = effective.filter(row => row.schedule_id).map(correction => ({
    ...correction, kind: 'ADJUSTMENT', status: 'APPROVED', supplemental_type: correction.correction_type, correction,
  }));
  const approved = requests.filter(row => row.status === undefined || row.status === 'APPROVED')
    .sort((a,b) => (a.decided_at ?? '').localeCompare(b.decided_at ?? '') || (a.id ?? '').localeCompare(b.id ?? ''));
  const pendingCheckout = new Set(requests.filter(row => row.status === 'PENDING' && checkoutCorrection(row)).map(row => row.schedule_id));
  const pendingSupplement = new Set(requests.filter(row => row.status === 'PENDING' && row.kind === 'ADJUSTMENT').map(row => row.schedule_id));
  const bySchedule = new Map(sessions.map(row => [row.schedule_id, row]));
  const requestsBySchedule = new Map<string, CreditRequest[]>();
  for (const row of approved) {
    if (row.kind !== 'ADJUSTMENT' || !row.schedule_id) continue;
    const previous = requestsBySchedule.get(row.schedule_id) ?? [];
    previous.push(row);
    requestsBySchedule.set(row.schedule_id, previous);
  }
  const correctionsBySchedule = new Map<string, CreditRequest[]>();
  for (const row of administrative) {
    if (!row.schedule_id) continue;
    const previous = correctionsBySchedule.get(row.schedule_id) ?? [];
    previous.push(row);
    correctionsBySchedule.set(row.schedule_id, previous);
  }
  const decisions = new Map([...approved, ...administrative].filter(row => row.supplemental_type !== 'OVERTIME').map(row => [`${row.schedule_id}:${row.kind}`, row]));
  const ordered = [...schedules].sort((a,b) =>
    Date.parse(a.scheduled_start_at) - Date.parse(b.scheduled_start_at) || a.id.localeCompare(b.id));
  const now = Date.now();
  const reports = ordered.map(schedule => {
    const session = bySchedule.get(schedule.id);
    const adjustment = decisions.get(`${schedule.id}:ADJUSTMENT`);
    const leave = decisions.has(`${schedule.id}:LEAVE`);
    const temporary = decisions.get(`${schedule.id}:TEMPORARY_LEAVE`);
    const start = leave ? null : adjustment ? adjustment.proposed_in : session?.checked_in_at ?? null;
    const end = leave ? null : adjustment ? adjustment.proposed_out : session?.checked_out_at ?? null;
    const lateRequest = decisions.get(`${schedule.id}:LATE`);
    const approvedLateUntil = lateRequest && (!lateRequest.employee_id || lateRequest.employee_id === schedule.employee_id)
      ? lateRequest.proposed_in : null;
    const permission = [
      approvedLateUntil && (!start || Date.parse(start) <= Date.parse(approvedLateUntil)) && 'Đi muộn đã duyệt',
      decisions.has(`${schedule.id}:EARLY`) && 'Về sớm đã duyệt',
      temporary && 'Ra ngoài đã duyệt',
    ].filter(Boolean).join(' · ');
    const zero = zeros.get(schedule.id);
    const state = attendanceState({ zero, start, end, schedule, session, leave }, now);
    const status = leave ? 'Nghỉ có phép'
      : state === 'ABSENT' ? 'Vắng không phép' : state === 'ZERO' ? 'Đã xác nhận không tính công'
      : adjustment ? (session && !session.checked_out_at && checkoutCorrection(adjustment)
        ? checkoutSupplementLabels.APPROVED : 'Điều chỉnh đã duyệt')
      : state === 'COMPLETED' ? 'Hoàn tất'
      : state === 'INVALID' ? 'Giờ không hợp lệ'
      : state === 'MISSING_IN' ? 'Thiếu Check-in'
      : state === 'MISSING_BOTH' ? 'Chờ xác nhận'
      : state === 'MISSING_OUT' ? (pendingCheckout.has(schedule.id) ? checkoutSupplementLabels.PENDING : 'Thiếu giờ ra')
      : session ? 'Đang làm việc' : 'Chưa chấm công';
    const raw = start && end ? period(start,end) : undefined;
    const work = raw && regularPeriod(raw, schedule);
    return { schedule, start, end, session, leave, work, approvedLateUntil, status: permission ? `${status} · ${permission}` : status,
      adjustment, temporary, away: temporary?.proposed_in && temporary.proposed_out
        ? period(temporary.proposed_in, temporary.proposed_out) : undefined };
  });
  const reserved = new Map<string, Period[]>();
  const overtimeBySchedule = new Map<string, Period[]>();
  for (const row of [...approved, ...administrative]) {
    if (row.supplemental_type !== 'OVERTIME' || !row.schedule_id || !row.proposed_in || !row.proposed_out) continue;
    overtimeBySchedule.set(row.schedule_id, [...(overtimeBySchedule.get(row.schedule_id) ?? []), period(row.proposed_in, row.proposed_out)]);
  }
  const rows = reports.map(({ schedule, start, end, session, leave, work, status, adjustment, temporary, away, approvedLateUntil }) => {
    const used = reserved.get(schedule.employee_id) ?? [];
    reserved.set(schedule.employee_id, used);
    const extra = leave ? [] : overtimeBySchedule.get(schedule.id) ?? [];
    const otherWork = !extra.length ? [] : reports.flatMap(row => row.schedule.id !== schedule.id && row.schedule.employee_id === schedule.employee_id
      && row.work ? withoutBreak([row.work], row.schedule, row.schedule.break_minutes_snapshot).ranges : []);
    const prior = [...used];
    const localOT = Math.floor(extra.reduce((total, range) => {
      const available = availablePeriods(range, [...used, ...otherWork, ...(away ? [away] : [])]);
      used.push(...available);
      return total + duration(available);
    }, 0) / minute);
    const available = work ? availablePeriods(work, [...used, ...(away ? [away] : [])]) : [];
    // Cross-row conflicts are blocked at closing. Preview only the unreserved portion.
    const conflicts = [...extra, ...(work ? [work] : [])].some(r =>
      [...prior, ...otherWork].some(other => other.from < r.to && other.to > r.from));
    const server = leave || conflicts || snapshots.has(schedule.id) ? undefined : official.get(schedule.id);
    if (server && (server.effective_in !== start || server.effective_out !== end)) {
      throw new Error('Giờ chấm công đã thay đổi. Vui lòng tải lại bảng công.');
    }
    const { regularMinutes, outsideApprovedMinutes } = server
      ? { regularMinutes: server.regular_minutes, outsideApprovedMinutes: server.outside_minutes }
      : splitCredit(available, schedule, schedule.break_minutes_snapshot);
    const overtimeMinutes = server?.overtime_minutes ?? localOT;
    const nonOvertime = regularMinutes + outsideApprovedMinutes;
    used.push(...withoutBreak(available, schedule, schedule.break_minutes_snapshot).ranges);
    const actual = session?.checked_out_at ? period(session.checked_in_at, session.checked_out_at) : undefined;
    const snapshot = snapshots.get(schedule.id);
    const presence = actual && actual.to > actual.from ? actual : undefined;
    const beforeMs = presence ? Math.max(0, Math.min(presence.to, planned(schedule).from) - presence.from) : 0;
    const afterMs = presence ? Math.max(0, presence.to - Math.max(presence.from, planned(schedule).to)) : 0;
    const changes = correctionsBySchedule.get(schedule.id) ?? [];
    const requestAdjustments = requestsBySchedule.get(schedule.id) ?? [];
    const sources = new Set([
      session && 'Chấm công trực tiếp',
      (adjustment && !adjustment.correction || requestAdjustments.some(row => row.supplemental_type === 'OVERTIME')) && 'Bổ sung được duyệt',
      ...changes.map(row => correctionSource(row.correction!.actor_role)),
    ].filter(Boolean));
    return { schedule: schedule as ReportSchedule, assignment: schedule as WorkSchedule | undefined,
      zero: zeros.get(schedule.id), start, end, session, leave, status, approvedLateUntil, requestId: null as string | null, approval: undefined as UnassignedCredit | undefined,
      adjustment: adjustment as CreditRequest | undefined, temporary: temporary as CreditRequest | undefined,
      pendingCheckout: !!session && !session.checked_out_at && pendingCheckout.has(schedule.id),
      pendingSupplement: pendingSupplement.has(schedule.id),
      correction: changes[0]?.correction, requestAdjustments,
      originalMinutes: !presence ? 0 : snapshot && !snapshot.minute_grace
        ? wholeMinutes(presence.to - presence.from)
        : wholeMinutes(minuteStart(presence.to) - minuteStart(presence.from)),
      regularMinutes, outsideApprovedMinutes, beforeMs, afterMs, overtimeRanges: extra,
      adjustedMinutes: adjustment?.correction?.correction_type === 'CORRECTION' ? regularMinutes : 0,
      supplementalMinutes: adjustment && adjustment.correction?.correction_type !== 'CORRECTION' ? nonOvertime : outsideApprovedMinutes,
      overtimeMinutes, minutes: nonOvertime + overtimeMinutes,
      scheduledMinutes: periodCreditMinutes(schedule.scheduled_start_at, schedule.scheduled_end_at, schedule.break_minutes_snapshot, undefined, schedule),
      source: [...sources].join(' · '), closing: undefined as ClosingStatus | undefined, legacyTiming: false,
    };
  });
  for (const item of [...unassigned, ...effective.filter(row => !row.schedule_id).map(correction => ({ ...correction, correction, supplemental_type: correction.correction_type }))]) {
    const used = reserved.get(item.employee_id) ?? [];
    const range = period(item.proposed_in, item.proposed_out);
    const minutes = Math.floor(duration(availablePeriods(range, used)) / minute);
    const overtime = item.supplemental_type === 'OVERTIME';
    reserved.set(item.employee_id, [...used, range]);
    rows.push({
      schedule: { ...item, shift_name_snapshot: supplementalShiftLabel, scheduled_start_at: item.proposed_in,
        scheduled_end_at: item.proposed_out, break_minutes_snapshot: 0 },
      zero: undefined, assignment: undefined, approvedLateUntil: null, start: item.proposed_in, end: item.proposed_out, session: undefined, leave: false, status: 'Bổ sung được duyệt',
      requestId: item.id, approval: item, correction: item.correction, requestAdjustments: [], originalMinutes: 0,
      regularMinutes: 0, outsideApprovedMinutes: overtime ? 0 : minutes, beforeMs: 0, afterMs: 0, overtimeRanges: [],
      adjustedMinutes: 0, scheduledMinutes: 0, minutes, supplementalMinutes: overtime ? 0 : minutes,
      adjustment: undefined, temporary: undefined, pendingCheckout: false, pendingSupplement: false,
      overtimeMinutes: overtime ? minutes : 0, source: item.correction ? correctionSource(item.correction.actor_role) : 'Bổ sung được duyệt',
      closing: undefined, legacyTiming: false,
    });
  }
  return rows.map(row => {
    const snapshot = snapshots.get(row.schedule.id);
    return snapshot ? { ...row, legacyTiming: !snapshot.minute_grace, regularMinutes: null, outsideApprovedMinutes: null, closing: { month: snapshot.month, version: snapshot.version },
      start: snapshot.effective_in, end: snapshot.effective_out, minutes: snapshot.credited_minutes,
      scheduledMinutes: snapshot.scheduled_minutes, supplementalMinutes: snapshot.supplemental_minutes,
      adjustedMinutes: snapshot.adjusted_minutes, overtimeMinutes: snapshot.overtime_minutes,
      status: row.zero?.absent ? 'Vắng không phép' : snapshot.zero_credit_reason ? 'Đã xác nhận không tính công' : row.status } : row;
  }).sort((a,b) => Date.parse(a.schedule.scheduled_start_at) - Date.parse(b.schedule.scheduled_start_at));
}

export type TimesheetRow = ReturnType<typeof buildTimesheet>[number];

// A historical action keeps its own timestamps. The effective pair uses the
// published minutes (including legacy snapshots), with OT displayed separately.
export function historyCredit(row: TimesheetRow | undefined, start: string, end: string, overtime = false) {
  if (!row) return undefined;
  if (overtime) return periodCreditMinutes(start, end, 0, row.temporary);
  if (row.start && row.end && Date.parse(start) === Date.parse(row.start) && Date.parse(end) === Date.parse(row.end))
    return Math.max(0, row.minutes - row.overtimeMinutes);
  if (row.legacyTiming) return undefined;
  return previewCorrection(row, start, end, false);
}

export function previewCorrection(row: TimesheetRow | undefined, start: string, end: string, overtime: boolean) {
  const away = row?.temporary;
  const excluded = [...(row?.overtimeRanges ?? [])];
  if (away?.proposed_in && away.proposed_out) excluded.push(period(away.proposed_in, away.proposed_out));
  const raw = period(start, end);
  const available = availablePeriods(!overtime && row?.assignment ? regularPeriod(raw, row.schedule) : raw, excluded);
  const minutes = wholeMinutes(duration(available));
  if (overtime || !row?.assignment) return minutes;
  const parts = splitCredit(available, row.schedule, row.schedule.break_minutes_snapshot);
  return parts.regularMinutes + parts.outsideApprovedMinutes;
}

export function attendanceState(row: { zero?: ZeroDecision; start: string | null; end: string | null; leave: boolean; session?: TimesheetSession; schedule: Window }, now: number) {
  const { start, end, session, schedule } = row;
  if (row.leave) return 'LEAVE';
  if (start && end) return Date.parse(end) > Date.parse(start) ? 'COMPLETED' : 'INVALID';
  if (row.zero?.resolved) return row.zero.absent ? 'ABSENT' : 'ZERO';
  if (end) return 'MISSING_IN';
  const ended = now >= Date.parse(schedule.scheduled_end_at);
  if (!start) return ended ? 'MISSING_BOTH' : 'NOT_STARTED';
  const overdue = session?.checkout_deadline_at && now > Date.parse(session.checkout_deadline_at);
  return ended && (session?.state === 'MISSING_CHECKOUT' || overdue) ? 'MISSING_OUT' : 'WORKING';
}

export function effectiveAttendanceTiming(row: TimesheetRow, now = Date.now()) {
  const { start, end, schedule, session } = row;
  const limits = (schedule as ReportSchedule).limits ?? defaults;
  const originalIn = !!start && !!session && Date.parse(start) === Date.parse(session.checked_in_at);
  const originalOut = !!end && !!session?.checked_out_at && Date.parse(end) === Date.parse(session.checked_out_at);
  // Old closed months retain their recorded flags and pre-migration precision.
  const clock = (value: string) => row.legacyTiming ? Date.parse(value) : minuteStart(Date.parse(value));
  const lateBy = start ? clock(start) - clock(schedule.scheduled_start_at) : 0;
  const earlyBy = end ? clock(schedule.scheduled_end_at) - clock(end) : 0;
  const late = !row.leave && (row.legacyTiming && originalIn && session?.check_in_timing
    ? session.check_in_timing === 'LATE_IN' : lateBy > limits.late_in_minutes * minute);
  const early = !row.leave && (row.legacyTiming && originalOut && session?.check_out_timing
    ? session.check_out_timing === 'EARLY_OUT' : earlyBy > limits.early_out_minutes * minute);
  const excused = late && !!start && !!row.approvedLateUntil && Date.parse(start) <= Date.parse(row.approvedLateUntil);
  return {
    late, excused, lateLabel: excused ? 'Đi muộn có phép' : 'Đi muộn không phép',
    early,
    lateOut: row.legacyTiming && !row.leave && originalOut && session?.check_out_timing === 'LATE_OUT',
    lateMinutes: late ? Math.max(0, wholeMinutes(lateBy)) : 0,
    earlyMinutes: early ? Math.max(0, wholeMinutes(earlyBy)) : 0,
    missingOut: attendanceState(row, now) === 'MISSING_OUT',
  };
}
export type Labels = { branches: Map<string, string>; employees: Map<string, string>; departments?: Map<string, string>; employeeCodes?: Map<string, string> };

export function summarizeTimesheet(rows: readonly TimesheetRow[], now: number) {
  return rows.reduce((sum, row) => {
    const timing = effectiveAttendanceTiming(row, now);
    const state = attendanceState(row, now);
    sum.assigned += row.scheduledMinutes;
    sum.original += row.originalMinutes;
    sum.credited += row.minutes;
    sum.supplemental += row.supplementalMinutes;
    sum.adjusted += row.adjustedMinutes;
    sum.overtime += row.overtimeMinutes;
    if (row.assignment && state === 'COMPLETED') sum.complete++;
    if (row.session) sum.sessions++;
    if (row.assignment && row.minutes > 0) sum.creditedShifts++;
    if (state === 'MISSING_IN') sum.missingIn++;
    if (timing.late) {
      sum.late++;
      if (timing.excused) sum.excusedLate++;
      sum.lateMinutes += timing.lateMinutes;
    }
    if (timing.early) {
      sum.early++;
      sum.earlyMinutes += timing.earlyMinutes;
    }
    if (row.leave) sum.leave++;
    if (timing.missingOut) sum.missing++;
    if (state === 'MISSING_BOTH') sum.missingBoth++;
    if (state === 'ABSENT') sum.absent++;
    return sum;
  }, { assigned: 0, original: 0, credited: 0, supplemental: 0, adjusted: 0, overtime: 0, complete: 0, sessions: 0, creditedShifts: 0, missingIn: 0, late: 0, excusedLate: 0, lateMinutes: 0, early: 0, earlyMinutes: 0, leave: 0, missing: 0, missingBoth: 0, absent: 0 });
}
