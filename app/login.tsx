import { useState } from 'react';
import { router } from 'expo-router';
import { Alert, Button, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';

export default function LoginScreen() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleLogin() {
    if (busy) return;
    setBusy(true);
    const result = await signIn(email.trim(), password);
    setBusy(false);

    if (result.error) {
      Alert.alert('Đăng nhập thất bại', result.error.message);
      return;
    }
    if (result.profileError) {
      Alert.alert('Không thể mở ứng dụng', 'Không tải được hồ sơ hoặc hồ sơ không hợp lệ.');
      return;
    }
    router.replace('/dashboard');
  }

  return <View style={styles.container}>
    <Text style={styles.title}>FNB Attendance</Text>
    <Text style={styles.subtitle}>Đăng nhập vào hệ thống</Text>
    <TextInput autoCapitalize="none" keyboardType="email-address" placeholder="Email" value={email} onChangeText={setEmail} style={styles.input} />
    <TextInput secureTextEntry placeholder="Mật khẩu" value={password} onChangeText={setPassword} style={styles.input} />
    <Button title={busy ? 'Đang đăng nhập...' : 'Đăng nhập'} onPress={handleLogin} disabled={busy || !email || !password} />
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: '#f8fafc' },
  title: { fontSize: 30, fontWeight: '700', color: '#0f172a' },
  subtitle: { color: '#475569', marginBottom: 12 },
  input: { backgroundColor: '#fff', borderColor: '#cbd5e1', borderRadius: 8, borderWidth: 1, padding: 14 },
});
