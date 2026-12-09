import type { WorkSchedule } from '@/src/phase3/types';
import { buildTimesheet, excelTimesheet } from '@/src/phase5/timesheet';
import type { AttendanceCorrection } from '@/src/phase5/attendanceCorrections';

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

it('uses finalized snapshot minutes and stamps the closed version and approver in Excel', () => {
  const [row] = buildTimesheet([schedule], [session], [], [], [], [{
    row_id: schedule.id, month: '2026-12-01', version: 2, scheduled_minutes: 330,
    supplemental_minutes: 20, adjusted_minutes: 0, overtime_minutes: 10, credited_minutes: 340,
    effective_in: schedule.scheduled_start_at, effective_out: schedule.scheduled_end_at, zero_credit_reason: null,
  }]);
  expect(row).toMatchObject({ minutes: 340, overtimeMinutes: 10, originalMinutes: 340, closing: { version: 2 } });
  const workbook = excelTimesheet([row], { employees: new Map(), branches: new Map([['branch', 'Chi nhánh A']]) }, [{
    action: 'CLOSE', actor_id: 'admin', actor_name: 'Quản trị A', note: null, branch_id: 'branch',
    occurred_at: '2027-01-02T08:00:00+07:00', month: '2026-12-01', version: 2, credited_minutes: 340,
  }]);
  expect(workbook).toContain('Quản trị A');
  expect(workbook).toContain('Đã chốt công');
  expect(workbook).toContain('Phiên bản chốt');
  expect(workbook).not.toContain('Tạm tính');
});

it('uses administrative credit in both reporting and Excel and restores the employee approval after revocation', () => {
  const correction: AttendanceCorrection = {
    id: 'admin-correction', employee_id: schedule.employee_id, branch_id: schedule.branch_id,
    department_id_snapshot: schedule.department_id_snapshot ?? null, schedule_id: schedule.id, work_date: schedule.work_date,
    actor_id: 'admin', actor_name: 'Quản trị viên', actor_role: 'ADMIN', correction_type: 'CORRECTION',
    original_in: session.checked_in_at, original_out: session.checked_out_at,
    previous_in: schedule.scheduled_start_at, previous_out: schedule.scheduled_end_at,
    proposed_in: schedule.scheduled_start_at, proposed_out: '2026-12-02T05:15:00+07:00',
    previous_minutes: 330, approved_minutes: 345, reason: 'Xác nhận giờ làm', attachment_path: null,
    created_at: '2026-12-02T10:00:00+07:00', status: 'EFFECTIVE',
    revoked_at: null, revoked_by: null, revoked_by_name: null, revocation_reason: null,
    revoked_previous_minutes: null, revoked_result_minutes: null,
  };
  const requests = [{ schedule_id: schedule.id, kind: 'ADJUSTMENT' as const,
    proposed_in: schedule.scheduled_start_at, proposed_out: schedule.scheduled_end_at }];
  const [applied] = buildTimesheet([schedule], [session], requests, [], [correction]);
  const [revoked] = buildTimesheet([schedule], [session], requests, [], [{ ...correction, status: 'REVOKED' }]);
  expect(applied).toMatchObject({ session, minutes: 345, originalMinutes: 340, adjustedMinutes: 345, supplementalMinutes: 0 });
  expect(revoked).toMatchObject({ session, minutes: 330, adjustedMinutes: 0, supplementalMinutes: 330 });
  const labels = { branches: new Map(), employees: new Map() };
  expect(excelTimesheet([applied], labels)).toContain('Quản trị viên bổ sung công');
  expect(excelTimesheet([applied], labels)).toContain('<Data ss:Type="Number">345</Data>');
  expect(excelTimesheet([revoked], labels)).not.toContain('<Data ss:Type="Number">345</Data>');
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

it('exports numeric minutes and escapes user labels as Excel string cells', () => {
  const rows = buildTimesheet([schedule], [session], []);
  const xml = excelTimesheet(rows, {
    branches: new Map([['branch', 'A & B']]),
    employees: new Map([['employee', '=2<3']]),
    departments: new Map([['kitchen', 'Bếp & chuẩn bị']]),
  });
  expect(xml).toContain('<Data ss:Type="String">A &amp; B</Data>');
  expect(xml).toContain('<Data ss:Type="String">=2&lt;3</Data>');
  expect(xml).toContain('<Data ss:Type="String">Bếp &amp; chuẩn bị</Data>');
  expect(xml).toContain('<Data ss:Type="Number">310</Data>');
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
  expect(excelTimesheet([row], { branches: new Map(), employees: new Map() })).toContain('Ca làm việc bổ sung');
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
