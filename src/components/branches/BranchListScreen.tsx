import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ProtectedScreen } from '@/src/phase2/access';
import { listBranches, updateBranch } from '@/src/phase2/service';
import type { Branch } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';
import { BranchShell } from '@/src/components/branches/BranchShell';
import { branchStyles as styles } from '@/src/styles/branches/branchShared.styles';
import { theme } from '@/src/styles/theme';

export default function BranchListScreen() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { profile } = useSession();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listBranches();
      setError(result.error?.message ?? null);
      setBranches((result.data ?? []) as Branch[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Không thể tải danh sách chi nhánh.');
      setBranches([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // The effect synchronizes the screen with the remote branch query.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const toggleActive = (branch: Branch) => {
    const nextActive = !branch.is_active;
    Alert.alert(nextActive ? 'Kích hoạt chi nhánh?' : 'Ngừng hoạt động chi nhánh?', 'Dữ liệu chi nhánh sẽ được giữ nguyên.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xác nhận', onPress: () => void (async () => {
        const result = await updateBranch(branch.id, { is_active: nextActive });
        if (result.error) Alert.alert('Không thể cập nhật', result.error.message);
        else { Alert.alert(nextActive ? 'Đã kích hoạt chi nhánh.' : 'Đã ngừng hoạt động chi nhánh.'); void load(); }
      })() },
    ]);
  };

  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>
    <BranchShell><View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}>
        <View style={styles.header}>
          <View><Text style={styles.eyebrow}>F&B ATTENDANCE</Text><Text style={styles.title}>Chi nhánh</Text><Text style={styles.subtitle}>Cấu hình địa điểm và bán kính chấm công</Text></View>
          {profile?.role === 'ADMIN' && <Pressable accessibilityRole="button" style={styles.addButton} onPress={() => router.push('/branches/new')}><Text style={styles.addButtonText}>+ Thêm</Text></Pressable>}
        </View>
        {!!error && <Text style={styles.error}>{error}</Text>}
        {loading && branches.length === 0 ? <View style={styles.empty}><ActivityIndicator color={theme.colors.action} /><Text style={styles.emptyText}>Đang tải chi nhánh...</Text></View> : branches.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>Chưa có chi nhánh</Text><Text style={styles.emptyText}>Tạo chi nhánh đầu tiên để bắt đầu quản lý địa điểm.</Text></View> : branches.map((branch) => <View key={branch.id} style={styles.card}>
          <Pressable accessibilityRole="button" onPress={() => router.push(`/branches/${branch.id}`)}>
            <View style={styles.cardHeader}><View style={styles.cardTitle}><Text style={styles.cardName}>{branch.name}</Text><Text style={styles.code}>{branch.branch_code}</Text></View><View style={[styles.status, branch.is_active ? styles.activeStatus : styles.inactiveStatus]}><Text style={[styles.statusText, branch.is_active ? styles.activeText : styles.inactiveText]}>{branch.is_active ? 'ĐANG HOẠT ĐỘNG' : 'ĐÃ NGỪNG'}</Text></View></View>
            <Text style={styles.address}>{branch.address}</Text>
            <View style={styles.metaRow}><View style={styles.meta}><Text style={styles.metaLabel}>GPS</Text><Text style={styles.metaValue}>{branch.latitude.toFixed(5)}, {branch.longitude.toFixed(5)}</Text></View><View style={styles.meta}><Text style={styles.metaLabel}>Bán kính</Text><Text style={styles.metaValue}>{branch.attendance_radius_m} m</Text></View></View>
          </Pressable>
          <View style={styles.actionRow}><Pressable accessibilityRole="button" style={styles.actionButton} onPress={() => router.push(`/branches/${branch.id}`)}><Text style={styles.actionText}>Sửa chi nhánh</Text></Pressable>{profile?.role === 'ADMIN' && <Pressable accessibilityRole="button" style={[styles.actionButton, styles.actionButtonDanger]} onPress={() => toggleActive(branch)}><Text style={[styles.actionText, styles.dangerText]}>{branch.is_active ? 'Ngừng hoạt động' : 'Kích hoạt lại'}</Text></Pressable>}</View>
        </View>)}
      </ScrollView>
    </View></BranchShell>
  </ProtectedScreen>;
}
