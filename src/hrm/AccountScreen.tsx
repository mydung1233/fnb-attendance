import { useCallback, useState } from 'react';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { useContentWidth } from './DashboardUI';
import { Avatar, Icon, type IconName } from './UI';
import { PersonalProfile, PasswordSummary, PhotoMenu } from './PersonalProfile';
import { roleNames } from './taskNavigation';

const c = theme.colors;

function Setting({ icon, label, value, href, onPress, expanded }: {
  icon: IconName; label: string; value?: string; href?: Href; onPress?: () => void; expanded?: boolean;
}) {
  const body = <>
    <Icon name={icon} size={19} color={c.muted} />
    <View style={s.grow}>
      <Text style={a.label}>{label}</Text>
      {!!value && <Text style={a.detail}>{value}</Text>}
    </View>
    {(href || onPress) && <Icon name={expanded ? 'chevron-up' : 'chevron-forward'} size={16} color={c.muted} />}
  </>;
  if (!href && !onPress) return <View style={a.row}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded }}
    onPress={onPress ?? (() => href && router.push(href))}
    style={({ hovered, pressed }) => [a.row, (hovered || pressed) && a.hover]}>{body}</Pressable>;
}

function PasswordChangeCard({ email, personal }: { email: string; personal?: boolean }) {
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

  const toggle = () => { setOpen(!open); setError(''); setSuccess(''); };
  return <>
    {personal ? <PasswordSummary open={open} disabled={busy} toggle={toggle} /> :
      <Setting icon="key-outline" label="Đổi mật khẩu" expanded={open} onPress={toggle} />}
    {!!success && !open && <Feedback success={success} />}
    {open && <View style={personal ? { gap: 12 } : a.form}>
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
      <View style={s.wrap}>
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
  const width = useContentWidth();
  const desktop = Platform.OS === 'web' && width >= 720;
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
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
      await uploadUserAvatar(uid, image, avatarUri);
      setSuccess('Đã cập nhật ảnh đại diện.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể cập nhật ảnh đại diện.');
    } finally {
      setAvatarBusy(false);
    }
  }

  async function clearAvatar() {
    if (avatarBusy || !avatarUri) return;
    setError('');
    setSuccess('');
    setAvatarBusy(true);
    try {
      await removeUserAvatar(uid, avatarUri);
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

  if (personal) return <PersonalProfile name={name} email={email} role={roleNames[role]} uri={avatarUri}
    employee={employee} loading={loading} loadError={loadError} avatarBusy={avatarBusy}
    pick={pickAvatar} remove={clearAvatar} retry={refresh} error={error} success={success}
    security={<PasswordChangeCard email={email} personal />} />;

  const photoDisabled = avatarBusy || busy;
  const camera = <Pressable accessibilityRole="button" accessibilityLabel="Đổi ảnh đại diện" hitSlop={desktop ? 0 : 8}
    disabled={photoDisabled} accessibilityState={{ disabled: photoDisabled }}
    style={({ hovered, pressed }) => [desktop ? a.change : a.camera, (hovered || pressed) && a.hover]}
    onPress={() => void pickAvatar()}>
    <Icon name="camera-outline" size={desktop ? 19 : 16} color={photoDisabled ? c.disabled : c.action} />
    {desktop && <Text style={a.changeText}>{avatarBusy ? 'Đang tải ảnh…' : 'Đổi ảnh'}</Text>}
  </Pressable>;

  return <SafeAreaView edges={['top']} style={s.shell}>
    <KeyboardAvoidingView style={s.shell} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
      <ScrollView contentContainerStyle={[a.page, desktop && a.desktop]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={a.title}>Tài khoản</Text>
        <View style={[a.card, a.identity, desktop && { padding: 18, gap: 16 }]}>
          <View>
            <Avatar name={name} uri={avatarUri} size={desktop ? 60 : 52} />
            {!desktop && camera}
          </View>
          <View style={[s.grow, { gap: 2 }]}>
            <Text style={[a.name, desktop && { fontSize: 19 }]}>{name}</Text>
            {!desktop && <Text style={a.detail}>{email}</Text>}
            {!desktop && <Text style={a.label}>{roleNames[role]}</Text>}
          </View>
          {desktop && <>
            <Text style={[a.detail, { flex: 1.3, minWidth: 0 }]}>{email}</Text>
            <Text style={a.label}>{roleNames[role]}</Text>
            {camera}
          </>}
          {!!avatarUri && <PhotoMenu disabled={photoDisabled} remove={clearAvatar} />}
        </View>
        <Feedback loading={loading || busy || avatarBusy} error={loadError || error} success={success} />
        {!!loadError && <Action disabled={loading} onPress={() => void refresh()}>Thử tải lại</Action>}
        <View style={desktop ? a.columns : a.stack}>
          <View style={[a.card, desktop && s.grow]}>
            <Text accessibilityRole="header" style={a.heading}>Hồ sơ và bảo mật</Text>
            <Setting icon="id-card-outline" label="Hồ sơ cá nhân" href="/personal-profile" />
            <Setting icon="mail-outline" label="Email đăng nhập" value={email} />
            <PasswordChangeCard email={email} />
            {canEnroll && <Setting icon="scan-outline" label="Đăng ký khuôn mặt" href="/face-enrollment"
              value={data?.face === 'ACTIVE' ? 'Đã đăng ký'
                : data?.face === 'PENDING' ? 'Chờ Admin duyệt'
                  : data?.face === 'REJECTED' ? 'Cần đăng ký lại'
                    : data?.face === 'NOT_ENROLLED' ? 'Chưa đăng ký' : 'Xem trạng thái và quản lý'} />}
          </View>
          <View style={[a.card, desktop && s.grow]}>
            <Text accessibilityRole="header" style={a.heading}>Ứng dụng</Text>
            <Setting icon="notifications-outline" label="Thông báo" href="/notifications" />
            {role !== 'ADMIN' && <Setting icon="options-outline" label="Cài đặt thông báo" href="/notification-settings" />}
            <Setting icon="information-circle-outline" label="Phiên bản" value={Constants.expoConfig?.version ?? 'Không rõ'} />
          </View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Đăng xuất" disabled={busy}
          style={({ hovered, pressed }) => [a.logout, (hovered || pressed) && { backgroundColor: c.dangerSoft }]}
          onPress={() => void logout()}>
          <Icon name="log-out-outline" size={18} color={c.dangerText} />
          <Text style={a.logoutText}>Đăng xuất</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function AccountScreen({ personal = false }: { personal?: boolean }) {
  const { profile, session } = useSession();
  return <ProtectedScreen>{profile && session?.user.id === profile.id && <Account key={profile.id}
    uid={profile.id} name={profile.full_name || session.user.email || 'Tài khoản'} email={session.user.email ?? ''}
    role={profile.role} personal={personal} avatarUri={extractAvatarUrl(session.user)} />}</ProtectedScreen>;
}

const a = StyleSheet.create({
  page: { padding: 14, paddingBottom: 28, gap: 12, alignSelf: 'center', width: '100%', maxWidth: 1080 },
  desktop: { padding: 22, gap: 16 },
  title: { fontSize: 22, fontWeight: '700', color: c.ink },
  card: { backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 10, overflow: 'hidden' },
  identity: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 },
  name: { fontSize: 17, fontWeight: '600', color: c.ink },
  label: { color: c.ink, fontSize: 14, lineHeight: 21, fontWeight: '500' },
  detail: { color: c.muted, fontSize: 14, lineHeight: 20 },
  change: { minHeight: 40, flexDirection: 'row', gap: 7, alignItems: 'center', paddingHorizontal: 12,
    borderWidth: 1, borderRadius: 8, borderColor: c.borderStrong },
  changeText: { color: c.action, fontWeight: '600', fontSize: 14 },
  camera: { position: 'absolute', bottom: 0, right: 0, width: 28, height: 28, borderRadius: 14,
    backgroundColor: c.white, borderColor: c.border, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  stack: { gap: 12 },
  heading: { color: c.ink, fontSize: 16, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 14 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 11, paddingHorizontal: 16,
    minHeight: 50, borderTopWidth: 1, borderColor: c.border },
  hover: { backgroundColor: c.surfaceSubtle },
  form: { gap: 10, paddingHorizontal: 16, paddingBottom: 14 },
  logout: { alignSelf: 'flex-end', minHeight: 44, paddingHorizontal: 16, borderRadius: 8, gap: 8, flexDirection: 'row',
    alignItems: 'center', borderWidth: 1, borderColor: c.dangerBorder, backgroundColor: c.white },
  logoutText: { fontWeight: '600', fontSize: 14, color: c.dangerText },
});
