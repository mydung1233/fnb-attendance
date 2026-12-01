import { useEffect, useState } from 'react';
import { Alert, Button, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ProtectedScreen, styles } from '@/src/phase2/access';
import { createEmployee, listBranches } from '@/src/phase2/service';
import type { Branch } from '@/src/phase2/types';

export default function NewEmployeeScreen() {
  const [form, setForm] = useState({ email: '', password: '', fullName: '', employeeCode: '', role: 'EMPLOYEE' as 'MANAGER' | 'EMPLOYEE', phone: '', employmentType: 'FULL_TIME' as 'FULL_TIME' | 'PART_TIME', startDate: new Date().toISOString().slice(0, 10), branchId: '' });
  const [saving, setSaving] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  useEffect(() => { void listBranches().then((result) => setBranches((result.data ?? []) as Branch[])); }, []);
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const save = async () => {
    if (form.password.length < 12 || !form.email || !form.fullName || !form.employeeCode) {
      Alert.alert('Dữ liệu chưa hợp lệ', 'Email, họ tên, mã nhân viên và mật khẩu tối thiểu 12 ký tự là bắt buộc.');
      return;
    }
    setSaving(true);
    const result = await createEmployee({ ...form, branchId: form.branchId || null });
    setSaving(false);
    if (result.error) Alert.alert('Không thể tạo tài khoản', result.error.message);
    else { Alert.alert('Đã tạo tài khoản'); router.replace('/employees' as never); }
  };
  return <ProtectedScreen roles={['ADMIN']}><View style={styles.screen}>
    <Text style={styles.title}>Thêm nhân viên</Text>
    <Text style={styles.muted}>Mật khẩu chỉ gửi tới Edge Function và không lưu trong bảng nghiệp vụ.</Text>
    {(['email', 'password', 'fullName', 'employeeCode', 'phone', 'startDate'] as const).map((key) =>
      <TextInput key={key} style={styles.input} placeholder={key} secureTextEntry={key === 'password'} value={form[key]} onChangeText={(value) => update(key, value)} />)}
    <Text>Chi nhánh phân công (không bắt buộc)</Text>
    {branches.map((branch) => <Button key={branch.id} title={form.branchId === branch.id ? `✓ ${branch.branch_code} — ${branch.name}` : `${branch.branch_code} — ${branch.name}`} onPress={() => update('branchId', form.branchId === branch.id ? '' : branch.id)} />)}
    <Button title={form.role === 'EMPLOYEE' ? 'Vai trò: EMPLOYEE (đổi thành MANAGER)' : 'Vai trò: MANAGER (đổi thành EMPLOYEE)'} onPress={() => update('role', form.role === 'EMPLOYEE' ? 'MANAGER' : 'EMPLOYEE')} />
    <Button title={form.employmentType === 'FULL_TIME' ? 'FULL_TIME (đổi PART_TIME)' : 'PART_TIME (đổi FULL_TIME)'} onPress={() => update('employmentType', form.employmentType === 'FULL_TIME' ? 'PART_TIME' : 'FULL_TIME')} />
    <Button title={saving ? 'Đang tạo...' : 'Tạo tài khoản'} disabled={saving} onPress={() => void save()} />
  </View></ProtectedScreen>;
}
