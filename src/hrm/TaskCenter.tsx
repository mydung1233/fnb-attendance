import { useState } from 'react';
import { Link } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { ProtectedScreen } from '@/src/phase2/access';
import {
  desktopMinWidth, desktopPadding, desktopSectionPadding, mobilePadding, mobileSectionPadding,
  sidebarWidth, taskGap, workspace as s, workspaceMaxWidth,
} from '@/src/styles/workspace.styles';
import { workspaceColors as colors } from '@/src/styles/theme';
import { Icon } from './UI';
import { taskGroupsFor, type TaskLink } from './taskNavigation';

function searchText(value: string) {
  return value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

function TaskCard({ task, width, desktop }: { task: TaskLink; width: number; desktop: boolean }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pressed, setPressed] = useState(false);
  return <Link href={task.href} asChild>
    <Pressable accessibilityRole="link" accessibilityLabel={task.label} accessibilityHint={task.description}
      onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
      style={StyleSheet.flatten([s.task, desktop && s.desktopTask, { width }, hover && s.taskHover,
        pressed && s.taskPressed, focus && Platform.OS === 'web' && s.focus])}>
      <View style={s.taskTop}>
        <View style={s.taskIcon}><Icon name={task.icon} size={18} /></View>
        <Text style={s.taskTitle}>{task.label}</Text>
      </View>
      <Text style={s.taskDescription}>{task.description}</Text>
    </Pressable>
  </Link>;
}

function Center({ role }: { role: AppRole }) {
  const [query, setQuery] = useState('');
  const [searchFocus, setSearchFocus] = useState(false);
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= desktopMinWidth;
  const available = Math.min(workspaceMaxWidth, width - (desktop ? sidebarWidth : 0))
    - 2 * (desktop ? desktopPadding + desktopSectionPadding : mobilePadding + mobileSectionPadding) - 2;
  const columns = available >= 900 ? 4 : available >= 580 ? 3 : available >= 290 ? 2 : 1;
  const cardWidth = Math.min(244, Math.floor((available - taskGap * (columns - 1)) / columns));
  const terms = searchText(query.trim()).split(/\s+/).filter(Boolean);
  const groups = taskGroupsFor(role).map(group => ({
    ...group,
    tasks: group.tasks.filter(task => {
      const text = searchText([group.title, task.label, task.description].join(' '));
      return terms.every(term => text.includes(term));
    }),
  })).filter(group => group.tasks.length);
  return <SafeAreaView style={s.surface} edges={['top']}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.page, desktop && s.desktopPage]}>
      <View style={s.breadcrumbs}>
        <Link href="/dashboard" style={[s.crumbLink, s.crumbText]}>Trang chủ</Link>
        <Text style={s.crumbCurrent}>/</Text>
        <Text style={s.crumbCurrent}>Tác vụ</Text>
      </View>
      <View style={[s.intro, desktop && s.desktopIntro]}>
        <View style={s.introText}>
          <Text accessibilityRole="header" style={s.title}>Trung tâm tác vụ</Text>
        </View>
        <View style={[s.search, desktop && s.desktopSearch, searchFocus && s.searchFocus]}>
          <Icon name="search-outline" size={18} color={colors.muted} />
          <TextInput accessibilityLabel="Tìm tác vụ" value={query} onChangeText={setQuery} placeholder="Tìm tác vụ"
            placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false}
            onFocus={() => setSearchFocus(true)} onBlur={() => setSearchFocus(false)}
            style={[s.searchInput, Platform.OS === 'web' && s.searchInputWeb]} />
          {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Xóa tìm kiếm"
            onPress={() => setQuery('')} style={({ pressed }) => [s.clear, pressed && s.taskPressed]}>
            <Icon name="close-outline" size={20} />
          </Pressable>}
        </View>
      </View>
      {groups.map(group => <View key={group.title} style={[s.section, desktop && s.desktopSection]}>
        <Text accessibilityRole="header" style={s.sectionHeading}>{group.title}</Text>
        <View style={s.grid}>
          {group.tasks.map(task => <TaskCard key={task.href} task={task} width={cardWidth} desktop={desktop} />)}
        </View>
      </View>)}
      {!groups.length && <View style={s.section}><Text accessibilityLiveRegion="polite" style={s.subtext}>Không tìm thấy tác vụ phù hợp.</Text></View>}
    </ScrollView>
  </SafeAreaView>;
}

export default function TaskCenter() {
  const { profile, session } = useSession();
  return <ProtectedScreen>{profile && session?.user.id === profile.id &&
    <Center key={profile.id + profile.role} role={profile.role} />}</ProtectedScreen>;
}
