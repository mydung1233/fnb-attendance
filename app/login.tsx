import { useState } from 'react';
import { router } from 'expo-router';
import { Text, TextInput, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { loginStyles as styles } from '@/src/styles/login.styles';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';

export default function LoginScreen() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleLogin() {
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError('');
    try {
      const result = await signIn(email.trim(), password);
      if (result.error) setError(result.error.message);
      else if (result.profileError) setError('Không tải được hồ sơ hoặc hồ sơ không hợp lệ.');
      else router.replace('/dashboard');
    } catch {
      setError('Không thể đăng nhập. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return <View style={styles.container}>
    <Text style={styles.title}>FNB Attendance</Text>
    <Text style={styles.subtitle}>Đăng nhập vào hệ thống</Text>
    <TextInput accessibilityLabel="Email" autoCapitalize="none" keyboardType="email-address" placeholder="Email"
      value={email} onChangeText={setEmail} style={styles.input} />
    <TextInput accessibilityLabel="Mật khẩu" secureTextEntry placeholder="Mật khẩu" value={password}
      onChangeText={setPassword} onSubmitEditing={() => void handleLogin()} style={styles.input} />
    <Feedback error={error} />
    <Action kind="primary" disabled={busy || !email.trim() || !password} onPress={() => void handleLogin()}>
      {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
    </Action>
  </View>;
}
