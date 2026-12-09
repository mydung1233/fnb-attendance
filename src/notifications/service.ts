import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/src/lib/supabase';
import { listSchedules } from '@/src/phase3/service';
import { addDays, businessDate } from '@/src/phase3/dates';
import { readUnresolvedCheckouts } from '@/src/phase4/checkoutService';
import * as platform from './platform';
import { belongsToAccount, buildCheckoutReminders, buildReminders, defaultPreferences, isCheckoutNotification, isShiftNotification,
  localIdentifier, localPlan, minute, type Preferences, type Reminder } from './reminders';
import { refreshReminders, shiftInboxChanged } from './signals';

const storageKey = (uid: string, key: string) => `fnb-notifications:${uid}:${key}`;
const remoteKey = 'fnb-notifications:remote-device';
type Device = { uid: string; token: string; session: string; confirmed: boolean; previousToken?: string };
let work: Promise<unknown> = Promise.resolve();
let stoppedUid: string | undefined;
let newDeviceToken: unknown;
let activeUid: string | undefined;
let unavailableSession: string | undefined;
export function recheckReminderToken(deviceToken: unknown) {
  newDeviceToken = deviceToken;
  refreshReminders();
}

async function read<T>(key: string, fallback: T): Promise<T> {
  const raw = await AsyncStorage.getItem(key);
  return raw ? JSON.parse(raw) as T : fallback;
}

async function serialized<T>(action: () => Promise<T>) {
  const next = work.then(action, action);
  work = next.catch(() => {});
  return next;
}

export async function loadPreferences(uid: string) {
  const local = await read(storageKey(uid, 'preferences'), defaultPreferences);
  const { data, error } = await supabase.from('shift_notification_preferences')
    .select('enabled,lead,repeat,changes').eq('user_id', uid).maybeSingle<Preferences>();
  return error ? local : data ?? local;
}

export async function savePreferences(uid: string, preferences: Preferences) {
  await serialized(async () => {
    const { error } = await supabase.from('shift_notification_preferences').upsert({ user_id: uid, ...preferences });
    if (error && error.code !== 'PGRST205' && error.code !== '42P01') throw error;
    await AsyncStorage.setItem(storageKey(uid, 'preferences'), JSON.stringify(preferences));
  });
  refreshReminders();
}

async function personalReminders(uid: string, preferences: Preferences, now: number, changesSince: number) {
  const today = businessDate(new Date(now));
  const [shifts, employee] = await Promise.all([
    listSchedules({ employeeId: uid, status: 'SCHEDULED', start: today, end: addDays(today, 14) }),
    supabase.from('employees').select('is_active').eq('user_id', uid).maybeSingle(),
  ]);
  if (employee.error) throw employee.error;
  if (!employee.data?.is_active) return [];
  const leave = new Set<string>();
  const attended = new Set<string>();
  const branches = new Map<string, string>();
  for (let offset = 0; offset < shifts.length; offset += 75) {
    const slice = shifts.slice(offset, offset + 75);
    const ids = slice.map(row => row.id);
    const [requests, sessions, labels] = await Promise.all([
      supabase.from('employee_requests').select('schedule_id').in('schedule_id', ids)
        .eq('employee_id', uid).eq('kind', 'LEAVE').eq('status', 'APPROVED'),
      supabase.from('attendance_sessions').select('schedule_id').in('schedule_id', ids)
        .eq('employee_id', uid).not('checked_in_at', 'is', null),
      supabase.from('branches').select('id,name').eq('is_active', true)
        .in('id', [...new Set(slice.map(row => row.branch_id))]),
    ]);
    if (requests.error || sessions.error || labels.error) throw requests.error ?? sessions.error ?? labels.error;
    requests.data?.forEach(row => leave.add(row.schedule_id));
    sessions.data?.forEach(row => attended.add(row.schedule_id));
    labels.data?.forEach(row => branches.set(row.id, row.name));
  }
  return buildReminders(uid, shifts.filter(shift => branches.has(shift.branch_id)), branches, leave, attended,
    preferences, now, changesSince);
}

