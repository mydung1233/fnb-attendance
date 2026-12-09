import { belongsToAccount, buildReminders, defaultPreferences, localIdentifier, localPlan,
  reminderTarget, type ReminderShift } from '@/src/notifications/reminders';
const { permission, remoteToken, schedule }: typeof import('@/src/notifications/platform') =
  jest.requireActual('../src/notifications/platform.ts');

const uid = 'employee';
const id = '0677046b-52f1-4e04-8a60-ba449953a4da';
const midnight = Date.parse('2026-12-10T00:00:00+07:00');
const minute = 60_000;
const shift: ReminderShift = {
  id, employee_id: uid, branch_id: 'branch', status: 'SCHEDULED', shift_name_snapshot: 'Ca đêm',
  scheduled_start_at: '2026-12-10T00:00:00+07:00', scheduled_end_at: '2026-12-10T07:00:00+07:00',
  updated_at: '2026-12-09T10:00:00+07:00',
};
const branches = new Map([['branch', 'CN Trần Đại Nghĩa']]);
const plan = (rows = [shift], { now = midnight - 45 * minute, leave = new Set<string>(),
  checkIn = new Set<string>(), preferences = defaultPreferences } = {}) =>
  buildReminders(uid, rows, branches, leave, checkIn, preferences, now);

it('uses elapsed time for both reminders across midnight, with local display and branch labels', () => {
  const items = plan();
  expect(items.map(item => item.at)).toEqual([midnight - 30 * minute, midnight - 5 * minute]);
  expect(items[0].body).toContain('Ca đêm của bạn sẽ bắt đầu sau 30 phút, lúc 00:00 tại CN Trần Đại Nghĩa');
  expect(items.every(item => item.scheduleId === id && item.type === 'SHIFT_REMINDER')).toBe(true);
  expect(plan([shift, { ...shift, id: 'second', scheduled_start_at: '2026-12-10T08:00:00+07:00' }])).toHaveLength(4);
});

it('removes stale, canceled, reassigned, leave and checked-in reminders', () => {
  expect(plan([shift], { now: midnight })).toEqual([]);
  expect(plan([shift], { now: midnight - 15 * minute })).toHaveLength(1);
  expect(plan([{ ...shift, status: 'CANCELLED' }])).toEqual([]);
  expect(plan([{ ...shift, employee_id: 'another' }])).toEqual([]);
  expect(plan([shift], { leave: new Set([id]) })).toEqual([]);
  expect(plan([shift], { checkIn: new Set([id]) })).toEqual([]);
});

it('changes identifiers when the start changes and includes an assignment change only when enabled', () => {
  const now = midnight - 45 * minute;
  const modified = { ...shift, updated_at: new Date(now - minute).toISOString(),
    scheduled_start_at: '2026-12-10T00:15:00+07:00' };
  const items = plan([modified], { now });
  expect(items[0]).toMatchObject({ type: 'SHIFT_CHANGE', at: now - minute });
  expect(items[1].id).not.toBe(plan()[0].id);
  expect(plan([modified], { now, preferences: { ...defaultPreferences, enabled: false, changes: false } })).toEqual([]);
});

it('respects per-user timing preferences and retains existing due OS reminders without recreating them', () => {
  const preferences = { ...defaultPreferences, lead: 120 as const, repeat: false };
  expect(plan([shift], { now: midnight - 180 * minute, preferences }).map(item => item.at)).toEqual([midnight - 120 * minute]);
  const now = midnight - 30 * minute + 1;
  const [first, second] = plan([shift], { now });
  expect(localPlan([first, second], [first], new Set(), now)).toEqual([second]);
  expect(localPlan([first, second], [first], new Set([localIdentifier(first)]), now)).toEqual([first, second]);
});

it('uses account-specific identifiers and accepts only the current owner’s valid Shift Details target', () => {
  const [item] = plan();
  expect(reminderTarget(item, uid)).toBe(id);
  expect(reminderTarget({ ...item, scheduleId: '/login' }, uid)).toBeNull();
  expect(reminderTarget({ ...item, type: 'TEST' }, uid)).toBeNull();
  expect(reminderTarget(item, 'switch')).toBeNull();
  expect(belongsToAccount(item, undefined)).toBe(false);
  expect(belongsToAccount(item, 'switch')).toBe(false);
  expect(localIdentifier({ ...item, uid: 'switch' })).not.toBe(localIdentifier(item));
});

it('has a safe web adapter when browser notifications are unavailable and never requests a push token', async () => {
  expect(await permission()).toBe('unsupported');
  expect(await remoteToken()).toBeNull();
  await expect(schedule(plan()[0])).resolves.toBeUndefined();
});
