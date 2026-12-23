import { supabase } from '@/src/lib/supabase';
import { addDays, businessDate, isWorkDate, shiftInterval, weekStart } from './dates';
import { SchedulingError } from './service';
import type { Shift, ShiftAvailability, ShiftAvailabilitySelection } from './types';

type BackendError = { code?: string; details?: string; status?: number; message?: string };
export type AvailabilityPeriod = {
  registration_week: string;
  target_week: string;
  cutoff_weekday: number;
  cutoff_time: string;
  cutoff_at: string;
  is_open: boolean;
  server_now: string;
  client_received_at: number;
};
type AvailabilityPeriodResponse = Omit<AvailabilityPeriod, 'client_received_at'>;
export type AvailabilitySettings = {
  registration_week: string;
  next_registration_week: string;
  active_weekday: number;
  active_time: string;
  active_from_week: string;
  pending_weekday: number | null;
  pending_time: string | null;
  pending_from_week: string | null;
};

function availabilityError(error: BackendError, status?: number) {
  const migrationMissing = ['PGRST202', 'PGRST204', 'PGRST205'].includes(error.code ?? '');
  return new SchedulingError(error, status, migrationMissing
    ? 'Chức năng lịch rảnh chưa sẵn sàng. Hãy kiểm tra và áp dụng migration lịch rảnh trước khi sử dụng.'
    : error.message === 'AVAILABILITY_PERIOD_CLOSED' ? 'Đã hết hạn đăng ký lịch rảnh. Tuần đăng ký đã được khóa.'
      : undefined);
}

function unwrap<T>({ data, error, status }: { data: T; error: BackendError | null; status?: number }): T {
  if (error) throw availabilityError(error, status);
  return data;
}

async function pages<T>(
  fetch: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: BackendError | null; status?: number }>,
) {
  const result: T[] = [];
  const size = 500;
  for (let start = 0; ; start += size) {
    const rows = unwrap(await fetch(start, start + size - 1)) ?? [];
    result.push(...rows);
    if (rows.length < size) return result;
  }
}

export const availabilityKey = (shiftId: string, date: string) => shiftId + ':' + date;

export function availabilityRegistrationWeek(period: AvailabilityPeriod, now: number) {
  const serverNow = Date.parse(period.server_now);
  if (!Number.isFinite(serverNow) || !Number.isFinite(period.client_received_at)) return '';
  const elapsed = Math.max(0, now - period.client_received_at);
  return weekStart(businessDate(new Date(serverNow + elapsed)));
}

export function availabilityPeriodOpen(period: AvailabilityPeriod, now: number) {
  const deadline = Date.parse(period.cutoff_at);
  const serverNow = Date.parse(period.server_now);
  return period.is_open
    && period.registration_week === availabilityRegistrationWeek(period, now)
    && period.target_week === addDays(period.registration_week, 7)
    && Number.isFinite(deadline)
    && Number.isFinite(serverNow)
    && Number.isFinite(period.client_received_at)
    && serverNow + Math.max(0, now - period.client_received_at) < deadline;
}

export function canToggleAvailability(shift: Shift, date: string, now: number, locked: boolean, selected: boolean) {
  if (locked) return false;
  if (!selected && !shift.is_active) return false;
  if (!selected && shiftInterval(date, shift.start_time, shift.end_time).startAt <= now) return false;
  return true;
}

export async function getAvailabilityPeriod(): Promise<AvailabilityPeriod> {
  const rows = unwrap(await supabase.rpc('phase3_availability_period')) as AvailabilityPeriodResponse[] | null;
  if (!rows?.[0]) throw new SchedulingError({ code: '55000' });
  return { ...rows[0], client_received_at: Date.now() };
}

export async function getAvailabilitySettings(): Promise<AvailabilitySettings> {
  const rows = unwrap(await supabase.rpc('phase3_availability_get_settings')) as AvailabilitySettings[] | null;
  if (!rows?.[0]) throw new SchedulingError({ code: '55000' });
  return rows[0];
}

export async function saveAvailabilitySettings(weekday: number, time: string) {
  const { error, status } = await supabase.rpc('phase3_availability_save_settings', {
    p_cutoff_weekday: weekday,
    p_cutoff_time: time + ':00',
  });
  if (error) throw availabilityError(error, status);
}

async function activeEmployeeBranch(uid: string) {
  const { data: session, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || session.session?.user.id !== uid) throw new SchedulingError({ status: 401 });
  const employee = unwrap(await supabase.from('employees').select('is_active').eq('user_id', uid).maybeSingle());
  if (!employee?.is_active) throw new SchedulingError({ status: 403 });
  const assignment = unwrap(await supabase.from('branch_assignments').select('branch_id')
    .eq('user_id', uid).is('ended_at', null).maybeSingle());
  if (!assignment?.branch_id) throw new SchedulingError({ status: 403 });
  return assignment.branch_id as string;
}

async function availabilityTemplates(branchId: string): Promise<Shift[]> {
  return pages((start, end) => supabase.from('shifts')
    .select('id,branch_id,code,name,start_time,end_time,break_minutes,break_offset,break_paid,is_active,created_by,updated_by,created_at,updated_at')
    .eq('branch_id', branchId).order('code').order('id').range(start, end));
}

export async function listPersonalAvailabilityWeek(uid: string) {
  const period = await getAvailabilityPeriod();
  const monday = period.target_week;
  if (!isWorkDate(monday) || weekStart(monday) !== monday) throw new SchedulingError({ code: '22023' });
  const branchId = await activeEmployeeBranch(uid);
  const sunday = addDays(monday, 6);
  const [shifts, selections] = await Promise.all([
    availabilityTemplates(branchId),
    pages<ShiftAvailability>((start, end) => supabase.from('shift_availability').select('*')
      .eq('employee_id', uid).eq('branch_id', branchId).gte('work_date', monday).lte('work_date', sunday)
      .order('work_date').order('shift_id').range(start, end)),
  ]);
  return { monday, branchId, period, shifts, selections };
}

export function listBranchAvailabilityWeek(branchId: string, monday: string): Promise<ShiftAvailability[]> {
  const sunday = addDays(monday, 6);
  return pages((start, end) => supabase.from('shift_availability').select('*')
    .eq('branch_id', branchId).gte('work_date', monday).lte('work_date', sunday)
    .order('work_date').order('shift_id').range(start, end));
}

export function listShiftAvailabilityForAssignment(branchId: string, shiftId: string, date: string): Promise<string[]> {
  return pages<{ employee_id: string }>((start, end) => supabase.from('shift_availability')
    .select('employee_id').eq('branch_id', branchId).eq('shift_id', shiftId).eq('work_date', date)
    .order('employee_id').range(start, end)).then(rows => rows.map(({ employee_id }) => employee_id));
}

export async function savePersonalAvailabilityWeek(monday: string, selections: ShiftAvailabilitySelection[]) {
  if (!isWorkDate(monday) || weekStart(monday) !== monday) throw new SchedulingError({ code: '22023' });
  const { error, status } = await supabase.rpc('phase3_save_shift_availability', {
    p_week: monday,
    p_selections: selections,
  });
  if (error) throw availabilityError(error, status);
}
