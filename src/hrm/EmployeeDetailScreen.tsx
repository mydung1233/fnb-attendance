import { RatePanel } from '@/src/payroll/RatePanel';
import { EmployeeAvatar } from '@/src/hrm/EmployeeAvatar';
import { ui, useContentWidth } from './DashboardUI';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { FilterPopover } from '@/src/components/scheduling/FilterPopover';
import { SuccessToast } from '@/src/components/scheduling/AssignmentToast';
import { departmentOptions, listDepartments } from '@/src/phase2/departments';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { formatCalendarDate, isWorkDate } from '@/src/phase3/dates';
import { ProtectedScreen } from '@/src/phase2/access';
import { assignEmployeeToBranch, adminResetEmployeePassword, listBranches, listEmployees, updateEmployee } from '@/src/phase2/service';
import { canResetEmployeePassword, generateTemporaryPassword, validateAdminResetPassword } from '@/src/phase2/validation';
import type { Branch, EmployeeDirectoryRow } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';
import { employeeStyles as styles } from '@/src/styles/employees/employeeShared.styles';
import { directory as d } from '@/src/styles/employees/directory.styles';
import { theme } from '@/src/styles/theme';
import { Icon } from './UI';
import { EmployeeAction, EmploymentStatus } from './EmployeeUI';
import { roleNames } from './taskNavigation';

const titles = {
  basic: 'Thông tin cá nhân', contact: 'Thông tin liên hệ', job: 'Thông tin công việc',
  transfer: 'Điều chuyển chi nhánh', password: 'Đặt lại mật khẩu',
};
type Editor = keyof typeof titles;
const employment = { FULL_TIME: 'Toàn thời gian', PART_TIME: 'Bán thời gian' };

function Section({ title, rows, update, wide, transfer }: {
  title: string; rows: [string, string | null | undefined][]; update?: () => void; wide: boolean; transfer?: () => void;
}) {
  return <View style={[d.card, wide ? d.fill : d.mobileCard]}>
    <View style={[d.between, d.cardTop]}>
      <Text accessibilityRole="header" style={d.cardHeading}>{title}</Text>
      {update && <Pressable accessibilityRole="button" accessibilityLabel={'Cập nhật ' + title.toLocaleLowerCase('vi')} style={d.editAction} hitSlop={6} onPress={update}>
        <Text style={d.link}>Cập nhật</Text>
      </Pressable>}
    </View>
    {rows.map(([label, value]) => <View key={label} style={[d.field, d.profileField, !wide && d.mobileField]}>
      <Text style={wide ? d.fieldLabel : d.mobileLabel}>{label}</Text>
      <Text selectable style={[ui.body, d.fill, !wide && d.mobileValue]}>{value || '—'}</Text>
    </View>)}
    {transfer && <Pressable accessibilityRole="button" accessibilityLabel="Điều chuyển" onPress={transfer} style={d.mobileAction}>
      <Icon name="swap-horizontal-outline" size={18} />
      <Text style={d.link}>Điều chuyển</Text>
    </Pressable>}
  </View>;
}

export default function EmployeeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProtectedScreen roles={['ADMIN', 'MANAGER', 'EMPLOYEE']}>
    <Profile key={id} id={id} />
  </ProtectedScreen>;
}

