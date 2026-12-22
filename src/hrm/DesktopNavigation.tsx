import { useState } from 'react';
import { Link, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { AppRole } from '@/src/auth/rbac';
import { workspaceColors as c } from '@/src/styles/theme';
import { workspace as s } from '@/src/styles/workspace.styles';
import { Icon, type IconName } from './UI';
import { activeTask, taskGroupsFor } from './taskNavigation';

export const overviewLinks = [
  { href: '/dashboard', label: 'Trang chủ', icon: 'home-outline' },
  { href: '/task-center', label: 'Tác vụ', icon: 'grid-outline' },
  { href: '/notifications', label: 'Thông báo', icon: 'notifications-outline' },
] as const;

function NavigationLink({ href, label, icon, active, unread }: {
  href: Href; label: string; icon: IconName; active: boolean; unread?: number;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const compact = useWindowDimensions().height < 900;
  return <Link href={href} asChild>
    <Pressable accessibilityRole="link" accessibilityState={{ selected: active }} aria-current={active ? 'page' : undefined}
      accessibilityLabel={label + (unread ? ', ' + unread + ' chưa đọc' : '')}
      onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      style={StyleSheet.flatten([s.navLink, compact && s.shortLink, hover && s.navHover, active && s.navActive, focus && s.focus])}>
      <Icon name={icon} size={17} color={active ? c.action : c.muted} />
      <Text style={[s.navText, active && s.navActiveText]}>{label}</Text>
      {!!unread && <Text style={s.count}>{unread > 99 ? '99+' : unread}</Text>}
    </Pressable>
  </Link>;
}

function NavigationGroup({ group, path, role }: {
  group: ReturnType<typeof taskGroupsFor>[number]; path: string; role: AppRole;
}) {
  const [choice, setChoice] = useState<{ expanded: boolean; path: string }>();
  const containsActive = group.tasks.some(task => activeTask(path, task, role));
  const expanded = !choice || choice.expanded || (containsActive && choice.path !== path);
  const [focus, setFocus] = useState(false);
  const compact = useWindowDimensions().height < 900;
  return <View style={[s.navGroup, compact && s.shortGroup]}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded} style={({ pressed }) => [
      s.navGroupButton, compact && s.shortGroupButton, pressed && s.navHover, focus && s.focus,
    ]} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onPress={() => setChoice({ expanded: !expanded, path })}>
      <Text style={s.navGroupText}>{group.title}</Text>
      <Icon name={expanded ? 'chevron-down' : 'chevron-forward'} size={13} color={c.muted} />
    </Pressable>
    {expanded && group.tasks.map(task => <NavigationLink key={task.href} href={task.href}
      label={task.label} icon={task.icon} active={activeTask(path, task, role)} />)}
  </View>;
}

export function DesktopNavigation({ role, path, unread }: { role: AppRole; path: string; unread: number }) {
  return <View style={s.sidebar} accessibilityRole="navigation" accessibilityLabel="Điều hướng chính">
    <View style={s.brand}>
      <View style={s.brandIcon}><Icon name="storefront-outline" size={20} color={c.white} /></View>
      <Text style={s.brandTitle}>F&B Attendance</Text>
    </View>
    <ScrollView contentContainerStyle={s.sidebarBody} showsVerticalScrollIndicator>
      {overviewLinks.map(link => <NavigationLink key={link.href} {...link} active={path === link.href}
        unread={link.href === '/notifications' ? unread : undefined} />)}
      {taskGroupsFor(role).map(group => <NavigationGroup key={group.title} group={group} role={role} path={path} />)}
    </ScrollView>
  </View>;
}
