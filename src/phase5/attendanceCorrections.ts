import { supabase } from '@/src/lib/supabase';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import type { SupplementalType } from './supplementalAttendance';

export type AttendanceCorrection = {
  id: string;
  employee_id: string;
  branch_id: string;
  work_date: string;
  department_id_snapshot: string | null;
  schedule_id: string | null;
  actor_id: string;
  actor_name: string | null;
  actor_role: 'ADMIN' | 'MANAGER';
  correction_type: SupplementalType;
  original_in: string | null;
  original_out: string | null;
  previous_in: string | null;
  previous_out: string | null;
  proposed_in: string;
  proposed_out: string;
  previous_minutes: number;
  approved_minutes: number;
  reason: string;
  attachment_path: string | null;
  created_at: string;
  status: 'EFFECTIVE' | 'SUPERSEDED' | 'REVOKED';
  revoked_at: string | null;
  revoked_by: string | null;
  revoked_by_name: string | null;
  revocation_reason: string | null;
  revoked_previous_minutes: number | null;
  revoked_result_minutes: number | null;
};

export function newCorrectionId() {
  // This ID deduplicates retries. Authorization is tied to the authenticated actor.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const digit = Math.floor(Math.random() * 16);
    return (character === 'x' ? digit : (digit & 3) | 8).toString(16);
  });
}

const unavailable = (error: { code: string }) => ['PGRST205', '42P01'].includes(error.code);

export async function listAttendanceCorrections(filters: {
  scheduleId?: string; id?: string; employeeId?: string; branchId?: string; start?: string; end?: string; effective?: boolean;
}) {
  const rows: AttendanceCorrection[] = [];
  for (let offset = 0; ; offset += 100) {
    let query = supabase.from('attendance_corrections').select('*');
    if (filters.scheduleId) query = query.eq('schedule_id', filters.scheduleId);
    if (filters.id) query = query.eq('id', filters.id);
    if (filters.employeeId) query = query.eq('employee_id', filters.employeeId);
    if (filters.branchId) query = query.eq('branch_id', filters.branchId);
    if (filters.start) query = query.gte('work_date', filters.start);
    if (filters.end) query = query.lte('work_date', filters.end);
    if (filters.effective) query = query.eq('status', 'EFFECTIVE');
    const { data, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(offset, offset + 99).returns<AttendanceCorrection[]>();
    if (error) {
      if (!offset && unavailable(error)) return [];
      throw new Error(error.message);
    }
    rows.push(...data);
    if (data.length < 100) return rows;
  }
}

export async function listCorrectionBranchAssignments(start: string, end: string, branchId?: string) {
  type Assignment = { id: string; branch_id: string; assigned_at: string; ended_at: string | null } &
    Pick<EmployeeDirectoryRow, 'user_id' | 'full_name' | 'employee_code' | 'role' | 'start_date' | 'is_active' | 'department_id' | 'department_name'>;
  const rows: Assignment[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabase.rpc('attendance_correction_branch_assignments', {
      p_from: start, p_to: end, p_branch: branchId ?? null,
    }).order('id').range(offset, offset + 99).returns<Assignment[]>();
    if (error) {
      if (!offset && ['PGRST202', '42883'].includes(error.code)) return [];
      throw new Error(error.message);
    }
    if (!Array.isArray(data)) return rows;
    rows.push(...data);
    if (data.length < 100) return rows;
  }
}

export function correctionRevision(rows: AttendanceCorrection[]) {
  const updated = (row: AttendanceCorrection) => Date.parse(row.revoked_at ?? row.created_at);
  return rows.reduce<AttendanceCorrection | undefined>((latest, row) => {
    if (!latest || updated(row) > updated(latest) ||
      (updated(row) === updated(latest) && (row.revoked_at ?? row.created_at) > (latest.revoked_at ?? latest.created_at))) return row;
    return latest;
  }, undefined)?.id ?? null;
}

export async function applyAttendanceCorrection(input: {
  feedbackId?: string;
  id: string; employee: string; branch: string; date: string; schedule?: string; type: SupplementalType;
  start: string | null; end: string | null; reason: string; attachment?: string; revision: string | null;
}) {
  const args = {
    p_id: input.id, p_employee: input.employee, p_branch: input.branch, p_date: input.date, p_schedule: input.schedule ?? null,
    p_type: input.type, p_in: input.start, p_out: input.end, p_reason: input.reason, p_attachment: input.attachment ?? null,
    p_expected: input.revision,
  };
  const { error } = input.feedbackId
    ? await supabase.rpc('sheet_decide', { p_id: input.feedbackId, p_action: 'APPLIED', p_change: args })
    : await supabase.rpc('attendance_correction_apply', args);
  if (error) throw new Error(error.code === 'PGRST202' ? 'Tính năng bổ sung công đang chờ cập nhật cơ sở dữ liệu.' : error.message);
}

export async function revokeAttendanceCorrection(id: string, reason: string) {
  const { error } = await supabase.rpc('attendance_correction_revoke', { p_id: id, p_reason: reason });
  if (error) throw new Error(error.message);
}
