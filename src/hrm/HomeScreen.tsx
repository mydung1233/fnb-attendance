import { useCallback } from 'react';
import { router } from 'expo-router';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { extractAvatarUrl } from '@/src/auth/accountService';
import { unreadNewsCount } from '@/src/newsfeed/service';
import { supabase } from '@/src/lib/supabase';
import { ProtectedScreen } from '@/src/phase2/access';
import { listEmployees } from '@/src/phase2/service';
import { addDays, businessDate, formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { personalSummary } from '@/src/phase3/personal';
import { listPersonalSummary, listSchedules } from '@/src/phase3/service';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { hrm as s } from '@/src/styles/hrm.styles';
import { theme } from '@/src/styles/theme';
import { ManagementScheduleSummary } from './ManagementScheduleSummary';
import { DashboardAttendanceCard } from './DashboardAttendanceCard';
import { roleNames } from './taskNavigation';
import { Avatar, EntryTile, HrmPage, Icon, type Entry } from './UI';

const quickLinks: Entry[] = [
  { label: 'Lịch làm việc', href: '/my-schedule', icon: 'calendar-outline' },
  { label: 'Yêu cầu', href: '/requests', icon: 'document-text-outline' },
  { label: 'Hiệu quả làm việc', href: '/timesheet', icon: 'stats-chart-outline' },
  { label: 'Bảng tin nội bộ', href: '/newsfeed', icon: 'megaphone-outline' },
];
const adminLinks: Entry[] = [
  { label: 'Nhân viên', href: '/employees', icon: 'people-outline' },
  { label: 'Lịch làm việc', href: '/schedules', icon: 'calendar-outline' },
  { label: 'Bảng chấm công', href: '/attendance-overview', icon: 'time-outline' },
  { label: 'Trung tâm yêu cầu', href: '/requests', icon: 'document-text-outline' },
];

function useMyTasks(uid: string, date: string) {
  return useFocusedScheduleData(useCallback(async () => {
    const schedules = await listSchedules({ employeeId: uid, start: addDays(date, -1), end: addDays(date, 14), status: 'SCHEDULED' });
    const rows = new Map(schedules.map(shift => [shift.id, shift]));
    const ids = [...rows.keys()];
    const tasks = [];
    for (let offset = 0; offset < ids.length; offset += 80) {
      const { data, error } = await supabase.from('shift_tasks').select('id,title,schedule_id')
        .in('schedule_id', ids.slice(offset, offset + 80)).is('completed_at', null).order('created_at').order('id').limit(100);
      if (error) throw error;
      tasks.push(...data);
    }
    return tasks.map(task => ({ ...task, shift: rows.get(task.schedule_id)! }))
      .sort((a, b) => a.shift.scheduled_start_at.localeCompare(b.shift.scheduled_start_at));
  }, [uid, date]));
}

function Tasks({ uid, today, full = false }: { uid: string; today: string; full?: boolean }) {
  const { data, error, loading, refresh } = useMyTasks(uid, today);
  return <View style={s.section}>
    {!full && <Text style={s.subtitle}>Công việc cần làm</Text>}
    <Feedback loading={loading} error={error} />
    {!!error && <Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={s.pill}>Thử lại</Text></Pressable>}
    {!loading && data?.length === 0 && <View style={s.card}><Text style={s.muted}>Bạn không có công việc cần làm trong các ca hiển thị.</Text></View>}
    {(full ? data : data?.slice(0, 4))?.map(task => <Pressable key={task.id} accessibilityRole="button" style={[s.card, s.clickable]}
      onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: task.schedule_id, panel: 'TASKS' } })}>
      <View style={s.iconTile}><Icon name="checkbox-outline" /></View>
      <View style={s.grow}><Text style={s.subtitle}>{task.title}</Text><Text style={s.muted}>{task.shift.shift_name_snapshot} · {formatInstant(task.shift.scheduled_start_at)}</Text></View>
      <Icon name="chevron-forward" size={17} />
    </Pressable>)}
    {!full && !!data?.length && <Pressable accessibilityRole="button" onPress={() => router.push('/my-tasks')}><Text style={s.pill}>Xem công việc của ca</Text></Pressable>}
  </View>;
}

