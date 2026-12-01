import { Link, Redirect } from 'expo-router';
import { ActivityIndicator, Button, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { getRoleSummary } from '@/src/auth/rbac';

export default function DashboardScreen() {
  const { session, profile, loading, signOut } = useSession();
  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  if (!session || !profile) return <Redirect href="/login" />;

  return <View style={styles.container}>
    <Text style={styles.title}>Dashboard</Text>
    <Text>Xin chào {profile.full_name || session.user.email}</Text>
    <Text style={styles.role}>Quyền: {profile.role}</Text>
    <Text>{getRoleSummary(profile.role)}</Text>
    {(profile.role === 'ADMIN' || profile.role === 'MANAGER') && <Link href={'/branches' as never}>Quản lý chi nhánh</Link>}
    {(profile.role === 'ADMIN' || profile.role === 'MANAGER') && <Link href={'/employees' as never}>Quản lý nhân viên</Link>}
    <Text style={styles.note}>Phase 1: quản lý phiên và phân quyền cơ bản đã sẵn sàng.</Text>
    <Button title="Đăng xuất" onPress={() => void signOut()} />
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, paddingTop: 80, gap: 16, backgroundColor: '#f8fafc' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 30, fontWeight: '700', color: '#0f172a' },
  role: { fontWeight: '600', color: '#2563eb' },
  note: { color: '#475569', marginVertical: 16 },
});
