import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ProtectedScreen, styles } from '@/src/phase2/access';
import { assignEmployeeToBranch, listBranches, listEmployees } from '@/src/phase2/service';
import type { Branch, EmployeeDirectoryRow } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';

export default function EmployeeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [employee, setEmployee] = useState<EmployeeDirectoryRow | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const { profile } = useSession();
  const load = useCallback(async () => {
    const result = await listEmployees({ userId: id });
    setEmployee(result.data?.[0] ?? null);
  }, [id]);
  // The effect synchronizes the screen with the remote employee query.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (profile?.role === 'ADMIN') void listBranches().then((result) => setBranches((result.data ?? []) as Branch[])); }, [profile?.role]);
  const assign = async (branchId: string) => {
    if (!employee) return;
    const result = await assignEmployeeToBranch(employee.user_id, branchId);
    if (result.error) Alert.alert('Không thể phân công', result.error.message);
    else { Alert.alert('Đã phân công'); void load(); }
  };
  return <ProtectedScreen roles={['ADMIN', 'MANAGER', 'EMPLOYEE']}><View style={styles.screen}>
    {!employee ? <Text>Đang tải hồ sơ...</Text> : <>
      <Text style={styles.title}>{employee.full_name || employee.email}</Text>
      <Text>Email: {employee.email}</Text>
      <Text>Mã nhân viên: {employee.employee_code}</Text>
      <Text>Vai trò: {employee.role}</Text>
      <Text>Loại hình: {employee.employment_type}</Text>
      <Text>Chi nhánh: {employee.branch_name ?? 'Chưa phân công'}</Text>
      <Text>Trạng thái: {employee.is_active ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}</Text>
      {profile?.role === 'ADMIN' && <>
        <Text>Điều chuyển chi nhánh</Text>
        {branches.map((branch) => <Button key={branch.id} title={`${branch.branch_code} — ${branch.name}`} onPress={() => void assign(branch.id)} />)}
      </>}
    </>}
  </View></ProtectedScreen>;
}
