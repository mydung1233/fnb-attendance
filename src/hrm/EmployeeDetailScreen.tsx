import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { departmentOptions, listDepartments } from '@/src/phase2/departments';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { ProtectedScreen } from '@/src/phase2/access';
import { assignEmployeeToBranch, adminResetEmployeePassword, listBranches, listEmployees, updateEmployee } from '@/src/phase2/service';
import { canResetEmployeePassword, generateTemporaryPassword, validateAdminResetPassword } from '@/src/phase2/validation';
import type { Branch, EmployeeDirectoryRow } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';
import { employeeStyles as styles } from '@/src/styles/employees/employeeShared.styles';
import { theme } from '@/src/styles/theme';

export default function EmployeeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [employee, setEmployee] = useState<EmployeeDirectoryRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  const [branchTarget, setBranchTarget] = useState<Branch>();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const { profile } = useSession();
  const load = useCallback(async () => {
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setResetError('');
    setResetSuccess('');
    const result = await listEmployees({ userId: id });
    if (result.error) {
      setLoadError(result.error.message);
      return;
    }
    const nextEmployee = result.data?.[0] ?? null;
    setLoadError(nextEmployee ? null : 'Không tìm thấy nhân viên.');
    setEmployee(nextEmployee);
  }, [id]);
  // The effect synchronizes the screen with the remote employee query.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (profile?.role === 'ADMIN') void listBranches().then((result) => setBranches((result.data ?? []) as Branch[])); }, [profile?.role]);
  const assign = async () => {
    if (!employee || !branchTarget || saving) return;
    setSaving(true);
    setSaveError('');
    setSaved(false);
    try {
      const result = await assignEmployeeToBranch(employee.user_id, branchTarget.id);
      if (result.error) {
        setSaveError(result.error.message);
        return;
      }
      setEmployee(current => current && { ...current, branch_id: branchTarget.id, branch_name: branchTarget.name, branch_code: branchTarget.branch_code });
      setBranchTarget(undefined);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };
  const save = async () => {
    if (!employee || saving) return;
    setSaveError('');
    setSaved(false);
    setSaving(true);
    const result = await updateEmployee(employee.user_id, {
      full_name: employee.full_name ?? '',
      phone: employee.phone,
      employment_type: employee.employment_type,
      start_date: employee.start_date,
      is_active: employee.is_active,
      department_id: employee.department_id ?? null,
    });
    setSaving(false);
    if (result.error) {
      setSaveError(result.error.message === 'DEPARTMENT_INACTIVE'
        ? 'Bộ phận đã ngừng hoạt động hoặc không tồn tại.' : result.error.message);
    } else {
      setSaved(true);
      void load();
    }
  };
  const handleGeneratePassword = () => {
    const generated = generateTemporaryPassword();
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setResetError('');
    setResetSuccess('');
  };
  const handleResetPassword = async () => {
    if (!employee || resetting) return;
    setResetError('');
    setResetSuccess('');
    const validationError = validateAdminResetPassword(newPassword, confirmPassword);
    if (validationError) {
      setResetError(validationError);
      return;
    }
    setResetting(true);
    try {
      const result = await adminResetEmployeePassword(employee.user_id, newPassword);
      if (result.error) {
        setResetError(result.error.message);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setResetSuccess('Đã đặt lại mật khẩu mới cho tài khoản này.');
    } finally {
      setResetting(false);
    }
  };
  return <ProtectedScreen roles={['ADMIN', 'MANAGER', 'EMPLOYEE']}><ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
    {!employee ? <View style={styles.empty}>{loadError ? <Text style={styles.error}>{loadError}</Text> : <><ActivityIndicator color={theme.colors.action} /><Text style={styles.emptyText}>Đang tải hồ sơ...</Text></>}</View> : <>
      <Text style={styles.title}>{employee.full_name || employee.email}</Text>
      <Text style={styles.subtitle}>Email: {employee.email}</Text>
      <View style={styles.card}><Text style={styles.detailText}>Mã nhân viên: {employee.employee_code}</Text><Text style={styles.detailText}>Vai trò: {employee.role}</Text><Text style={styles.detailText}>Loại hình: {employee.employment_type}</Text><Text style={styles.detailText}>Chi nhánh: {employee.branch_name ?? 'Chưa phân công'}</Text><Text style={styles.detailText}>Bộ phận: {employee.department_name ?? 'Chưa phân bộ phận'}</Text><Text style={employee.is_active ? styles.activeText : styles.inactiveText}>{employee.is_active ? 'ĐANG HOẠT ĐỘNG' : 'ĐÃ NGỪNG'}</Text></View>
      {profile?.role === 'ADMIN' && <>
        <Text style={styles.label}>Họ tên</Text>
        <TextInput style={styles.input} value={employee.full_name ?? ''} onChangeText={(full_name) => setEmployee({ ...employee, full_name })} />
        <Text style={styles.label}>Điện thoại</Text>
        <TextInput style={styles.input} value={employee.phone ?? ''} onChangeText={(phone) => setEmployee({ ...employee, phone: phone || null })} keyboardType="phone-pad" />
        <Text style={styles.label}>Ngày bắt đầu (YYYY-MM-DD)</Text>
        <TextInput style={styles.input} value={employee.start_date} onChangeText={(start_date) => setEmployee({ ...employee, start_date })} autoCapitalize="none" />
        <Pressable accessibilityRole="button" style={styles.optionButton} onPress={() => setEmployee({ ...employee, employment_type: employee.employment_type === 'FULL_TIME' ? 'PART_TIME' : 'FULL_TIME' })}><Text style={styles.optionText}>Loại hình: {employee.employment_type}</Text></Pressable>
        <Choices label="Bộ phận" selected={[employee.department_id ?? '']}
          onSelect={department_id => setEmployee({ ...employee, department_id: department_id || null,
            department_name: departments.data?.find(item => item.id === department_id)?.name ?? null })}
          options={[{ id: '', label: 'Chưa phân bộ phận' }, ...departmentOptions((departments.data ?? [])
            .filter(item => item.is_active || item.id === employee.department_id))]} />
        {!!departments.error && <Text style={styles.error}>{departments.error}</Text>}
        <View style={styles.switchRow}><Text style={styles.detailText}>{employee.is_active ? 'Đang hoạt động' : 'Đã ngừng hoạt động'}</Text>
        <Switch accessibilityLabel="Trạng thái làm việc" value={employee.is_active} disabled={saving}
          onValueChange={is_active => setEmployee({ ...employee, is_active })} />
        </View>
        {!employee.is_active && <Text style={styles.detailText}>Lưu để ngừng hoạt động nhân viên. Không xóa dữ liệu nhân viên.</Text>}
        <Pressable accessibilityRole="button" style={[styles.primaryButton, saving && styles.primaryButtonDisabled]} disabled={saving} onPress={() => void save()}><Text style={styles.primaryButtonText}>{saving ? 'Đang lưu...' : 'Lưu thông tin nhân viên'}</Text></Pressable>
        <Feedback error={saveError} success={saved ? 'Đã lưu thay đổi.' : undefined} />
        {canResetEmployeePassword(profile?.role, employee.role) && <>
          <Text style={styles.sectionTitle}>Đặt lại mật khẩu</Text>
          <View style={styles.card}>
            <Text style={styles.detailText}>
              Dùng khi nhân viên quên mật khẩu. Mật khẩu mới phải từ 8 ký tự, gồm cả chữ cái và chữ số.
            </Text>
            <Text style={styles.label}>Mật khẩu mới</Text>
            <TextInput
              style={styles.input}
              value={newPassword}
              onChangeText={(value) => { setNewPassword(value); setResetError(''); setResetSuccess(''); }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!resetting}
              placeholder="Nhập mật khẩu mới"
            />
            <Text style={styles.label}>Xác nhận mật khẩu mới</Text>
            <TextInput
              style={styles.input}
              value={confirmPassword}
              onChangeText={(value) => { setConfirmPassword(value); setResetError(''); setResetSuccess(''); }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!resetting}
              placeholder="Nhập lại mật khẩu mới"
            />
            <View style={[styles.choiceRow, { flexWrap: 'wrap', marginTop: 12 }]}>
              <Action disabled={resetting} onPress={() => setShowPassword(value => !value)}>
                {showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              </Action>
              <Action disabled={resetting} onPress={handleGeneratePassword}>Tạo mật khẩu ngẫu nhiên</Action>
            </View>
            <Pressable
              accessibilityRole="button"
              style={[styles.primaryButton, resetting && styles.primaryButtonDisabled]}
              disabled={resetting}
              onPress={() => void handleResetPassword()}
            >
              <Text style={styles.primaryButtonText}>{resetting ? 'Đang cập nhật mật khẩu...' : 'Đặt lại mật khẩu'}</Text>
            </Pressable>
            <Feedback error={resetError} success={resetSuccess || undefined} />
          </View>
        </>}
        <Text style={styles.sectionTitle}>Điều chuyển chi nhánh</Text>
        {branches.filter(branch => branch.is_active || branch.id === employee.branch_id).map(branch => <Pressable accessibilityRole="button" key={branch.id}
          accessibilityState={{ selected: employee.branch_id === branch.id }} disabled={saving || employee.branch_id === branch.id}
          style={[styles.optionButton, employee.branch_id === branch.id && styles.optionButtonActive]}
          onPress={() => setBranchTarget(branch)}><Text style={styles.optionText}>{branch.branch_code} — {branch.name}</Text></Pressable>)}
        {branchTarget && <View style={styles.card}>
          <Text style={styles.detailText}>Chuyển đến {branchTarget.name}?</Text>
          <Action kind="primary" disabled={saving} onPress={() => void assign()}>Xác nhận điều chuyển</Action>
          <Action disabled={saving} onPress={() => setBranchTarget(undefined)}>Hủy</Action>
        </View>}
      </>}
    </>}
  </ScrollView></ProtectedScreen>;
}
