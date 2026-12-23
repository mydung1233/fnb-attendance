import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Action, Choices, Feedback, Field } from '@/src/components/scheduling/Workspace';
import { HrmPage } from '@/src/hrm/UI';
import { ProtectedScreen } from '@/src/phase2/access';
import { getAvailabilitySettings, saveAvailabilitySettings } from '@/src/phase3/availability';
import { formatCalendarDate } from '@/src/phase3/dates';
import { useFocusedScheduleData, useSchedulingMutation } from '@/src/phase3/hooks';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';

const weekdays = [
  { id: '1', label: 'Thứ Hai' },
  { id: '2', label: 'Thứ Ba' },
  { id: '3', label: 'Thứ Tư' },
  { id: '4', label: 'Thứ Năm' },
  { id: '5', label: 'Thứ Sáu' },
  { id: '6', label: 'Thứ Bảy' },
  { id: '7', label: 'Chủ nhật' },
];
const weekdayName = (day: number) => weekdays.find(({ id }) => id === String(day))?.label ?? 'Không xác định';

function Settings() {
  const load = useCallback(() => getAvailabilitySettings(), []);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const mutation = useSchedulingMutation(refresh);
  const [weekday, setWeekday] = useState('');
  const [time, setTime] = useState('');
  const [validation, setValidation] = useState('');
  useEffect(() => {
    if (data) {
      setWeekday(String(data.pending_weekday ?? data.active_weekday));
      setTime((data.pending_time ?? data.active_time).slice(0, 5));
    }
  }, [data]);
  const selectedWeekday = weekday || String(data?.pending_weekday ?? data?.active_weekday ?? 7);
  const selectedTime = time || (data?.pending_time ?? data?.active_time ?? '12:00:00').slice(0, 5);
  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(selectedTime);

  async function save() {
    if (!data || mutation.pending) return;
    if (!validTime) {
      setValidation('Nhập giờ theo định dạng 24 giờ HH:mm.');
      return;
    }
    setValidation('');
    await mutation.submit(
      () => saveAvailabilitySettings(Number(selectedWeekday), selectedTime),
      'Đã lên lịch áp dụng cấu hình từ kỳ đăng ký tiếp theo.',
    );
  }

  return <HrmPage title="Cấu hình lịch rảnh">
    <Feedback loading={loading || mutation.pending} error={error || mutation.error || validation} success={mutation.success} />
    {data && <>
      <View style={s.card}>
        <Text style={s.strong}>Đang áp dụng</Text>
        <Text style={s.body}>
          Đóng đăng ký vào {weekdayName(data.active_weekday)} lúc {data.active_time.slice(0, 5)} · Asia/Ho_Chi_Minh
        </Text>
        <Text style={s.muted}>Áp dụng từ tuần đăng ký bắt đầu {formatCalendarDate(data.active_from_week)}.</Text>
        {data.pending_from_week && data.pending_weekday !== null && data.pending_time && <Text style={s.muted}>
          Cấu hình kế tiếp đã lên lịch: {weekdayName(data.pending_weekday)} lúc {data.pending_time.slice(0, 5)},
          áp dụng từ {formatCalendarDate(data.pending_from_week)}.
        </Text>}
      </View>
      <View style={s.card}>
        <Text style={s.strong}>Thay đổi hạn đăng ký</Text>
        <Text style={s.muted}>
          Thay đổi chỉ áp dụng từ tuần đăng ký tiếp theo ({formatCalendarDate(data.next_registration_week)}), không đổi hạn đang mở.
        </Text>
        <Choices label="Ngày đóng đăng ký" options={weekdays} selected={[selectedWeekday]} onSelect={value => {
          setWeekday(value);
          mutation.clear();
          setValidation('');
        }} />
        <Field label="Giờ đóng (HH:mm, giờ Việt Nam)" value={selectedTime} placeholder="12:00" onChange={value => {
          setTime(value);
          mutation.clear();
          setValidation('');
        }} />
        <Action kind="primary" disabled={loading || mutation.pending} onPress={() => void save()}>
          Lưu cấu hình kỳ tiếp theo
        </Action>
      </View>
    </>}
    {!!(error || mutation.error) && <Action disabled={loading || mutation.pending} onPress={() => {
      mutation.clear();
      void refresh();
    }}>Tải lại cấu hình</Action>}
  </HrmPage>;
}

export function AvailabilitySettingsScreen() {
  return <ProtectedScreen roles={['ADMIN']}><Settings /></ProtectedScreen>;
}
