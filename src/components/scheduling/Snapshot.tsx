import { breakLabel } from '@/src/phase3/shiftBreak';
import { Text } from 'react-native';
import { formatInstant } from '@/src/phase3/dates';
import type { ScheduleValidityWarning, WorkSchedule } from '@/src/phase3/types';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';

export const warnings: Record<ScheduleValidityWarning, string> = {
  EMPLOYEE_INACTIVE: 'Nhân viên đã ngừng hoạt động.',
  BRANCH_INACTIVE: 'Chi nhánh đã ngừng hoạt động.',
  ASSIGNMENT_INVALID: 'Không còn được phân công tại chi nhánh này.',
};

export function Snapshot({ row, warning }: { row: WorkSchedule; warning?: ScheduleValidityWarning }) {
  return <>
    <Text style={s.strong}>{row.shift_code_snapshot} · {row.shift_name_snapshot}</Text>
    <Text style={s.body}>{formatInstant(row.scheduled_start_at)} – {formatInstant(row.scheduled_end_at)}</Text>
    <Text style={s.muted}>{row.break_minutes_snapshot > 0 ? breakLabel(row) + ' · ' : ''}{row.status === 'CANCELLED' ? 'Đã hủy' : 'Đã phân lịch'}</Text>
    {warning && <Text style={s.warning}>{warnings[warning]}</Text>}
  </>;
}
