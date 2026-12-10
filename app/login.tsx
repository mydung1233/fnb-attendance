import { useState } from 'react';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { loginStyles as styles } from '@/src/styles/login.styles';
import { theme } from '@/src/styles/theme';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';

export default function LoginScreen() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [focusedField, setFocusedField] = useState<'email' | 'password' | null>(null);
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

  return <SafeAreaView style={styles.safe}>
    <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <View style={styles.brandRow}>
            <View style={styles.brandIcon}>
              <Ionicons name="storefront-outline" size={22} color={theme.colors.white} />
            </View>
            <View style={styles.brandText}>
              <Text accessibilityRole="header" style={styles.title}>FNB Attendance</Text>
              <Text style={styles.subtitle}>Đăng nhập vào hệ thống · Chấm công &amp; giao ca F&amp;B</Text>
            </View>
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              accessibilityLabel="Email"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholder="Email"
              placeholderTextColor={theme.colors.placeholder}
              value={email}
              onChangeText={setEmail}
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField(current => (current === 'email' ? null : current))}
              style={[styles.input, focusedField === 'email' && styles.inputFocused]}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Mật khẩu</Text>
            <TextInput
              accessibilityLabel="Mật khẩu"
              autoComplete="password"
              secureTextEntry
              placeholder="Mật khẩu"
              placeholderTextColor={theme.colors.placeholder}
              value={password}
              onChangeText={setPassword}
              onFocus={() => setFocusedField('password')}
              onBlur={() => setFocusedField(current => (current === 'password' ? null : current))}
              onSubmitEditing={() => void handleLogin()}
              style={[styles.input, focusedField === 'password' && styles.inputFocused]}
            />
          </View>
          <Feedback error={error} />
          <Action kind="primary" disabled={busy || !email.trim() || !password} onPress={() => void handleLogin()}>
            {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Action>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
