import { summarizeTimesheet } from '@/src/phase5/timesheet';
import { ReviewBanner } from '@/src/phase5/ReviewControls';
import { useCallback } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { extractAvatarUrl } from '@/src/auth/accountService';
import { announcementRoute, categories, listNews, newsPageSize, type NewsItem, unreadNewsCount } from '@/src/newsfeed/service';
import { loadPersonalTasks } from './dashboardTasks';
import { ProtectedScreen } from '@/src/phase2/access';
import { listEmployees } from '@/src/phase2/service';
import { formatCalendarDate, businessDate, formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { SafeAreaView } from 'react-native-safe-area-context';
import { onReminderRefresh } from '@/src/notifications/signals';
import { loadTimesheet } from '@/src/phase5/service';
import { hours } from '@/src/phase5/TimesheetDashboard';
import { isDesktopWeb } from '@/src/styles/workspace.styles';
import { dashboardAttendanceStyles as d } from '@/src/styles/dashboardAttendance.styles';
import { useContentWidth } from './DashboardUI';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { theme } from '@/src/styles/theme';
import { hrm as s } from '@/src/styles/hrm.styles';
import { ManagementScheduleSummary } from './ManagementScheduleSummary';
import { DashboardAttendanceCard } from './DashboardAttendanceCard';
import { roleNames } from './taskNavigation';
import { Avatar, HrmPage, Icon, type Entry } from './UI';

const quickLinks: Entry[] = [
  { label: 'Lịch làm', href: '/my-schedule', icon: 'calendar-outline' },
  { label: 'Yêu cầu', href: '/requests', icon: 'document-text-outline' },
  { label: 'Giờ công', href: '/timesheet', icon: 'stats-chart-outline' },
  { label: 'Bảng tin', href: '/newsfeed', icon: 'megaphone-outline' },
];
const adminLinks: Entry[] = [
  { label: 'Nhân viên', href: '/employees', icon: 'people-outline' },
  { label: 'Lịch làm việc', href: '/schedules', icon: 'calendar-outline' },
  { label: 'Bảng chấm công', href: '/attendance-overview', icon: 'time-outline' },
  { label: 'Trung tâm yêu cầu', href: '/requests', icon: 'document-text-outline' },
];

function Tasks({ uid, today, full = false }: { uid: string; today: string; full?: boolean }) {
  const { data, error, loading, refresh } = useFocusedScheduleData(useCallback(
    () => loadPersonalTasks(uid, today), [uid, today],
  ));
  if (!full) {
    if (error) return <Action onPress={() => void refresh()}>Tải lại công việc</Action>;
    if (!data?.length) return null;
    return <View style={d.card}>
      <View style={d.between}>
        <Text style={d.heading}>Công việc cần làm</Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/my-tasks')}><Text style={d.link}>Xem tất cả</Text></Pressable>
      </View>
      {data.slice(0, 4).map(task => <Pressable key={task.id} accessibilityRole="button" style={d.item}
        onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: task.schedule_id, panel: 'TASKS' } })}>
        <Text style={[d.text, d.grow]} numberOfLines={1}>{task.title}</Text><Text style={d.muted}>{task.shift.shift_name_snapshot}</Text>
      </Pressable>)}
    </View>;
  }
  return <View style={s.section}>
    <Feedback loading={loading} error={error} />
    {!!error && <Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={s.pill}>Thử lại</Text></Pressable>}
    {!loading && data?.length === 0 && <View style={s.card}><Text style={s.muted}>Bạn không có công việc cần làm trong các ca hiển thị.</Text></View>}
    {data?.map(task => <Pressable key={task.id} accessibilityRole="button" style={[s.card, s.clickable]}
      onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: task.schedule_id, panel: 'TASKS' } })}>
      <View style={s.iconTile}><Icon name="checkbox-outline" /></View>
      <View style={s.grow}><Text style={s.subtitle}>{task.title}</Text><Text style={s.muted}>{task.shift.shift_name_snapshot} · {formatInstant(task.shift.scheduled_start_at)}</Text></View>
      <Icon name="chevron-forward" size={17} />
    </Pressable>)}
  </View>;
}

