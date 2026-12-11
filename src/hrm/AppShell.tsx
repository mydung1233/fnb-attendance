import { useEffect, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Link, router, usePathname, type Href } from 'expo-router';
import { AppState, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { managementBranches } from '@/src/phase3/service';
import { listRequests } from '@/src/phase5/service';
import { hrm as s } from '@/src/styles/hrm.styles';
import { desktopMinWidth, workspace as board } from '@/src/styles/workspace.styles';
import { theme } from '@/src/styles/theme';
import { DesktopNavigation, overviewLinks } from './DesktopNavigation';
import { activeTask, roleNames, taskGroupsFor } from './taskNavigation';
import { Avatar, Icon } from './UI';
import { notificationRows, notificationVersion } from './notificationRules';
import { listShiftNotifications } from '@/src/notifications/service';
import { onShiftInboxChange } from '@/src/notifications/signals';

const tabs = [
  ...overviewLinks.map(({ href, ...link }) => ({ path: href, ...link })),
  { path: '/account', label: 'Tài khoản', icon: 'person-circle-outline' },
] as const;

function useUnread(uid: string | undefined, role: AppRole, reading: boolean) {
  const [result, setResult] = useState<{ uid: string; count: number }>();
  useEffect(() => {
    if (!uid) return;
    const userId = uid;
    let cancelled = false;
    let running = false;
    const key = 'hrm-notifications-seen:' + uid;
    async function update() {
      if (running || AppState.currentState === 'background') return;
      running = true;
      try {
        const [requests, branches, previous, reminders] = await Promise.all([
          listRequests(role === 'EMPLOYEE' ? userId : undefined), role === 'MANAGER' ? managementBranches(role) : [],
          AsyncStorage.getItem(key).catch(() => null),
          listShiftNotifications(userId).catch(() => []),
        ]);
        if (cancelled) return;
        const managed = new Set(branches.map(branch => branch.id));
        const versions = notificationRows(requests, userId, branch => role === 'ADMIN' || managed.has(branch), true).map(notificationVersion);
        const reminderCount = reminders.filter(item => !item.read).length;
        const seen = new Set<string>(previous ? JSON.parse(previous) : []);
        if (reading) {
          await AsyncStorage.setItem(key, JSON.stringify(versions));
          if (!cancelled) setResult({ uid: userId, count: reminderCount });
        } else setResult({ uid: userId, count: reminderCount + versions.filter(version => !seen.has(version)).length });
      } catch {
        // Keep the last confirmed count while offline.
      } finally { running = false; }
    }
    void update();
    const timer = setInterval(() => void update(), 30_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void update(); });
    const unsubscribe = onShiftInboxChange(() => void update());
    return () => { cancelled = true; clearInterval(timer); subscription.remove(); unsubscribe(); };
  }, [uid, role, reading]);
  return result?.uid === uid ? result?.count ?? 0 : 0;
}

function HeaderLink({ href, label, children }: { href: Href; label: string; children: ReactNode }) {
  const [focus, setFocus] = useState(false);
  const [hover, setHover] = useState(false);
  return <Link href={href} asChild><Pressable accessibilityRole="link" accessibilityLabel={label}
    onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    style={StyleSheet.flatten([board.headerControl, hover && board.headerHover, focus && board.headerFocus])}>
    {children}
  </Pressable></Link>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, profile } = useSession();
  const path = usePathname();
  const uid = session && profile?.id === session.user.id && path !== '/login' && path !== '/' ? profile.id : undefined;
  const role = profile?.role ?? 'EMPLOYEE';
  const name = profile?.full_name || session?.user.email || 'Tài khoản';
  const { width } = useWindowDimensions();
  const attendanceCamera = path === '/attendance';
  const desktop = !!uid && !attendanceCamera && Platform.OS === 'web' && width >= desktopMinWidth;
  const avatar = session?.user.user_metadata?.avatar_url;
  const avatarUri = typeof avatar === 'string' && avatar.startsWith('https://') ? avatar : undefined;
  const unread = useUnread(uid, role, path === '/notifications');
  const task = taskGroupsFor(role).flatMap(group => group.tasks).find(item => activeTask(path, item, role));
  const topLevel = !attendanceCamera && (tabs.some(tab => tab.path === path)
    || (task?.href === path && path !== '/face-enrollment' && path !== '/supplemental-attendance'));
  const badge = !!unread && <Text style={s.badge}>{unread > 99 ? '99+' : unread}</Text>;
  const menu = tabs.map(tab => {
    const active = tab.path === path || (tab.path === '/task-center' && !!task && task.href !== '/account');
    return <Pressable key={tab.path} accessibilityRole="tab" accessibilityState={{ selected: active }}
      accessibilityLabel={tab.label + (tab.path === '/notifications' && unread ? ' · ' + unread + ' chưa đọc' : '')}
      style={({ pressed }) => [s.tab, pressed && s.tabPressed]} onPress={() => router.navigate(tab.path)}>
      <View style={[s.tabIconWrap, active && s.tabIconActive]}>
        <Icon name={tab.icon} color={active ? theme.colors.action : theme.colors.muted} />
        {tab.path === '/notifications' && badge}
      </View>
      <Text style={[s.tabText, active && s.tabSelected]}>{tab.label}</Text>
    </Pressable>;
  });
  const title = tabs.find(tab => tab.path === path)?.label ?? task?.label ?? 'Không gian làm việc';
  return <View style={[s.shell, desktop && [s.desktopShell, board.surface]]}>
    {desktop && <DesktopNavigation key={uid} role={role} path={path} unread={unread} />}
    <View style={s.main}>
      {desktop && <View style={board.top}>
        <Text style={board.topTitle}>{title}</Text>
        <View style={board.topActions}>
          <HeaderLink href="/notifications" label={'Thông báo, ' + unread + ' chưa đọc'}>
            <Icon name="notifications-outline" color={theme.colors.white} size={20} />
            {!!unread && <Text style={board.count}>{unread > 99 ? '99+' : unread}</Text>}
          </HeaderLink>
          <View style={board.headerDivider} />
          <HeaderLink href="/account" label={'Tài khoản: ' + name}>
            <Avatar name={name} uri={avatarUri} />
            <View><Text style={board.accountName} numberOfLines={1}>{name}</Text><Text style={board.accountRole}>{roleNames[role]}</Text></View>
            <Icon name="chevron-forward" color={theme.colors.white} size={13} />
          </HeaderLink>
        </View>
      </View>}
      <View style={s.main}>{children}</View>
      {!!uid && !desktop && topLevel && <SafeAreaView edges={['bottom']} style={s.mobileNav}>{menu}</SafeAreaView>}
    </View>
  </View>;
}
