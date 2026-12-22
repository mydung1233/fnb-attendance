import {
  attendanceMonthRange, currentAttendanceMonth, filterAttendance, formatAttendanceTime, historyOptions,
  scheduledTime, shiftMonth, stateLabels, summarizeAttendance, timingLabels, type AttendanceRecord,
} from '@/src/phase4/history';
import { listAttendanceHistory } from '@/src/phase4/historyService';

const mockFrom = jest.fn();
const mockRpc = jest.fn();
jest.mock('@/src/lib/supabase', () => ({
  supabase: { from: (...args: unknown[]) => mockFrom(...args), rpc: (...args: unknown[]) => mockRpc(...args) },
}));

const overnight: AttendanceRecord = {
  schedule_id: 'schedule-a', employee_id: 'employee-a', branch_id: 'branch-a', state: 'COMPLETED',
  checked_in_at: '2026-12-31T15:10:00Z', checked_out_at: '2026-12-31T22:55:00Z',
  check_in_timing: 'LATE_IN', check_out_timing: 'EARLY_OUT', employeeName: 'An', branchName: 'Chi nhánh A',
  schedule: {
    shift_name_snapshot: 'Ca đêm',
    scheduled_start_at: '2026-12-31T15:00:00Z',
    scheduled_end_at: '2026-12-31T23:00:00Z',
  },
};
const open: AttendanceRecord = {
  ...overnight, schedule_id: 'schedule-b', employee_id: 'employee-b', branch_id: 'branch-b',
  employeeName: 'Bình', branchName: 'Chi nhánh B', state: 'OPEN',
  checked_out_at: null, check_in_timing: 'ON_TIME', check_out_timing: null, schedule: null,
};

describe('attendance history formatting and filters', () => {
  it('uses Vietnam midnight and the exclusive start of the next month', () => {
    expect(currentAttendanceMonth(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(attendanceMonthRange('2026-12')).toEqual({
      start: '2026-12-01T00:00:00+07:00', end: '2027-01-01T00:00:00+07:00',
    });
  });

  it('shows both local dates for an overnight shift and no invented checkout', () => {
    expect(scheduledTime(overnight)).toMatch(/22:00.*31\/12\/2026.*06:00.*01\/01\/2027/);
    expect(formatAttendanceTime(overnight.checked_out_at)).toMatch(/05:55.*01\/01\/2027/);
    expect(formatAttendanceTime(open.checked_out_at)).toBe('Chưa ghi nhận');
    expect(scheduledTime(open)).toMatch(/Không có quyền xem/);
  });

  it('distinguishes open and missing checkout and reports stored timing indicators', () => {
    expect(stateLabels.OPEN).toBe('Đang mở');
    expect(stateLabels.MISSING_CHECKOUT).toBe('Thiếu chấm công ra');
    expect(timingLabels(overnight)).toEqual(['Vào muộn', 'Ra sớm']);
    expect(timingLabels(open)).toEqual([]);
  });

  it('intersects the filters and summarizes the selected records, not the entire month', () => {
    const missing = { ...open, state: 'MISSING_CHECKOUT' as const, schedule_id: 'schedule-c' };
    const rows = [overnight, open, missing];
    expect(historyOptions(rows, 'employee')).toEqual([
      { id: 'employee-a', label: 'An' }, { id: 'employee-b', label: 'Bình' },
    ]);
    const selected = filterAttendance(rows, { branchId: 'branch-b', employeeId: 'employee-b', state: 'MISSING_CHECKOUT' });
    expect(selected).toEqual([missing]);
    expect(summarizeAttendance(selected)).toEqual({ total: 1, OPEN: 0, COMPLETED: 0, MISSING_CHECKOUT: 1, lateIn: 0, earlyOut: 0 });
    expect(filterAttendance(rows, { branchId: 'branch-a', employeeId: 'employee-b', state: '' })).toEqual([]);
  });
});

function sessionQuery(pages: unknown[][], error?: Error) {
  return {
    select: jest.fn().mockReturnThis(), gte: jest.fn().mockReturnThis(), lt: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(), order: jest.fn().mockReturnThis(), range: jest.fn().mockReturnThis(),
    returns: jest.fn(async () => ({ data: pages.shift() ?? [], error })),
  };
}

describe('attendance history read scope', () => {
  beforeEach(() => {
    mockFrom.mockReset();
    mockRpc.mockReset();
  });

  it('queries only the employee’s sessions and leaves an empty result empty', async () => {
    const query = sessionQuery([]);
    mockFrom.mockReturnValue(query);
    expect(await listAttendanceHistory('2026-12', 'EMPLOYEE', 'employee-a')).toEqual([]);
    expect(mockFrom).toHaveBeenCalledTimes(1);
    expect(mockFrom).toHaveBeenCalledWith('attendance_sessions');
    expect(query.eq).toHaveBeenCalledWith('employee_id', 'employee-a');
    expect(query.gte).toHaveBeenCalledWith('checked_in_at', '2026-11-30T00:00:00+07:00');
    expect(query.lt).toHaveBeenCalledWith('checked_in_at', '2027-01-02T00:00:00+07:00');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each(['MANAGER', 'ADMIN'] as const)('defers %s scope to RLS and retains rows when related labels are hidden', async (role) => {
    const query = sessionQuery([[open], [overnight]]);
    const branches = { select: jest.fn().mockReturnThis(), in: jest.fn().mockResolvedValue({ data: [] }) };
    const directory = { select: jest.fn().mockReturnThis(), in: jest.fn().mockResolvedValue({ data: [] }) };
    mockFrom.mockImplementation((table: string) => table === 'attendance_sessions' ? query : branches);
    mockRpc.mockReturnValue(directory);
    const result = await listAttendanceHistory('2026-12', role, 'viewer');
    expect(query.eq).not.toHaveBeenCalled();
    expect(query.select.mock.calls[0][0]).toContain('schedule:work_schedules(');
    expect(query.select.mock.calls[0][0]).not.toContain('!inner');
    expect(query.range.mock.calls).toEqual([[0, 99], [1, 100], [2, 101]]);
    expect(directory.in).toHaveBeenCalledWith('user_id', ['employee-b', 'employee-a']);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ schedule: null, employeeName: 'Nhân viên · employee' });
  });

  it('uses the scheduled VN work date for punches on either side of New Year', async () => {
    const query = sessionQuery([[
      { ...overnight, checked_in_at: '2027-01-01T00:03:00+07:00', schedule: { ...overnight.schedule, work_date: '2026-12-31' } },
      { ...open, checked_in_at: '2026-12-31T23:58:00+07:00', schedule: { ...overnight.schedule, work_date: '2027-01-01' } },
    ]]);
    const labels = { select: jest.fn().mockReturnThis(), in: jest.fn().mockResolvedValue({ data: [] }) };
    mockFrom.mockImplementation((table: string) => table === 'attendance_sessions' ? query : labels);
    const result = await listAttendanceHistory('2026-12', 'EMPLOYEE', 'employee-a');
    expect(result.map(item => item.schedule_id)).toEqual(['schedule-a']);
  });

  it('propagates a database error instead of showing an empty month', async () => {
    const failure = new Error('query failed');
    mockFrom.mockReturnValue(sessionQuery([], failure));
    await expect(listAttendanceHistory('2026-12', 'EMPLOYEE', 'employee-a')).rejects.toBe(failure);
  });
});
