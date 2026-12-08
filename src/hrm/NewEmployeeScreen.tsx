import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Choices } from '@/src/components/scheduling/Workspace';
import { departmentOptions, listDepartments } from '@/src/phase2/departments';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { ProtectedScreen } from '@/src/phase2/access';
import { createEmployee, listBranches } from '@/src/phase2/service';
import type { Branch } from '@/src/phase2/types';
import { employeeFormStyles as styles } from '@/src/styles/employees/employeeForm.styles';

export default function NewEmployeeScreen() {
  const [form, setForm] = useState({ email: '', password: '', fullName: '', employeeCode: '', role: 'EMPLOYEE' as 'MANAGER' | 'EMPLOYEE', phone: '', employmentType: 'FULL_TIME' as 'FULL_TIME' | 'PART_TIME', startDate: new Date().toISOString().slice(0, 10), branchId: '', departmentId: '' });
  const departments = useFocusedScheduleData(listDepartments);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchError, setBranchError] = useState<string | null>(null);
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => { void listBranches().then((result) => { setBranchError(result.error?.message ?? null); setBranches((result.data ?? []).filter((branch) => branch.is_active) as Branch[]); }); }, []);

  const save = async () => {
    if (form.password.length < 12 || !form.email.trim() || !form.fullName.trim() || !form.employeeCode.trim()) {
      setSaveError('Email, họ tên, mã nhân viên và mật khẩu tối thiểu 12 ký tự là bắt buộc.');
      return;
    }
    setSaveError('');
    setSaving(true);
    const result = await createEmployee({ ...form, email: form.email.trim(), fullName: form.fullName.trim(), employeeCode: form.employeeCode.trim(), branchId: form.branchId || null, departmentId: form.departmentId || null });
    setSaving(false);
    if (result.error) setSaveError(result.error.message);
    else router.replace('/employees');
  };

  return <ProtectedScreen roles={['ADMIN']}><KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
    <View style={styles.formHeader}><Text style={styles.eyebrow}>TÀI KHOẢN MỚI</Text><Text style={styles.title}>Thêm nhân viên</Text><Text style={styles.subtitle}>Tạo tài khoản an toàn qua Admin Edge Function.</Text></View>
    <Text style={styles.label}>Email đăng nhập</Text><TextInput style={styles.input} placeholder="email@congty.vn" keyboardType="email-address" autoCapitalize="none" value={form.email} onChangeText={(value) => update('email', value)} />
    <Text style={styles.label}>Mật khẩu tạm thời</Text><TextInput style={styles.input} placeholder="Tối thiểu 12 ký tự" secureTextEntry value={form.password} onChangeText={(value) => update('password', value)} />
    <Text style={styles.label}>Họ và tên</Text><TextInput style={styles.input} placeholder="Nguyễn Văn A" value={form.fullName} onChangeText={(value) => update('fullName', value)} />
    <Text style={styles.label}>Mã nhân viên</Text><TextInput style={styles.input} placeholder="NV-001" autoCapitalize="characters" value={form.employeeCode} onChangeText={(value) => update('employeeCode', value)} />
    <Text style={styles.label}>Số điện thoại</Text><TextInput style={styles.input} placeholder="090..." keyboardType="phone-pad" value={form.phone} onChangeText={(value) => update('phone', value)} />
    <Text style={styles.label}>Ngày bắt đầu</Text><TextInput style={styles.input} placeholder="YYYY-MM-DD" autoCapitalize="none" value={form.startDate} onChangeText={(value) => update('startDate', value)} />
    <Text style={styles.sectionTitle}>Vai trò</Text><View style={{ flexDirection: 'row', gap: 8 }}><Pressable accessibilityRole="button" style={[styles.filterButton, form.role === 'EMPLOYEE' && styles.filterButtonActive]} onPress={() => update('role', 'EMPLOYEE')}><Text style={[styles.filterText, form.role === 'EMPLOYEE' && styles.filterTextActive]}>EMPLOYEE</Text></Pressable><Pressable accessibilityRole="button" style={[styles.filterButton, form.role === 'MANAGER' && styles.filterButtonActive]} onPress={() => update('role', 'MANAGER')}><Text style={[styles.filterText, form.role === 'MANAGER' && styles.filterTextActive]}>MANAGER</Text></Pressable></View>
    <Text style={styles.sectionTitle}>Loại hình</Text><View style={{ flexDirection: 'row', gap: 8 }}><Pressable accessibilityRole="button" style={[styles.filterButton, form.employmentType === 'FULL_TIME' && styles.filterButtonActive]} onPress={() => update('employmentType', 'FULL_TIME')}><Text style={[styles.filterText, form.employmentType === 'FULL_TIME' && styles.filterTextActive]}>FULL_TIME</Text></Pressable><Pressable accessibilityRole="button" style={[styles.filterButton, form.employmentType === 'PART_TIME' && styles.filterButtonActive]} onPress={() => update('employmentType', 'PART_TIME')}><Text style={[styles.filterText, form.employmentType === 'PART_TIME' && styles.filterTextActive]}>PART_TIME</Text></Pressable></View>
    <Choices label="Bộ phận" selected={[form.departmentId]} onSelect={id => update('departmentId', id)}
      options={[{ id: '', label: 'Chưa phân bộ phận' }, ...departmentOptions((departments.data ?? []).filter(item => item.is_active))]} />
    {!!departments.error && <Text style={styles.error}>{departments.error}</Text>}
    <Text style={styles.sectionTitle}>Phân công chi nhánh</Text>{!!branchError && <Text style={styles.error}>{branchError}</Text>}{branches.map((branch) => <Pressable accessibilityRole="button" key={branch.id} style={[styles.optionButton, form.branchId === branch.id && styles.optionButtonActive]} onPress={() => update('branchId', form.branchId === branch.id ? '' : branch.id)}><Text style={styles.optionText}>{form.branchId === branch.id ? '✓ ' : ''}{branch.branch_code} — {branch.name}</Text></Pressable>)}
    {!!saveError && <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text>}
    <Pressable accessibilityRole="button" style={[styles.primaryButton, saving && styles.primaryButtonDisabled]} disabled={saving} onPress={() => void save()}><Text style={styles.primaryButtonText}>{saving ? 'Đang tạo...' : 'Tạo tài khoản'}</Text></Pressable>
    <Pressable accessibilityRole="button" style={styles.secondaryButton} disabled={saving}
      onPress={() => router.canGoBack() ? router.back() : router.replace('/employees')}><Text style={styles.secondaryButtonText}>Hủy</Text></Pressable>
  </ScrollView></KeyboardAvoidingView></ProtectedScreen>;
}
