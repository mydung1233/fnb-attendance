import { useState, type ReactNode } from 'react';
import { InboxContext, useInbox } from '@/src/notifications/inbox';
import { Link, router, usePathname, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { extractAvatarUrl } from '@/src/auth/accountService';
import { useSession } from '@/src/auth/SessionProvider';
import { hrm as s } from '@/src/styles/hrm.styles';
import { isDesktopWeb, workspace as board } from '@/src/styles/workspace.styles';
import { theme } from '@/src/styles/theme';
import { DesktopNavigation, overviewLinks } from './DesktopNavigation';
import { activeTask, roleNames, taskGroupsFor } from './taskNavigation';
import { Avatar, Icon } from './UI';

// These routes render their own page heading on desktop.
const contentHeadings = new Set([
  '/schedules', '/availability', '/availability-settings', '/attendance-settings', '/employees', '/account', '/my-tasks',
  '/payroll', '/my-payslips', '/timesheet', '/requests', '/notifications', '/attendance-history',
]);

const tabs = [
  ...overviewLinks.map(({ href, ...link }) => ({ path: href, ...link })),
  { path: '/account', label: 'Tài khoản', icon: 'person-circle-outline' },
] as const;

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
  const desktop = !!uid && !attendanceCamera && isDesktopWeb(width);
  const avatarUri = extractAvatarUrl(session?.user);
  const inbox = useInbox(uid, role, path === '/notifications');
  const { unread } = inbox;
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
  const section = path === '/newsfeed' ? 'Bảng tin nội bộ' : tabs.find(tab => tab.path === path)?.label ?? task?.label ?? 'Không gian làm việc';
  const subpage = path.endsWith('/new') ? 'Thêm mới' : path.endsWith('/compose') ? 'Soạn bài'
    : path === '/notification-settings' ? 'Cài đặt thông báo' : path === '/personal-profile' ? 'Hồ sơ cá nhân'
      : task && path !== task.href ? 'Chi tiết' : undefined;
  const title = subpage && task ? task.label + '  /  ' + subpage : subpage ?? section;
  return <View style={[s.shell, desktop && [s.desktopShell, board.surface]]}>
    {desktop && <DesktopNavigation key={uid} role={role} path={path} unread={unread} />}
    <View style={s.main}>
      {desktop && <View style={board.top}>
        {!contentHeadings.has(path) && <Text style={board.topTitle}>{title}</Text>}
        <View nativeID="hrm-header-actions" style={[board.topActions, { marginLeft: 'auto' }]}>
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
      <View style={s.main}><InboxContext.Provider value={inbox}>{children}</InboxContext.Provider></View>
      {!!uid && !desktop && topLevel && <SafeAreaView edges={['bottom']} style={s.mobileNav}>{menu}</SafeAreaView>}
    </View>
  </View>;
}
