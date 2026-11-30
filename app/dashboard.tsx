import { Redirect } from 'expo-router';
import { Button, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { getRoleSummary } from '@/src/auth/rbac';

export default function DashboardScreen() {
  const { session, profile, signOut } = useSession();
  if (!session) return <Redirect href="/login" />;
  return <View style={styles.container}><Text style={styles.title}>Dashboard</Text><Text>Xin chào {profile?.full_name || session.user.email}</Text><Text style={styles.role}>Quyền: {profile?.role || 'Đang tải...'}</Text><Text>{profile ? getRoleSummary(profile.role) : 'Đang tải hồ sơ...'}</Text><Text style={styles.note}>Phase 1: quản lý phiên và phân quyền cơ bản đã sẵn sàng.</Text><Button title="Đăng xuất" onPress={signOut} /></View>;
}
const styles = StyleSheet.create({ container: { flex: 1, padding: 24, paddingTop: 80, gap: 16, backgroundColor: '#f8fafc' }, title: { fontSize: 30, fontWeight: '700', color: '#0f172a' }, role: { fontWeight: '600', color: '#2563eb' }, note: { color: '#475569', marginVertical: 16 } });
