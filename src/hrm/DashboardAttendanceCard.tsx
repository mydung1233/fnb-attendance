import { Fragment, useCallback, useState, type ReactNode } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { addDays, businessDate, formatCalendarDate, formatClock } from '@/src/phase3/dates';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { isOvernight, type AttendanceSchedule } from '@/src/phase4/checkIn';
import { readDashboardAttendance } from '@/src/phase4/checkInService';
import { checkoutSupplementLabels } from '@/src/phase4/checkout';
import { Action } from '@/src/components/scheduling/Workspace';
import { onReminderRefresh } from '@/src/notifications/signals';
import { dashboardAttendanceStyles as s } from '@/src/styles/dashboardAttendance.styles';
import { theme } from '@/src/styles/theme';
import { dashboardShifts, type DashboardShift } from './dashboardShifts';
import { Icon } from './UI';

const c = theme.colors;
const missing = { MISSING_IN: 'Thiếu Check-in', MISSING_OUT: 'Thiếu Check-out', MISSING_BOTH: 'Chờ xác nhận' };
function period(schedule: AttendanceSchedule) {
  const endDate = businessDate(new Date(schedule.scheduled_end_at));
  return formatClock(schedule.scheduled_start_at) + ' – ' + formatClock(schedule.scheduled_end_at)
    + (isOvernight(schedule) ? ` (+1 ngày · ${formatCalendarDate(endDate).slice(0, 5)})` : '');
}

function dayTag(shiftDate: string, today: string) {
  if (shiftDate === today) return 'Hôm nay';
  if (shiftDate === addDays(today, 1)) return 'Ngày mai';
  if (shiftDate === addDays(today, -1)) return 'Hôm qua';
  return '';
}
function details(id: string) {
  router.push({ pathname: '/shift-details/[id]', params: { id } });
}

function status(item: DashboardShift) {
  if (item.zeroStatus) return item.zeroStatus;
  if (item.leave) return 'Nghỉ có phép';
  if (item.warning) return missing[item.warning.type];
  if (item.complete) return 'Hoàn tất';
  if (item.working) return 'Đang làm việc';
  if (item.checkin) return 'Chưa chấm công';
  if (item.upcoming) return 'Chưa đến giờ chấm công';
  return item.reason;
}

function Supplement({ warning, primary }: { warning: NonNullable<DashboardShift['warning']>; primary?: boolean }) {
  if (warning.pending) return <Text style={s.warning}>{checkoutSupplementLabels.PENDING}</Text>;
  return <Pressable accessibilityRole="button" style={primary ? s.action : { minHeight: 34, justifyContent: 'center' }}
    onPress={() => router.push({ pathname: '/supplemental-attendance', params: {
      scheduleId: warning.id, ...(warning.type === 'MISSING_OUT' ? { checkout: '1' } : { missing: warning.type }),
    } })}>
    <Text style={[s.link, primary && s.inverse]}>Yêu cầu bổ sung công</Text>
  </Pressable>;
}

function Today({ shift }: { shift?: DashboardShift }) {
  if (!shift) return <View style={s.main}>
    <Text style={s.heading}>Hôm nay bạn không có ca làm</Text>
    <Pressable accessibilityRole="button" style={s.action} onPress={() => router.push('/my-schedule')}>
      <Text style={[s.link, s.inverse]}>Xem lịch cá nhân</Text>
    </Pressable>
  </View>;
  const { id, schedule, working, checkout, checkin, warning, complete } = shift;
  const actionable = !!checkout || !!checkin;
  const title = checkout ? 'Chấm công ra'
    : checkin ? 'Chấm công vào'
      : warning?.pending ? 'Đang chờ duyệt'
        : warning ? missing[warning.type]
          : complete ? 'Đã hoàn thành ca'
            : shift.zeroStatus ? shift.zeroStatus : shift.leave ? 'Nghỉ có phép'
              : working ? 'Đang làm việc' : shift.upcoming ? 'Ca sắp tới' : shift.reason;
  const tone = warning ? s.bannerWarning : complete ? s.bannerComplete
    : shift.leave ? s.bannerQuiet : shift.upcoming ? s.bannerUpcoming : s.bannerAction;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={`${schedule.shift_name_snapshot} · ${period(schedule)}`}
      accessibilityState={{ disabled: !actionable }} disabled={!actionable}
      style={({ pressed }) => [s.attendanceBanner, tone, pressed && actionable && s.bannerPressed]}
      onPress={() => router.push({ pathname: '/attendance', params: { scheduleId: id, action: checkout ? 'CHECK_OUT' : 'CHECK_IN' } })}>
      <View style={s.faceIcon}><Icon name="scan-outline" size={34} color={c.white} /></View>
      <View style={s.bannerContent}>
        <Text style={s.bannerTitle}>{title}</Text>
        <Text numberOfLines={1} style={s.bannerShift}>{schedule.shift_name_snapshot}</Text>
        <Text style={s.bannerMeta}>{period(schedule)}</Text>
      </View>
      <Icon name="chevron-forward" size={21} color={c.white} />
    </Pressable>
    {warning && <Supplement warning={warning} />}
  </>;
}

