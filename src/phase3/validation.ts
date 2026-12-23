import type { AppRole } from '@/src/auth/rbac';
import { isWorkDate, shiftDuration, shiftPreview } from './dates';
import type { BulkScheduleEntry, Shift, ShiftCreateInput, WorkSchedule, WorkScheduleCreateInput } from './types';

export function scopedBranchId(role: AppRole, allowedIds: string[], selected: string): string {
  if (role === 'ADMIN') return allowedIds.includes(selected) ? selected : (allowedIds[0] ?? '');
  return role === 'MANAGER' && allowedIds.length === 1 ? allowedIds[0] : '';
}

const length = (value: string) => [...value.trim()].length;

export function validateShift(input: ShiftCreateInput): string | null {
  if (!input.branch_id) return 'Chọn chi nhánh.';
  if (length(input.code) < 1 || length(input.code.toUpperCase()) > 32) return 'Mã ca phải có từ 1 đến 32 ký tự.';
  if (length(input.name) < 1 || length(input.name) > 120) return 'Tên ca phải có từ 1 đến 120 ký tự.';
  const duration = shiftDuration(input.start_time, input.end_time);
  if (!duration) return 'Nhập giờ HH:mm hợp lệ. Giờ bắt đầu và kết thúc phải khác nhau.';
  if (input.break_offset != null && (!Number.isInteger(input.break_offset) || input.break_offset < 0 ||
      input.break_minutes <= 0 || input.break_offset + input.break_minutes > duration || input.break_minutes >= duration))
    return 'Khoảng nghỉ phải nằm trong ca và ngắn hơn ca làm.';
  if (input.break_paid && input.break_offset == null) return 'Chọn giờ bắt đầu và kết thúc nghỉ.';
  if (!Number.isInteger(input.break_minutes) || input.break_minutes < 0 || input.break_minutes >= duration)
    return 'Thời gian nghỉ phải là số phút nguyên không âm và ngắn hơn ca.';
  return null;
}

export function refreshesSnapshot(input: WorkScheduleCreateInput, original: WorkSchedule) {
  return input.branch_id !== original.branch_id || input.shift_id !== original.shift_id || input.work_date !== original.work_date;
}

export function canEditSchedule(row: WorkSchedule, now = Date.now()) {
  return row.status === 'SCHEDULED' && Date.parse(row.scheduled_start_at) > now;
}

export function validateSchedule(input: WorkScheduleCreateInput, shift?: Shift, original?: WorkSchedule, now = Date.now()): string | null {
  if (!input.branch_id || !input.employee_id || !input.shift_id) return 'Chọn chi nhánh, nhân viên và ca.';
  if (!isWorkDate(input.work_date)) return 'Nhập ngày làm việc theo định dạng YYYY-MM-DD.';
  if (length(input.note ?? '') > 500) return 'Ghi chú tối đa 500 ký tự.';
  if (original && !canEditSchedule(original, now)) return 'Chỉ sửa lịch chưa bắt đầu.';
  if (!original || refreshesSnapshot(input, original)) {
    if (!shift?.is_active || shift.id !== input.shift_id || shift.branch_id !== input.branch_id) return 'Chọn ca đang hoạt động của chi nhánh.';
    if (shiftPreview(input.work_date, shift.start_time, shift.end_time).startAt <= now) return 'Ca phải bắt đầu trong tương lai.';
  }
  return null;
}

export function validateReason(reason: string) {
  return length(reason) >= 1 && length(reason) <= 500 ? null : 'Lý do hủy phải có từ 1 đến 500 ký tự.';
}

export function buildBulkEntries(employees: string[], dates: string[], note: string): BulkScheduleEntry[] {
  const ids = [...new Set(employees.filter(Boolean))];
  const days = [...new Set(dates.filter(Boolean))].sort();
  if (!ids.length || !days.length) throw new Error('Chọn ít nhất một nhân viên và một ngày.');
  if (ids.length * days.length > 200) throw new Error('Chỉ có thể phân tối đa 200 lịch mỗi lần.');
  if (days.some((day) => !isWorkDate(day))) throw new Error('Nhập ngày theo định dạng YYYY-MM-DD.');
  if (length(note) > 500) throw new Error('Ghi chú tối đa 500 ký tự.');
  return ids.flatMap((employee_id) => days.map((work_date) => ({ employee_id, work_date, note: note.trim() || null })));
}
