import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action } from '@/src/components/scheduling/Workspace';
import { formatInstant } from '@/src/phase3/dates';
import { attendanceStyles as s } from '@/src/styles/attendance.styles';
import { AttendanceAccess } from './AttendanceAccess';
import { advanceDemo, demoShift, initialDemo, recordDemo } from './attendanceDemo';
import { verificationFactors, verificationLabels } from './checkIn';
import { formatAttendanceTime } from './history';

function Demo() {
  const [demo, setDemo] = useState(initialDemo);
  const ready = demo.step === verificationFactors.length;
  const finished = Boolean(demo.checkOut);
  const action = demo.checkIn ? 'chấm công ra' : 'chấm công vào';

  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.content}>
      <ScheduleHeader title="Mô phỏng chấm công" />
      <View style={s.demoNotice}>
        <Text style={s.title}>CHẾ ĐỘ MÔ PHỎNG</Text>
        <Text style={s.body}>Dùng ca mẫu và các bước giả lập. Kết quả chỉ hiện tại đây, không lưu vào lịch sử chấm công.</Text>
      </View>
      <View style={s.card}>
        <Text style={s.title}>{demoShift.name} · {demoShift.branch}</Text>
        <Text style={s.body}>{formatInstant(demoShift.start)} – {formatInstant(demoShift.end)} · Ca qua đêm</Text>
        <Text style={s.body}>Giờ vào mô phỏng: {formatAttendanceTime(demo.checkIn)}</Text>
        <Text style={s.body}>Giờ ra mô phỏng: {formatAttendanceTime(demo.checkOut)}</Text>
      </View>
      <View style={s.card}>
        <Text accessibilityLiveRegion="polite" style={s.title}>{finished
          ? 'Đã hoàn tất ca mô phỏng'
          : 'Tiến độ ' + action + ' mô phỏng · ' + demo.step + '/' + verificationFactors.length}</Text>
        {!finished && verificationFactors.map((factor, index) => <Text key={factor} style={s.body}>
          {verificationLabels[factor]} · {index < demo.step ? 'Đã mô phỏng' : 'Chưa mô phỏng'}
        </Text>)}
        <View style={s.actions}>
          {!finished && <>
            <Action disabled={ready} onPress={() => setDemo(advanceDemo)}>Mô phỏng bước tiếp theo</Action>
            <Action kind="primary" disabled={!ready} onPress={() => setDemo(recordDemo)}>
              {'Ghi ' + action + ' mô phỏng'}
            </Action>
          </>}
          <Action onPress={() => setDemo(initialDemo)}>Bắt đầu lại</Action>
        </View>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

export function AttendanceDemoScreen() {
  return <AttendanceAccess>{(_uid, key) => <Demo key={key} />}</AttendanceAccess>;
}