function Profile({ id }: { id: string }) {
  const width = useContentWidth();
  const wide = Platform.OS === 'web' && width >= 760;
  const { profile } = useSession();
  const admin = profile?.role === 'ADMIN';
  const [employee, setEmployee] = useState<EmployeeDirectoryRow | null>(null);
  const [draft, setDraft] = useState<EmployeeDirectoryRow>();
  const [editor, setEditor] = useState<Editor>();
  const [loadError, setLoadError] = useState('');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchError, setBranchError] = useState('');
  const [branchTarget, setBranchTarget] = useState<Branch>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const departments = useFocusedScheduleData(listDepartments);
  const canReset = canResetEmployeePassword(profile?.role, employee?.role);
  const load = useCallback(async () => {
    try {
      const result = await listEmployees({ userId: id });
      if (result.error) { setLoadError(result.error.message); return; }
      const next = result.data?.[0] ?? null;
      setEmployee(next);
      setLoadError(next ? '' : 'Không tìm thấy nhân viên.');
    } catch { setLoadError('Không thể tải hồ sơ nhân viên.'); }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    if (admin) void listBranches().then(result => {
      setBranches((result.data ?? []) as Branch[]);
      setBranchError(result.error?.message ?? '');
    }).catch(() => setBranchError('Không thể tải danh sách chi nhánh.'));
  }, [admin]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  function close() {
    setEditor(undefined);
    setBranchTarget(undefined);
    setDraft(undefined);
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError('');
  }
  function open(kind: Editor) {
    if (!admin || !employee || (kind === 'password' && !canReset)) return;
    setDraft(employee);
    setNotice('');
    setEditor(kind);
  }
  const edit = (kind: Editor) => admin ? () => open(kind) : undefined;
  const update = (patch: Partial<EmployeeDirectoryRow>) => {
    if (draft) setDraft({ ...draft, ...patch });
    setError('');
  };
  const generate = () => {
    const value = generateTemporaryPassword();
    setNewPassword(value);
    setConfirmPassword(value);
    setShowPassword(false);
    setError('');
  };
  async function save() {
    if (!admin || !editor || !employee || !draft || saving) return;
    setError('');
    setSaving(true);
    try {
      if (editor === 'password') {
        if (!canReset) return;
        const validation = validateAdminResetPassword(newPassword, confirmPassword);
        if (validation) { setError(validation); return; }
        const result = await adminResetEmployeePassword(employee.user_id, newPassword);
        if (result.error) { setError(result.error.message); return; }
        setNotice('Đã đặt lại mật khẩu.');
      } else if (editor === 'transfer') {
        if (!branchTarget) return;
        const result = await assignEmployeeToBranch(employee.user_id, branchTarget.id);
        if (result.error) { setError(result.error.message); return; }
        setEmployee({ ...employee, branch_id: branchTarget.id, branch_name: branchTarget.name, branch_code: branchTarget.branch_code });
        setNotice('Đã điều chuyển chi nhánh.');
      } else {
        if (editor === 'job' && !isWorkDate(draft.start_date)) {
          setError('Nhập ngày hợp lệ theo định dạng YYYY-MM-DD.');
          return;
        }
        const result = await updateEmployee(employee.user_id, {
          full_name: draft.full_name ?? '', phone: draft.phone, employment_type: draft.employment_type,
          start_date: draft.start_date, is_active: draft.is_active, department_id: draft.department_id ?? null,
        });
        if (result.error) {
          const message = result.error.message;
          setError(message === 'DEPARTMENT_INACTIVE' ? 'Bộ phận đã ngừng hoạt động hoặc không tồn tại.'
            : message === 'Invalid phone' ? 'Số điện thoại phải có từ 7 đến 32 ký tự.'
            : message.startsWith('Full name is required') ? 'Họ tên phải có từ 1 đến 120 ký tự.' : message);
          return;
        }
        setEmployee(draft);
        setNotice('Đã lưu thay đổi.');
        await load();
      }
      close();
    } catch { setError('Không thể lưu thay đổi. Vui lòng thử lại.'); }
    finally { setSaving(false); }
  }

  const back = <EmployeeAction label="Quay lại" icon="arrow-back"
    onPress={() => router.canGoBack() ? router.back() : router.navigate('/dashboard')} />;
  if (!employee) return <SafeAreaView style={d.screen}>
    {back}
    <View style={styles.empty}>
      {loadError ? <Feedback error={loadError} /> : <ActivityIndicator color={theme.colors.action} accessibilityLabel="Đang tải hồ sơ" />}
    </View>
  </SafeAreaView>;
  const name = employee.full_name || employee.email;
  const role = roleNames[employee.role];
  const branch = [employee.branch_name, employee.branch_code].filter(Boolean).join(' · ');
  const options: Editor[] = canReset ? ['basic', 'contact', 'job', 'password'] : ['basic', 'contact', 'job'];
  const actions = <View style={d.row}>
    {wide && admin && <Action onPress={() => open('transfer')}>Điều chuyển</Action>}
    <FilterPopover label="Thao tác khác" caption="•••" minWidth={235}>
      {dismiss => <View style={d.options}>
        {admin && options.map(kind => <Pressable key={kind} accessibilityRole="button" style={[d.option, !wide && d.editAction]}
          onPress={() => { dismiss(); open(kind); }}><Text style={ui.body}>{titles[kind]}</Text></Pressable>)}
        <Pressable accessibilityRole="button" style={[d.option, !wide && d.editAction]} onPress={() => { dismiss(); router.navigate('/dashboard'); }}>
          <Text style={ui.body}>Về tổng quan</Text>
        </Pressable>
      </View>}
    </FilterPopover>
  </View>;
  const failure = !!error && <Text accessibilityRole="alert" style={styles.fieldError}>{error}</Text>;
  const passwordError = editor === 'password' && !!error && !!validateAdminResetPassword(newPassword, newPassword);
  return <SafeAreaView style={d.screen}>
    {!wide && <View style={d.mobileHeader}>
      {back}
      <Text accessibilityRole="header" style={d.mobileTitle}>Chi tiết nhân viên</Text>
      {actions}
    </View>}
    <ScrollView contentContainerStyle={[d.page, wide ? d.desktop : d.mobilePage, d.profilePage]} keyboardShouldPersistTaps="handled">
      <View style={[d.profileHeader, wide && d.between]}>
        <View style={[d.row, wide && d.fill]}>
          {wide && back}
          <EmployeeAvatar name={name} userId={employee.user_id} size={wide ? 64 : 54} />
          <View style={[d.fill, { gap: 5 }]}>
            <Text accessibilityRole="header" style={wide ? d.title : d.mobileName}>{name}</Text>
            <View style={d.wrap}>
              <Text style={[d.meta, { flexShrink: 1 }]}>{employee.employee_code} · {role}</Text>
              <EmploymentStatus active={employee.is_active} />
            </View>
          </View>
        </View>
        {wide && actions}
      </View>
      <Feedback error={loadError} />
      <View style={wide ? d.profileColumns : d.stack}>
        <Section wide={wide} title={titles.basic} update={edit('basic')} rows={[
          ['Họ tên', employee.full_name], ['Mã nhân viên', employee.employee_code],
          ['Email', employee.email], ['Số điện thoại', employee.phone],
        ]} />
        <Section wide={wide} title={titles.job} update={edit('job')} transfer={wide ? undefined : edit('transfer')} rows={[
          ['Chi nhánh', branch], ['Bộ phận', employee.department_name], ['Vai trò', role],
          ['Loại hình làm việc', employment[employee.employment_type]],
          ['Ngày bắt đầu', employee.start_date == null ? undefined : formatCalendarDate(employee.start_date)],
        ]} />
      </View>
      {(admin || profile?.id === employee.user_id) && <RatePanel key={employee.user_id} id={employee.user_id} admin={admin} />}
      <View style={[d.security, wide ? d.between : d.mobileCard]}>
        <View style={[d.row, wide ? d.fill : d.securityHeading]}>
          {wide && <Icon name="shield-checkmark-outline" size={21} />}
          <View style={[d.fill, { gap: 4 }]}>
            <Text accessibilityRole="header" style={d.cardHeading}>Tài khoản và bảo mật</Text>
            <Text selectable style={d.meta}>Email đăng nhập · {employee.email || '—'}</Text>
          </View>
        </View>
        {canReset && (wide ? <Action onPress={() => open('password')}>Đặt lại mật khẩu</Action>
          : <Pressable accessibilityRole="button" accessibilityLabel="Đặt lại mật khẩu" onPress={() => open('password')} style={d.mobileAction}>
            <Icon name="key-outline" size={18} color={theme.colors.muted} />
            <Text style={[ui.body, d.fill]}>Đặt lại mật khẩu</Text>
            <Icon name="chevron-forward" size={16} color={theme.colors.muted} />
          </Pressable>)}
      </View>
    </ScrollView>
    {!!notice && (Platform.OS === 'web' ? <SuccessToast message={notice} result={notice} />
      : <Text accessibilityLiveRegion="polite" style={d.toast}>{notice}</Text>)}
    {admin && editor && draft && (editor !== 'password' || canReset) && <Modal transparent={wide} visible animationType={wide ? 'none' : 'slide'} onRequestClose={() => { if (!saving) close(); }}>
      <SafeAreaView style={wide ? d.overlay : d.mobileEditor}>
        <KeyboardAvoidingView style={{ flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' }} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
          <View accessibilityViewIsModal style={wide ? d.dialog : d.mobileEditor}>
            <View style={[d.between, d.dialogTop]}>
              <Text accessibilityRole="header" style={d.cardHeading}>{titles[editor]}</Text>
              <EmployeeAction label="Đóng" icon="close" disabled={saving} onPress={close} />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={d.form}>
              {editor === 'basic' && <>
                <Text style={styles.label}>Họ tên</Text>
                <TextInput accessibilityLabel="Họ tên" style={styles.input} value={draft.full_name ?? ''}
                  editable={!saving} onChangeText={full_name => update({ full_name })} />
                {error.startsWith('Họ tên') && failure}
              </>}
              {(editor === 'basic' || editor === 'contact') && <>
                <Text style={styles.label}>Số điện thoại</Text>
                <TextInput accessibilityLabel="Số điện thoại" keyboardType="phone-pad" style={styles.input} value={draft.phone ?? ''}
                  editable={!saving} onChangeText={phone => update({ phone: phone || null })} />
                {(editor === 'contact' || !error.startsWith('Họ tên')) && failure}
                <Text style={d.meta}>Email đăng nhập · {employee.email}</Text>
              </>}
              {editor === 'job' && <>
                <View style={wide ? d.columns : d.stack}>
                  <View style={wide && d.fill}>
                    <Text style={styles.label}>Ngày bắt đầu (YYYY-MM-DD)</Text>
                    <TextInput accessibilityLabel="Ngày bắt đầu" style={styles.input} value={draft.start_date}
                      editable={!saving} onChangeText={start_date => update({ start_date })} autoCapitalize="none" />
                    {!isWorkDate(draft.start_date) && failure}
                  </View>
                  <View style={wide && d.fill}>
                    <Text style={styles.label}>Loại hình làm việc</Text>
                    <Pressable accessibilityRole="button" disabled={saving} style={styles.optionButton}
                      onPress={() => update({ employment_type: draft.employment_type === 'FULL_TIME' ? 'PART_TIME' : 'FULL_TIME' })}>
                      <View style={d.between}><Text style={styles.optionText}>{employment[draft.employment_type]}</Text>
                        <Text style={d.link}>Đổi</Text></View>
                    </Pressable>
                  </View>
                </View>
                <View pointerEvents={saving ? 'none' : 'auto'}>
                  <Choices label="Bộ phận" selected={[draft.department_id ?? '']}
                    onSelect={department_id => update({ department_id: department_id || null,
                      department_name: departments.data?.find(item => item.id === department_id)?.name ?? null })}
                    options={[{ id: '', label: 'Chưa phân bộ phận' },
                      ...departmentOptions((departments.data ?? []).filter(item => item.is_active || item.id === employee.department_id))]} />
                </View>
                <Feedback error={departments.error} />
                {isWorkDate(draft.start_date) && failure}
                <View style={d.between}>
                  <Text style={ui.body}>{draft.is_active ? 'Đang làm việc' : 'Đã ngừng hoạt động'}</Text>
                  <Switch accessibilityLabel="Trạng thái làm việc" value={draft.is_active} disabled={saving}
                    onValueChange={is_active => update({ is_active })} />
                </View>
                {!draft.is_active && <Text style={styles.detailText}>Lưu để ngừng hoạt động nhân viên. Không xóa dữ liệu nhân viên.</Text>}
              </>}
              {editor === 'transfer' && <>
                <Text style={ui.body}>Chi nhánh hiện tại · {employee.branch_name ?? 'Chưa phân công'}</Text>
                <Feedback error={branchError} />
                {branches.filter(item => item.is_active || item.id === employee.branch_id).map(item =>
                  <Pressable accessibilityRole="button" key={item.id} accessibilityState={{ selected: branchTarget?.id === item.id }}
                    disabled={saving || employee.branch_id === item.id}
                    style={[styles.optionButton, branchTarget?.id === item.id && styles.optionButtonActive]}
                    onPress={() => { setBranchTarget(item); setError(''); }}>
                    <Text style={employee.branch_id === item.id ? styles.detailText : styles.optionText}>{item.branch_code} — {item.name}</Text>
                  </Pressable>)}
                {branchTarget && <Text style={d.name}>Chuyển đến {branchTarget.name}?</Text>}
                {failure}
              </>}
              {editor === 'password' && <>
                <Text style={styles.detailText}>Mật khẩu mới phải có từ 8 đến 128 ký tự, gồm cả chữ cái và chữ số.</Text>
                <Text style={styles.label}>Mật khẩu mới</Text>
                <TextInput accessibilityLabel="Mật khẩu mới" style={styles.input} secureTextEntry={!showPassword}
                  autoCapitalize="none" autoCorrect={false} editable={!saving} value={newPassword}
                  onChangeText={value => { setNewPassword(value); setError(''); }} />
                {passwordError && failure}
                <Text style={styles.label}>Xác nhận mật khẩu mới</Text>
                <TextInput accessibilityLabel="Xác nhận mật khẩu mới" style={styles.input} secureTextEntry={!showPassword}
                  autoCapitalize="none" autoCorrect={false} editable={!saving} value={confirmPassword}
                  onChangeText={value => { setConfirmPassword(value); setError(''); }} />
                {!passwordError && failure}
                <View style={d.wrap}>
                  <Action disabled={saving} onPress={() => setShowPassword(value => !value)}>
                    {showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  </Action>
                  <Action disabled={saving} onPress={generate}>Tạo mật khẩu ngẫu nhiên</Action>
                </View>
              </>}
            </ScrollView>
            <View style={d.footer}>
              <Action disabled={saving} onPress={close}>Hủy</Action>
              <Action kind="primary" disabled={saving || (editor === 'transfer' && !branchTarget)} onPress={() => void save()}>
                {saving ? 'Đang lưu…' : editor === 'transfer' ? 'Xác nhận điều chuyển' : editor === 'password' ? 'Đặt lại mật khẩu' : 'Lưu thay đổi'}
              </Action>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}
  </SafeAreaView>;
}