function Shortcuts({ entries, unread }: { entries: Entry[]; unread?: number }) {
  return <View style={[d.card, d.line, { gap: 0, padding: 4 }]}>
    {entries.map(entry => <Pressable key={entry.label} accessibilityRole="button" accessibilityLabel={entry.label}
      style={({ hovered, pressed }) => [d.shortcut, (hovered || pressed) && d.hover]} onPress={() => router.push(entry.href)}>
      <View>
        <Icon name={entry.icon} size={22} />
        {entry.href === '/newsfeed' && !!unread && <Text style={d.unread}>{unread}</Text>}
      </View>
      <Text style={d.shortcutLabel}>{entry.label}</Text>
    </Pressable>)}
  </View>;
}

async function latestNews() {
  // The feed sorts pinned posts first, then each group by publication date.
  let newest: NewsItem | null = null;
  for (let offset = 0; ; offset += newsPageSize) {
    const rows = await listNews({ category: '', mode: 'ALL', search: '', manage: false, offset });
    for (const { item } of rows) {
      if (item.published_at && (!newest?.published_at || Date.parse(item.published_at) > Date.parse(newest.published_at))) newest = item;
      if (!item.pinned) return newest;
    }
    if (rows.length < newsPageSize) return newest;
  }
}

function LatestNews() {
  const { data, loading, error, refresh } = useFocusedScheduleData(latestNews);
  return <View style={d.card}>
    <View style={d.between}>
      <Text style={d.heading}>Bảng tin mới nhất</Text>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/newsfeed')}><Text style={d.link}>Xem tất cả</Text></Pressable>
    </View>
    <Feedback loading={loading} error={error} />
    {error ? <Action onPress={() => void refresh()}>Tải lại bảng tin</Action> : !loading && (data?.published_at ?
      <Pressable accessibilityRole="button" style={{ gap: 4 }} onPress={() => router.push(announcementRoute(data.id))}>
        <Text style={d.strong} numberOfLines={2}>{data.title}</Text>
        <Text style={d.muted}>{categories[data.category].label} · {formatCalendarDate(businessDate(new Date(data.published_at)))}</Text>
      </Pressable> : <Text style={d.muted}>Chưa có bài viết.</Text>)}
  </View>;
}

function Month({ uid, month }: { uid: string; month: string }) {
  const { data, refresh, loading, error } = useFocusedScheduleData(useCallback(async () => {
    const rows = await loadTimesheet(month, uid, true);
    const { credited, assigned, complete } = summarizeTimesheet(rows, Date.now());
    return { credited, scheduled: assigned, complete };
  }, [month, uid]));
  useFocusEffect(useCallback(() => onReminderRefresh(() => void refresh()), [refresh]));
  const percent = data && data.scheduled > 0 ? Math.max(0, Math.round(100 * data.credited / data.scheduled)) : null;
  return <View style={d.card}>
    <View style={d.between}>
      <Text style={d.heading}>Giờ công tháng này</Text>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/timesheet')}><Text style={d.link}>Chi tiết</Text></Pressable>
    </View>
    <Feedback loading={loading} error={error} />
    {!!error && <Action onPress={() => void refresh()}>Thử tải lại</Action>}
    {data && <>
      <View style={d.between}>
        <Text style={d.metric}>{hours(data.credited)}</Text>
        <Text style={d.muted}>{percent === null ? 'Chưa có giờ theo lịch' : percent + '%'}</Text>
      </View>
      <View style={d.track}><View style={[d.progress, { width: `${Math.min(100, percent ?? 0)}%` }]} /></View>
      <Text style={d.muted}>{data.complete} ca hoàn tất · Theo lịch {hours(data.scheduled)}</Text>
    </>}
  </View>;
}

function Greeting({ now, today, name, uri, info, wide, overview }: {
  now: number; today: string; name: string; uri?: string; info: string; wide: boolean; overview: boolean;
}) {
  const hour = (new Date(now).getUTCHours() + 7) % 24;
  const night = hour < 5 || hour >= 18;
  const afternoon = hour >= 12 && hour < 18;
  const greeting = night ? 'Chào buổi tối' : hour < 12 ? 'Chào buổi sáng' : hour < 14 ? 'Chào buổi trưa' : 'Chào buổi chiều';
  const date = formatCalendarDate(today);
  return <View style={[s.hero, d.banner, wide && d.bannerWide, afternoon && s.afternoon, night && s.night]}>
    <Avatar name={name} uri={uri} size={wide ? 52 : 44} />
    <View style={[d.grow, { gap: 2 }]}>
      <Text style={[s.heroMeta, !wide && d.smallMeta]}>{greeting}{!wide && ' · ' + date}</Text>
      <Text accessibilityRole="header" style={[s.heroTitle, d.bannerName, wide && d.wideName]}>{name}</Text>
      <Text numberOfLines={1} style={[s.heroMeta, !wide && d.smallMeta]}>{info}</Text>
    </View>
    {wide && <View style={{ alignItems: 'flex-end', gap: 2 }}>
      {overview && <Text style={[d.heading, d.inverse]}>Tổng quan</Text>}
      <Text style={s.heroMeta}>{date}</Text>
    </View>}
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ opacity: 0.2 }}>
      <Icon name={night ? 'moon' : hour >= 14 ? 'partly-sunny' : 'sunny'} size={wide ? 62 : 34} color={theme.colors.white} />
    </View>
  </View>;
}

