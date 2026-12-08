import { supabase } from '@/src/lib/supabase';
import { addDays } from '@/src/phase3/dates';
import {
  attendanceQueryWindow, buildShiftChoices, type AttendanceBranch, type AttendanceSchedule,
  type AttendanceScope, type CheckInSession,
} from './checkIn';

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

export async function readCheckInScreen(uid: string, date: string, scheduleId?: string) {
  const { start, end } = attendanceQueryWindow(date, addDays(date, 1));
  const [scheduled, open, employee, assignments, requested] = await Promise.all([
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
  ]);
  if (open.error) throw open.error;
  if (employee.error) throw employee.error;
  if (assignments.error) throw assignments.error;
  if (requested?.error) throw requested.error;

  const target = requested?.data;
  if (target && !scheduled.some(row => row.id === target.id)) scheduled.push(target);
  const sessions = new Map((open.data ?? []).map((session) => [session.schedule_id, session]));
  const schedules = new Map(scheduled.map((schedule) => [schedule.id, schedule]));
  for (const session of sessions.values()) {
    if (session.schedule) schedules.set(session.schedule.id, session.schedule);
  }

  for (let offset = 0; offset < scheduled.length; offset += PAGE_SIZE) {
    const ids = scheduled.slice(offset, offset + PAGE_SIZE).map((schedule) => schedule.id);
    const { data, error } = await supabase.from('attendance_sessions').select(sessionFields)
      .eq('employee_id', uid).in('schedule_id', ids).returns<CheckInSession[]>();
    if (error) throw error;
    for (const session of data ?? []) sessions.set(session.schedule_id, { ...session, schedule: schedules.get(session.schedule_id) ?? null });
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
