import AsyncStorage from '@react-native-async-storage/async-storage';
import { listSchedules } from '@/src/phase3/service';
import type { WorkSchedule } from '@/src/phase3/types';
import { localIdentifier, type Reminder } from '@/src/notifications/reminders';
import { listShiftNotifications, markShiftNotificationsRead, startReminderAccount,
  stopReminderAccount, syncReminders } from '@/src/notifications/service';
import * as platform from '@/src/notifications/platform';

const mockRpc = jest.fn();
const mockQuery = jest.fn();
const mockSettings = new Map<string, string>();
const mockPending = new Map<string, Reminder>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockSettings.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockSettings.set(key, value); },
  removeItem: async (key: string) => { mockSettings.delete(key); },
}));
jest.mock('@/src/lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args), from: (name: string) => mockQuery(name) },
}));
jest.mock('@/src/phase3/service', () => ({ listSchedules: jest.fn() }));
jest.mock('@/src/notifications/platform', () => ({
  permission: async () => 'granted',
  remoteToken: jest.fn(),
  pending: async () => [...mockPending].map(([identifier, data]) => ({ identifier, data })),
  schedule: jest.fn(async (item: Reminder) => { mockPending.set('fnb-shift:' + item.uid + ':' + item.id, item); }),
  cancel: jest.fn(async (identifier: string) => { mockPending.delete(identifier); }),
  delivered: async () => [], clearDelivered: async () => {}, present: jest.fn(),
}));

const now = Date.parse('2026-12-09T22:00:00+07:00');
const schedule = {
  id: '0677046b-52f1-4e04-8a60-ba449953a4da', employee_id: 'employee', branch_id: 'branch', status: 'SCHEDULED',
  shift_name_snapshot: 'Ca đêm', scheduled_start_at: '2026-12-09T23:00:00+07:00',
  scheduled_end_at: '2026-12-10T07:00:00+07:00', updated_at: '2026-12-09T09:00:00+07:00',
};

function fixtures({ sessions = [] as { schedule_id: string }[], requests = [] as { schedule_id: string }[] } = {}) {
  const rows: Record<string, unknown> = {
    employees: { is_active: true }, branches: [{ id: 'branch', name: 'Chi nhánh A' }],
    attendance_sessions: sessions, employee_requests: requests, shift_notification_preferences: null,
    shift_notification_events: [],
  };
  mockQuery.mockImplementation((name: string) => {
    const result = Promise.resolve({ data: rows[name], error: null });
    const query = { then: result.then.bind(result), eq: () => query, in: () => query, order: () => query,
      limit: () => query, not: () => query, select: () => query, returns: () => result,
      is: () => query, neq: () => query, gte: () => query, range: () => query,
      maybeSingle: () => result, upsert: () => result };
    return query;
  });
}

const synchronize = (uid: string | undefined = 'employee') => syncReminders(uid, 'session', () => true, jest.fn());

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers().setSystemTime(now);
  mockSettings.clear();
  mockPending.clear();
  fixtures();
  jest.mocked(listSchedules).mockResolvedValue([schedule as WorkSchedule]);
  jest.mocked(platform.remoteToken).mockResolvedValue(null);
  startReminderAccount('employee');
});
afterEach(() => jest.useRealTimers());

it('reconciles changed shifts, suppresses leave and check-in, and does not recreate identical reminders', async () => {
  await synchronize();
  await synchronize();
  expect(platform.schedule).toHaveBeenCalledTimes(2);
  expect(mockPending.size).toBe(2);
  jest.mocked(listSchedules).mockResolvedValue([{ ...schedule, scheduled_start_at: '2026-12-10T00:15:00+07:00' } as WorkSchedule]);
  await synchronize();
  expect(platform.cancel).toHaveBeenCalledTimes(2);
  expect([...mockPending.values()].every(item => item.expires === Date.parse('2026-12-10T00:15:00+07:00'))).toBe(true);
  fixtures({ requests: [{ schedule_id: schedule.id }] });
  await synchronize();
  expect(mockPending.size).toBe(0);
  fixtures();
  await synchronize();
  fixtures({ sessions: [{ schedule_id: schedule.id }] });
  await synchronize();
  expect(mockPending.size).toBe(0);
});

it('cancels local notifications before registering remote delivery and revokes the device on logout', async () => {
  await synchronize();
  expect(mockPending.size).toBe(2);
  jest.mocked(platform.remoteToken).mockResolvedValue('ExpoPushToken[fixture-token]');
  mockRpc.mockImplementation(async (name: string) => {
    if (name === 'shift_push_register') expect(mockPending.size).toBe(0);
    return { error: null };
  });
  await synchronize();
  expect(mockRpc).toHaveBeenCalledWith('shift_push_register', expect.objectContaining({ p_user_id: 'employee' }));
  expect(mockPending.size).toBe(0);
  await stopReminderAccount('employee');
  expect(mockRpc).toHaveBeenCalledWith('shift_push_revoke', { p_token: 'ExpoPushToken[fixture-token]' });
  expect(await AsyncStorage.getItem('fnb-notifications:remote-device')).toBeNull();
  startReminderAccount('other');
  await synchronize('other');
  expect(mockPending.size).toBe(0);
});

it('removes previously authenticated reminders when switching accounts and persists read status', async () => {
  await synchronize();
  jest.setSystemTime(now + 30 * 60_000);
  await synchronize();
  const item = (await listShiftNotifications('employee')).find(row => row.type === 'SHIFT_REMINDER');
  if (!item || !('scheduleId' in item)) throw new Error('Expected a shift reminder in the inbox');
  expect(item).toMatchObject({ read: false, scheduleId: schedule.id });
  expect(mockPending.has(localIdentifier(item))).toBe(true);
  await markShiftNotificationsRead('employee', [item.id]);
  expect((await listShiftNotifications('employee'))[0].read).toBe(true);
  startReminderAccount('other');
  await synchronize('other');
  expect(mockPending.size).toBe(0);
  expect(await listShiftNotifications('other')).toEqual([]);
});

it('cancels all three pending checkout reminders when a checkout synchronizes', async () => {
  const checkout = { schedule_id: schedule.id, state: 'OPEN', checked_in_at: '2026-12-09T20:00:00+07:00',
    checked_out_at: null, checkout_deadline_at: '2026-12-10T09:00:00+07:00',
    schedule: { ...schedule, work_date: '2026-12-09', scheduled_end_at: schedule.scheduled_end_at, branch: { name: 'Chi nhánh A' } } };
  fixtures({ sessions: [checkout] });
  await synchronize();
  expect([...mockPending.values()].map(item => item.type)).toEqual(['CHECKOUT_END', 'CHECKOUT_DEADLINE', 'CHECKOUT_MISSING']);
  const completed = { ...checkout, checked_out_at: '2026-12-09T22:00:00+07:00', state: 'COMPLETED' };
  fixtures({ sessions: [completed] });
  await synchronize();
  expect(mockPending.size).toBe(0);
});
