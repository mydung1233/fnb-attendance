import { readZeroStatus } from '../phase5/timesheetClosing';
import { limitsFor } from './attendanceSettings';
import { readSettings } from './attendanceSettingsService';
import { supabase } from '@/src/lib/supabase';
import { addDays } from '@/src/phase3/dates';
import {
  attendanceQueryWindow, buildShiftChoices, type AttendanceBranch, type AttendanceSchedule,
  type AttendanceScope, type CheckInSession,
} from './checkIn';
import type { DashboardDecision } from './dashboardAttendance';

const scheduleFields = 'id,branch_id,status,shift_name_snapshot,scheduled_start_at,scheduled_end_at';
const sessionFields = 'schedule_id,branch_id,state,checked_in_at,checked_out_at,checkout_deadline_at';
const PAGE_SIZE = 100;

export async function readPersonalAttendanceSession(uid: string, scheduleId: string, signal: AbortSignal) {
  const { data, error } = await supabase.from('attendance_sessions').select(sessionFields)
    .eq('employee_id', uid).eq('schedule_id', scheduleId).abortSignal(signal).maybeSingle<CheckInSession>();
  if (error) throw error;
  return data;
}

async function pages<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await query(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

export async function readCheckInScreen(uid: string, date: string, scheduleId?: string, dashboard = false) {
  const { rows } = await readSettings();
  const { start, end } = attendanceQueryWindow(date, addDays(date, 1), rows[0]);
  const [scheduled, open, employee, assignments, requested, future, missed] = await Promise.all([
    pages<AttendanceSchedule>((from, to) => supabase.from('work_schedules').select(scheduleFields)
      .eq('employee_id', uid).eq('status', 'SCHEDULED').lt('scheduled_start_at', end).gt('scheduled_end_at', start)
      .order('scheduled_start_at').order('id').range(from, to).returns<AttendanceSchedule[]>()),
    // Session RLS can expose an open row even when the associated schedule is hidden.
    supabase.from('attendance_sessions').select(sessionFields + ',schedule:work_schedules(' + scheduleFields + ')')
      .eq('employee_id', uid).eq('state', 'OPEN')
      .returns<(CheckInSession & { schedule: AttendanceSchedule | null })[]>(),
    supabase.from('employees').select('is_active,start_date').eq('user_id', uid).maybeSingle(),
    supabase.from('branch_assignments').select('branch_id,assigned_at').eq('user_id', uid).is('ended_at', null),
    scheduleId ? supabase.from('work_schedules').select(scheduleFields).eq('employee_id', uid)
      .eq('status', 'SCHEDULED').eq('id', scheduleId).maybeSingle<AttendanceSchedule>() : null,
    dashboard ? supabase.from('work_schedules').select(scheduleFields + ',work_date').eq('employee_id', uid)
      .eq('status', 'SCHEDULED').gte('scheduled_start_at', end).order('scheduled_start_at').order('id')
      .limit(1).returns<AttendanceSchedule[]>() : null,
    dashboard ? pages<CheckInSession & { schedule: AttendanceSchedule | null }>((from, to) =>
      supabase.from('attendance_sessions').select(sessionFields + ',schedule:work_schedules(' + scheduleFields + ',work_date)')
        .eq('employee_id', uid).eq('state', 'MISSING_CHECKOUT').order('schedule_id')
        .range(from, to).returns<(CheckInSession & { schedule: AttendanceSchedule | null })[]>()) : [],
  ]);
  if (open.error) throw open.error;
  if (employee.error) throw employee.error;
  if (assignments.error) throw assignments.error;
  if (requested?.error) throw requested.error;
  if (future?.error) throw future.error;

  const target = requested?.data;
  if (target && !scheduled.some(row => row.id === target.id)) scheduled.push(target);
  scheduled.push(...(future?.data ?? []));
  const sessions = new Map([...(open.data ?? []), ...missed].map((session) => [session.schedule_id, session]));
  const schedules = new Map(scheduled.map((schedule) => [schedule.id, schedule]));
  for (const session of sessions.values()) {
    if (session.schedule) schedules.set(session.schedule.id, session.schedule);
  }

  for (let offset = 0; offset < scheduled.length; offset += PAGE_SIZE) {
    const ids = scheduled.slice(offset, offset + PAGE_SIZE).map((schedule) => schedule.id);
    const { data, error } = await supabase.from('attendance_sessions').select(sessionFields)
      .eq('employee_id', uid).in('schedule_id', ids).returns<CheckInSession[]>();
    if (error) throw error;
    const late = await supabase.from('employee_requests').select('schedule_id,proposed_in')
      .eq('employee_id', uid).eq('kind', 'LATE').eq('status', 'APPROVED').in('schedule_id', ids)
      .returns<{ schedule_id: string; proposed_in: string }[]>();
    if (late.error) throw late.error;
    for (const request of late.data ?? []) {
      const schedule = schedules.get(request.schedule_id);
      if (schedule) schedule.approvedLateUntil = request.proposed_in;
    }
    for (const session of data ?? []) sessions.set(session.schedule_id, { ...session, schedule: schedules.get(session.schedule_id) ?? null });
  }

  for (const schedule of schedules.values()) {
    schedule.limits = limitsFor(rows, schedule.scheduled_start_at, sessions.get(schedule.id)?.checked_in_at);
  }
  const branchIds = [...new Set([
    ...Array.from(schedules.values(), (schedule) => schedule.branch_id),
    ...Array.from(sessions.values(), (session) => session.branch_id),
  ])];
  const branches: AttendanceBranch[] = [];
  for (let offset = 0; offset < branchIds.length; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from('branches').select('id,name,is_active,latitude,longitude,attendance_radius_m')
      .in('id', branchIds.slice(offset, offset + PAGE_SIZE)).returns<AttendanceBranch[]>();
    if (error) throw error;
    branches.push(...(data ?? []));
  }

  const scope: AttendanceScope = { employee: employee.data, assignments: assignments.data ?? [] };
  return { choices: buildShiftChoices([...schedules.values()], [...sessions.values()], branches), scope };
}

type RequestDecision = { schedule_id: string; kind: string; status: string; supplemental_type: string | null;
  proposed_in: string | null; proposed_out: string | null };
type AdminDecision = { schedule_id: string; proposed_in: string; proposed_out: string };

export async function readDashboardAttendance(uid: string, date: string) {
  const [result, candidateRequests] = await Promise.all([
    readCheckInScreen(uid, date, undefined, true),
    pages<{ schedule_candidates: { id: string }[] }>((from, to) => supabase.from('employee_requests')
      .select('schedule_candidates').eq('employee_id', uid).eq('status', 'PENDING').eq('supplemental_type', 'MISSING_OUT')
      .not('schedule_candidates', 'is', null).order('id').range(from, to).returns<{ schedule_candidates: { id: string }[] }[]>()),
  ]);
  const decisions = new Map<string, DashboardDecision>();
  for (const request of candidateRequests) {
    for (const candidate of request.schedule_candidates) decisions.set(candidate.id, { pending: true });
  }
  const ids = result.choices.map(choice => choice.id);
  for (let offset = 0; offset < ids.length; offset += PAGE_SIZE) {
    const batch = ids.slice(offset, offset + PAGE_SIZE);
    const [zeros, requests, overrides] = await Promise.all([
      readZeroStatus(batch),
      pages<RequestDecision>((from, to) => supabase.from('employee_requests')
        .select('schedule_id,kind,status,supplemental_type,proposed_in,proposed_out')
        .eq('employee_id', uid).in('schedule_id', batch).in('kind', ['ADJUSTMENT', 'LEAVE']).in('status', ['PENDING', 'APPROVED'])
        .order('created_at').order('id').range(from, to).returns<RequestDecision[]>()),
      pages<AdminDecision>((from, to) => supabase.from('attendance_corrections')
        .select('schedule_id,proposed_in,proposed_out').eq('employee_id', uid)
        .in('schedule_id', batch).eq('status', 'EFFECTIVE').neq('correction_type', 'OVERTIME')
        .order('created_at').order('id').range(from, to).returns<AdminDecision[]>()),
    ]);
    for (const z of zeros) if (z.resolved) decisions.set(z.schedule_id, {
      zeroStatus: z.absent ? 'Vắng không phép' : 'Đã xác nhận không tính công',
    });
    for (const row of requests) {
      const decision = decisions.get(row.schedule_id) ?? {};
      if (row.kind === 'LEAVE' && row.status === 'APPROVED') decision.leave = true;
      if (row.kind === 'ADJUSTMENT' && row.supplemental_type !== 'OVERTIME') {
        if (row.status === 'APPROVED') {
          decision.start = row.proposed_in;
          decision.end = row.proposed_out;
        } else decision.pending = true;
      }
      decisions.set(row.schedule_id, decision);
    }
    for (const row of overrides) {
      decisions.set(row.schedule_id, { ...decisions.get(row.schedule_id), start: row.proposed_in, end: row.proposed_out });
    }
  }
  return { ...result, date, decisions };
}
