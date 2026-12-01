import { Link } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Button, FlatList, RefreshControl, Text, View } from 'react-native';
import { ProtectedScreen, styles } from '@/src/phase2/access';
import { listBranches } from '@/src/phase2/service';
import type { Branch } from '@/src/phase2/types';
import { useSession } from '@/src/auth/SessionProvider';

export default function BranchesScreen() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { profile } = useSession();
  const load = useCallback(async () => {
    setLoading(true);
    const result = await listBranches();
    setError(result.error?.message ?? null);
    setBranches((result.data ?? []) as Branch[]);
    setLoading(false);
  }, []);
  // The effect synchronizes the screen with the remote branch query.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  return <ProtectedScreen>
    <View style={styles.screen}>
      <Text style={styles.title}>Chi nhánh</Text>
      {error && <Text>{error}</Text>}
      {profile?.role === 'ADMIN' && <Link href={'/branches/new' as never}><Button title="Thêm chi nhánh" /></Link>}
      <FlatList
        data={branches}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
        ListEmptyComponent={<Text style={styles.muted}>Chưa có chi nhánh.</Text>}
        renderItem={({ item }) => <Link href={`/branches/${item.id}` as never}>
          <View style={styles.row}>
            <Text>{item.branch_code} — {item.name}</Text>
            <Text style={styles.muted}>{item.is_active ? 'Đang hoạt động' : 'Ngừng hoạt động'}</Text>
          </View>
        </Link>}
      />
    </View>
  </ProtectedScreen>;
}
