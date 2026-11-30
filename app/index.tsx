import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';

export default function Index() {
  const { session, profile, loading } = useSession();
  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  return <Redirect href={session && profile ? '/dashboard' : '/login'} />;
}
const styles = StyleSheet.create({ center: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
