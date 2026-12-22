import { formatCalendarDate } from '@/src/phase3/dates';
import { useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import { isDesktopWeb } from '@/src/styles/workspace.styles';
import { theme } from '@/src/styles/theme';
import { useContentWidth } from './DashboardUI';
import { Avatar, Icon } from './UI';

const c = theme.colors;
const tabs = ['Cá nhân', 'Công việc', 'Lịch sử'] as const;

type Props = {
  name: string; email: string; role: string; uri?: string; employee?: EmployeeDirectoryRow;
  loading: boolean; avatarBusy: boolean; loadError?: string; error: string; success: string;
  pick: () => void; remove: () => void; retry: () => void; security: ReactNode;
};

function Field({ label, value }: { label: string; value: string }) {
  return <View style={s.field}>
    <Text style={s.label}>{label}</Text>
    <Text style={s.value}>{value}</Text>
  </View>;
}

export function PasswordSummary({ open, disabled, toggle }: { open: boolean; disabled: boolean; toggle: () => void }) {
  return <>
    {!open && <Field label="Mật khẩu" value="••••••••" />}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open, disabled }} disabled={disabled}
      style={({ hovered, pressed }) => [s.button, (hovered || pressed) && s.hover]} onPress={toggle}>
      <Icon name="key-outline" size={17} />
      <Text style={s.action}>{open ? 'Thu gọn biểu mẫu' : 'Đổi mật khẩu'}</Text>
    </Pressable>
  </>;
}

export function PhotoMenu({ remove, disabled }: { remove: () => void; disabled: boolean }) {
  const [step, setStep] = useState<'menu' | 'confirm'>();
  const close = () => setStep(undefined);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Tùy chọn ảnh đại diện" disabled={disabled}
      style={s.more} onPress={() => setStep('menu')}>
      <Icon name="ellipsis-horizontal" size={20} color={c.muted} />
    </Pressable>
    {step && <Modal transparent visible onRequestClose={close}>
      <SafeAreaView style={s.overlay}>
        <Pressable accessibilityLabel="Đóng" accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={close} />
        <View accessibilityViewIsModal style={[s.card, s.dialog]}>
          <Text accessibilityRole="header" style={s.heading}>{step === 'menu' ? 'Ảnh đại diện' : 'Gỡ ảnh đại diện?'}</Text>
          {step === 'menu' ? <Pressable accessibilityRole="button" style={s.row} onPress={() => setStep('confirm')}>
            <Icon name="trash-outline" size={18} color={c.dangerText} />
            <Text style={[s.action, { color: c.dangerText }]}>Gỡ ảnh</Text>
          </Pressable> : <Text style={s.label}>Ảnh hiện tại sẽ được thay bằng chữ cái đầu của tên tài khoản.</Text>}
          <View style={s.actions}>
            <Action onPress={close}>Hủy</Action>
            {step === 'confirm' && <Action kind="danger" disabled={disabled} onPress={() => { close(); remove(); }}>Xác nhận gỡ</Action>}
          </View>
        </View>
      </SafeAreaView>
    </Modal>}
  </>;
}

