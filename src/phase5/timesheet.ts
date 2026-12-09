import type { AttendanceState, AttendanceRow } from '@/src/phase4/history';
import type { WorkSchedule } from '@/src/phase3/types';
import type { RequestKind } from './requestPolicy';
import type { SupplementalType } from './supplementalAttendance';
import { checkoutCorrection, checkoutSupplementLabels, missedCheckout } from '@/src/phase4/checkout';
import type { AttendanceCorrection } from './attendanceCorrections';
import type { ClosingStatus, FinalizedRow } from './timesheetClosing';

export const correctionSource = (role: AttendanceCorrection['actor_role']) =>
  role === 'ADMIN' ? 'Quản trị viên bổ sung công' : 'Quản lý bổ sung công';

export type TimesheetSession = { schedule_id: string; state: AttendanceState; checked_in_at: string; checked_out_at: string | null; checkout_deadline_at?: string } & Partial<Pick<AttendanceRow, 'check_in_timing' | 'check_out_timing'>>;
type CreditRequest = { schedule_id: string | null; kind: RequestKind; proposed_in: string | null; proposed_out: string | null;
  supplemental_type?: SupplementalType | null; status?: 'PENDING' | 'APPROVED' | 'REJECTED'; correction?: AttendanceCorrection;
  id?: string; original_in?: string | null; original_out?: string | null; reason?: string; attachment_path?: string | null;
  decided_by?: string | null; decided_at?: string | null };
type ReportSchedule = Pick<WorkSchedule, 'id' | 'employee_id' | 'branch_id' | 'work_date' | 'scheduled_start_at'
  | 'scheduled_end_at' | 'shift_name_snapshot' | 'break_minutes_snapshot' | 'department_id_snapshot'>;
export const supplementalShiftLabel = 'Ca làm việc bổ sung';
export type UnassignedCredit = { id: string; employee_id: string; branch_id: string; work_date: string; correction?: AttendanceCorrection;
  department_id_snapshot: string | null; proposed_in: string; proposed_out: string; decided_by?: string | null; decided_at?: string | null; supplemental_type?: SupplementalType };
const minute = 60_000;
type Period = { from: number; to: number };
const period = (start: string, end: string) => ({ from: Date.parse(start), to: Date.parse(end) });
function availablePeriods(base: Period, exclusions: Period[]) {
  let cursor = base.from;
  const remaining: Period[] = [];
  for (const item of [...exclusions].sort((a, b) => a.from - b.from)) {
    if (item.to <= cursor || item.from >= base.to) continue;
    if (item.from > cursor) remaining.push({ from: cursor, to: item.from });
    cursor = Math.min(base.to, item.to);
  }
  if (base.to > cursor) remaining.push({ from: cursor, to: base.to });
  return remaining;
}
const duration = (periods: Period[]) => periods.reduce((sum, item) => sum + item.to - item.from, 0);

export function periodCreditMinutes(start: string, end: string, breakMinutes: number, away?: CreditRequest) {
  const exclusions = away?.proposed_in && away?.proposed_out ? [period(away.proposed_in, away.proposed_out)] : [];
  return Math.max(0, Math.floor(duration(availablePeriods(period(start, end), exclusions)) / minute) - breakMinutes);
}

