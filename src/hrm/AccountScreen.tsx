import { useCallback, useState } from 'react';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import {
  changeOwnPassword,
  extractAvatarUrl,
  prepareAvatarImage,
  removeUserAvatar,
  uploadUserAvatar,
  validatePasswordChange,
} from '@/src/auth/accountService';
import type { AppRole } from '@/src/auth/rbac';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { ProtectedScreen } from '@/src/phase2/access';
import { listEmployees } from '@/src/phase2/service';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { attendanceRoles } from '@/src/phase4/checkIn';
import { readEnrollmentStatus } from '@/src/phase4/enrollmentService';
import { hrm as s } from '@/src/styles/hrm.styles';
import { theme } from '@/src/styles/theme';
import { Avatar, HrmPage, Icon, type IconName } from './UI';
import { roleNames } from './taskNavigation';

const sections = ['Cá nhân', 'Công việc', 'Lịch sử'] as const;

function Setting({ icon, label, value, href, onPress }: {
  icon: IconName; label: string; value?: string; href?: Href; onPress?: () => void;
}) {
  const body = <><View style={s.iconTile}><Icon name={icon} /></View><View style={s.grow}>
    <Text style={s.subtitle}>{label}</Text>{!!value && <Text style={s.muted}>{value}</Text>}
  </View>{(href || onPress) && <Icon name="chevron-forward" size={17} />}</>;
  if (href || onPress) {
    return <Pressable accessibilityRole="button" onPress={onPress ?? (() => href && router.push(href))} style={[s.card, s.clickable]}>{body}</Pressable>;
  }
  return <View style={[s.card, s.clickable]}>{body}</View>;
}

function PasswordChangeCard({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function submit() {
    if (busy) return;
    setError('');
    setSuccess('');
    const invalid = validatePasswordChange(currentPassword, nextPassword, confirmPassword);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    try {
      await changeOwnPassword(email, currentPassword, nextPassword);
      setCurrentPassword('');
      setNextPassword('');
      setConfirmPassword('');
      setSuccess('Đã đổi mật khẩu thành công.');
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể đổi mật khẩu. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Setting icon="key-outline" label="Đổi mật khẩu" value={open ? 'Thu gọn biểu mẫu' : 'Cập nhật mật khẩu đăng nhập'}
      onPress={() => { setOpen(!open); setError(''); setSuccess(''); }} />
    {!!success && !open && <Feedback success={success} />}
    {open && <View style={s.card}>
      <View style={s.fieldGroup}>
        <Text style={s.fieldLabel}>Mật khẩu hiện tại</Text>
        <TextInput accessibilityLabel="Mật khẩu hiện tại" secureTextEntry value={currentPassword}
          onChangeText={setCurrentPassword} placeholder="Nhập mật khẩu hiện tại"
          placeholderTextColor={theme.colors.placeholder} style={s.input} editable={!busy} />
      </View>
      <View style={s.fieldGroup}>
        <Text style={s.fieldLabel}>Mật khẩu mới</Text>
        <TextInput accessibilityLabel="Mật khẩu mới" secureTextEntry value={nextPassword}
          onChangeText={setNextPassword} placeholder="Ít nhất 8 ký tự gồm chữ và số"
          placeholderTextColor={theme.colors.placeholder} style={s.input} editable={!busy} />
      </View>
      <View style={s.fieldGroup}>
        <Text style={s.fieldLabel}>Xác nhận mật khẩu mới</Text>
        <TextInput accessibilityLabel="Xác nhận mật khẩu mới" secureTextEntry value={confirmPassword}
          onChangeText={setConfirmPassword} placeholder="Nhập lại mật khẩu mới"
          placeholderTextColor={theme.colors.placeholder} style={s.input} editable={!busy}
          onSubmitEditing={() => void submit()} />
      </View>
      <Feedback loading={busy} error={error} success={success} />
      <View style={s.row}>
        <Action kind="primary" disabled={busy} onPress={() => void submit()}>Cập nhật mật khẩu</Action>
        <Action disabled={busy} onPress={() => { setOpen(false); setError(''); }}>Hủy</Action>
      </View>
    </View>}
  </>;
}

function Account({ uid, name, email, role, personal, avatarUri }: {
  uid: string; name: string; email: string; role: AppRole; personal: boolean; avatarUri?: string;
}) {
  const { signOut } = useSession();
  const [tab, setTab] = useState<(typeof sections)[number]>('Cá nhân');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [previewUri, setPreviewUri] = useState<string>();
  const activeAvatarUri = previewUri ?? avatarUri;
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

  async function pickAvatar() {
    if (avatarBusy) return;
    setError('');
    setSuccess('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled || !result.assets[0]) return;
      setAvatarBusy(true);
      const image = await prepareAvatarImage(result.assets[0]);
      const publicUrl = await uploadUserAvatar(uid, image, activeAvatarUri);
      setPreviewUri(publicUrl);
      setSuccess('Đã cập nhật ảnh đại diện.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể cập nhật ảnh đại diện.');
    } finally {
      setAvatarBusy(false);
    }
  }

  async function clearAvatar() {
    if (avatarBusy || !activeAvatarUri) return;
    setError('');
    setSuccess('');
    setAvatarBusy(true);
    try {
      await removeUserAvatar(uid, activeAvatarUri);
      setPreviewUri('');
      setSuccess('Đã gỡ ảnh đại diện.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể gỡ ảnh đại diện.');
    } finally {
      setAvatarBusy(false);
    }
  }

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
    <View style={s.card}>
      <View style={s.row}>
        <Avatar name={name} uri={activeAvatarUri || undefined} />
        <View style={s.grow}>
          <Text style={s.subtitle}>{name}</Text>
          <Text style={s.muted}>{email}</Text>
          <Text style={s.pill}>{roleNames[role]}</Text>
        </View>
      </View>
      <View style={s.wrap}>
        <Action disabled={avatarBusy || busy} onPress={() => void pickAvatar()}>
          {avatarBusy ? 'Đang tải ảnh…' : 'Chọn ảnh đại diện'}
        </Action>
        {!!activeAvatarUri && <Action kind="danger" disabled={avatarBusy || busy} onPress={() => void clearAvatar()}>Gỡ ảnh</Action>}
      </View>
    </View>
    <Feedback loading={loading || busy || avatarBusy} error={loadError || error} success={success} />
    {!!loadError && <Action disabled={loading} onPress={() => void refresh()}>Thử tải lại</Action>}
    {personal ? <>
      <View style={s.wrap}>{sections.map(label => <Action key={label} kind={tab === label ? 'primary' : 'secondary'} onPress={() => setTab(label)}>{label}</Action>)}</View>
      {tab === 'Cá nhân' && <>
        <Setting icon="mail-outline" label="Email đăng nhập" value={email} />
        <PasswordChangeCard email={email} />
      </>}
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
      <PasswordChangeCard email={email} />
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
    role={profile.role} personal={personal} avatarUri={extractAvatarUrl(session.user)} />}</ProtectedScreen>;
}
