const mockRpc = jest.fn();
const mockBranches = jest.fn();
jest.mock('@/src/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('@/src/phase2/service', () => ({ listBranches: () => mockBranches(), listEmployees: jest.fn() }));

import { bulkCreateSchedules, cancelSchedule, createSchedule, createShift, listValidity, managementBranches, SchedulingError, setShiftActive, updateSchedule, updateShift } from '@/src/phase3/service';

const draft = { employee_id: 'e', branch_id: 'b', shift_id: 's', work_date: '2030-01-05', note: ' note ' };
const args = { requested_employee_id: 'e', requested_branch_id: 'b', requested_shift_id: 's', requested_work_date: '2030-01-05', requested_note: 'note' };
const shift = { branch_id: 'b', code: ' n ', name: ' Night ', start_time: '21:00', end_time: '06:00', break_minutes: 30 };

beforeEach(() => {
  mockRpc.mockReset().mockResolvedValue({ data: 'id', error: null });
  mockBranches.mockReset();
});

test('calls all three shift mutations with accepted argument names', async () => {
  const fields = { requested_code: 'N', requested_name: 'Night', requested_start_time: '21:00', requested_end_time: '06:00', requested_break_minutes: 30 };
  await expect(createShift(shift)).resolves.toBe('id');
  await updateShift({ ...shift, id: 's' });
  await setShiftActive('s', false);
  expect(mockRpc.mock.calls).toEqual([
    ['phase3_shift_create', { ...fields, requested_branch_id: 'b' }],
    ['phase3_shift_update', { ...fields, requested_shift_id: 's' }],
    ['phase3_shift_set_active', { requested_shift_id: 's', requested_is_active: false }],
  ]);
});

test('passes only editable fields to schedule RPCs and leaves snapshots with PostgreSQL', async () => {
  await expect(createSchedule(draft)).resolves.toBe('id');
  const loaded = { ...draft, id: 'x', shift_code_snapshot: 'OLD', scheduled_start_at: 'server timestamp' };
  await updateSchedule({ ...loaded, note: ' new ' });
  const entries = [{ employee_id: 'e', work_date: '2030-01-05', note: null }];
  const range = jest.fn().mockResolvedValue({ data: [], error: null });
  mockRpc.mockResolvedValueOnce({ data: 1, error: null })
    .mockResolvedValueOnce({ data: null, error: null })
    .mockReturnValueOnce({ order: () => ({ range }) });
  await expect(bulkCreateSchedules('b', 's', entries)).resolves.toBe(1);
  await cancelSchedule('x', ' reason ');
  await expect(listValidity()).resolves.toEqual([]);
  expect(mockRpc.mock.calls).toEqual([
    ['phase3_work_schedule_create', args],
    ['phase3_work_schedule_update', { ...args, requested_schedule_id: 'x', requested_note: 'new' }],
    ['phase3_work_schedule_bulk_create', { requested_branch_id: 'b', requested_shift_id: 's', requested_entries: entries }],
    ['phase3_work_schedule_cancel', { requested_schedule_id: 'x', requested_cancel_reason: 'reason' }],
    ['phase3_list_schedule_validity'],
  ]);
  expect(range).toHaveBeenCalledTimes(1);
});

test('validates active manager scope via the existing authorization RPC', async () => {
  const active = { id: 'a', is_active: true }, inactive = { id: 'b', is_active: false };
  mockBranches.mockResolvedValue({ data: [active, inactive], error: null });
  mockRpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null });
  await expect(managementBranches('MANAGER')).resolves.toEqual([active]);
  await expect(managementBranches('MANAGER')).resolves.toEqual([]);
  await expect(managementBranches('ADMIN')).resolves.toEqual([active, inactive]);
  await expect(managementBranches('EMPLOYEE')).resolves.toEqual([]);
  expect(mockRpc.mock.calls).toEqual(Array(2).fill(['phase3_can_manage_branch', { requested_branch_id: 'a' }]));
});

test('maps business, concurrent, session and transport failures without exposing raw details', async () => {
  for (const [code, word] of [
    ['23P01', 'trùng giờ'], ['23505', 'bị trùng'], ['23514', 'ngừng hoạt động'],
    ['42501', 'không có quyền'], ['22023', 'không hợp lệ'], ['40001', 'vừa thay đổi'], ['PGRST301', 'hết hạn'],
  ]) expect(new SchedulingError({ code }, 400).message).toContain(word);
  const employee_id = '00000000-0000-4000-8000-000000000001';
  const err = new SchedulingError({ code: '23P01', details: JSON.stringify({ employee_id, work_date: '2030-01-05', secret: 'internal' }) }, 409);
  expect(err.entry).toEqual({ employee_id, work_date: '2030-01-05' });
  expect(new SchedulingError({ details: 'postgres raw' }, 0)).toMatchObject({ uncertain: true });
  expect(new SchedulingError({ details: 'postgres raw' }, 0).message).not.toContain('postgres raw');
  mockRpc.mockResolvedValue({ data: null, error: { code: '23P01' }, status: 409 });
  await expect(createSchedule(draft)).rejects.toThrow('trùng giờ');
  expect(mockRpc).toHaveBeenCalledTimes(1);
});
it('explains the start-date guard even when the bulk RPC wraps its message', () => {
  expect(new SchedulingError({ code: 'FN001', message: 'Bulk schedule entry rejected' }, 400).message)
    .toContain('trước ngày bắt đầu làm việc');
});

