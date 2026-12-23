import { readZeroStatus } from './timesheetClosing';
import { supabase } from '@/src/lib/supabase';
import { listBranches, listEmployees } from '@/src/phase2/service';
import { addDays } from '@/src/phase3/dates';
import { listSchedules, SchedulingError } from '@/src/phase3/service';
import { shiftMonth } from '@/src/phase4/history';
import { buildTimesheet, type LiveCredit, type TimesheetSession, type UnassignedCredit } from './timesheet';
import type { WorkSchedule } from '@/src/phase3/types';
import type { Option } from '@/src/components/scheduling/Workspace';
import { shiftRequestDepartmentRequired, type RequestKind } from './requestPolicy';
import type { SupplementalType } from './supplementalAttendance';
import { listAttendanceCorrections } from './attendanceCorrections';
import { limitsFor } from '@/src/phase4/attendanceSettings';
import { readSettings } from '@/src/phase4/attendanceSettingsService';
import { readFinalizedRows } from './timesheetClosing';

export type { RequestKind } from './requestPolicy';
export type SupplementalCandidate = {
  id: string; label: string; start: string; end: string; originalIn: string | null; originalOut: string | null;
};
export type EmployeeRequest = {
  id: string; schedule_id: string | null; employee_id: string; branch_id: string; kind: RequestKind;
  supplemental_type?: SupplementalType | null; requester_role?: string | null;
  schedule_candidates?: SupplementalCandidate[] | null;
  work_date?: string | null; original_in?: string | null; original_out?: string | null; decision_note?: string | null;
  attachment_path: string | null;
  reason: string; proposed_in: string | null; proposed_out: string | null; created_at: string;
  decided_at: string | null; decided_by?: string | null; status: 'PENDING' | 'APPROVED' | 'REJECTED';
  counterpart_id: string | null; counterpart_accepted: boolean | null;
  schedule_label: string | null; counterpart_label: string | null; proposed_shift_label: string | null;
  requester_name: string | null; counterpart_name: string | null;
  schedule: { work_date: string; shift_name_snapshot: string } | null;
};

