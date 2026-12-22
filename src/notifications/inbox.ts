import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Href } from 'expo-router';
import type { AppRole } from '@/src/auth/rbac';
import type { IconName } from '@/src/hrm/UI';
import { notificationRows, notificationVersion, requestNotificationTime, sortNotificationsByNewest } from '@/src/hrm/notificationRules';
import { announcementRoute } from '@/src/newsfeed/service';
import { managementBranches } from '@/src/phase3/service';
import { listRequests } from '@/src/phase5/service';
import { requestLabels, requestStatusLabel } from '@/src/phase5/requestPolicy';
import { supplementalLabels } from '@/src/phase5/supplementalAttendance';
import { theme } from '@/src/styles/theme';
import { listShiftNotifications, markShiftNotificationsRead } from './service';
import { onShiftInboxChange } from './signals';

const c = theme.colors;
const seenKey = (uid: string) => 'hrm-notifications-seen:' + uid;
export const kinds = { request: 'Yêu cầu', schedule: 'Lịch làm việc', attendance: 'Chấm công', news: 'Bảng tin', other: 'Khác' };
export type Notice = {
  id: string; version?: string; at: number; read: boolean; kind: keyof typeof kinds;
  title: string; summary: string; icon: IconName; color: string; href?: Href;
};

type Reminder = Awaited<ReturnType<typeof listShiftNotifications>>[number];
function reminderNotice(item: Reminder): Notice {
  const base = { id: item.id, at: item.at, read: item.read, title: item.title, summary: item.body, color: c.action };
  if (item.type === 'INTERNAL_ANNOUNCEMENT') return { ...base, kind: 'news', icon: 'megaphone-outline',
    href: announcementRoute(item.announcementId) };
  const shift = item.scheduleId ? { pathname: '/shift-details/[id]', params: { id: item.scheduleId } } as const : undefined;
  switch (item.type) {
    case 'ATTENDANCE_CORRECTION':
      return { ...base, kind: 'attendance', icon: 'create-outline',
        summary: 'Dữ liệu chấm công của bạn đã được cập nhật.',
        href: item.correctionId ? { pathname: '/shift-details/[id]', params: { id: item.correctionId, correction: '1' } } : shift };
    case 'CHECKOUT_MISSING':
      return { ...base, kind: 'attendance', icon: 'warning-outline', color: c.accent,
        href: { pathname: '/supplemental-attendance', params: { scheduleId: item.scheduleId, checkout: '1' } } };
    case 'CHECKOUT_END':
    case 'CHECKOUT_DEADLINE':
      return { ...base, kind: 'attendance', icon: 'time-outline', color: c.accent, href: shift };
    case 'SHIFT_REMINDER':
      return { ...base, kind: 'schedule', icon: 'alarm-outline', color: c.accent, href: shift };
    case 'SHIFT_CHANGE':
      return { ...base, kind: 'schedule', icon: 'calendar-outline', href: shift };
    default:
      return { ...base, kind: 'other', icon: 'notifications-outline' };
  }
}

async function loadInbox(uid: string, role: AppRole) {
  const [requests, branches, previous, reminders] = await Promise.all([
    listRequests(role === 'EMPLOYEE' ? uid : undefined),
    role === 'MANAGER' ? managementBranches(role) : [],
    AsyncStorage.getItem(seenKey(uid)), listShiftNotifications(uid),
  ]);
  const managed = new Set(branches.map(branch => branch.id));
  const seen = new Set<string>(previous ? JSON.parse(previous) : []);
  const rows = notificationRows(requests, uid, id => role === 'ADMIN' || managed.has(id), true);
  const notices = rows.map((row): Notice => {
    const version = notificationVersion(row);
    const approved = row.status === 'APPROVED';
    const rejected = row.status === 'REJECTED';
    const owner = row.employee_id === uid ? 'Yêu cầu của bạn' : row.requester_name || 'Nhân viên';
    return { id: row.id, version, kind: 'request', at: requestNotificationTime(row), read: seen.has(version),
      title: row.supplemental_type ? supplementalLabels[row.supplemental_type] : requestLabels[row.kind],
      summary: owner + ' · ' + requestStatusLabel(row),
      color: approved ? c.success : rejected ? c.danger : c.action,
      icon: approved ? 'checkmark-circle-outline' : rejected ? 'close-circle-outline' : 'document-text-outline',
      href: { pathname: '/request-details/[id]', params: { id: row.id } } };
  });
  return sortNotificationsByNewest([...notices, ...reminders.map(reminderNotice)]);
}

type Snapshot = { account: string; items: Notice[] };
export function useInbox(uid: string | undefined, role: AppRole, visible: boolean) {
  const account = uid + ':' + role;
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const sequence = useRef<{ account: string } | null>(null);
  const writing = useRef(false);
  const items = snapshot?.account === account ? snapshot.items : [];
  const refresh = useCallback(async () => {
    if (!uid || AppState.currentState === 'background') return;
    const request = { account };
    sequence.current = request;
    setLoading(true);
    try {
      const result = await loadInbox(uid, role);
      if (request === sequence.current) {
        setSnapshot({ account, items: result });
        setError('');
      }
    } catch {
      if (request === sequence.current) setError('Không tải được thông báo. Hãy thử làm mới.');
    } finally {
      if (request === sequence.current) {
        sequence.current = null;
        setLoading(false);
      }
    }
  }, [uid, role, account]);

  useEffect(() => {
    if (!uid) {
      const clear = setTimeout(() => setSnapshot(undefined), 0);
      return () => clearTimeout(clear);
    }
    const initial = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 30000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const unsubscribe = onShiftInboxChange(refresh);
    return () => { sequence.current = null; clearTimeout(initial); clearInterval(timer); subscription.remove(); unsubscribe(); };
  }, [uid, refresh, visible]);

  async function markRead(targets: Notice[]) {
    if (!uid || writing.current) return false;
    const unread = targets.filter(item => !item.read);
    if (!unread.length) return true;
    writing.current = true;
    setSaving(true);
    function applyRead(matches: (item: Notice) => boolean) {
      setSnapshot(current => current?.account !== account ? current : { account,
        items: current.items.map(item => matches(item) ? { ...item, read: true } : item) });
    }
    try {
      const versions = new Set(unread.flatMap(item => item.version ? [item.version] : []));
      const ids = new Set(unread.filter(item => !item.version).map(item => item.id));
      if (versions.size) {
        const seen = items.flatMap(item => item.version && (item.read || versions.has(item.version)) ? [item.version] : []);
        await AsyncStorage.setItem(seenKey(uid), JSON.stringify(seen));
        applyRead(item => !!item.version && versions.has(item.version));
        // Replace any in-flight badge refresh that read the old request versions.
        if (sequence.current?.account === account) void refresh();
      }
      if (ids.size) {
        await markShiftNotificationsRead(uid, [...ids]);
        applyRead(item => !item.version && ids.has(item.id));
      }
      return true;
    } catch {
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  return { items, unread: items.filter(item => !item.read).length, refresh, markRead, error, loading, saving };
}

export const InboxContext = createContext<ReturnType<typeof useInbox> | null>(null);
