import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Switch, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ProtectedScreen, styles } from '@/src/phase2/access';
import { listBranches, updateBranch } from '@/src/phase2/service';
import type { Branch } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';

export default function BranchDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [branch, setBranch] = useState<Branch | null>(null);
  const [saving, setSaving] = useState(false);
  const { profile } = useSession();
  const load = useCallback(async () => {
    const result = await listBranches();
    setBranch((result.data ?? []).find((item) => item.id === id) as Branch | undefined ?? null);
  }, [id]);
  // The effect synchronizes the screen with the remote branch query.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  if (!branch) return <ProtectedScreen roles={['ADMIN', 'MANAGER']}><View style={styles.center}><Text>Đang tải chi nhánh...</Text></View></ProtectedScreen>;
  const save = async () => {
    setSaving(true);
    const result = await updateBranch(branch.id, { name: branch.name, address: branch.address, latitude: branch.latitude, longitude: branch.longitude, attendance_radius_m: branch.attendance_radius_m, is_active: branch.is_active });
    setSaving(false);
    if (result.error) Alert.alert('Không thể cập nhật', result.error.message);
    else { Alert.alert('Đã lưu'); router.replace('/branches' as never); }
  };
  const canEdit = profile?.role === 'ADMIN';
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}><View style={styles.screen}>
    <Text style={styles.title}>{branch.branch_code}</Text>
    {canEdit ? <>
      <TextInput style={styles.input} value={branch.name} onChangeText={(name) => setBranch({ ...branch, name })} />
      <TextInput style={styles.input} value={branch.address} onChangeText={(address) => setBranch({ ...branch, address })} />
      <Text>Đang hoạt động</Text><Switch value={branch.is_active} onValueChange={(is_active) => setBranch({ ...branch, is_active })} />
      <Button title={saving ? 'Đang lưu...' : 'Lưu thay đổi'} disabled={saving} onPress={() => void save()} />
    </> : <>
      <Text>Địa chỉ: {branch.address}</Text>
      <Text>Tọa độ: {branch.latitude}, {branch.longitude}</Text>
      <Text>Bán kính cấu hình: {branch.attendance_radius_m} m</Text>
    </>}
  </View></ProtectedScreen>;
}
