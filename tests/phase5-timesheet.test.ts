import type { WorkSchedule } from '@/src/phase3/types';
import { buildTimesheet } from '@/src/phase5/timesheet';
import { buildAttendanceWorkbook, workbookMime } from '@/src/phase5/attendanceWorkbook';
import { Workbook } from 'exceljs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AttendanceCorrection } from '@/src/phase5/attendanceCorrections';

jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));

const now = Date.parse('2027-01-03T00:00:00Z');
const month = { kind: 'month', value: '2026-12' } as const;
const week = { kind: 'week', value: '2026-11-30' } as const;

it('exports an XLSX without patching the runtime Promise implementation', async () => {
  const runtimePromise = globalThis.Promise;
  const originalThen = runtimePromise.prototype.then;
  const originalCatch = runtimePromise.prototype.catch;
  const report = await buildAttendanceWorkbook({
    period: week, now, rows: [], labels: { employees: new Map(), branches: new Map() },
  });
  expect(globalThis.Promise).toBe(runtimePromise);
  expect(runtimePromise.prototype.then).toBe(originalThen);
  expect(runtimePromise.prototype.catch).toBe(originalCatch);
  await expect(runtimePromise.reject(new Error('probe')).catch(() => 'recovered')).resolves.toBe('recovered');
  expect((await readWorkbook(report)).worksheets).toHaveLength(3);
});

async function readWorkbook(report: Awaited<ReturnType<typeof buildAttendanceWorkbook>>, saveSample = false) {
  expect([...report.bytes.slice(0, 4)]).toEqual([80, 75, 3, 4]);
  const workbook = new Workbook();
  await workbook.xlsx.load(report.bytes.buffer as ArrayBuffer);
  if (saveSample && process.env.FNB_XLSX_FIXTURE_DIR) writeFileSync(join(process.env.FNB_XLSX_FIXTURE_DIR, report.filename), report.bytes);
  return workbook;
}
const schedule: WorkSchedule = {
  id: 'night', employee_id: 'employee', branch_id: 'branch', shift_id: 'shift',
  work_date: '2026-12-01', scheduled_start_at: '2026-12-01T23:00:00+07:00',
  scheduled_end_at: '2026-12-02T05:00:00+07:00', shift_name_snapshot: 'Night',
  shift_code_snapshot: 'NIGHT', break_minutes_snapshot: 30, status: 'SCHEDULED',
  department_id_snapshot: 'kitchen',
  note: null, cancelled_at: null, cancelled_by: null, cancel_reason: null,
  created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
  created_by: null, updated_by: null,
};
const session = {
  schedule_id: schedule.id, state: 'COMPLETED' as const,
  checked_in_at: '2026-12-01T23:10:00+07:00', checked_out_at: '2026-12-02T04:50:00+07:00',
};

it('uses finalized snapshot minutes and stamps the closed version and approver in Excel', async () => {
  const [row] = buildTimesheet([schedule], [session], [], [], [], [{
    row_id: schedule.id, month: '2026-12-01', version: 2, scheduled_minutes: 330,
    supplemental_minutes: 20, adjusted_minutes: 0, overtime_minutes: 10, credited_minutes: 340,
    effective_in: schedule.scheduled_start_at, effective_out: schedule.scheduled_end_at, zero_credit_reason: null,
  }]);
  expect(row).toMatchObject({ minutes: 340, overtimeMinutes: 10, originalMinutes: 340, closing: { version: 2 } });
  const report = await buildAttendanceWorkbook({ period: month, now, rows: [row], labels: {
    employees: new Map(), branches: new Map([['branch', 'Chi nhánh A']]),
  }, events: [{
    action: 'CLOSE', actor_id: 'admin', actor_name: 'Quản trị A', note: null, branch_id: 'branch',
    occurred_at: '2027-01-02T08:00:00+07:00', month: '2026-12-01', version: 2, credited_minutes: 340,
  }] });
  expect(report.filename).toBe('bang-cong-thang-2026-12.xlsx');
  const sheet = (await readWorkbook(report, true)).getWorksheet('Chi tiết chấm công')!;
  expect(sheet.getCell('W5').value).toBe('Quản trị A');
  expect(sheet.getCell('U5').value).toBe('Đã chốt công');
  expect(sheet.getCell('X5').value).toBe(2);
  expect(sheet.getCell('R5').value).toBeCloseTo(340 / 60);
  expect(sheet.getCell('A2').value).toContain('· Chi nhánh A ·');
  expect(sheet.getCell('A2').value).not.toContain('Chi nhánh Chi nhánh');
});

