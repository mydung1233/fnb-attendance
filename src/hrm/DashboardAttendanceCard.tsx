import { useCallback } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { formatClock } from '@/src/phase3/dates';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { attendanceAction, isOvernight, selectDashboardAttendance } from '@/src/phase4/checkIn';
import { readCheckInScreen } from '@/src/phase4/checkInService';
import { checkoutSupplementLabels, missedCheckout } from '@/src/phase4/checkout';
import { readUnresolvedCheckouts } from '@/src/phase4/checkoutService';
import { Action } from '@/src/components/scheduling/Workspace';
import { formatAttendanceTime } from '@/src/phase4/history';
import { dashboardAttendanceStyles as s } from '@/src/styles/dashboardAttendance.styles';
import { theme } from '@/src/styles/theme';
import { Icon, type IconName } from './UI';

export function DashboardAttendanceCard({ uid, date, now }: { uid: string; date: string; now: number }) {
  const load = useCallback(async () => ({ date, ...await readCheckInScreen(uid, date) }), [uid, date]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const missed = useFocusedScheduleData(useCallback(() => readUnresolvedCheckouts(uid), [uid]));
  const current = data?.date === date ? data : undefined;
  const choice = current && selectDashboardAttendance(current.choices, current.scope, now);
  const action = current && choice ? attendanceAction(choice, current.choices, current.scope, now) : undefined;
  const schedule = choice?.schedule;
  const session = choice?.session;
  const completed = session?.state === 'COMPLETED';
  const checkout = action?.action === 'CHECK_OUT';

  let title = 'Hôm nay không có ca làm';
  let subtitle = 'Xem lịch làm việc cá nhân';
  let icon: IconName = 'calendar-outline';
  let onPress: (() => void) | undefined = () => router.push('/my-schedule');
  if (error) {
    title = 'Không tải được thông tin chấm công';
    subtitle = 'Thử tải lại';
    icon = 'refresh-outline';
    onPress = () => void refresh();
  } else if (loading || !current) {
    title = 'Đang tải thông tin chấm công…';
    subtitle = '';
    onPress = undefined;
  } else if (choice && action) {
    title = completed ? 'Đã hoàn thành ca' : checkout ? 'Check-out' : 'Check-in';
    subtitle = completed ? '' : checkout ? 'Kết thúc ca làm việc' : 'Bắt đầu ca làm việc thôi nào!';
    icon = completed ? 'checkmark-circle-outline' : checkout ? 'log-out-outline' : 'scan-outline';
    onPress = action.enabled ? () => router.push({
      pathname: '/attendance', params: { scheduleId: choice.id, action: action.action },
    }) : undefined;
  }

  const showShift = !loading && !error && choice;
  const card = <>
    <View style={s.icon}>
      {loading && !error ? <ActivityIndicator color={theme.colors.action} />
        : <Icon name={icon} size={26} color={completed && showShift ? theme.colors.success : theme.colors.action} />}
    </View>
    <View style={s.content}>
      <Text style={s.title}>{title}</Text>
      {!!subtitle && <Text style={s.text}>{subtitle}</Text>}
      {showShift && <>
        <Text style={s.shift}>{schedule?.shift_name_snapshot ?? 'Phiên chấm công'}</Text>
        {!session && schedule && <Text style={s.text}>
          {formatClock(schedule.scheduled_start_at)} – {formatClock(schedule.scheduled_end_at)}
          {isOvernight(schedule) ? ' (+1 ngày)' : ''}
        </Text>}
        {session && <Text style={s.text}>Giờ vào · {formatAttendanceTime(session.checked_in_at)}</Text>}
        {completed && <Text style={s.text}>Giờ ra · {formatAttendanceTime(session.checked_out_at)}</Text>}
        {!completed && action && !action.enabled && <Text style={s.reason}>{action.reason}</Text>}
      </>}
    </View>
    {!!onPress && <Icon name="chevron-forward" color={theme.colors.white} size={22} />}
  </>;
  const style = [s.card, showShift && checkout && s.checkout, showShift && completed && s.completed];
  const unresolved = missed.data?.filter(row => row.correction !== 'APPROVED' && missedCheckout(row, now)) ?? [];
  return <>
    {onPress ? <Pressable accessibilityRole="button" style={style} onPress={onPress}>{card}</Pressable>
      : <View accessibilityLiveRegion="polite" style={style}>{card}</View>}
    {unresolved.length > 0 && <View style={[s.card, s.checkout]}>
      <View style={s.content}>
        <Text style={s.title}>Bạn có ca chưa Check-out</Text>
        {unresolved.map(row => <View key={row.schedule_id}>
          <Text style={s.shift}>{row.schedule?.shift_name_snapshot ?? 'Ca làm việc'}</Text>
          <Text style={s.text}>{row.schedule?.work_date ?? formatAttendanceTime(row.checked_in_at)} · Giờ vào {formatAttendanceTime(row.checked_in_at)}</Text>
          <Text style={s.text}>{row.correction === 'PENDING' ? checkoutSupplementLabels.PENDING : 'Thiếu Check-out'}</Text>
          {row.schedule && row.correction !== 'PENDING' && <Action onPress={() => router.push({
            pathname: '/supplemental-attendance', params: { scheduleId: row.schedule_id, checkout: '1' },
          })}>Yêu cầu bổ sung chấm công</Action>}
        </View>)}
      </View>
    </View>}
  </>;
}
