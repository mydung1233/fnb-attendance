import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ProtectedScreen } from '@/src/phase2/access';
import { assignEmployeeToBranch, listBranches, listEmployees, updateEmployee } from '@/src/phase2/service';
import type { Branch, EmployeeDirectoryRow } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';
import { employeeDetailStyles as styles } from '@/src/styles/employees/employeeDetail.styles';

export default function EmployeeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [employee, setEmployee] = useState<EmployeeDirectoryRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [saving, setSaving] = useState(false);
  const { profile } = useSession();
  const load = useCallback(async () => {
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
  const assign = async (branchId: string) => {
    if (!employee) return;
    Alert.alert('Xác nhận điều chuyển?', 'Chỉ thay đổi phân công hiện tại, không xóa hồ sơ nhân viên.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xác nhận', onPress: () => void (async () => {
        const result = await assignEmployeeToBranch(employee.user_id, branchId);
        if (result.error) Alert.alert('Không thể phân công', result.error.message);
        else { Alert.alert('Đã phân công'); void load(); }
      })() },
    ]);
  };
  const save = async () => {
    if (!employee) return;
    setSaving(true);
    const result = await updateEmployee(employee.user_id, {
      full_name: employee.full_name ?? '',
      phone: employee.phone,
      employment_type: employee.employment_type,
      start_date: employee.start_date,
      is_active: employee.is_active,
    });
    setSaving(false);
    if (result.error) Alert.alert('Không thể cập nhật nhân viên', result.error.message);
    else { Alert.alert('Đã lưu thay đổi'); void load(); }
  };
  return <ProtectedScreen roles={['ADMIN', 'MANAGER', 'EMPLOYEE']}><ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
    {!employee ? <View style={styles.empty}>{loadError ? <Text style={styles.error}>{loadError}</Text> : <><ActivityIndicator color="#123b68" /><Text style={styles.emptyText}>Đang tải hồ sơ...</Text></>}</View> : <>
      <Text style={styles.title}>{employee.full_name || employee.email}</Text>
      <Text style={styles.subtitle}>Email: {employee.email}</Text>
      <View style={styles.card}><Text style={styles.detailText}>Mã nhân viên: {employee.employee_code}</Text><Text style={styles.detailText}>Vai trò: {employee.role}</Text><Text style={styles.detailText}>Loại hình: {employee.employment_type}</Text><Text style={styles.detailText}>Chi nhánh: {employee.branch_name ?? 'Chưa phân công'}</Text><Text style={employee.is_active ? styles.activeText : styles.inactiveText}>{employee.is_active ? 'ĐANG HOẠT ĐỘNG' : 'ĐÃ NGỪNG'}</Text></View>
      {profile?.role === 'ADMIN' && <>
        <Text style={styles.label}>Họ tên</Text>
        <TextInput style={styles.input} value={employee.full_name ?? ''} onChangeText={(full_name) => setEmployee({ ...employee, full_name })} />
        <Text style={styles.label}>Điện thoại</Text>
        <TextInput style={styles.input} value={employee.phone ?? ''} onChangeText={(phone) => setEmployee({ ...employee, phone: phone || null })} keyboardType="phone-pad" />
        <Text style={styles.label}>Ngày bắt đầu (YYYY-MM-DD)</Text>
        <TextInput style={styles.input} value={employee.start_date} onChangeText={(start_date) => setEmployee({ ...employee, start_date })} autoCapitalize="none" />
        <Pressable accessibilityRole="button" style={styles.optionButton} onPress={() => setEmployee({ ...employee, employment_type: employee.employment_type === 'FULL_TIME' ? 'PART_TIME' : 'FULL_TIME' })}><Text style={styles.optionText}>Loại hình: {employee.employment_type}</Text></Pressable>
        <View style={styles.switchRow}><Text style={styles.detailText}>{employee.is_active ? 'Đang hoạt động' : 'Đã ngừng hoạt động'}</Text>
        <Switch value={employee.is_active} onValueChange={(is_active) => Alert.alert(is_active ? 'Kích hoạt nhân viên?' : 'Ngừng hoạt động nhân viên?', 'Không xóa dữ liệu nhân viên.', [{ text: 'Hủy', style: 'cancel' }, { text: 'Xác nhận', onPress: () => setEmployee({ ...employee, is_active }) }])} />
        </View><Pressable accessibilityRole="button" style={[styles.primaryButton, saving && styles.primaryButtonDisabled]} disabled={saving} onPress={() => void save()}><Text style={styles.primaryButtonText}>{saving ? 'Đang lưu...' : 'Lưu thông tin nhân viên'}</Text></Pressable>
        <Text style={styles.sectionTitle}>Điều chuyển chi nhánh</Text>
        {branches.map((branch) => <Pressable accessibilityRole="button" key={branch.id} style={[styles.optionButton, employee.branch_id === branch.id && styles.optionButtonActive]} onPress={() => void assign(branch.id)}><Text style={styles.optionText}>{branch.branch_code} — {branch.name}</Text></Pressable>)}
      </>}
    </>}
  </ScrollView></ProtectedScreen>;
}
