import { listPersonalSummary, listPersonalWeek } from '@/src/phase3/service';

const mockFrom = jest.fn();
const mockRpc = jest.fn();
const mockGetSession = jest.fn();
const mockListBranches = jest.fn();
jest.mock('@/src/lib/supabase', () => ({
  supabase: { from: (...args: unknown[]) => mockFrom(...args), rpc: (...args: unknown[]) => mockRpc(...args),
    auth: { getSession: () => mockGetSession() } },
}));
jest.mock('@/src/phase2/service', () => ({ listBranches: () => mockListBranches() }));

const date = '2026-12-03';
const visible = { id: 'mine', employee_id: 'signed-in', branch_id: 'hidden', status: 'SCHEDULED', shift_name_snapshot: 'Ca chụp' };

function query(data: unknown) {
  const builder = {
    select: jest.fn(), eq: jest.fn(), lt: jest.fn(), gt: jest.fn(), gte: jest.fn(), lte: jest.fn(), order: jest.fn(),
    range: jest.fn().mockResolvedValue({ data, error: null }),
    limit: jest.fn().mockResolvedValue({ data, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data, error: null }),
    in: jest.fn().mockResolvedValue({ data, error: null }),
  };
  for (const method of [builder.select, builder.eq, builder.lt, builder.gt, builder.gte, builder.lte, builder.order]) method.mockReturnValue(builder);
  return builder;
}

beforeEach(() => {
  jest.resetAllMocks();
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'signed-in' } } }, error: null });
  mockListBranches.mockResolvedValue({ data: [], error: null });
});

test('matches the authenticated UID, reads snapshots only, and limits warnings to personal rows', async () => {
  const employee = query({ is_active: true });
  const schedules = query([visible]);
  const validity = query([
    { schedule_id: 'mine', validity_warning: 'BRANCH_INACTIVE' },
    { schedule_id: 'other', validity_warning: 'ASSIGNMENT_INVALID' },
  ]);
  mockFrom.mockReturnValueOnce(employee).mockReturnValueOnce(schedules);
  mockRpc.mockReturnValue(validity);
  await expect(listPersonalWeek('signed-in', '2026-11-30')).resolves.toEqual([
    { row: visible, branchName: 'Chi nhánh không khả dụng', warning: 'BRANCH_INACTIVE' },
  ]);
  expect(employee.eq).toHaveBeenCalledWith('user_id', 'signed-in');
  expect(schedules.eq).toHaveBeenCalledWith('employee_id', 'signed-in');
  expect(schedules.gte).toHaveBeenCalledWith('work_date', '2026-11-30');
  expect(schedules.lte).toHaveBeenCalledWith('work_date', '2026-12-06');
  expect(mockFrom.mock.calls).toEqual([['employees'], ['work_schedules']]);
  expect(mockRpc.mock.calls).toEqual([['phase3_list_schedule_validity']]);
  expect(validity.in).toHaveBeenCalledWith('schedule_id', ['mine']);
});

test('rejects foreign, signed-out and inactive scopes before querying schedules', async () => {
  await expect(listPersonalWeek('foreign', date)).rejects.toThrow('Phiên đăng nhập');
  expect(mockFrom).not.toHaveBeenCalled();
  mockGetSession.mockResolvedValueOnce({ data: { session: null }, error: null });
  await expect(listPersonalWeek('signed-in', date)).rejects.toThrow('Phiên đăng nhập');
  expect(mockFrom).not.toHaveBeenCalled();
  mockFrom.mockReturnValue(query({ is_active: false }));
  await expect(listPersonalWeek('signed-in', date)).rejects.toThrow('Bạn không có quyền');
  expect(mockFrom.mock.calls).toEqual([['employees']]);
});

test('loads today by timestamp intersection and future by ordered timestamp with no cancelled future row', async () => {
  const today = query([]);
  const future = query([]);
  mockFrom.mockReturnValueOnce(query({ is_active: true })).mockReturnValueOnce(today).mockReturnValueOnce(future);
  await expect(listPersonalSummary('signed-in', date)).resolves.toEqual([]);
  expect(today.eq).toHaveBeenCalledWith('employee_id', 'signed-in');
  expect(today.lt).toHaveBeenCalledWith('scheduled_start_at', '2026-12-04T00:00:00+07:00');
  expect(today.gt).toHaveBeenCalledWith('scheduled_end_at', '2026-12-03T00:00:00+07:00');
  expect(future.eq).toHaveBeenCalledWith('employee_id', 'signed-in');
  expect(future.eq).toHaveBeenCalledWith('status', 'SCHEDULED');
  expect(future.order).toHaveBeenNthCalledWith(1, 'scheduled_start_at');
  expect(future.limit).toHaveBeenCalledWith(1);
  expect(mockRpc).not.toHaveBeenCalled();
});