it('uses administrative credit in Excel and retains scoped revoked corrections as literal audit history', async () => {
  const correction: AttendanceCorrection = {
    id: 'admin-correction', employee_id: schedule.employee_id, branch_id: schedule.branch_id,
    department_id_snapshot: schedule.department_id_snapshot ?? null, schedule_id: schedule.id, work_date: schedule.work_date,
    actor_id: 'admin', actor_name: 'Quản trị viên', actor_role: 'ADMIN', correction_type: 'CORRECTION',
    original_in: session.checked_in_at, original_out: session.checked_out_at,
    previous_in: schedule.scheduled_start_at, previous_out: schedule.scheduled_end_at,
    proposed_in: schedule.scheduled_start_at, proposed_out: '2026-12-02T05:15:00+07:00',
    previous_minutes: 330, approved_minutes: 345, reason: '=2+3', attachment_path: 'private/attachment.jpg',
    created_at: '2026-12-02T10:00:00+07:00', status: 'EFFECTIVE',
    revoked_at: null, revoked_by: null, revoked_by_name: null, revocation_reason: null,
    revoked_previous_minutes: null, revoked_result_minutes: null,
  };
  const requests = [{ schedule_id: schedule.id, kind: 'ADJUSTMENT' as const,
    proposed_in: schedule.scheduled_start_at, proposed_out: schedule.scheduled_end_at }];
  const [applied] = buildTimesheet([schedule], [session], requests, [], [correction]);
  const [revoked] = buildTimesheet([schedule], [session], requests, [], [{ ...correction, status: 'REVOKED' }]);
  expect(applied).toMatchObject({ session, minutes: 345, originalMinutes: 340, adjustedMinutes: 330, supplementalMinutes: 15 });
  expect(revoked).toMatchObject({ session, minutes: 330, adjustedMinutes: 0, supplementalMinutes: 330 });
  const labels = { branches: new Map(), employees: new Map() };
  const appliedBook = await readWorkbook(await buildAttendanceWorkbook({ period: week, now, rows: [applied], labels }));
  expect(appliedBook.getWorksheet(2)?.getCell('R5').value).toBeCloseTo(345 / 60);
  const revokedBook = await readWorkbook(await buildAttendanceWorkbook({ period: week, now, rows: [revoked], labels,
    corrections: [{ ...correction, status: 'REVOKED' }, { ...correction, id: 'other', branch_id: 'outside' }] }));
  expect(revokedBook.getWorksheet(2)?.getCell('R5').value).toBeCloseTo(330 / 60);
  const audit = revokedBook.getWorksheet(3)!;
  expect(audit.rowCount).toBe(5);
  expect(audit.getCell('G5').value).toBe('=2+3');
  expect(audit.getCell('J5').value).toBe('Đã thu hồi');
  expect(JSON.stringify(audit.getRow(5).values)).not.toContain('private/attachment.jpg');
});

it('calculates overnight work by elapsed time and retains the shift date', () => {
  const [row] = buildTimesheet([schedule], [session], []);
  expect(row.minutes).toBe(310);
  expect(row.schedule.work_date).toBe('2026-12-01');
});

it('uses approved corrections and excludes approved leave from worked time', () => {
  const [adjusted] = buildTimesheet([schedule], [session], [{
    schedule_id: schedule.id, kind: 'ADJUSTMENT',
    proposed_in: schedule.scheduled_start_at, proposed_out: schedule.scheduled_end_at,
  }]);
  expect(adjusted.minutes).toBe(330);
  const [leave] = buildTimesheet([schedule], [session], [{
    schedule_id: schedule.id, kind: 'LEAVE', proposed_in: null, proposed_out: null,
  }]);
  expect(leave).toMatchObject({ start: null, end: null, minutes: 0 });
});

it('writes Vietnamese labels, literal input, codes, overnight dates and deduplicated numeric hours', async () => {
  const rows = buildTimesheet([schedule], [session], []);
  const report = await buildAttendanceWorkbook({ period: week, now, rows: [...rows, ...rows], labels: {
    branches: new Map([['branch', 'A & B']]),
    employees: new Map([['employee', '=2<3']]),
    employeeCodes: new Map([['employee', '00007']]),
    departments: new Map([['kitchen', 'Bếp & chuẩn bị']]),
  } });
  expect(report.filename).toBe('bang-cham-cong-tuan-2026-11-30.xlsx');
  expect(workbookMime).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const workbook = await readWorkbook(report);
  expect(workbook.worksheets.map(sheet => sheet.name)).toEqual(['Tổng hợp công', 'Chi tiết chấm công', 'Lịch sử điều chỉnh']);
  const [summary, detail] = workbook.worksheets;
  expect(detail.rowCount).toBe(5);
  expect(detail.getRow(5).values).toEqual(expect.arrayContaining(['A & B', 'Bếp & chuẩn bị', '=2<3', '00007']));
  expect(detail.getCell('H5').value).toEqual(new Date('2026-12-02T05:00:00Z'));
  expect(detail.getCell('B5').numFmt).toBe('@');
  expect(detail.getCell('R5').value).toBeCloseTo(310 / 60);
  expect(detail.getCell('R5').numFmt).toBe('0.00');
  expect(summary.getCell('P6').value).toBeCloseTo(310 / 60);
  expect(summary.getCell('E6').master.address).toBe('A6');
  expect(summary.getCell('A6').alignment.wrapText).toBeFalsy();
  expect(detail.getCell('R4').alignment.vertical).toBe('middle');
  expect(String(detail.getCell('R4').value).replace(/\n/g, ' ')).toBe('Tổng giờ công được ghi nhận (giờ)');
  expect(detail.views[0]).toMatchObject({ state: 'frozen', ySplit: 4 });
  expect(detail.autoFilter).toBeTruthy();
  for (const sheet of workbook.worksheets) {
    expect(sheet.pageSetup).toMatchObject({ paperSize: 9, orientation: 'landscape', fitToWidth: 1,
      fitToHeight: 0, printTitlesRow: '4:4' });
  }
  if (process.env.FNB_XLSX_FIXTURE_DIR) {
    await readWorkbook(await buildAttendanceWorkbook({ period: week, now, rows, labels: {
      branches: new Map([['branch', 'Chi nhánh A']]), employees: new Map([['employee', 'Nguyễn Minh An']]),
      employeeCodes: new Map([['employee', '00007']]), departments: new Map([['kitchen', 'Bếp & chuẩn bị']]),
    } }), true);
  }
});

