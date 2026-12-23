type Audit = { created_at: string; updated_at: string; created_by: string | null; updated_by: string | null };
export type Shift = Audit & {
  id: string; branch_id: string; code: string; name: string; start_time: string; end_time: string;
  break_minutes: number; break_offset?: number | null; break_paid?: boolean; is_active: boolean; department_ids?: string[];
};
export type WorkScheduleStatus = 'SCHEDULED' | 'CANCELLED';
export type WorkSchedule = Audit & {
  id: string; branch_id: string; employee_id: string; shift_id: string; work_date: string;
  scheduled_start_at: string; scheduled_end_at: string;
  shift_code_snapshot: string; shift_name_snapshot: string; break_minutes_snapshot: number;
  break_offset_snapshot?: number | null; break_paid_snapshot?: boolean;
  status: WorkScheduleStatus; note: string | null; cancelled_at: string | null;
  cancelled_by: string | null; cancel_reason: string | null;
  department_id_snapshot?: string | null;
  assignment_request_id?: string | null;
};
export type ShiftCreateInput = Pick<Shift, 'branch_id' | 'code' | 'name' | 'start_time' | 'end_time' | 'break_minutes' | 'break_offset' | 'break_paid' | 'department_ids'>;
export type ShiftUpdateInput = Omit<ShiftCreateInput, 'branch_id'> & { id: string };
export type WorkScheduleCreateInput = Pick<WorkSchedule, 'branch_id' | 'employee_id' | 'shift_id' | 'work_date' | 'note'>;
export type WorkScheduleUpdateInput = WorkScheduleCreateInput & { id: string };
export type BulkScheduleEntry = Pick<WorkScheduleCreateInput, 'employee_id' | 'work_date' | 'note'>;
export type ScheduleValidityWarning = 'EMPLOYEE_INACTIVE' | 'BRANCH_INACTIVE' | 'ASSIGNMENT_INVALID';
export type ScheduleValidity = { schedule_id: string; is_currently_valid: boolean; validity_warning: ScheduleValidityWarning | null };
export type PersonalSchedule = {
  row: WorkSchedule;
  branchName: string;
  warning?: ScheduleValidityWarning;
};
export type ShiftAvailability = {
  id: string;
  employee_id: string;
  branch_id: string;
  shift_id: string;
  work_date: string;
  created_at: string;
};
export type ShiftAvailabilitySelection = Pick<ShiftAvailability, 'shift_id' | 'work_date'>;