async function cancelLocal(keep?: (item: Awaited<ReturnType<typeof platform.pending>>[number]) => boolean) {
  for (const item of await platform.pending()) {
    if (!keep?.(item)) await platform.cancel(item.identifier);
  }
}

async function revokeDevice(device: Device) {
  const { error } = await supabase.rpc('shift_push_revoke', { p_token: device.token });
  if (error) throw error;
  await AsyncStorage.removeItem(remoteKey);
}

async function usesRemote(uid: string, session: string, granted: boolean) {
  const device = await read<Device | null>(remoteKey, null);
  if (!granted) {
    if (device?.uid === uid) await revokeDevice(device);
    return false;
  }
  if (device?.uid === uid && device.session === session && device.confirmed && !newDeviceToken) return true;
  if (unavailableSession === uid + session) return false;
  const deviceToken = newDeviceToken;
  newDeviceToken = undefined;
  const token = !deviceToken && device?.uid === uid && device.session === session ? device.token
    : await platform.remoteToken(deviceToken).catch(() => null);
  if (!token) return device?.uid === uid && device.session === session;
  if (device?.uid === uid && device.session === session && device.confirmed && token === device.token) return true;
  await cancelLocal();
  const preferences = await read(storageKey(uid, 'preferences'), defaultPreferences);
  await supabase.from('shift_notification_preferences').upsert({ user_id: uid, ...preferences }, { ignoreDuplicates: true });
  const previousToken = device?.uid === uid ? (device.token === token ? device.previousToken : device.token) : undefined;
  const registration = { uid, token, session, confirmed: false, previousToken };
  await AsyncStorage.setItem(remoteKey, JSON.stringify(registration));
  const { error } = await supabase.rpc('shift_push_register', {
    p_user_id: uid, p_token: token, p_previous_token: previousToken ?? null,
  });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') {
      unavailableSession = uid + session;
      await AsyncStorage.removeItem(remoteKey);
      return false;
    }
    throw error;
  }
  await AsyncStorage.setItem(remoteKey, JSON.stringify({ uid, token, session, confirmed: true }));
  return true;
}

export function startReminderAccount(uid: string) {
  activeUid = uid;
  if (stoppedUid === uid) stoppedUid = undefined;
}

export function stopReminderAccount(uid: string) {
  stoppedUid = uid;
  activeUid = undefined;
  return serialized(async () => {
    await Promise.all([cancelLocal(), platform.clearDelivered()]).catch(() => {});
    const device = await read<Device | null>(remoteKey, null);
    if (device?.uid === uid) await revokeDevice(device);
  });
}

