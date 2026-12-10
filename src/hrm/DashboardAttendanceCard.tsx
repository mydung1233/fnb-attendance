import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { businessDate, formatClock } from '@/src/phase3/dates';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { checkInWindow, isOvernight, type AttendanceSchedule } from '@/src/phase4/checkIn';
import { readDashboardAttendance } from '@/src/phase4/checkInService';
import { resolveDashboardAttendance } from '@/src/phase4/dashboardAttendance';
import { checkoutSupplementLabels } from '@/src/phase4/checkout';
import { Action } from '@/src/components/scheduling/Workspace';
import { formatAttendanceTime } from '@/src/phase4/history';
import { onReminderRefresh } from '@/src/notifications/signals';
import { dashboardAttendanceStyles as s } from '@/src/styles/dashboardAttendance.styles';
import { theme } from '@/src/styles/theme';
import { Icon } from './UI';

function shiftPeriod(schedule: AttendanceSchedule) {
  const date = schedule.work_date ?? businessDate(new Date(schedule.scheduled_start_at));
  return `${date.split('-').reverse().join('/')} · ${formatClock(schedule.scheduled_start_at)} – ${formatClock(schedule.scheduled_end_at)}${isOvernight(schedule) ? ' (+1 ngày)' : ''}`;
}

const missingLabels = { MISSING_IN: 'Thiếu giờ vào', MISSING_OUT: 'Thiếu giờ ra', MISSING_BOTH: 'Thiếu cả giờ vào và giờ ra' };

export function DashboardAttendanceCard({ uid, date, now }: { uid: string; date: string; now: number }) {
  const load = useCallback(() => readDashboardAttendance(uid, date), [uid, date]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const [boundaryTime, setBoundaryTime] = useState(now);
  const current = data?.date === date ? data : undefined;
  const resolved = current && resolveDashboardAttendance(current.choices, current.scope, Math.max(now, boundaryTime), current.decisions);
  const boundary = resolved?.nextBoundary;

  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const remove = onReminderRefresh(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 150);
    });
    return () => { remove(); clearTimeout(timer); };
  }, [refresh]));

  useFocusEffect(useCallback(() => {
    if (boundary === undefined || !Number.isFinite(boundary)) return;
    const timer = setTimeout(() => setBoundaryTime(Date.now()), Math.min(2_147_483_647, Math.max(0, boundary - Date.now())));
    return () => clearTimeout(timer);
  }, [boundary]));

  const checkout = resolved?.checkout;
  const action = checkout ?? resolved?.checkin;
  const neutralTitle = resolved?.upcoming ? 'Ca làm việc sắp tới' : resolved?.completed ? 'Đã hoàn thành ca'
    : resolved?.hasWorkToday ? 'Không còn ca cần chấm công' : 'Hôm nay không có ca làm';

  if (error || !current) return <View style={[s.card, s.neutral]}>
    {loading ? <ActivityIndicator color={theme.colors.action} /> : <Icon name="refresh-outline" />}
    <View style={s.content}>
      <Text style={s.neutralTitle}>{error ? 'Không tải được thông tin chấm công' : 'Đang tải thông tin chấm công…'}</Text>
      {!!error && <Action onPress={() => void refresh()}>Thử tải lại</Action>}
    </View>
  </View>;

  return <>
    {action && !loading ? <Pressable accessibilityRole="button" style={({ pressed }) => [s.card, checkout && s.checkout, pressed && s.pressed]} onPress={() => router.push({
      pathname: '/attendance', params: { scheduleId: action.id, action: checkout ? 'CHECK_OUT' : 'CHECK_IN' },
    })}>
      <View style={s.icon}><Icon name={checkout ? 'log-out-outline' : 'scan-outline'} size={26} color={checkout ? theme.colors.accent : theme.colors.action} /></View>
      <View style={s.content}>
        <Text style={s.title}>{checkout ? 'Check-out' : 'Check-in'}</Text>
        <Text style={s.shift}>{action.schedule?.shift_name_snapshot}</Text>
        {action.schedule && <Text style={[s.text, checkout && s.checkoutText]}>{shiftPeriod(action.schedule)}</Text>}
        {checkout?.session && <Text style={[s.text, s.checkoutText]}>Giờ vào · {formatAttendanceTime(checkout.session.checked_in_at)}</Text>}
      </View>
      <Icon name="chevron-forward" color={theme.colors.white} size={22} />
    </Pressable> : <View accessibilityLiveRegion="polite" style={[s.card, s.neutral]}>
      {loading ? <ActivityIndicator color={theme.colors.action} /> : <Icon name={resolved?.completed && !resolved.upcoming ? 'checkmark-circle-outline' : 'calendar-outline'} />}
      <View style={s.content}>
        <Text style={s.neutralTitle}>{loading ? 'Đang kiểm tra thông tin chấm công…' : neutralTitle}</Text>
        {!loading && (resolved?.upcoming?.schedule ? <>
          <Text style={s.neutralText}>{resolved.upcoming.schedule.shift_name_snapshot} · {shiftPeriod(resolved.upcoming.schedule)}</Text>
          <Text style={s.neutralText}>Có thể Check-in từ {formatAttendanceTime(new Date(checkInWindow(resolved.upcoming.schedule).opens).toISOString())}</Text>
        </> : resolved?.completed ? <>
          <Text style={s.neutralText}>{resolved.completed.choice.schedule.shift_name_snapshot}</Text>
          <Text style={s.neutralText}>Giờ vào · {formatAttendanceTime(resolved.completed.start)} · Giờ ra · {formatAttendanceTime(resolved.completed.end)}</Text>
        </> : <Text style={s.neutralText}>Hiện không có ca làm việc đủ điều kiện chấm công.</Text>)}
      </View>
    </View>}
    {!loading && !!resolved?.warnings.length && <View style={[s.card, s.warning]}>
      <View style={s.content}>
        <Text style={s.warningTitle}>Bạn có ca thiếu chấm công</Text>
        {resolved.warnings.map(({ id, schedule, type, pending }) => <View key={id} style={s.warningRow}>
          <Text style={s.neutralTitle}>{schedule.shift_name_snapshot}</Text>
          <Text style={s.neutralText}>{shiftPeriod(schedule)} · {missingLabels[type]}</Text>
          {pending ? <Text style={s.warningTitle}>{checkoutSupplementLabels.PENDING}</Text> :
            <Action onPress={() => router.push({
              pathname: '/supplemental-attendance',
              params: { scheduleId: id, ...(type === 'MISSING_OUT' ? { checkout: '1' } : { missing: type }) },
            })}>Yêu cầu bổ sung chấm công</Action>}
        </View>)}
      </View>
    </View>}
  </>;
}