export function buildTimesheet(schedules: WorkSchedule[], sessions: TimesheetSession[], requests: CreditRequest[], unassigned: UnassignedCredit[] = [],
  corrections: AttendanceCorrection[] = [], finalized: FinalizedRow[] = []) {
  const effective = corrections.filter(row => row.status === 'EFFECTIVE');
  const administrative: CreditRequest[] = effective.filter(row => row.schedule_id).map(correction => ({
    ...correction, kind: 'ADJUSTMENT', status: 'APPROVED', supplemental_type: correction.correction_type, correction,
  }));
  const approved = requests.filter(row => row.status === undefined || row.status === 'APPROVED');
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
  const reports = schedules.map(schedule => {
    const session = bySchedule.get(schedule.id);
    const adjustment = decisions.get(`${schedule.id}:ADJUSTMENT`);
    const leave = decisions.has(`${schedule.id}:LEAVE`);
    const temporary = decisions.get(`${schedule.id}:TEMPORARY_LEAVE`);
    const start = leave ? null : adjustment ? adjustment.proposed_in : session?.checked_in_at ?? null;
    const end = leave ? null : adjustment ? adjustment.proposed_out : session?.checked_out_at ?? null;
    const permission = [
      decisions.has(`${schedule.id}:LATE`) && 'Đi muộn đã duyệt',
      decisions.has(`${schedule.id}:EARLY`) && 'Về sớm đã duyệt',
      temporary && 'Ra ngoài đã duyệt',
    ].filter(Boolean).join(' · ');
    const missing = session && !session.checked_out_at && (session.state === 'MISSING_CHECKOUT'
      || (session.checkout_deadline_at && missedCheckout({ ...session, checkout_deadline_at: session.checkout_deadline_at }, Date.now())));
    const status = leave ? 'Nghỉ đã duyệt'
      : adjustment ? (session && !session.checked_out_at && checkoutCorrection(adjustment)
        ? checkoutSupplementLabels.APPROVED : 'Điều chỉnh đã duyệt')
      : end ? 'Hoàn tất'
      : missing ? (pendingCheckout.has(schedule.id) ? checkoutSupplementLabels.PENDING : 'Thiếu giờ ra')
      : session ? 'Đang mở' : 'Chưa ghi nhận';
    return { schedule, start, end, session, leave, status: permission ? `${status} · ${permission}` : status,
      adjustment, temporary, away: temporary?.proposed_in && temporary.proposed_out
        ? period(temporary.proposed_in, temporary.proposed_out) : undefined };
  });
  const reserved = new Map<string, Period[]>();
  const overtimeBySchedule = new Map<string, Period[]>();
  for (const row of [...approved, ...administrative]) {
    if (row.supplemental_type !== 'OVERTIME' || !row.schedule_id || !row.proposed_in || !row.proposed_out) continue;
    overtimeBySchedule.set(row.schedule_id, [...(overtimeBySchedule.get(row.schedule_id) ?? []), period(row.proposed_in, row.proposed_out)]);
  }
  const rows = reports.map(({ schedule, start, end, session, leave, status, adjustment, temporary, away }) => {
    const used = reserved.get(schedule.employee_id) ?? [];
    reserved.set(schedule.employee_id, used);
    const work = start && end ? period(start, end) : undefined;
    const extra = leave ? [] : overtimeBySchedule.get(schedule.id) ?? [];
    const otherWork = !extra.length ? [] : reports.flatMap(row => row.schedule.id !== schedule.id && row.schedule.employee_id === schedule.employee_id
      && row.start && row.end ? [period(row.start,row.end)] : []);
    const overtimeMinutes = Math.floor(extra.reduce((total, range) => {
      const available = availablePeriods(range, [...used, ...otherWork, ...(away ? [away] : [])]);
      used.push(...available);
      return total + duration(available);
    }, 0) / minute);
    const regular = work ? Math.max(0, Math.floor(duration(availablePeriods(work, [...used, ...(away ? [away] : [])])) / minute)
      - schedule.break_minutes_snapshot) : 0;
    if (work) used.push(work);
    const changes = correctionsBySchedule.get(schedule.id) ?? [];
    const requestAdjustments = requestsBySchedule.get(schedule.id) ?? [];
    const sources = new Set([
      session && 'Chấm công trực tiếp',
      (adjustment && !adjustment.correction || requestAdjustments.some(row => row.supplemental_type === 'OVERTIME')) && 'Bổ sung được duyệt',
      ...changes.map(row => correctionSource(row.correction!.actor_role)),
    ].filter(Boolean));
    return { schedule: schedule as ReportSchedule, assignment: schedule as WorkSchedule | undefined,
      start, end, session, leave, status, requestId: null as string | null, approval: undefined as UnassignedCredit | undefined,
      adjustment: adjustment as CreditRequest | undefined, temporary: temporary as CreditRequest | undefined,
      pendingCheckout: !!session && !session.checked_out_at && pendingCheckout.has(schedule.id),
      pendingSupplement: pendingSupplement.has(schedule.id),
      correction: changes[0]?.correction, requestAdjustments,
      originalMinutes: session?.checked_out_at ? periodCreditMinutes(session.checked_in_at, session.checked_out_at, 0) : 0,
      adjustedMinutes: adjustment?.correction?.correction_type === 'CORRECTION' ? regular : 0,
      supplementalMinutes: adjustment && adjustment.correction?.correction_type !== 'CORRECTION' ? regular : 0,
      overtimeMinutes, minutes: regular + overtimeMinutes,
      scheduledMinutes: Math.max(0, Math.floor((Date.parse(schedule.scheduled_end_at) - Date.parse(schedule.scheduled_start_at)) / minute)
        - schedule.break_minutes_snapshot),
      source: [...sources].join(' · '), closing: undefined as ClosingStatus | undefined,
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
      assignment: undefined, start: item.proposed_in, end: item.proposed_out, session: undefined, leave: false, status: 'Bổ sung được duyệt',
      requestId: item.id, approval: item, correction: item.correction, requestAdjustments: [], originalMinutes: 0,
      adjustedMinutes: 0, scheduledMinutes: 0, minutes, supplementalMinutes: overtime ? 0 : minutes,
      adjustment: undefined, temporary: undefined, pendingCheckout: false, pendingSupplement: false,
      overtimeMinutes: overtime ? minutes : 0, source: item.correction ? correctionSource(item.correction.actor_role) : 'Bổ sung được duyệt',
      closing: undefined,
    });
  }
  const snapshots = new Map(finalized.map(row => [row.row_id, row]));
  return rows.map(row => {
    const snapshot = snapshots.get(row.schedule.id);
    return snapshot ? { ...row, closing: { month: snapshot.month, version: snapshot.version },
      start: snapshot.effective_in, end: snapshot.effective_out, minutes: snapshot.credited_minutes,
      scheduledMinutes: snapshot.scheduled_minutes, supplementalMinutes: snapshot.supplemental_minutes,
      adjustedMinutes: snapshot.adjusted_minutes, overtimeMinutes: snapshot.overtime_minutes,
      status: snapshot.zero_credit_reason ? 'Đã xác nhận không tính công' : row.status } : row;
  }).sort((a,b) => a.schedule.scheduled_start_at.localeCompare(b.schedule.scheduled_start_at));
}

export type TimesheetRow = ReturnType<typeof buildTimesheet>[number];

export function effectiveAttendanceTiming(row: TimesheetRow) {
  const { start, end, schedule, session } = row;
  const adminAdjusted = !!row.adjustment?.correction;
  return {
    late: adminAdjusted ? !!start && Date.parse(start) > Date.parse(schedule.scheduled_start_at) : session?.check_in_timing === 'LATE_IN',
    early: adminAdjusted ? !!end && Date.parse(end) < Date.parse(schedule.scheduled_end_at) : session?.check_out_timing === 'EARLY_OUT',
    lateOut: !adminAdjusted && session?.check_out_timing === 'LATE_OUT',
    missingOut: !end && session?.state === 'MISSING_CHECKOUT',
  };
}
export type Labels = { branches: Map<string, string>; employees: Map<string, string>; departments?: Map<string, string>; employeeCodes?: Map<string, string> };
