import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { router, usePathname, useRootNavigationState } from 'expo-router';
import { useSession } from '@/src/auth/SessionProvider';
import { listen, onTokenChange } from './platform';
import { belongsToAccount, isShiftNotification, reminderTarget, type Reminder } from './reminders';
import { markShiftNotificationsRead, recheckReminderToken, startReminderAccount, syncReminders } from './service';
import { onReminderRefresh } from './signals';

export function ReminderRuntime() {
  const { session, profile, loading } = useSession();
  const navigation = useRootNavigationState();
  const path = usePathname();
  const pending = useRef<unknown>(null);
  const ready = !!navigation?.key && path !== '/' && path !== '/login';
  const uid = profile && session?.user.id === profile.id && profile.role !== 'ADMIN' ? profile.id : undefined;
  // A refresh rotates the access token. The sign-in timestamp identifies the same local session.
  const sessionKey = session?.user.last_sign_in_at ?? '';
  const open = useRef<(data: unknown) => void>(() => {});
  const visibleUid = useRef<string | undefined>(undefined);
  useEffect(() => {
    visibleUid.current = uid;
    open.current = data => {
      if (!ready || loading) { pending.current = data; return; }
      const id = uid ? reminderTarget(data, uid) : null;
      if (id && uid) {
        const eventId = (data as { id?: unknown }).id;
        if (typeof eventId === 'string') void markShiftNotificationsRead(uid, [eventId]).catch(() => {});
        const item = data as Partial<Reminder>;
        if (item.type === 'ATTENDANCE_CORRECTION') {
          router.push({ pathname: '/shift-details/[id]', params: { id, correction: '1' } });
        } else if (item.type === 'CHECKOUT_MISSING') {
          router.push({ pathname: '/supplemental-attendance', params: { scheduleId: id, checkout: '1' } });
        } else router.push({ pathname: '/shift-details/[id]', params: { id } });
      }
    };
  }, [ready, loading, uid]);

  useEffect(() => listen(data => open.current(data), data => {
    const item = data as Partial<Reminder> | null;
    if (!item || (!isShiftNotification(item.type) && item.type !== 'TEST')) return true;
    return belongsToAccount(data, visibleUid.current)
      && (item.type === 'TEST' || (typeof item.expires === 'number' && item.expires > Date.now()));
  }), []);
  useEffect(() => onTokenChange(recheckReminderToken), []);
  useEffect(() => {
    if (!ready || loading || !uid || !pending.current) return;
    const data = pending.current;
    pending.current = null;
    open.current(data);
  }, [ready, loading, uid]);

  useEffect(() => {
    if (uid) startReminderAccount(uid);
  }, [uid, sessionKey]);

  useEffect(() => {
    if (loading) return;
    let active = true;
    let running = false;
    let needsRefresh = false;
    const update = () => {
      if (Platform.OS !== 'web' && AppState.currentState === 'background') return;
      if (running) { needsRefresh = true; return; }
      running = true;
      void syncReminders(uid, sessionKey, () => active, data => open.current(data)).catch(() => {}).finally(() => {
        running = false;
        if (active && needsRefresh) {
          needsRefresh = false;
          update();
        }
      });
    };
    update();
    const remove = onReminderRefresh(update);
    const interval = setInterval(update, 30_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') update(); });
    return () => { active = false; clearInterval(interval); remove(); subscription.remove(); };
  }, [uid, sessionKey, loading, path]);
  return null;
}
