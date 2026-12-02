import { Redirect, router } from 'expo-router';
import { ActivityIndicator, Button, Pressable, Text, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { getRoleSummary } from '@/src/auth/rbac';
import { dashboardStyles as styles } from '@/src/styles/dashboard.styles';

export default function DashboardScreen() {
  const { session, profile, loading, signOut } = useSession();
  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  if (!session || !profile) return <Redirect href="/login" />;

  return <View style={styles.container}>
    <Text style={styles.title}>Dashboard</Text>
    <Text>Xin chào {profile.full_name || session.user.email}</Text>
    <Text style={styles.role}>Quyền: {profile.role}</Text>
    <Text>{getRoleSummary(profile.role)}</Text>
    {(profile.role === 'ADMIN' || profile.role === 'MANAGER') && <Pressable accessibilityRole="button" style={styles.navButton} onPress={() => router.push('/branches')}><Text style={styles.navButtonText}>Quản lý chi nhánh</Text></Pressable>}
    {(profile.role === 'ADMIN' || profile.role === 'MANAGER') && <Pressable accessibilityRole="button" style={styles.navButton} onPress={() => router.push('/employees')}><Text style={styles.navButtonText}>Quản lý nhân viên</Text></Pressable>}
    <Text style={styles.note}>Phase 1: quản lý phiên và phân quyền cơ bản đã sẵn sàng.</Text>
    <Button title="Đăng xuất" onPress={() => void signOut()} />
  </View>;
}