it('subtracts only the overlap with approved temporary leave and does not credit excused time', () => {
  const [row] = buildTimesheet([schedule], [session], [{
    schedule_id: schedule.id, kind: 'TEMPORARY_LEAVE',
    proposed_in: schedule.scheduled_start_at, proposed_out: '2026-12-01T23:40:00+07:00',
  }, {
    schedule_id: schedule.id, kind: 'LATE',
    proposed_in: '2026-12-01T23:30:00+07:00', proposed_out: null,
  }]);
  expect(row.minutes).toBe(280);
  expect(row.start).toBe(session.checked_in_at);
  expect(row.status).toContain('Đi muộn đã duyệt');
});

it('credits overtime separately without double counting overlapping direct attendance', () => {
  const [row] = buildTimesheet([schedule], [{ ...session, checked_out_at: '2026-12-02T06:00:00+07:00' }], [{
    schedule_id: schedule.id, kind: 'ADJUSTMENT', supplemental_type: 'OVERTIME',
    proposed_in: schedule.scheduled_end_at, proposed_out: '2026-12-02T06:00:00+07:00',
  }]);
  expect(row).toMatchObject({ scheduledMinutes: 330, supplementalMinutes: 0, overtimeMinutes: 60, minutes: 380 });
  expect(row.session?.checked_out_at).toBe('2026-12-02T06:00:00+07:00');
});

it('credits an approved unassigned overnight interval without creating biometric or scheduled minutes', () => {
  const [row] = buildTimesheet([], [], [], [{
    id: 'request', employee_id: 'employee', branch_id: 'branch', department_id_snapshot: 'kitchen',
    work_date: '2026-12-01', proposed_in: schedule.scheduled_start_at, proposed_out: schedule.scheduled_end_at,
    decided_by: 'approver', decided_at: '2026-12-02T09:00:00+07:00',
  }]);
  expect(row).toMatchObject({ requestId: 'request', scheduledMinutes: 0, supplementalMinutes: 360, overtimeMinutes: 0,
    minutes: 360, source: 'Bổ sung được duyệt' });
  expect(row.session).toBeUndefined();
  expect(row.assignment).toBeUndefined();
  expect(row.schedule).toMatchObject({
    id: 'request', shift_name_snapshot: 'Ca làm việc bổ sung', work_date: '2026-12-01',
    employee_id: 'employee', branch_id: 'branch', department_id_snapshot: 'kitchen',
    scheduled_start_at: schedule.scheduled_start_at, scheduled_end_at: schedule.scheduled_end_at,
  });
  expect(row.approval).toMatchObject({ decided_by: 'approver', decided_at: '2026-12-02T09:00:00+07:00' });
});

it('keeps scheduleless approved overtime separate from ordinary supplemental credit', () => {
  const [row] = buildTimesheet([], [], [], [{
    id: 'request', employee_id: 'employee', branch_id: 'branch', department_id_snapshot: 'kitchen',
    work_date: '2026-12-01', supplemental_type: 'OVERTIME',
    proposed_in: '2026-12-01T23:30:00+07:00', proposed_out: '2026-12-02T00:30:00+07:00',
  }]);
  expect(row).toMatchObject({ scheduledMinutes: 0, supplementalMinutes: 0, overtimeMinutes: 60, minutes: 60 });
});
it('credits approved checkout once and keeps the biometric checkout empty', () => {
  const session = { schedule_id: schedule.id, state: 'MISSING_CHECKOUT' as const,
    checked_in_at: schedule.scheduled_start_at, checked_out_at: null };
  const correction = { schedule_id: schedule.id, kind: 'ADJUSTMENT' as const, supplemental_type: 'MISSING_OUT' as const,
    proposed_in: session.checked_in_at, proposed_out: schedule.scheduled_end_at };
  const [pending] = buildTimesheet([schedule], [session], [{ ...correction, status: 'PENDING' }]);
  const [approved] = buildTimesheet([schedule], [session], [{ ...correction, status: 'APPROVED' }]);
  expect(pending).toMatchObject({ status: 'Đang chờ phê duyệt', minutes: 0, end: null });
  expect(approved).toMatchObject({ status: 'Đã bổ sung chấm công', minutes: 330, supplementalMinutes: 330,
    end: schedule.scheduled_end_at, session: { checked_in_at: session.checked_in_at, checked_out_at: null } });
});
