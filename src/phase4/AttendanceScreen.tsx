import { useCallback, useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { BUSINESS_TIMEZONE, businessDate, formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { attendanceStyles as s } from '@/src/styles/attendance.styles';
import { AttendanceAccess } from './AttendanceAccess';
import {
  attendanceAvailability, isOvernight, selectAttendanceShift,
} from './checkIn';
import { readCheckInScreen } from './checkInService';
import { formatAttendanceTime, stateLabels } from './history';
import { FaceVerification } from './FaceVerification';

const liveClock = new Intl.DateTimeFormat('vi-VN', {
  timeZone: BUSINESS_TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function VietnamClock() {
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setTime(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  return <Text style={s.body}>Giờ Việt Nam · {liveClock.format(time)}</Text>;
}

function Attendance({ uid, initialScheduleId }: { uid: string; initialScheduleId?: string }) {
  const now = useScheduleClock();
  const date = businessDate(new Date(now));
  const load = useCallback(async () => ({ date, ...await readCheckInScreen(uid, date, initialScheduleId) }), [uid, date, initialScheduleId]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const [selectedId, select] = useState(initialScheduleId ?? '');
  const result = data?.date === date ? data : undefined;
  const choices = result?.choices ?? [];
  const selected = selectedId ? choices.find(choice => choice.id === selectedId) : selectAttendanceShift(choices, '', now);
  const availability = selected && result ? attendanceAvailability(selected, choices, result.scope, now) : undefined;
  const busy = loading || (!result && !error);
  const branchName = selected?.branch?.name ?? (selected ? 'Chi nhánh · ' + selected.branchId.slice(0, 8) : '');

  return <SafeAreaView style={s.safe}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <ScheduleHeader title="Chấm công vào / ra" />
      <VietnamClock />
      <View style={s.notice}>
        <Text style={s.title}>Chấm công MVP · mức đảm bảo giới hạn</Text>
        <Text style={s.body}>Bắt buộc GPS, Public IPv4 do thiết bị báo cáo, FaceNet512 và liveness/FasNet. Chế độ IPv4 xác minh từ máy chủ đang tắt.</Text>
      </View>
      <View style={s.actions}>
        <Action disabled={busy} onPress={() => void refresh()}>{error ? 'Thử tải lại' : 'Làm mới'}</Action>
        <Action onPress={() => router.push('./attendance-demo')}>Mở bản mô phỏng</Action>
      </View>
      <Feedback loading={busy} error={error} />
      <View style={s.layout}>
        <View style={s.column}>
          {result && !selected && <View style={s.card}>
            <Text style={s.title}>{selectedId ? 'Ca đã chọn không còn khả dụng' : 'Chưa có ca làm để hiển thị'}</Text>
            <Text style={s.muted}>Chỉ hiển thị ca cá nhân và phiên đang mở theo quyền truy cập hiện tại.</Text>
          </View>}
          {choices.length > 0 && <Choices label="Ca làm cá nhân" selected={selected ? [selected.id] : []} onSelect={select}
              options={choices.map(({ id, schedule, session }) => ({
                id, label: schedule
                  ? schedule.shift_name_snapshot + ' · ' + formatInstant(schedule.scheduled_start_at)
                  : 'Phiên đang mở · ' + formatAttendanceTime(session?.checked_in_at ?? null),
              }))} />}
          {selected && <>
            <View style={s.card}>
              <Text style={s.title}>{selected.schedule?.shift_name_snapshot ?? 'Không xem được tên ca'}</Text>
              <Text style={s.body}>{branchName}</Text>
              <Text style={s.muted}>{selected.schedule
                ? formatInstant(selected.schedule.scheduled_start_at) + ' – ' + formatInstant(selected.schedule.scheduled_end_at)
                  + (isOvernight(selected.schedule) ? ' · Ca qua đêm' : '')
                : 'Không xem được giờ theo lịch ca.'}</Text>
              <Text style={s.body}>{selected.session ? stateLabels[selected.session.state] : 'Chưa thấy bản ghi theo quyền hiện tại'}</Text>
              <Text style={s.body}>Giờ vào ghi nhận: {formatAttendanceTime(selected.session?.checked_in_at ?? null)}</Text>
              <Text style={s.body}>Giờ ra ghi nhận: {formatAttendanceTime(selected.session?.checked_out_at ?? null)}</Text>
            </View>
          </>}
          <View style={s.card}>
            <Text style={s.title}>Khung giờ tham khảo</Text>
            {availability && <>
              <Text style={s.body}>Vào · {availability.checkIn}</Text>
              <Text style={s.body}>Ra · {availability.checkOut}</Text>
            </>}
          </View>
        </View>
        <View style={s.column}>
          <FaceVerification key={`face-${selected?.id ?? 'no-shift'}`} mvp
            scheduleId={selected?.schedule?.status === 'SCHEDULED' ? selected.schedule.id : undefined}
            onAttendance={() => void refresh()} />
        </View>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

export function AttendanceScreen() {
  const { scheduleId } = useLocalSearchParams<{ scheduleId?: string }>();
  const initial = typeof scheduleId === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(scheduleId)
    ? scheduleId : undefined;
  return <AttendanceAccess>{(uid, key) => <Attendance key={key + (initial ?? '')} uid={uid} initialScheduleId={initial} />}</AttendanceAccess>;
}
