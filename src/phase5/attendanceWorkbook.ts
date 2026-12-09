import type { CellValue, Worksheet } from 'exceljs';
import { attendanceBlock, attendanceStates } from '@/src/hrm/attendanceWeek';
import { addDays, formatInstant } from '@/src/phase3/dates';
import type { AttendanceCorrection } from './attendanceCorrections';
import { supplementalLabels } from './supplementalAttendance';
import { effectiveAttendanceTiming, type Labels, type TimesheetRow } from './timesheet';
import type { ClosingEvent } from './timesheetClosing';

export type AttendanceExportPeriod = { kind: 'week' | 'month'; value: string };
export const workbookMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const workbookFilename = ({ kind, value }: AttendanceExportPeriod) =>
  kind === 'week' ? `bang-cham-cong-tuan-${value}.xlsx` : `bang-cong-thang-${value}.xlsx`;

type Column = [label: string, width: number, format?: string];
const dateFormat = 'dd/mm/yyyy';
const instantFormat = 'dd/mm/yyyy hh:mm';
const hoursFormat = '0.00';
const hours = (minutes: number) => minutes / 60;
// Excel dates have no timezone. Store the Vietnam wall-clock time in each cell.
const dateCell = (date?: string | null) => date ? new Date(Date.parse(date) + 7 * 3_600_000) : null;
const dayLabel = (day: string) => day.split('-').reverse().join('/');
const navy = 'FF15395E';
const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
const edge = { style: 'hair' as const, color: { argb: 'FFD9E3EC' } };
const literal = (value: CellValue): CellValue => typeof value === 'string'
  ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '') : value;

function wrappedLines(text: string, capacity: number) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      if (line && line.length + word.length + 1 > capacity) {
        lines.push(line);
        line = '';
      }
      line += (line ? ' ' : '') + word;
    }
    lines.push(line);
  }
  return lines;
}

function sheetHeader(sheet: Worksheet, title: string, metadata: string, columns: Column[]) {
  columns.forEach(([, width, format], index) => {
    const column = sheet.getColumn(index + 1);
    column.width = width;
    if (format) column.numFmt = format;
  });
  for (const [index, label] of [title, metadata].entries()) {
    const line = index + 1;
    sheet.mergeCells(line, 1, line, columns.length);
    const cell = sheet.getCell(line, 1);
    cell.value = literal(label);
    cell.font = { name: 'Arial', size: index ? 10 : 16, bold: !index, color: { argb: navy } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    sheet.getRow(line).height = index ? Math.max(26, Math.ceil(label.length / 100) * 14) : 30;
  }
  sheet.views = [{ state: 'frozen', ySplit: 4 }];
  sheet.pageSetup = { ...sheet.pageSetup, paperSize: 9, orientation: 'landscape', fitToPage: true,
    fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4',
    margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 } };
  const header = sheet.getRow(4);
  header.values = columns.map(([label]) => label);
  header.height = 34;
  header.eachCell(cell => {
    cell.fill = fill(navy);
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
}

function fitTable(sheet: Worksheet, columns: Column[], lastDataRow: number) {
  let headerLines = 1;
  columns.forEach(([label, minimum, format], index) => {
    const column = sheet.getColumn(index + 1);
    let content = format === instantFormat ? 19 : format === dateFormat ? 10 : 0;
    for (let row = 5; row <= lastDataRow; row++) {
      const value = sheet.getCell(row, index + 1).value;
      if (typeof value === 'string') {
        for (const line of value.split(/\r?\n/)) content = Math.max(content, line.length);
      }
    }
    column.width = Math.min(Math.max(minimum, 52), Math.max(minimum, content + 3, ...label.split(/\s+/).map(word => word.length + 7)));
    // Leave space at the right of each heading for Excel/WPS filter buttons.
    const lines = wrappedLines(label, Math.max(3, Math.floor(column.width - 6)));
    sheet.getCell(4, index + 1).value = lines.join('\n');
    headerLines = Math.max(headerLines, lines.length);
  });
  sheet.getRow(4).height = Math.max(38, headerLines * 15 + 10);
  for (let row = 5; row <= lastDataRow; row++) {
    let lines = 1;
    for (let index = 0; index < columns.length; index++) {
      const value = sheet.getCell(row, index + 1).value;
      if (typeof value === 'string') {
        const width = sheet.getColumn(index + 1).width ?? columns[index][1];
        lines = Math.max(lines, wrappedLines(value, Math.max(4, Math.floor(width - 2))).reduce((sum, line) =>
          sum + Math.max(1, Math.ceil(line.length / Math.max(4, width - 2))), 0));
      }
    }
    sheet.getRow(row).height = Math.min(390, Math.max(18, lines * 14 + 4));
  }
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: lastDataRow, column: columns.length } };
}