function Home({ uid, name, role, avatarUri }: { uid: string; name: string; role: 'EMPLOYEE' | 'MANAGER' | 'ADMIN'; avatarUri?: string }) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const personal = role !== 'ADMIN';
  const { width } = useWindowDimensions();
  const desktop = isDesktopWeb(width);
  const wide = useContentWidth() >= 720;
  const { data: unreadNews } = useFocusedScheduleData(useCallback(
    () => personal ? unreadNewsCount().catch(() => undefined) : Promise.resolve(undefined), [personal],
  ));
  const { data, loading, error, refresh } = useFocusedScheduleData(useCallback(async () => {
    if (!personal) return null;
    const employee = await listEmployees({ userId: uid });
    if (employee.error) throw employee.error;
    return employee.data?.[0] ?? null;
  }, [personal, uid]));
  const work = [data?.employee_code, data?.branch_name, data?.department_name].filter(Boolean).join(' · ');
  const banner = (branch?: string) => <Greeting now={now} today={today} name={name} uri={avatarUri} wide={wide}
    overview={desktop && role !== 'EMPLOYEE'} info={role === 'EMPLOYEE' ? work || roleNames[role] :
      [roleNames[role], branch || data?.branch_name].filter(Boolean).join(' · ')} />;
  const personalShift = role === 'MANAGER' && <DashboardAttendanceCard uid={uid} date={today} now={now} manager />;
  const links = <Shortcuts entries={quickLinks} unread={unreadNews} />;
  const month = <Month uid={uid} month={today.slice(0, 7)} />;
  const utilities = <>{links}{month}</>;
  return <SafeAreaView edges={['top']} style={d.safe}>
    <ScrollView contentContainerStyle={[d.page, wide && d.wide, role === 'EMPLOYEE' && d.personal]}>
      {role === 'EMPLOYEE' ? banner() : <ManagementScheduleSummary role={role} uid={uid} banner={banner}
        personalShift={personalShift} shortcuts={<Shortcuts entries={adminLinks} />} news={<LatestNews />} />}
      {role !== 'ADMIN' && <ReviewBanner />}
      <Feedback loading={loading && personal} error={error} />
      {!!error && <Action onPress={() => void refresh()}>Thử tải lại</Action>}
      {personal && <>
        {role === 'MANAGER' ? <>
          <Text style={d.heading}>Tiện ích cá nhân</Text>
          <View style={wide ? d.split : d.group}>
            <View style={wide && d.grow}>{links}</View>
            <View style={wide && d.grow}>{month}</View>
          </View>
        </> : <View style={wide ? d.split : d.group}>
          <View style={[d.group, wide && d.grow]}>
            <DashboardAttendanceCard uid={uid} date={today} now={now}>{!wide && utilities}</DashboardAttendanceCard>
          </View>
          {wide ? <View style={[d.grow, d.group]}>{utilities}<LatestNews /></View> : <LatestNews />}
        </View>}
        <Tasks uid={uid} today={today} />
      </>}
    </ScrollView>
  </SafeAreaView>;
}

export function HomeScreen() {
  const { session, profile } = useSession();
  return <ProtectedScreen>{profile && session?.user.id === profile.id &&
    <Home key={profile.id + profile.role} uid={profile.id} name={profile.full_name || session.user.email || 'Tài khoản'} role={profile.role} avatarUri={extractAvatarUrl(session.user)} />}</ProtectedScreen>;
}

export function MyTasksScreen() {
  const { profile } = useSession();
  const today = businessDate(new Date(useScheduleClock()));
  return <ProtectedScreen roles={['EMPLOYEE', 'MANAGER']}>{profile &&
    <HrmPage title="Công việc của ca"><Tasks uid={profile.id} today={today} full /></HrmPage>}</ProtectedScreen>;
}
