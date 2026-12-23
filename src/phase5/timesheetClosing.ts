import { supabase } from '@/src/lib/supabase';

export type ClosingStatus = { month: string; version: number };
export type ClosingEvent = ClosingStatus & {
  branch_id: string;
  action: 'CLOSE' | 'UNLOCK';
  actor_id: string;
  actor_name: string | null;
  occurred_at: string;
  early?: boolean;
  note: string | null;
  credited_minutes: number;
};
export type ClosingPeriod = ClosingStatus & { branch_id: string; closed: boolean };
export type ClosingIssue = { kind: 'OPEN' | 'UNFINISHED' | 'MISSING' | 'PENDING' | 'OVERLAP'; record_id: string; work_date: string; target: 'CORRECTION' | 'REQUEST' | 'SHIFT' };
export type ClosingTotals = { employees: number; credited: number; scheduled: number; supplemental: number; overtime: number };
export type FinalizedRow = ClosingStatus & {
  minute_grace?: boolean | null;
  row_id: string;
  scheduled_minutes: number;
  supplemental_minutes: number;
  adjusted_minutes: number;
  overtime_minutes: number;
  credited_minutes: number;
  effective_in: string | null;
  effective_out: string | null;
  zero_credit_reason: string | null;
};

const missingSchema = (code: string) => ['PGRST202', 'PGRST205', '42P01', '42883'].includes(code);

export async function readFinalizedRows(start: string, end: string, filters: { branchId?: string; employeeId?: string }) {
  const rows: FinalizedRow[] = [];
  for (let offset = 0; ; offset += 100) {
    let query = supabase.from('timesheet_finalized_rows').select('row_id,month,version,minute_grace,scheduled_minutes,supplemental_minutes,adjusted_minutes,overtime_minutes,credited_minutes,effective_in,effective_out,zero_credit_reason')
      .gte('work_date', start).lte('work_date', end);
    if (filters.branchId) query = query.eq('branch_id', filters.branchId);
    if (filters.employeeId) query = query.eq('employee_id', filters.employeeId);
    const { data, error } = await query.order('row_id').range(offset, offset + 99).returns<FinalizedRow[]>();
    if (error) {
      if (!offset && missingSchema(error.code)) return [];
      throw new Error(error.message);
    }
    rows.push(...data);
    if (data.length < 100) return rows;
  }
}

export async function readClosingEvents(month: string, branchId?: string) {
  const events: ClosingEvent[] = [];
  for (let offset = 0; ; offset += 100) {
    let query = supabase.from('timesheet_closing_history').select('*').eq('month', month);
    if (branchId) query = query.eq('branch_id', branchId);
    const { data, error } = await query.order('occurred_at', { ascending: false }).order('branch_id')
      .order('version', { ascending: false }).order('action').range(offset, offset + 99).returns<ClosingEvent[]>();
    if (error) {
      if (!offset && missingSchema(error.code)) return [];
      throw new Error(error.message);
    }
    events.push(...data);
    if (data.length < 100) return events;
  }
}

export async function readClosingReview(branchId: string, month: string) {
  const period = await supabase.from('timesheet_periods').select('*').eq('branch_id', branchId)
    .eq('month', month).maybeSingle<ClosingPeriod>();
  if (period.error) {
    if (missingSchema(period.error.code)) return null;
    throw new Error(period.error.message);
  }
  const issues: ClosingIssue[] = [];
  if (!period.data?.closed) {
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await supabase.rpc('timesheet_review', { p_branch: branchId, p_month: month })
        .order('work_date').order('kind').order('record_id').range(offset, offset + 99);
      if (error) throw new Error(error.message);
      if (!Array.isArray(data)) throw new Error('Không đọc được danh sách vướng mắc.');
      issues.push(...data as ClosingIssue[]);
      if (data.length < 100) break;
    }
  }
  return { period: period.data, issues };
}

export async function setTimesheetClosed(branchId: string, month: string, close: boolean, version: number, note: string, totals: ClosingTotals | null, early = false) {
  const { error } = await supabase.rpc(early ? 'timesheet_close_early' : 'timesheet_set_closed', {
    p_branch: branchId, p_month: month, ...(early ? {} : { p_close: close }), p_expected_version: version, p_note: note, p_expected_totals: totals,
  });
  if (error) throw new Error(error.message);
}

export async function confirmZeroCredit(scheduleId: string, reason: string) {
  const { error } = await supabase.rpc('timesheet_confirm_zero', { p_schedule: scheduleId, p_reason: reason });
  if (error) throw new Error(error.message);
}

export async function readZeroStatus(ids: string[]) {
  const { data, error } = await supabase.rpc('timesheet_zero_status', { p_ids: ids });
  if (error) throw error;
  return data as import('./timesheet').ZeroDecision[];
}

export async function saveAbsences(rows: import('./timesheet').TimesheetRow[], reason: string, cancel: boolean) {
  const { error } = await supabase.rpc('timesheet_absence_set', {
    p_items: rows.map(row => ({ id: row.schedule.id, token: row.zero?.token })),
    p_cancel: cancel, p_reason: reason.trim(),
  });
  if (error) throw new Error(error.message);
}
