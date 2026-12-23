import {
  availabilityKey, availabilityPeriodOpen, canToggleAvailability, saveAvailabilitySettings, savePersonalAvailabilityWeek,
  type AvailabilityPeriod,
} from '@/src/phase3/availability';
import { shiftInterval } from '@/src/phase3/dates';
import type { Shift } from '@/src/phase3/types';

const mockRpc = jest.fn();
jest.mock('@/src/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('@/src/phase2/service', () => ({ listBranches: jest.fn() }));

const date = '2026-12-03';
const period: AvailabilityPeriod = {
  registration_week: '2026-12-21',
  target_week: '2026-12-28',
  cutoff_weekday: 7,
  cutoff_time: '12:00:00',
  cutoff_at: '2026-12-27T05:00:00.000Z',
  is_open: true,
  server_now: '2026-12-22T00:00:00.000Z',
  client_received_at: Date.parse('2026-12-22T00:00:00.000Z'),
};
const shift: Shift = {
  id: 'overnight', branch_id: 'branch', code: 'N', name: 'Ca đêm',
  start_time: '21:00:00', end_time: '06:00:00', break_minutes: 30, is_active: true,
  created_at: '', updated_at: '', created_by: null, updated_by: null,
};

beforeEach(() => jest.resetAllMocks());

test('keys selections by both template and work date', () => {
  expect(availabilityKey('night', date)).toBe('night:2026-12-03');
  expect(availabilityKey('night', date)).not.toBe(availabilityKey('night', '2026-12-04'));
});

test('availability is editable only for the server-selected next week and strictly before the deadline', () => {
  const deadline = Date.parse(period.cutoff_at);
  expect(availabilityPeriodOpen(period, deadline - 1)).toBe(true);
  expect(availabilityPeriodOpen(period, deadline)).toBe(false);
  expect(availabilityPeriodOpen({ ...period, is_open: false }, deadline - 1)).toBe(false);
  expect(availabilityPeriodOpen({ ...period, target_week: '2027-01-04' }, deadline - 1)).toBe(false);
});

test('locks the whole closed registration period, while selection timing rules remain unchanged', () => {
  const { startAt } = shiftInterval(date, shift.start_time, shift.end_time);
  expect(canToggleAvailability(shift, date, startAt - 1, false, false)).toBe(true);
  expect(canToggleAvailability(shift, date, startAt, false, false)).toBe(false);
  expect(canToggleAvailability(shift, date, startAt, false, true)).toBe(true);
  expect(canToggleAvailability(shift, date, startAt - 1, true, true)).toBe(false);
  expect(canToggleAvailability({ ...shift, is_active: false }, date, startAt - 1, false, false)).toBe(false);
  expect(canToggleAvailability({ ...shift, is_active: false }, date, startAt - 1, false, true)).toBe(true);
});

test('saves the selected target week and surfaces an expired-period rejection', async () => {
  const selections = [{ shift_id: 'overnight', work_date: '2026-12-31' }];
  mockRpc.mockResolvedValueOnce({ data: 1, error: null });
  await expect(savePersonalAvailabilityWeek('2026-12-28', selections)).resolves.toBeUndefined();
  expect(mockRpc).toHaveBeenCalledWith('phase3_save_shift_availability', {
    p_week: '2026-12-28', p_selections: selections,
  });

  mockRpc.mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'AVAILABILITY_PERIOD_CLOSED' } });
  await expect(savePersonalAvailabilityWeek('2026-12-28', selections))
    .rejects.toThrow('Đã hết hạn đăng ký lịch rảnh. Tuần đăng ký đã được khóa.');
});

test('schedules cutoff changes for the next registration week', async () => {
  mockRpc.mockResolvedValueOnce({ data: '2026-12-28', error: null });
  await expect(saveAvailabilitySettings(1, '08:30')).resolves.toBeUndefined();
  expect(mockRpc).toHaveBeenCalledWith('phase3_availability_save_settings', {
    p_cutoff_weekday: 1,
    p_cutoff_time: '08:30:00',
  });
});

test('rejects a non-Monday week before calling Supabase', async () => {
  await expect(savePersonalAvailabilityWeek('2026-12-02', [])).rejects.toThrow();
  expect(mockRpc).not.toHaveBeenCalled();
});