function tableRow(sheet: Worksheet, values: CellValue[], total = false) {
  const row = sheet.addRow(values.map(literal));
  row.eachCell({ includeEmpty: true }, cell => {
    cell.font = { name: 'Arial', size: 10, bold: total, color: { argb: navy } };
    cell.fill = fill(total ? 'FFDCEAF4' : row.number % 2 === 0 ? 'FFF1F6FA' : 'FFFFFFFF');
    cell.border = { bottom: edge, right: edge };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  return row;
}

const creditColumns: Column[] = [
  ['Giờ công theo lịch (giờ)', 16, hoursFormat], ['Giờ chấm công gốc (giờ)', 16, hoursFormat],
  ['Giờ công bổ sung được duyệt (giờ)', 18, hoursFormat], ['Giờ công điều chỉnh (giờ)', 16, hoursFormat],
  ['Giờ làm thêm được duyệt (giờ)', 18, hoursFormat], ['Tổng giờ công được ghi nhận (giờ)', 19, hoursFormat],
];
const credits = (row: TimesheetRow) => [
  row.scheduledMinutes, row.originalMinutes, row.supplementalMinutes, row.adjustedMinutes, row.overtimeMinutes, row.minutes,
];
const summarize = (rows: TimesheetRow[], now: number) => {
  const totals = Array<number>(11).fill(0);
  for (const row of rows) {
    const timing = effectiveAttendanceTiming(row);
    const counts = [1, Number(!!(row.start && row.end)), Number(timing.late), Number(timing.early),
      Number(!row.leave && !(row.start && row.end) && !!row.assignment && Date.parse(row.schedule.scheduled_end_at) <= now)];
    [...counts, ...credits(row)].forEach((value, index) => { totals[index] += value; });
  }
  return [...totals.slice(0, 5), ...totals.slice(5).map(hours)];
};

export async function buildAttendanceWorkbook(input: {
  period: AttendanceExportPeriod; rows: TimesheetRow[]; labels: Labels;
  events?: ClosingEvent[]; corrections?: AttendanceCorrection[]; emptyClosing?: ClosingEvent; now: number;
  includesCorrection?: (correction: AttendanceCorrection) => boolean;
}) {
  // The default browser bundle patches global Promise and causes recursive Promise chains on Hermes.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Workbook } = require('exceljs/dist/exceljs.bare.min.js') as typeof import('exceljs/dist/exceljs.bare.min.js');
  const workbook = new Workbook();
  const { period, labels, now, events = [], emptyClosing } = input;
  const rows = [...new Map(input.rows.map(row => [row.schedule.id, row])).values()];
  const branchName = (id: string) => labels.branches.get(id) ?? id;
  const employeeName = (id: string) => labels.employees.get(id) ?? id;
  const departmentName = (id?: string | null) => labels.departments?.get(id ?? '') ?? 'Chưa ghi nhận';
  const branchIds = new Set(rows.map(row => row.schedule.branch_id));
  if (emptyClosing) branchIds.add(emptyClosing.branch_id);
  const displayPeriod = period.kind === 'week' ? `${dayLabel(period.value)} – ${dayLabel(addDays(period.value, 6))}`
    : period.value.split('-').reverse().join('/');
  const status = emptyClosing || (rows.length && rows.every(row => row.closing)) ? 'Đã chốt công'
    : rows.some(row => row.closing) ? 'Gồm số liệu đã chốt và tạm tính' : 'Tạm tính';
  const branches = [...branchIds].map(id => {
    const name = branchName(id).trim();
    return /^chi nhánh(?:\s|$)/iu.test(name) ? name : `Chi nhánh ${name}`;
  });
  const metadata = `Kỳ ${displayPeriod} · ${branches.join(', ') || 'Chi nhánh —'} · ${status} · Giờ Việt Nam (UTC+7)`;
  const closingEvents = new Map(events.filter(item => item.action === 'CLOSE')
    .map(item => [JSON.stringify([item.branch_id, item.month, item.version]), item]));
  const summary = workbook.addWorksheet('Tổng hợp công');
  const summaryColumns: Column[] = [
    ['STT', 10], ['Mã nhân viên', 16, '@'], ['Họ và tên', 21], ['Chi nhánh', 17], ['Bộ phận', 16],
    ['Số ca làm việc', 13], ['Số ca hoàn thành', 14], ['Số lần đi muộn', 13], ['Số lần về sớm', 13],
    ['Số ca thiếu chấm công', 16], ...creditColumns,
  ];
  sheetHeader(summary, 'Tổng hợp công', metadata, summaryColumns);
  const groups = new Map<string, TimesheetRow[]>();
  for (const row of rows) {
    const { employee_id, branch_id, department_id_snapshot } = row.schedule;
    const key = JSON.stringify([employee_id, branch_id, department_id_snapshot ?? null]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  let index = 1;
  for (const group of groups.values()) {
    const { employee_id, branch_id, department_id_snapshot } = group[0].schedule;
    tableRow(summary, [index++, labels.employeeCodes?.get(employee_id) ?? '', employeeName(employee_id),
      branchName(branch_id), departmentName(department_id_snapshot), ...summarize(group, now)]);
  }
  fitTable(summary, summaryColumns, summary.rowCount);
  const total = tableRow(summary, ['Tổng cộng', '', '', '', '', ...summarize(rows, now)], true);
  summary.mergeCells(total.number, 1, total.number, 5);
  total.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', wrapText: false };
  total.height = 22;
  if (emptyClosing) {
    tableRow(summary, [`Đã chốt công · Phiên bản ${emptyClosing.version} · ${formatInstant(emptyClosing.occurred_at)} · ${emptyClosing.actor_name ?? emptyClosing.actor_id}`]);
    summary.mergeCells(summary.rowCount, 1, summary.rowCount, summaryColumns.length);
  }
  const detail = workbook.addWorksheet('Chi tiết chấm công');
  const detailColumns: Column[] = [
    ['Ngày tính công', 16, dateFormat], ['Mã nhân viên', 16, '@'], ['Nhân viên', 21], ['Chi nhánh', 17],
    ['Bộ phận lúc phân ca', 18], ['Ca làm việc', 17],
    ...['Giờ vào theo lịch', 'Giờ ra theo lịch', 'Giờ Check-in thực tế', 'Giờ Check-out thực tế', 'Giờ vào được bổ sung',
      'Giờ ra được bổ sung'].map((label): Column => [label, 22, instantFormat]),
    ...creditColumns, ['Nguồn ghi nhận', 21], ['Trạng thái', 18], ['Trạng thái chốt', 17],
    ['Thời điểm chốt', 22, instantFormat], ['Người chốt', 17], ['Phiên bản chốt', 15],
  ];
  sheetHeader(detail, 'Chi tiết chấm công', metadata, detailColumns);
  for (const row of rows) {
    const { schedule, assignment, session, adjustment, approval, closing } = row;
    const event = closing && closingEvents.get(JSON.stringify([schedule.branch_id, closing.month, closing.version]));
    const block = attendanceBlock(row, now);
    const line = tableRow(detail, [
      new Date(schedule.work_date + 'T00:00:00Z'), labels.employeeCodes?.get(schedule.employee_id) ?? '', employeeName(schedule.employee_id),
      branchName(schedule.branch_id), departmentName(schedule.department_id_snapshot), schedule.shift_name_snapshot,
      dateCell(assignment?.scheduled_start_at), dateCell(assignment?.scheduled_end_at),
      dateCell(session?.checked_in_at), dateCell(session?.checked_out_at),
      dateCell(adjustment || approval ? row.start : null), dateCell(adjustment || approval ? row.end : null),
      ...credits(row).map(hours), row.source, row.status === 'Đã xác nhận không tính công' ? row.status : block.label,
      closing ? 'Đã chốt công' : 'Tạm tính', dateCell(event?.occurred_at), event?.actor_name ?? event?.actor_id ?? '', closing?.version ?? null,
    ]);
    const tone = attendanceStates[block.state];
    line.getCell(20).fill = fill('FF' + tone.backgroundColor.slice(1));
    line.getCell(20).font = { name: 'Arial', size: 10, color: { argb: 'FF' + tone.color.slice(1) } };
  }
  fitTable(detail, detailColumns, detail.rowCount);
  const audit = workbook.addWorksheet('Lịch sử điều chỉnh');
  const auditColumns: Column[] = [
    ['Nhân viên', 27], ['Ngày tính công', 16, dateFormat], ['Loại điều chỉnh', 25], ['Giá trị trước điều chỉnh', 42],
    ['Giá trị sau điều chỉnh', 42], ['Chênh lệch giờ công (giờ)', 19, hoursFormat], ['Lý do', 48],
    ['Người thực hiện', 23], ['Thời điểm thực hiện', 22, instantFormat], ['Trạng thái điều chỉnh', 20],
  ];
  sheetHeader(audit, 'Lịch sử điều chỉnh', metadata, auditColumns);
  const range = (start: string | null, end: string | null) =>
    [start, end].map(value => value ? formatInstant(value) : '—').join(' → ');
  const scope = new Set(rows.map(({ schedule: s }) => JSON.stringify([s.employee_id, s.branch_id, s.work_date, s.department_id_snapshot ?? null])));
  for (const correction of input.corrections ?? []) {
    const key = JSON.stringify([correction.employee_id, correction.branch_id, correction.work_date, correction.department_id_snapshot]);
    if (!(input.includesCorrection?.(correction) ?? scope.has(key))) continue;
    tableRow(audit, [
      employeeName(correction.employee_id), new Date(correction.work_date + 'T00:00:00Z'),
      supplementalLabels[correction.correction_type], range(correction.previous_in, correction.previous_out),
      range(correction.proposed_in, correction.proposed_out), hours(correction.approved_minutes - correction.previous_minutes),
      correction.reason, correction.actor_name ?? correction.actor_id, dateCell(correction.created_at),
      { EFFECTIVE: 'Có hiệu lực', SUPERSEDED: 'Đã thay thế', REVOKED: 'Đã thu hồi' }[correction.status],
    ]);
  }
  fitTable(audit, auditColumns, audit.rowCount);
  const buffer = await workbook.xlsx.writeBuffer();
  return { bytes: new Uint8Array(buffer), filename: workbookFilename(period) };
}
