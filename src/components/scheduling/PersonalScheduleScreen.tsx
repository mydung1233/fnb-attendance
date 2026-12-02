import { useCallback, useState } from 'react';
import { Link } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { addDays, businessDate, displayDay, formatClock, formatInstant, isoWeek, weekStart } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { personalDays, personalRoles, personalSummary, scheduleStatus } from '@/src/phase3/personal';
import { listPersonalSummary, listPersonalWeek } from '@/src/phase3/service';
import type { PersonalSchedule } from '@/src/phase3/types';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { IconAction, ScheduleHeader } from './ScheduleHeader';
import { warnings } from './Snapshot';
import { Action, Feedback } from './Workspace';

const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

function ShiftContent({ card, now }: { card: PersonalSchedule; now: number }) {
  const { row, branchName, warning } = card;
  const overnight = businessDate(new Date(row.scheduled_start_at)) !== businessDate(new Date(row.scheduled_end_at));
  return <>
    <Text style={s.subtitle}>{row.shift_name_snapshot}</Text>
    <Text style={s.body}>{formatClock(row.scheduled_start_at)} – {formatClock(row.scheduled_end_at)}{overnight ? ' · Ca qua đêm' : ''}</Text>
    <Text style={s.muted}>{branchName}</Text>
    <Text style={s.accent}>{scheduleStatus(row, now)}</Text>
    {!!warning && scheduleStatus(row, now) === 'Sắp tới' &&
      <Text style={s.warning}>{warnings[warning]} Vui lòng liên hệ quản lý.</Text>}
  </>;
}

function PersonalDetails({ card, now }: { card: PersonalSchedule; now: number }) {
  const { row } = card;
  const minutes = Math.floor((Date.parse(row.scheduled_end_at) - Date.parse(row.scheduled_start_at)) / 60_000) - row.break_minutes_snapshot;
  return <View style={s.mobileCard}>
    <Text style={s.strong}>Chi tiết lịch · {row.work_date}</Text>
    <ShiftContent card={card} now={now} />
    <Text style={s.body}>Mã ca · {row.shift_code_snapshot}</Text>
    <Text style={s.body}>{formatInstant(row.scheduled_start_at)} – {formatInstant(row.scheduled_end_at)}</Text>
    <Text style={s.body}>Nghỉ {row.break_minutes_snapshot} phút · Thời lượng theo lịch {minutes} phút</Text>
    <Text style={s.body}>Ghi chú · {row.note || 'Không có'}</Text>
    {row.status === 'CANCELLED' && <Text style={s.body}>Lý do hủy · {row.cancel_reason}</Text>}
  </View>;
}

function PersonalWeek({ uid }: { uid: string }) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const currentWeek = weekStart(today);
  const [week, setWeek] = useState<string>();
  const monday = week ?? currentWeek;
  const [selected, select] = useState<string>();
  const load = useCallback(async () => ({ monday, cards: await listPersonalWeek(uid, monday) }), [uid, monday]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const result = data?.monday === monday ? data : undefined;
  const detail = result?.cards.find(({ row }) => row.id === selected);
  function navigate(date: string) { select(undefined); setWeek(date === currentWeek ? undefined : date); }

  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={[s.content, s.mobileContent]}>
      <ScheduleHeader title="Lịch làm việc cá nhân" onBack={detail ? () => select(undefined) : undefined} />
      <Feedback loading={loading || (!result && !error)} error={error} />
      {!!error && <Action onPress={() => void refresh()}>Thử tải lại</Action>}
      {detail ? <PersonalDetails card={detail} now={now} /> : <>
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
        {result && personalDays(monday, result.cards).map(({ date, cards }, index) => <View key={date} style={s.mobileCard}>
          <Text style={s.strong}>{weekdays[index]}, {displayDay(date)}/{date.slice(0, 4)}{date === today && <Text style={s.today}> · Hôm nay</Text>}</Text>
          {cards.length === 0 ? <Text style={s.muted}>Không có lịch.</Text> : <View style={s.row}>
            {cards.map((card) => <Pressable key={card.row.id} accessibilityRole="button"
              accessibilityLabel={`Chi tiết ${card.row.shift_name_snapshot} lúc ${formatClock(card.row.scheduled_start_at)}`}
              style={[s.personalShift, card.row.status === 'CANCELLED' && s.cancelled]} onPress={() => select(card.row.id)}>
              <ShiftContent card={card} now={now} />
            </Pressable>)}
          </View>}
        </View>)}
      </>}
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

export function PersonalDashboardSchedule({ uid }: { uid: string }) {
  const now = useScheduleClock();
  const date = businessDate(new Date(now));
  const load = useCallback(async () => ({ date, cards: await listPersonalSummary(uid, date) }), [date, uid]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const result = data?.date === date ? personalSummary(data.cards, date, now) : undefined;
  return <View style={s.mobileCard}>
    <Link href="./my-schedule" style={s.accent}>Lịch làm việc cá nhân</Link>
    <Text style={s.strong}>Lịch hôm nay · {displayDay(date)}/{date.slice(0, 4)}</Text>
    <Feedback loading={loading || (!result && !error)} error={error} />
    {result && <>
      {result.today.length === 0 && <Text style={s.muted}>Không có lịch hôm nay.</Text>}
      {result.today.map((card) => <View key={card.row.id} style={s.schedule}>
        <ShiftContent card={card} now={now} />
      </View>)}
      <Text style={s.strong}>Khung giờ ca hiện tại</Text>
      {result.current ? <ShiftContent card={result.current} now={now} /> : <Text style={s.muted}>Không có ca trong khung giờ hiện tại.</Text>}
      <Text style={s.strong}>Ca tiếp theo</Text>
      {result.next ? <ShiftContent card={result.next} now={now} /> : <Text style={s.muted}>Không có ca sắp tới.</Text>}
    </>}
    <Action disabled={loading} onPress={() => void refresh()}>Làm mới lịch cá nhân</Action>
  </View>;
}
