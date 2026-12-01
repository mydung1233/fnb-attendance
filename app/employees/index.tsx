import { Link } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Button, FlatList, RefreshControl, Text, TextInput, View } from 'react-native';
import { ProtectedScreen, styles } from '@/src/phase2/access';
import { listEmployees } from '@/src/phase2/service';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';

export default function EmployeesScreen() {
  const [rows, setRows] = useState<EmployeeDirectoryRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const { profile } = useSession();
  const load = useCallback(async () => {
    setLoading(true);
    const result = await listEmployees({ searchText: search });
    setRows(result.data ?? []);
    setLoading(false);
  }, [search]);
  // The effect synchronizes the screen with the remote employee query.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}><View style={styles.screen}>
    <Text style={styles.title}>Nhân viên</Text>
    <TextInput style={styles.input} placeholder="Tìm theo tên hoặc mã nhân viên" value={search} onChangeText={setSearch} onSubmitEditing={() => void load()} />
    {profile?.role === 'ADMIN' && <Link href={'/employees/new' as never}><Button title="Thêm nhân viên" /></Link>}
    <FlatList
      data={rows}
      keyExtractor={(item) => item.user_id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      ListEmptyComponent={<Text style={styles.muted}>Chưa có dữ liệu trong phạm vi được phép.</Text>}
      renderItem={({ item }) => <Link href={`/employees/${item.user_id}` as never}><View style={styles.row}>
        <Text>{item.full_name || item.email} — {item.role}</Text>
        <Text style={styles.muted}>{item.employee_code} · {item.branch_name ?? 'Chưa phân công'}</Text>
      </View></Link>}
    />
  </View></ProtectedScreen>;
}