export function PersonalProfile({ name, email, role, uri, employee, loading, loadError, avatarBusy,
  pick, remove, retry, error, success, security }: Props) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Cá nhân');
  const desktop = useContentWidth() >= 760;
  const { width } = useWindowDimensions();
  const shellHeader = isDesktopWeb(width);
  const controls = <View style={s.actions}>
    <Pressable accessibilityRole="button" disabled={avatarBusy} accessibilityState={{ disabled: avatarBusy }}
      style={({ hovered, pressed }) => [s.button, (hovered || pressed) && s.hover]} onPress={pick}>
      <Icon name="camera-outline" size={18} />
      <Text style={s.action}>{avatarBusy ? 'Đang tải ảnh…' : 'Đổi ảnh'}</Text>
    </Pressable>
    {!!uri && <PhotoMenu disabled={avatarBusy} remove={remove} />}
  </View>;

  return <SafeAreaView style={s.safe}>
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
      <ScrollView contentContainerStyle={[s.page, desktop && s.desktop]} keyboardShouldPersistTaps="handled">
        {!shellHeader && <ScheduleHeader title="Hồ sơ cá nhân" />}
        <View style={[s.card, desktop && s.profile]}>
          <View style={[s.row, desktop && s.flex]}>
            <Avatar name={name} uri={uri || undefined} size={desktop ? 72 : 56} />
            <View style={[s.flex, { gap: 3 }]}>
              <Text style={[s.name, desktop && { fontSize: 21 }]}>{name}</Text>
              <Text style={s.label}>{email}</Text>
              <Text style={s.role}>{role}</Text>
            </View>
          </View>
          {controls}
        </View>
        <Feedback loading={loading || avatarBusy} error={loadError || error} success={success} />
        {!!loadError && <Action disabled={loading} onPress={retry}>Thử tải lại</Action>}
        <View style={s.tabs}>
          {tabs.map(label => <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: tab === label }}
            style={[s.tab, !desktop && s.flex, tab === label && s.active]} onPress={() => setTab(label)}>
            <Text style={tab === label ? s.action : s.label}>{label}</Text>
          </Pressable>)}
        </View>
        {tab === 'Cá nhân' && <View style={desktop ? s.columns : s.stack}>
          <View style={[s.card, desktop && s.flex]}>
            <Text style={s.heading}>Thông tin tài khoản</Text>
            <Field label="Tên tài khoản" value={name} />
            <Field label="Email đăng nhập" value={email} />
            <Field label="Vai trò" value={role} />
            {!!employee?.phone && <Field label="Số điện thoại" value={employee.phone} />}
          </View>
          <View style={[s.card, desktop && s.flex]}>
            <Text style={s.heading}>Bảo mật tài khoản</Text>
            {security}
          </View>
        </View>}
        {tab === 'Công việc' && (employee || (!loading && !loadError)) && <View style={[s.card, desktop && s.narrow]}>
          <Text style={s.heading}>Thông tin công việc</Text>
          {employee ? <>
            <Field label="Mã nhân viên" value={employee.employee_code} />
            <Field label="Chi nhánh" value={employee.branch_name ?? 'Chưa được phân công'} />
            <Field label="Bộ phận" value={employee.department_name ?? 'Chưa phân bộ phận'} />
            <Field label="Loại hình làm việc" value={employee.employment_type === 'FULL_TIME' ? 'Toàn thời gian' : 'Bán thời gian'} />
            <Field label="Ngày bắt đầu" value={formatCalendarDate(employee.start_date)} />
          </> : <Text style={s.label}>Chưa có hồ sơ công việc khả dụng.</Text>}
        </View>}
        {tab === 'Lịch sử' && <Pressable accessibilityRole="button" style={[s.card, s.row, desktop && s.narrow]}
          onPress={() => router.push('/attendance-history')}>
          <Icon name="time-outline" size={20} />
          <Text style={[s.heading, s.flex]}>Lịch sử chấm công</Text>
          <Icon name="chevron-forward" size={18} color={c.muted} />
        </Pressable>}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1, minWidth: 0 },
  page: { width: '100%', maxWidth: 1100, alignSelf: 'center', padding: 14, paddingBottom: 36, gap: 12 },
  desktop: { padding: 22, gap: 16 },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: 10, backgroundColor: c.white, padding: 16, gap: 12 },
  profile: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20 },
  narrow: { maxWidth: 630 },
  columns: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  stack: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, justifyContent: 'flex-end' },
  name: { color: c.ink, fontSize: 18, fontWeight: '700' },
  role: { color: c.ink, fontSize: 14, fontWeight: '500' },
  button: { flexDirection: 'row', gap: 7, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.border,
    alignItems: 'center', alignSelf: 'flex-start', justifyContent: 'center', minHeight: Platform.OS === 'web' ? 38 : 44 },
  more: { width: 44, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  hover: { backgroundColor: c.surfaceSubtle },
  action: { color: c.action, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderColor: c.border, gap: 8 },
  tab: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 6,
    borderBottomWidth: 2, borderBottomColor: 'transparent' },
  active: { borderBottomColor: c.action },
  heading: { color: c.ink, fontSize: 16, fontWeight: '600', lineHeight: 23 },
  field: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  label: { color: c.muted, fontSize: 14, lineHeight: 21, flexShrink: 1 },
  value: { flex: 1, minWidth: 0, color: c.ink, fontSize: 14, lineHeight: 21, textAlign: 'right' },
  overlay: { flex: 1, backgroundColor: c.overlay, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 380, padding: 20 },
});