export async function listRequests(notificationsFor?: string, requestId?: string) {
  const rows: EmployeeRequest[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from('employee_requests')
      .select('*,schedule:work_schedules!employee_requests_schedule_id_employee_id_branch_id_fkey(work_date,shift_name_snapshot)');
    if (requestId) query = query.eq('id', requestId);
    if (notificationsFor) {
      query = query.or(
        `employee_id.eq.${notificationsFor},counterpart_id.eq.${notificationsFor},status.eq.PENDING`,
      ).order('decided_at', { ascending: false, nullsFirst: true });
    }
    const { data, error } = await query.order('created_at', { ascending: false }).order('id')
      .range(offset, offset + pageSize - 1).returns<EmployeeRequest[]>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

function requestError(error: { code: string; message: string }, status: number) {
  if (error.code === 'FN001' || error.code === '55000') return new SchedulingError(error, status);
  if (error.message.startsWith('Ca hoặc khoảng giờ đã có bổ sung công')) return new SchedulingError(error, status, error.message);
  if (error.code === '23505') return new SchedulingError(error, status, 'Ca này đã có yêu cầu đang xử lý hoặc đã duyệt.');
  if (error.code === '42501') return new SchedulingError(error, status, 'Bạn không có quyền thực hiện thao tác này.');
  if (error.code === '40001') return new SchedulingError(error, status, 'Yêu cầu đã được xử lý. Hãy làm mới.');
  if (error.message === 'INVALID_ADJUSTMENT') return new SchedulingError(error, status, 'Giờ điều chỉnh phải thuộc ca đã kết thúc và trong phạm vi hai giờ quanh ca.');
  if (error.message === 'INVALID_LEAVE') return new SchedulingError(error, status, 'Chỉ có thể gửi yêu cầu nghỉ cho ca chưa bắt đầu.');
  if (error.message === 'SCHEDULE_CHANGED') return new SchedulingError(error, status, 'Ca đã thay đổi. Hãy tải lại lịch.');
  if (error.message === 'REQUEST_WINDOW') return new SchedulingError(error, status, 'Thời điểm yêu cầu hoặc giờ đề xuất không phù hợp với ca.');
  if (error.message === 'COUNTERPART_REQUIRED') return new SchedulingError(error, status, 'Nhân viên liên quan cần đồng ý trước khi duyệt.');
  if (error.message === 'SHIFT_REQUEST_DEPARTMENT_REQUIRED') return new SchedulingError(error, status, shiftRequestDepartmentRequired);
  if (error.message === 'SHIFT_REQUEST_DEPARTMENT_MISMATCH') return new SchedulingError(error, status, 'Hai nhân viên phải cùng bộ phận để đổi ca hoặc nhờ làm thay.');
  if (error.message === 'SHIFT_DEPARTMENT_INELIGIBLE') return new SchedulingError(error, status, 'Bộ phận của nhân viên không đủ điều kiện cho ca đề xuất.');
  if (error.message === 'INVALID_ATTACHMENT') return new SchedulingError(error, status, 'Không thể liên kết ảnh đính kèm. Vui lòng chọn lại ảnh.');
  if (error.message === 'INVALID_COUNTERPART') return new SchedulingError(error, status, 'Nhân viên liên quan không còn đủ điều kiện tại chi nhánh.');
  if (error.message === 'SUPPLEMENTAL_OVERLAP') return new SchedulingError(error, status, 'Giờ đề xuất trùng với ca, bản ghi chấm công hoặc yêu cầu bổ sung khác.');
  if (error.message === 'SUPPLEMENTAL_ORIGINAL_MISSING') return new SchedulingError(error, status, 'Loại yêu cầu không phù hợp với giờ chấm công gốc. Hãy tải lại hoặc chọn loại khác.');
  if (error.message === 'SUPPLEMENTAL_SCHEDULE_REQUIRED') return new SchedulingError(error, status, 'Chọn ca phù hợp trước khi duyệt yêu cầu này.');
  if (error.code === '23P01') return new SchedulingError(error, status, 'Lịch đề xuất trùng ca. Lịch hiện tại vẫn được giữ.');
  return new SchedulingError(error, status, 'Không thể lưu yêu cầu. Vui lòng kiểm tra và thử lại.');
}

export async function supplementalBranches(uid: string, date: string) {
  const { data, error } = await supabase.from('branch_assignments').select('branch:branches(id,name,is_active)')
    .eq('user_id', uid).is('ended_at', null).lte('assigned_at', date)
    .returns<{ branch: { id: string; name: string; is_active: boolean } | null }[]>();
  if (error) throw error;
  return data.flatMap(({ branch }) => branch?.is_active ? [{ id: branch.id, label: branch.name }] : []);
}

export async function submitSupplementalRequest(request: {
  type: SupplementalType; date: string; schedule: string | null; branch: string | null;
  reason: string; start: string | null; end: string | null; attachment?: string;
}) {
  const { data, error, status } = await supabase.rpc('employee_supplemental_request_create', {
    p_type: request.type, p_date: request.date, p_schedule: request.schedule, p_branch: request.branch,
    p_reason: request.reason, p_in: request.start, p_out: request.end, p_attachment: request.attachment ?? null,
  });
  if (error) throw requestError(error, status);
  return data as string;
}

export async function supplementalCheckoutOptions(date: string, branch: string, end: string) {
  const { data, error, status } = await supabase.rpc('employee_supplemental_checkout_options', {
    p_date: date, p_branch: branch, p_out: end,
  });
  if (error) throw requestError(error, status);
  return data as SupplementalCandidate[];
}

export async function submitRequest(schedule: string, kind: RequestKind, reason: string, start: string | null, end: string | null,
  target?: { employee?: string; schedule?: string; shift?: string }, attachment?: string) {
  const { error, status } = await supabase.rpc('employee_shift_request_create', {
    p_schedule: schedule, p_kind: kind, p_reason: reason, p_in: start, p_out: end,
    p_counterpart: target?.employee ?? null, p_counterpart_schedule: target?.schedule ?? null, p_shift: target?.shift ?? null,
    ...(attachment ? { p_attachment: attachment } : {}),
  });
  if (error) throw requestError(error, status);
}

export async function respondToRequest(id: string, accept: boolean) {
  const { error, status } = await supabase.rpc('employee_request_respond', { p_id: id, p_accept: accept });
  if (error) throw requestError(error, status);
}

export async function shiftRequestOptions(id: string) {
  const { data, error, status } = await supabase.rpc('employee_shift_request_options', { p_schedule: id });
  if (error) throw requestError(error, status);
  return data as {
    departmentAssigned: boolean;
    employees: Option[];
    leaveEmployees: Option[];
    exchanges: (Option & { date: string; shiftId: string; shiftLabel: string; employeeLabel: string })[];
    shifts: Option[];
  };
}

export type ShiftTask = { id: string; title: string; completed_at: string | null; reviewed_at: string | null; review_note: string | null };

export async function saveShiftTask(schedule: string, action: 'ASSIGN' | 'COMPLETE' | 'REVIEW', task: string | null, text = '') {
  const { error, status } = await supabase.rpc('shift_task_save', {
    p_schedule: schedule, p_action: action, p_task: task, p_text: text,
  });
  if (error) throw requestError(error, status);
}

export type ShiftDetailRequest = Pick<
  EmployeeRequest,
  | 'id'
  | 'kind'
  | 'status'
  | 'reason'
  | 'attachment_path'
  | 'proposed_in'
  | 'proposed_out'
  | 'created_at'
  | 'decided_at'
  | 'counterpart_id'
  | 'counterpart_accepted'
  | 'counterpart_name'
  | 'counterpart_label'
  | 'proposed_shift_label'
  | 'supplemental_type'
  | 'requester_role'
  | 'decision_note'
  | 'original_in'
  | 'original_out'
  | 'decided_by'
>;

export async function readShiftDetails(id: string, uid: string, personalName: string | null) {
  const schedule = await supabase.from('work_schedules').select('*').eq('id', id).maybeSingle<WorkSchedule>();
  if (schedule.error) throw schedule.error;
  const row = schedule.data;
  if (!row) return null;
  const [branch, employee, attendance, requests, tasks, permission, source] = await Promise.all([
    supabase.from('branches').select('name').eq('id', row.branch_id).maybeSingle(),
    row.employee_id === uid && personalName ? null : listEmployees({ userId: row.employee_id }),
    supabase.from('attendance_sessions').select('schedule_id,state,checked_in_at,checked_out_at,checkout_deadline_at')
      .eq('schedule_id', id).maybeSingle<TimesheetSession & { checkout_deadline_at: string }>(),
    supabase.from('employee_requests')
      .select('id,kind,status,reason,attachment_path,proposed_in,proposed_out,created_at,decided_at,decided_by,counterpart_id,counterpart_accepted,counterpart_name,counterpart_label,proposed_shift_label,supplemental_type,requester_role,decision_note,original_in,original_out')
      .eq('schedule_id', id)
      .order('created_at', { ascending: false }).returns<ShiftDetailRequest[]>(),
    supabase.from('shift_tasks').select('id,title,completed_at,reviewed_at,review_note').eq('schedule_id', id).order('created_at').returns<ShiftTask[]>(),
    supabase.rpc('phase3_can_manage_branch', { requested_branch_id: row.branch_id }),
    row.assignment_request_id ? supabase.from('employee_requests').select('kind').eq('id', row.assignment_request_id)
      .maybeSingle<{ kind: RequestKind }>() : null,
  ]);
  const failure = branch.error ?? employee?.error ?? attendance.error ?? requests.error ?? tasks.error ?? permission.error ?? source?.error;
  if (failure) throw failure;
  return {
    row, branch: branch.data?.name, employee: employee?.data?.[0]?.full_name || employee?.data?.[0]?.employee_code
      || (row.employee_id === uid ? personalName : null),
    session: attendance.data, requests: requests.data ?? [], tasks: tasks.data ?? [],
    canManage: permission.data === true, source: source?.data?.kind,
  };
}

export async function decideRequest(id: string, approve: boolean, note?: string, schedule?: string) {
  const { error, status } = await supabase.rpc('employee_request_decide', {
    p_id: id, p_approve: approve, ...(schedule ? { p_schedule: schedule, p_note: note ?? '' }
      : note === undefined ? {} : { p_note: note }),
  });
  if (error) throw requestError(error, status);
}

export async function loadLabels() {
  const branches = await listBranches();
  if (branches.error) throw branches.error;
  const employees = new Map<string, string>();
  const employeeCodes = new Map<string, string>();
  const employeeRoles = new Map<string, import('../phase2/types').EmployeeDirectoryRow['role']>();
  for (let offset = 0; ; offset += 100) {
    const result = await listEmployees({}, { start: offset, end: offset + 99 });
    if (result.error) throw result.error;
    for (const row of result.data ?? []) {
      employees.set(row.user_id, row.full_name || row.employee_code);
      employeeCodes.set(row.user_id, row.employee_code);
      employeeRoles.set(row.user_id, row.role);
    }
    if ((result.data?.length ?? 0) < 100) break;
  }
  return { employees, employeeCodes, employeeRoles, branches: new Map(branches.data.map(row => [row.id, row.name])) };
}

export async function readSupplementalShift(id: string) {
  const [request] = await listRequests(undefined, id);
  if (!request?.work_date || request.status !== 'APPROVED' || request.schedule_id || !request.supplemental_type) return null;
  const rows = await loadTimesheet(request.work_date.slice(0, 7), request.employee_id, true);
  return rows.find(row => row.requestId === id) ?? null;
}

export async function readCorrectionShift(id: string) {
  const [correction] = await listAttendanceCorrections({ id });
  if (!correction) return null;
  const rows = await loadTimesheetRange(correction.work_date, correction.work_date, { employeeId: correction.employee_id });
  return { correction, row: rows.find(row => row.schedule.id === (correction.schedule_id ?? id)) };
}

export async function loadTimesheet(month: string, uid: string, personal: boolean, branchId?: string) {
  return loadTimesheetRange(month + '-01', addDays(shiftMonth(month, 1) + '-01', -1),
    { employeeId: personal ? uid : undefined, branchId });
}

export async function loadTimesheetRange(startDate: string, endDate: string, filters: { branchId?: string; employeeId?: string }) {
  const [settings, schedules, corrections, finalized] = await Promise.all([
    readSettings(),
    listSchedules({ start: startDate, end: endDate, ...filters }),
    listAttendanceCorrections({ start: startDate, end: endDate, ...filters, effective: true }),
    readFinalizedRows(startDate, endDate, filters),
  ]);
  type Session = Parameters<typeof buildTimesheet>[1][number];
  type Adjustment = Parameters<typeof buildTimesheet>[2][number];
  const sessions: Session[] = [];
  const live: LiveCredit[] = [];
  let hasCreditRpc = true;
  const zeros: import('./timesheet').ZeroDecision[] = [];
  const approved: Adjustment[] = [];
  for (let start = 0; start < schedules.length; start += 80) {
    const ids = schedules.slice(start, start + 80).map(row => row.id);
    const [attendance, requests, zero, credits] = await Promise.all([
      supabase.from('attendance_sessions').select('schedule_id,state,checked_in_at,checked_out_at,checkout_deadline_at,check_in_timing,check_out_timing' +
        (settings.legacy ? '' : ',limits_revision')).in('schedule_id', ids).returns<Session[]>(),
      supabase.from('employee_requests').select('id,employee_id,schedule_id,kind,status,proposed_in,proposed_out,supplemental_type,original_in,original_out,reason,decided_by,decided_at,attachment_path')
        .or('status.eq.APPROVED,and(status.eq.PENDING,kind.eq.ADJUSTMENT)')
        .in('schedule_id', ids).returns<Adjustment[]>(),
      readZeroStatus(ids),
      hasCreditRpc ? supabase.rpc('timesheet_live_credit', { p_ids: ids }) : null,
    ]);
    if (attendance.error || requests.error) throw attendance.error ?? requests.error;
    if (credits?.error) {
      // Older databases have no live RPC until the reviewed migration is installed.
      if (credits.error.code !== 'PGRST202') throw credits.error;
      hasCreditRpc = false;
      live.length = 0;
    } else if (credits) {
      if (!Array.isArray(credits.data)) throw new Error('Dữ liệu công không hợp lệ.');
      live.push(...credits.data as LiveCredit[]);
    }
    zeros.push(...zero);
    sessions.push(...attendance.data);
    approved.push(...requests.data);
  }
  const creditedLeave = new Set(approved.filter(row => row.kind === 'LEAVE' && row.status !== 'PENDING').map(row => row.schedule_id));
  const unassigned: UnassignedCredit[] = [];
  for (let offset = 0; ; offset += 100) {
    let query = supabase.from('employee_requests')
      .select('id,employee_id,branch_id,work_date,department_id_snapshot,proposed_in,proposed_out,supplemental_type,decided_by,decided_at')
      .eq('status','APPROVED').eq('kind','ADJUSTMENT').not('supplemental_type','is',null).is('schedule_id',null).gte('work_date',startDate).lte('work_date',endDate);
    if (filters.branchId) query = query.eq('branch_id', filters.branchId);
    if (filters.employeeId) query = query.eq('employee_id', filters.employeeId);
    const { data, error } = await query.order('id').range(offset,offset+99).returns<UnassignedCredit[]>();
    if (error) throw error;
    unassigned.push(...data);
    if (data.length < 100) break;
  }
  const checkIns = new Map(sessions.map(s => [s.schedule_id, s]));
  const timed = schedules.map(s => {
    const session = checkIns.get(s.id);
    return { ...s, limits: limitsFor(settings.rows, s.scheduled_start_at, session?.checked_in_at, session?.limits_revision) };
  });
  return buildTimesheet(timed.filter(row => row.status === 'SCHEDULED' || creditedLeave.has(row.id)), sessions, approved, unassigned, corrections, finalized, live, zeros);
}
