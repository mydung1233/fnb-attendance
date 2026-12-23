import { buildTimesheet, summarizeTimesheet } from '@/src/phase5/timesheet';
import type { WorkSchedule } from '@/src/phase3/types';

const shift: WorkSchedule = {
  id: 'night', employee_id: 'employee', branch_id: 'branch', shift_id: 'shift',
  work_date: '2026-12-01', scheduled_start_at: '2026-12-01T23:00:00+07:00',
  scheduled_end_at: '2026-12-02T05:00:00+07:00', shift_name_snapshot: 'Night',
  shift_code_snapshot: 'NIGHT', break_minutes_snapshot: 30, status: 'SCHEDULED',
  department_id_snapshot: null, note: null, cancelled_at: null, cancelled_by: null, cancel_reason: null,
  created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
  created_by: null, updated_by: null,
};

it('counts absence only when an unattended overnight shift ends', () => {
  const rows = buildTimesheet([shift], [], []);
  const end = Date.parse(shift.scheduled_end_at);
  expect(summarizeTimesheet(rows, end - 1)).toMatchObject({ assigned: 330, credited: 0, absent: 0 });
  expect(summarizeTimesheet(rows, end)).toMatchObject({ assigned: 330, credited: 0, absent: 0, missingBoth: 1 });
  expect(summarizeTimesheet([], end)).toMatchObject({ assigned: 0, credited: 0, absent: 0 });
});