export function DashboardAttendanceCard({ uid, date, now, children, manager }: {
  uid: string; date: string; now: number; children?: ReactNode; manager?: boolean;
}) {
  const load = useCallback(() => readDashboardAttendance(uid, date), [uid, date]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const [showWarnings, setShowWarnings] = useState(false);
  const [boundaryTime, setBoundaryTime] = useState(now);
  const current = data?.date === date ? data : undefined;
  const view = current && dashboardShifts(current.choices, current.scope, Math.max(now, boundaryTime), current.decisions);
  const boundary = view?.nextBoundary;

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

  if (error || loading || !view) return <>
    <View style={s.card}>
      {error ? <><Text style={s.text}>Không tải được thông tin chấm công</Text>
        <Action onPress={() => void refresh()}>Thử tải lại</Action></> :
        <ActivityIndicator accessibilityLabel="Đang tải thông tin chấm công" color={c.action} />}
    </View>
    <Fragment key="utilities">{children}</Fragment>
  </>;
  const { main, next, others, warnings } = view;
  return <>
    <Today shift={main} />
    {!!warnings.length && <View style={[s.card, { paddingVertical: 10, gap: 6 }]}>
      <View style={s.line}><Icon name="warning-outline" size={16} color={c.accent} />
        <Text style={s.warning}>{warnings.length} ca thiếu chấm công</Text></View>
      {(showWarnings ? warnings : warnings.slice(0, 1)).map(item => {
        const workDate = item.schedule.work_date ?? businessDate(new Date(item.schedule.scheduled_start_at));
        return <View key={item.id} style={[s.divider, { paddingTop: 6, gap: 2 }]}>
          <View style={s.between}>
            <Text numberOfLines={1} style={[s.strong, s.grow]}>
              {item.schedule.shift_name_snapshot} · {formatCalendarDate(workDate)}
            </Text>
            <Text style={s.muted}>{missing[item.type]}</Text>
          </View>
          <View style={s.between}>
            <Text style={s.muted}>{period(item.schedule)}</Text>
            <Supplement warning={item} />
          </View>
        </View>;
      })}
      {warnings.length > 1 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showWarnings }}
        style={[s.item, { minHeight: 34 }]} onPress={() => setShowWarnings(!showWarnings)}>
        <Text style={s.link}>{showWarnings ? 'Thu gọn' : 'Xem thêm ' + (warnings.length - 1) + ' ca'}</Text>
      </Pressable>}
    </View>}
    {!!others.length && <View style={s.card}>
      {others.map(item => <Pressable key={item.id} accessibilityRole="button" style={s.between} onPress={() => details(item.id)}>
        <View style={s.grow}><Text style={s.strong}>{item.schedule.shift_name_snapshot}</Text>
          <Text style={s.muted}>{period(item.schedule)}</Text></View>
        <Text style={[s.muted, item.complete && { color: c.success }]}>{status(item)}</Text>
      </Pressable>)}
    </View>}
    <Fragment key="utilities">{children}</Fragment>
    {(!manager || next) && <View style={s.card}>
      <View style={s.between}>
        <Text style={s.heading}>Ca làm tiếp theo</Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/my-schedule')}>
          <Text style={s.link}>Xem lịch</Text>
        </Pressable>
      </View>
      {next ? <Pressable accessibilityRole="button" style={s.between} onPress={() => details(next.id)}>
        <View style={[s.grow, { gap: 2 }]}>
          <Text style={s.strong}>{next.schedule.shift_name_snapshot}</Text>
          <Text style={s.text}>
            {dayTag(next.date, date) ? `${dayTag(next.date, date)} · ` : ''}{formatCalendarDate(next.date)} · {period(next.schedule)}
          </Text>
          {!!next.branch && <Text style={s.muted}>{next.branch}</Text>}
        </View>
        <Icon name="chevron-forward" size={17} color={c.muted} />
      </Pressable> : <Text style={s.muted}>Chưa có ca tiếp theo.</Text>}
    </View>}
  </>;
}
