import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { addDays, businessDate, displayDay, formatClock, isoWeek, weekStart } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { personalDays, personalRoles, scheduleStatus } from '@/src/phase3/personal';
import { listPersonalWeek } from '@/src/phase3/service';
import type { PersonalSchedule } from '@/src/phase3/types';
import { loadTimesheetRange } from '@/src/phase5/service';
import type { TimesheetRow } from '@/src/phase5/timesheet';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { IconAction, ScheduleHeader } from './ScheduleHeader';
import { warnings } from './Snapshot';
import { SupplementalShiftCard } from './SupplementalShiftCard';
import { Action, Feedback } from './Workspace';

const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

function ShiftContent({ card, now, attendance }: { card: PersonalSchedule; now: number; attendance?: TimesheetRow }) {
  const { row, branchName, warning } = card;
  const overnight = businessDate(new Date(row.scheduled_start_at)) !== businessDate(new Date(row.scheduled_end_at));
  return <>
    <Text style={s.subtitle}>{row.shift_name_snapshot}</Text>
    <Text style={s.body}>{formatClock(row.scheduled_start_at)} – {formatClock(row.scheduled_end_at)}{overnight ? ' · Ca qua đêm' : ''}</Text>
    <Text style={s.muted}>{branchName}</Text>
    <Text style={s.accent}>{attendance?.status ?? scheduleStatus(row, now)}</Text>
    {!!attendance?.closing && <Text style={s.muted}>Đã chốt công · {attendance.minutes} phút công</Text>}
    {!!attendance?.correction && <Text style={s.muted}>{attendance.source} · {attendance.minutes} phút công
      {attendance.adjustment?.correction && attendance.start && attendance.end
        ? ` · ${formatClock(attendance.start)} – ${formatClock(attendance.end)}` : ''}</Text>}
    {!!warning && scheduleStatus(row, now) === 'Sắp tới' &&
      <Text style={s.warning}>{warnings[warning]} Vui lòng liên hệ quản lý.</Text>}
  </>;
}

function PersonalWeek({ uid }: { uid: string }) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const currentWeek = weekStart(today);
  const [week, setWeek] = useState<string>();
  const monday = week ?? currentWeek;
  const load = useCallback(async () => {
    const [cards, attendance] = await Promise.all([listPersonalWeek(uid, monday),
      loadTimesheetRange(monday, addDays(monday, 6), { employeeId: uid }).catch(() => null)]);
    return { monday, cards, attendanceUnavailable: attendance === null, supplemental: attendance?.filter(row => row.requestId) ?? [], statuses: new Map((attendance ?? []).filter(item => item.session || item.leave || item.start || item.correction || item.closing)
      .map(item => [item.schedule.id, item])) };
  }, [uid, monday]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const result = data?.monday === monday ? data : undefined;
  function navigate(date: string) { setWeek(date === currentWeek ? undefined : date); }

  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={[s.content, s.mobileContent]}>
      <ScheduleHeader title="Lịch làm việc cá nhân">
        <Pressable accessibilityRole="link" onPress={() => router.push('/availability')}>
          <Text style={s.accent}>Lịch rảnh</Text>
        </Pressable>
      </ScheduleHeader>
      <Feedback loading={loading || (!result && !error)} error={error || (result?.attendanceUnavailable
        ? 'Không thể tải trạng thái chấm công. Lịch làm việc vẫn hiển thị.' : undefined)} />
      {(!!error || result?.attendanceUnavailable) && <Action disabled={loading} onPress={() => void refresh()}>Thử tải lại</Action>}
        <View style={s.header}>
          <IconAction label="Tuần trước" glyph="‹" onPress={() => navigate(addDays(monday, -7))} />
          <ScrollView horizontal style={s.grow} showsHorizontalScrollIndicator={false} contentContainerStyle={s.dayStrip}>
            {[-7, 0, 7].map((offset) => {
              const from = addDays(monday, offset);
              const to = addDays(from, 6);
              const { number, year } = isoWeek(from);
              const label = from === currentWeek ? 'Tuần này' : `Tuần ${number}`;
              return <Pressable key={from} accessibilityRole="button"
                accessibilityLabel={`${label} năm ${year}, ${displayDay(from)} đến ${displayDay(to)}`}
                accessibilityState={{ selected: offset === 0 }} onPress={() => navigate(from)}
                style={[s.weekButton, offset === 0 && s.selected]}>
                <Text style={[s.accent, offset === 0 && s.selectedText]}>{label}</Text>
                <Text style={[s.muted, offset === 0 && s.selectedText]}>{displayDay(from)}–{displayDay(to)}</Text>
              </Pressable>;
            })}
          </ScrollView>
          <IconAction label="Tuần sau" glyph="›" onPress={() => navigate(addDays(monday, 7))} />
        </View>
        {monday !== currentWeek && <Action onPress={() => navigate(currentWeek)}>Về tuần này</Action>}
        {result && personalDays(monday, result.cards).map(({ date, cards }, index) => <View key={date} style={[s.mobileCard, date === today && s.currentDayCard]}>
          <Text style={s.strong}>{weekdays[index]}, {displayDay(date)}/{date.slice(0, 4)}{date === today && <Text style={s.today}> · Hôm nay</Text>}</Text>
          {cards.length === 0 && !result.supplemental.some(row => row.schedule.work_date === date) ? <Text style={s.muted}>Không có lịch.</Text> : <View style={s.row}>
            {cards.map((card) => <Pressable key={card.row.id} accessibilityRole="button"
              accessibilityLabel={`Chi tiết ${card.row.shift_name_snapshot} lúc ${formatClock(card.row.scheduled_start_at)}`}
              style={[s.personalShift, card.row.status === 'CANCELLED' && s.cancelled]}
              onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: card.row.id } })}>
              <ShiftContent card={card} now={now} attendance={result.statuses.get(card.row.id)} />
            </Pressable>)}
            {result.supplemental.filter(row => row.schedule.work_date === date).map(row => <SupplementalShiftCard key={row.schedule.id} row={row} />)}
          </View>}
        </View>)}
    </ScrollView>
  </SafeAreaView>;
}

export function PersonalScheduleScreen() {
  const { session, profile } = useSession();
  return <ProtectedScreen roles={[...personalRoles]}>
    {session && profile?.id === session.user.id &&
      <PersonalWeek key={session.user.id + profile.role} uid={session.user.id} />}
  </ProtectedScreen>;
}
