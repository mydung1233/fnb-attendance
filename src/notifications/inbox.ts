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
import { supabase } from '@/src/lib/supabase';
import { listShiftNotifications, markShiftNotificationsRead } from './service';
import { onShiftInboxChange } from './signals';
import { reviewRoute } from '../phase5/reconciliation';

const c = theme.colors;
const seenKey = (uid: string) => 'hrm-notifications-seen:' + uid;
export const kinds = { request: 'Yêu cầu', schedule: 'Lịch làm việc', attendance: 'Chấm công', news: 'Bảng tin', other: 'Khác' };
export type Notice = {
  id: string; version?: string; at: number; read: boolean; kind: keyof typeof kinds;
  title: string; summary: string; icon: IconName; color: string; href?: Href; source?: 'face-enrollment';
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
  const [requests, branches, previous, reminders, enrollmentResult, payrollResult, sheetResult] = await Promise.all([
    listRequests(role === 'EMPLOYEE' ? uid : undefined),
    role === 'MANAGER' ? managementBranches(role) : [],
    AsyncStorage.getItem(seenKey(uid)), listShiftNotifications(uid),
    supabase.from('face_enrollment_notifications').select('id,status,created_at,read_at')
      .eq('employee_id', uid).order('created_at', { ascending: false }).limit(100)
      .returns<{ id: string; status: 'APPROVED' | 'REJECTED'; created_at: string; read_at: string | null }[]>(),
    supabase.from('payroll_notifications').select('id,month,branch_name,paid,created_at')
      .eq('employee_id', uid).order('created_at',{ascending:false}).limit(100)
      .returns<{ id:string; month:string; branch_name:string; paid:boolean; created_at:string }[]>(),
    supabase.from('sheet_notices').select('id,branch_id,month,title,body,feedback_id,created_at')
      .eq('recipient', uid).order('created_at', { ascending: false }).limit(100)
      .returns<{ id: string; branch_id: string; month: string; title: string; body: string; feedback_id: string | null; created_at: string }[]>(),
  ]);
  if (enrollmentResult.error) throw enrollmentResult.error;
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
  const enrollmentNotices = (enrollmentResult.data ?? []).map((row): Notice => {
    const approved = row.status === 'APPROVED';
    return {
      id: 'face-enrollment:' + row.id, source: 'face-enrollment', at: Date.parse(row.created_at),
      read: row.read_at !== null, kind: 'request',
      title: approved ? 'Đăng ký khuôn mặt được duyệt' : 'Đăng ký khuôn mặt bị từ chối',
      summary: approved ? 'Mẫu khuôn mặt đã được kích hoạt.' : 'Mở trạng thái đăng ký để xem hướng dẫn đăng ký lại.',
      icon: approved ? 'checkmark-circle-outline' : 'close-circle-outline',
      color: approved ? c.success : c.danger, href: '/face-enrollment',
    };
  });
  const payrollNotices = (payrollResult.data ?? []).map((row): Notice => {
    const version = 'payroll:' + row.id;
    const month = row.month.slice(0,7);
    return { id: version, version, kind: 'other', icon: 'wallet-outline', color: c.action,
      at: Date.parse(row.created_at), read: seen.has(version),
      title: row.paid ? 'Đã xác nhận thanh toán lương' : 'Phiếu lương đã chốt',
      summary: row.branch_name + ' · Tháng ' + month.split('-').reverse().join('/'),
      href: { pathname: '/my-payslips', params: { month } } };
  });
  const sheetNotices = (sheetResult.data ?? []).map((row): Notice => {
    const version = 'review:' + row.id;
    return { id: version, version, at: Date.parse(row.created_at), read: seen.has(version), kind: row.feedback_id ? 'request' : 'attendance',
      title: row.title, summary: row.body, color: c.action, icon: 'calendar-outline', href: row.feedback_id
        ? { pathname: '/requests', params: { feedback: row.feedback_id } } : reviewRoute(row.month, row.branch_id) };
  });
  return sortNotificationsByNewest([...notices, ...sheetNotices, ...payrollNotices, ...enrollmentNotices, ...reminders.map(reminderNotice)]);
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
      const enrollmentIds = unread.filter(item => item.source === 'face-enrollment')
        .map(item => item.id.replace(/^face-enrollment:/, ''));
      const ids = new Set(unread.filter(item => !item.version && item.source !== 'face-enrollment').map(item => item.id));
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
      if (enrollmentIds.length) {
        const { error } = await supabase.from('face_enrollment_notifications')
          .update({ read_at: new Date().toISOString() }).eq('employee_id', uid).in('id', enrollmentIds);
        if (error) throw error;
        const matched = new Set(enrollmentIds.map(id => 'face-enrollment:' + id));
        applyRead(item => item.source === 'face-enrollment' && matched.has(item.id));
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
