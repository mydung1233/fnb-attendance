import { useCallback, useState } from 'react';
import { Linking, Platform, Switch, Text, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { HrmPage } from '@/src/hrm/UI';
import { ProtectedScreen } from '@/src/phase2/access';
import { useFocusedScheduleData, useSchedulingMutation } from '@/src/phase3/hooks';
import { hrm as s } from '@/src/styles/hrm.styles';
import { theme } from '@/src/styles/theme';
import { permission, pushEnvironmentStatus } from './platform';
import { leadTimes, type Preferences } from './reminders';
import { loadPreferences, savePreferences, scheduleTestReminder } from './service';
import { refreshReminders } from './signals';

const permissions: Record<string, string> = {
  granted: 'Đã cho phép', denied: 'Bị từ chối', undetermined: 'Chưa hỏi', default: 'Chưa hỏi', unsupported: 'Thiết bị hoặc trình duyệt chưa hỗ trợ',
  provisional: 'Được phép gửi thông báo yên lặng',
};

function Settings({ uid }: { uid: string }) {
  const [test, setTest] = useState('');
  const channel = pushEnvironmentStatus();
  const load = useCallback(async () => ({ preferences: await loadPreferences(uid), status: await permission() }), [uid]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const mutation = useSchedulingMutation(refresh);
  const prefs = data?.preferences;
  const update = (patch: Partial<Preferences>) => prefs && void mutation.submit(
    () => savePreferences(uid, { ...prefs, ...patch }), 'Đã lưu cài đặt.');
  return <HrmPage title="Cài đặt thông báo">
    <Feedback loading={loading || mutation.pending} error={error || mutation.error} success={mutation.success} />
    <View style={s.card}>
      <Text style={s.title}>Quyền thông báo · {data ? permissions[data.status] ?? data.status : 'Đang tải'}</Text>
      {data?.status === 'denied' ? <>
        <Text style={s.muted}>Bật thông báo trong cài đặt của thiết bị hoặc quyền của trang web.</Text>
        {Platform.OS !== 'web' && <Action onPress={() => void Linking.openSettings()}>Mở cài đặt thiết bị</Action>}
      </> : data && !['granted', 'unsupported', 'provisional'].includes(data.status) && <Action onPress={() => {
        void permission(true).then(() => { refreshReminders(); return refresh(); }).catch(() => setTest('Không thể yêu cầu quyền thông báo.'));
      }}>Cho phép thông báo</Action>}
    </View>
    <View style={s.card}>
      <Text style={s.title}>Kênh gửi thông báo</Text>
      <Text style={s.subtitle}>{channel.label}</Text>
      <Text style={s.muted}>{channel.detail}</Text>
    </View>
    {prefs && <View style={s.card}>
      <View style={s.row}>
        <Text style={s.grow}>Nhắc nhở ca làm việc</Text>
        <Switch accessibilityLabel="Nhắc nhở ca làm việc" value={prefs.enabled} disabled={mutation.pending}
          trackColor={{ true: theme.colors.action }} onValueChange={enabled => update({ enabled })} />
      </View>
      <Choices label="Nhắc trước giờ làm" options={leadTimes.map(lead => ({ id: String(lead), label: `${lead} phút` }))}
        selected={[String(prefs.lead)]} onSelect={id => { if (!mutation.pending) update({ lead: Number(id) as Preferences['lead'] }); }} />
      <View style={s.row}>
        <Text style={s.grow}>Nhắc lại trước ca 5 phút</Text>
        <Switch accessibilityLabel="Nhắc lại trước ca 5 phút" value={prefs.repeat} disabled={mutation.pending}
          trackColor={{ true: theme.colors.action }} onValueChange={repeat => update({ repeat })} />
      </View>
      <View style={s.row}>
        <Text style={s.grow}>Thông báo khi có lịch làm việc mới hoặc thay đổi ca</Text>
        <Switch accessibilityLabel="Thông báo khi có lịch làm việc mới hoặc thay đổi ca" value={prefs.changes}
          disabled={mutation.pending} trackColor={{ true: theme.colors.action }} onValueChange={changes => update({ changes })} />
      </View>
    </View>}
    {__DEV__ && <Action onPress={() => {
      void scheduleTestReminder(uid)?.then(() => setTest('Đã đặt thông báo thử sau 10 giây.'))
        .catch(() => setTest('Không thể đặt thông báo thử. Kiểm tra quyền thông báo.'));
    }}>Thử thông báo sau 10 giây</Action>}
    {!!test && <Text style={s.muted}>{test}</Text>}
  </HrmPage>;
}

export function NotificationSettingsScreen() {
  const { profile } = useSession();
  return <ProtectedScreen roles={['EMPLOYEE', 'MANAGER']}>
    {profile && <Settings key={profile.id} uid={profile.id} />}
  </ProtectedScreen>;
}