export function syncReminders(uid: string | undefined, session: string, active: () => boolean, open: (data: unknown) => void) {
  return serialized(async () => {
    if (!active()) return;
    await cancelLocal(item => stoppedUid !== uid && belongsToAccount(item.data, uid));
    if (!uid) activeUid = undefined;
    if (!uid || stoppedUid === uid) return;

    const granted = ['granted', 'provisional'].includes(await platform.permission());
    const remote = await usesRemote(uid, session, granted);
    const now = Date.now();
    const syncKey = storageKey(uid, 'last-sync');
    const changesSince = remote ? now - 2 * minute : Math.min(now - 2 * minute, await read(syncKey, now - 10 * minute));
    const preferences = await loadPreferences(uid);
    const [starts, checkout, adjustments] = await Promise.all([
      personalReminders(uid, preferences, now, changesSince),
      preferences.enabled ? readUnresolvedCheckouts(uid, new Date(now - 2 * minute).toISOString()).catch(() => null) : [],
      supabase.from('shift_notification_events').select('payload').eq('user_id', uid)
        .eq('payload->>type', 'ATTENDANCE_CORRECTION').gte('created_at', new Date(changesSince).toISOString())
        .limit(100).returns<{ payload: Reminder }[]>(),
    ]);
    const plan = [...starts, ...buildCheckoutReminders(uid, checkout ?? [], now),
      ...(adjustments.data ?? []).map(row => row.payload)].sort((a, b) => a.at - b.at);
    if (!active() || stoppedUid === uid) return;
    const historyKey = storageKey(uid, 'history');
    const history = new Map((await read<Reminder[]>(historyKey, [])).filter(item => item.at > now - 30 * 1440 * minute)
      .map(item => [item.id, item]));
    const before = history.size;
    for (const data of await platform.delivered().catch(() => [])) {
      const item = data as Partial<Reminder> | null;
      if (item?.uid === uid && typeof item.id === 'string' && typeof item.at === 'number' && typeof item.body === 'string'
        && isShiftNotification(item.type)) history.set(item.id, item as Reminder);
    }
    const due = plan.filter(item => item.at <= now && !history.has(item.id));
    due.forEach(item => history.set(item.id, item));
    if (history.size !== before) {
      await AsyncStorage.setItem(historyKey, JSON.stringify([...history.values()]));
      shiftInboxChanged();
    }

    const existing = new Map((await platform.pending()).map(item => [item.identifier, item]));
    const desired = new Map(!granted || remote ? [] : localPlan(plan, due, new Set(existing.keys()), now)
      .map(item => [localIdentifier(item), item]));
    await cancelLocal(item => {
      const planned = desired.get(item.identifier);
      const previous = item.data as Partial<Reminder> | null;
      return previous?.type === 'TEST' || (checkout === null && granted && !remote && isCheckoutNotification(previous?.type))
        || (!!planned && planned.body === previous?.body && planned.at === previous.at);
    });
    for (const [identifier, item] of desired) {
      if (!active() || stoppedUid === uid) return;
      const previous = existing.get(identifier)?.data as Partial<Reminder> | undefined;
      if (previous?.body !== item.body || previous.at !== item.at) await platform.schedule(item);
    }
    if (granted && !remote) due.filter(item => item.type !== 'ATTENDANCE_CORRECTION' || preferences.enabled && preferences.changes)
      .forEach(item => platform.present(item, open));
    await AsyncStorage.setItem(syncKey, JSON.stringify(now));
  });
}

export async function listShiftNotifications(uid: string) {
  const [history, remote, readIds, news] = await Promise.all([
    read<Reminder[]>(storageKey(uid, 'history'), []),
    supabase.from('shift_notification_events').select('payload').eq('user_id', uid)
      .order('created_at', { ascending: false }).limit(100).returns<{ payload: Reminder }[]>(),
    read<string[]>(storageKey(uid, 'read'), []),
    supabase.from('announcement_notifications').select('announcement_id,created_at,title,body').eq('user_id', uid)
      .order('created_at', { ascending: false }).limit(100)
      .returns<{ announcement_id: string; created_at: string; title: string; body: string }[]>(),
  ]);
  const seen = new Set(readIds);
  const announcements = (news.data ?? []).map(row => ({
    id: `announcement:${row.announcement_id}`, announcementId: row.announcement_id, uid, at: Date.parse(row.created_at),
    type: 'INTERNAL_ANNOUNCEMENT' as const, title: row.title, body: row.body,
  }));
  return [...new Map([...history, ...(remote.data ?? []).map(row => row.payload), ...announcements].map(row => [row.id, row])).values()]
    .sort((a, b) => b.at - a.at).slice(0, 100).map(row => ({ ...row, read: seen.has(row.id) }));
}

export async function markShiftNotificationsRead(uid: string, ids: string[]) {
  await serialized(async () => {
    const key = storageKey(uid, 'read');
    const seen = new Set([...(await read<string[]>(key, [])), ...ids]);
    await AsyncStorage.setItem(key, JSON.stringify([...seen].slice(-500)));
  });
  shiftInboxChanged();
}

export function scheduleTestReminder(uid: string) {
  if (!__DEV__) return;
  return serialized(async () => {
    if (stoppedUid === uid || !['granted', 'provisional'].includes(await platform.permission(true))) {
      throw new Error('Cần cấp quyền thông báo.');
    }
    const item: Reminder = { uid, scheduleId: '', id: 'test', type: 'TEST', at: Date.now() + 10_000, expires: 0,
      title: 'Thông báo thử', body: 'Thông báo thử của FNB Attendance.' };
    await platform.schedule(item);
    setTimeout(() => { if (activeUid === uid) platform.present(item, () => {}); }, 10_000);
  });
}
