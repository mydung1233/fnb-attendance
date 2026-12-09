import { useCallback, useState } from 'react';
import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { ProtectedScreen } from '@/src/phase2/access';
import { listEmployees } from '@/src/phase2/service';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { attendanceRoles } from '@/src/phase4/checkIn';
import { readEnrollmentStatus } from '@/src/phase4/enrollmentService';
import { hrm as s } from '@/src/styles/hrm.styles';
import { Avatar, HrmPage, Icon, type IconName } from './UI';
import { roleNames } from './taskNavigation';

const sections = ['Cá nhân', 'Công việc', 'Lịch sử'] as const;
function Setting({ icon, label, value, href }: { icon: IconName; label: string; value?: string; href?: Href }) {
  const body = <><View style={s.iconTile}><Icon name={icon} /></View><View style={s.grow}>
    <Text style={s.subtitle}>{label}</Text>{!!value && <Text style={s.muted}>{value}</Text>}
  </View>{href && <Icon name="chevron-forward" size={17} />}</>;
  return href ? <Pressable accessibilityRole="button" onPress={() => router.push(href)} style={[s.card, s.clickable]}>{body}</Pressable>
    : <View style={[s.card, s.clickable]}>{body}</View>;
}
function Account({ uid, name, email, role, personal }: { uid: string; name: string; email: string; role: AppRole; personal: boolean }) {
  const { signOut } = useSession();
  const [tab, setTab] = useState<(typeof sections)[number]>('Cá nhân');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canEnroll = attendanceRoles.includes(role);
  const { data, loading, error: loadError, refresh } = useFocusedScheduleData(useCallback(async () => {
    if (personal) {
      const result = await listEmployees({ userId: uid });
      if (result.error) throw result.error;
      return { employee: result.data?.[0], face: null };
    }
    return { employee: undefined, face: canEnroll ? await readEnrollmentStatus(new AbortController().signal).catch(() => null) : null };
  }, [uid, canEnroll, personal]));
  const employee = data?.employee;
  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await signOut();
      if (result.error) setError('Không thể đăng xuất. Vui lòng thử lại.');
      else router.replace('/login');
    } finally { setBusy(false); }
  }
  return <HrmPage title={personal ? 'Hồ sơ cá nhân' : 'Tài khoản'} root={!personal}>
    <View style={[s.card, s.clickable]}><Avatar name={name} /><View style={s.grow}>
      <Text style={s.subtitle}>{name}</Text><Text style={s.muted}>{email}</Text><Text style={s.pill}>{roleNames[role]}</Text>
    </View></View>
    <Feedback loading={loading || busy} error={loadError || error} />
    {!!loadError && <Action disabled={loading} onPress={() => void refresh()}>Thử tải lại</Action>}
    {personal ? <>
      <View style={s.wrap}>{sections.map(label => <Action key={label} kind={tab === label ? 'primary' : 'secondary'} onPress={() => setTab(label)}>{label}</Action>)}</View>
      {tab === 'Cá nhân' && <Setting icon="mail-outline" label="Email đăng nhập" value={email} />}
      {tab === 'Công việc' && (employee ? <>
        <Setting icon="id-card-outline" label={employee.employee_code} value={employee.employment_type === 'FULL_TIME' ? 'Toàn thời gian' : 'Bán thời gian'} />
        <Setting icon="business-outline" label="Chi nhánh" value={employee.branch_name ?? 'Chưa được phân công'} />
        <Setting icon="layers-outline" label="Bộ phận" value={employee.department_name ?? 'Chưa phân bộ phận'} />
        <Setting icon="calendar-outline" label="Ngày bắt đầu" value={employee.start_date} />
      </> : !loading && !loadError && <View style={s.card}><Text style={s.muted}>Chưa có hồ sơ công việc khả dụng.</Text></View>)}
      {tab === 'Lịch sử' && <Setting icon="time-outline" label="Lịch sử chấm công" href="/attendance-history" />}
    </> : <>
      <Text style={s.subtitle}>Hồ sơ và bảo mật</Text>
      <Setting icon="id-card-outline" label="Hồ sơ cá nhân" href="/personal-profile" />
      <Setting icon="shield-checkmark-outline" label="Bảo mật tài khoản" value={'Đăng nhập bằng email · ' + email} />
      {canEnroll && <Setting icon="scan-outline" label="Đăng ký khuôn mặt" href="/face-enrollment"
        value={data?.face === 'ACTIVE' ? 'Đã đăng ký' : data?.face === 'NOT_ENROLLED' ? 'Chưa đăng ký' : 'Xem trạng thái và quản lý'} />}
      <Text style={s.subtitle}>Ứng dụng</Text>
      <Setting icon="notifications-outline" label="Thông báo" href="/notifications" />
      {role !== 'ADMIN' && <Setting icon="notifications-outline" label="Cài đặt thông báo" href="/notification-settings" />}
      <Setting icon="information-circle-outline" label="Phiên bản" value={Constants.expoConfig?.version ?? 'Không rõ'} />
      <Action kind="danger" disabled={busy} onPress={() => void logout()}>Đăng xuất</Action>
    </>}
  </HrmPage>;
}
export function AccountScreen({ personal = false }: { personal?: boolean }) {
  const { profile, session } = useSession();
  return <ProtectedScreen>{profile && session?.user.id === profile.id && <Account key={profile.id}
    uid={profile.id} name={profile.full_name || session.user.email || 'Tài khoản'} email={session.user.email ?? ''}
    role={profile.role} personal={personal} />}</ProtectedScreen>;
}
