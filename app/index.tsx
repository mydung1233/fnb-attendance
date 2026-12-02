import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { indexStyles as styles } from '@/src/styles/index.styles';

export default function Index() {
  const { session, profile, loading } = useSession();
  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  return <Redirect href={session && profile ? '/dashboard' : '/login'} />;
}