function Home({ uid, name, role, avatarUri }: { uid: string; name: string; role: 'EMPLOYEE' | 'MANAGER' | 'ADMIN'; avatarUri?: string }) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const hour = (new Date(now).getUTCHours() + 7) % 24;
  const daytime = hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'night';
  const greeting = daytime === 'morning' ? 'Chào buổi sáng' : daytime === 'afternoon' ? 'Chào buổi chiều' : 'Chào buổi tối';
  const personal = role !== 'ADMIN';
  const { width } = useWindowDimensions();
  const desktop = width >= 1040;
  const { data: unreadNews } = useFocusedScheduleData(useCallback(
    () => personal ? unreadNewsCount().catch(() => undefined) : Promise.resolve(undefined), [personal],
  ));
  const { data, loading, error, refresh } = useFocusedScheduleData(useCallback(async () => {
    if (!personal) return null;
    const [cards, employee] = await Promise.all([listPersonalSummary(uid, today), listEmployees({ userId: uid })]);
    if (employee.error) throw employee.error;
    return { cards, employee: employee.data?.[0] };
  }, [personal, uid, today]));
  const summary = data ? personalSummary(data.cards, today, now) : undefined;
  const selected = summary?.current ?? summary?.next;
  const work = [data?.employee?.employee_code, data?.employee?.branch_name, data?.employee?.department_name].filter(Boolean).join(' · ');
  return <HrmPage root>
    <View style={[s.hero, daytime === 'afternoon' && s.afternoon, daytime === 'night' && s.night]}>
      <View style={s.sky}><Icon name={daytime === 'night' ? 'moon' : daytime === 'afternoon' ? 'partly-sunny' : 'sunny'} size={104} color={theme.colors.white} /></View>
      <Text style={s.heroMeta}>{greeting}</Text>
      <View style={s.row}><Avatar name={name} uri={avatarUri} /><Text accessibilityRole="header" style={s.heroTitle}>{name}</Text></View>
      <Text style={s.heroMeta}>{work || roleNames[role]}</Text>
    </View>
    {personal && <DashboardAttendanceCard uid={uid} date={today} now={now} />}
    <View style={s.grid}>{(personal ? quickLinks : adminLinks).map(entry => <EntryTile key={entry.label} entry={entry} desktop={desktop}
      subtitle={entry.href === '/newsfeed' && unreadNews != null ? `${unreadNews} chưa đọc` : undefined} />)}</View>
    {personal && <View style={desktop ? s.split : s.section}>
      <View style={[s.section, desktop && s.grow]}>
        <Text style={s.subtitle}>{summary?.current ? 'Ca hiện tại' : 'Ca tiếp theo'}</Text>
        <Feedback loading={loading} error={error} />
        {!!error && <Action onPress={() => void refresh()}>Thử tải lại</Action>}
        {selected ? <Pressable accessibilityRole="button" style={[s.card, s.clickable]} onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: selected.row.id } })}>
          <View style={s.iconTile}><Icon name="calendar-outline" /></View><View style={s.grow}>
            <Text style={s.subtitle}>{selected.row.shift_name_snapshot}</Text><Text style={s.muted}>{selected.branchName}</Text>
            <Text style={s.muted}>{formatInstant(selected.row.scheduled_start_at)} – {formatInstant(selected.row.scheduled_end_at)}</Text>
          </View><Icon name="chevron-forward" size={17} />
        </Pressable> : !loading && !error && <View style={s.card}><Text style={s.muted}>Chưa có ca sắp tới.</Text></View>}
      </View>
      <View style={desktop && s.grow}><Tasks uid={uid} today={today} /></View>
    </View>}
    {role !== 'EMPLOYEE' && <ManagementScheduleSummary role={role} />}
  </HrmPage>;
}

export function HomeScreen() {
  const { session, profile } = useSession();
  return <ProtectedScreen>{profile && session?.user.id === profile.id &&
    <Home key={profile.id} uid={profile.id} name={profile.full_name || session.user.email || 'Tài khoản'} role={profile.role} avatarUri={extractAvatarUrl(session.user)} />}</ProtectedScreen>;
}

export function MyTasksScreen() {
  const { profile } = useSession();
  const today = businessDate(new Date(useScheduleClock()));
  return <ProtectedScreen roles={['EMPLOYEE', 'MANAGER']}>{profile &&
    <HrmPage title="Công việc của ca"><Tasks uid={profile.id} today={today} full /></HrmPage>}</ProtectedScreen>;
}
