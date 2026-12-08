import type { AttendanceState, AttendanceRow } from '@/src/phase4/history';
import { formatInstant } from '@/src/phase3/dates';
import type { WorkSchedule } from '@/src/phase3/types';
import type { RequestKind } from './requestPolicy';

export type TimesheetSession = { schedule_id: string; state: AttendanceState; checked_in_at: string; checked_out_at: string | null } & Partial<Pick<AttendanceRow, 'check_in_timing' | 'check_out_timing'>>;
type Approved = { schedule_id: string; kind: RequestKind; proposed_in: string | null; proposed_out: string | null };

export function buildTimesheet(schedules: WorkSchedule[], sessions: TimesheetSession[], approved: Approved[]) {
  const bySchedule = new Map(sessions.map(row => [row.schedule_id, row]));
  const decisions = new Map(approved.map(row => [`${row.schedule_id}:${row.kind}`, row]));
  return schedules.map(schedule => {
    const session = bySchedule.get(schedule.id);
    const adjustment = decisions.get(`${schedule.id}:ADJUSTMENT`);
    const leave = decisions.has(`${schedule.id}:LEAVE`);
    const temporary = decisions.get(`${schedule.id}:TEMPORARY_LEAVE`);
    const start = leave ? null : adjustment ? adjustment.proposed_in : session?.checked_in_at ?? null;
    const end = leave ? null : adjustment ? adjustment.proposed_out : session?.checked_out_at ?? null;
    let minutes = 0;
    if (start && end) {
      const from = Date.parse(start);
      const to = Date.parse(end);
      const away = temporary?.proposed_in && temporary.proposed_out
        ? Math.max(0, Math.min(to, Date.parse(temporary.proposed_out)) - Math.max(from, Date.parse(temporary.proposed_in))) : 0;
      minutes = Math.max(0, Math.floor((to - from - away) / 60_000) - schedule.break_minutes_snapshot);
    }
    const permission = [
      decisions.has(`${schedule.id}:LATE`) && 'Đi muộn đã duyệt',
      decisions.has(`${schedule.id}:EARLY`) && 'Về sớm đã duyệt',
      temporary && 'Ra ngoài đã duyệt',
    ].filter(Boolean).join(' · ');
    const status = leave ? 'Nghỉ đã duyệt' : adjustment ? 'Điều chỉnh đã duyệt' : end ? 'Hoàn tất'
      : session?.state === 'MISSING_CHECKOUT' ? 'Thiếu giờ ra' : session ? 'Đang mở' : 'Chưa ghi nhận';
    return { schedule, start, end, minutes, session, leave, status: permission ? `${status} · ${permission}` : status };
  });
}

export type TimesheetRow = ReturnType<typeof buildTimesheet>[number];
export type Labels = { branches: Map<string, string>; employees: Map<string, string>; departments?: Map<string, string> };
const xml = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function excelTimesheet(rows: TimesheetRow[], labels: Labels) {
  const rowXml = (values: (string | number)[]) => '<Row>' + values.map(value => typeof value === 'number'
    ? `<Cell><Data ss:Type="Number">${value}</Data></Cell>`
    : `<Cell><Data ss:Type="String">${xml(value)}</Data></Cell>`).join('') + '</Row>';
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>'
    + '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'
    + '<Worksheet ss:Name="Bảng công"><Table>'
    + rowXml(['Ngày ca', 'Nhân viên', 'Chi nhánh', 'Bộ phận lúc phân ca', 'Ca', 'Giờ vào (VN)', 'Giờ ra (VN)', 'Phút làm', 'Trạng thái'])
    + rows.map(({ schedule, start, end, minutes, status }) => rowXml([
      schedule.work_date, labels.employees.get(schedule.employee_id) ?? schedule.employee_id,
      labels.branches.get(schedule.branch_id) ?? schedule.branch_id,
      labels.departments?.get(schedule.department_id_snapshot ?? '') ?? 'Chưa ghi nhận', schedule.shift_name_snapshot,
      start ? formatInstant(start) : '', end ? formatInstant(end) : '', minutes, status,
    ])).join('') + '</Table></Worksheet></Workbook>';
}
