import { type ReactNode, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '@/src/hrm/UI';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  busy: boolean;
  error: string;
  close: () => void;
  confirm?: () => void;
  label?: string;
  disabled?: boolean;
};

export function ConfirmationDialog({ title, subtitle, children, busy, error, close, confirm, label, disabled }: Props) {
  const compact = useWindowDimensions().width < 540 || Platform.OS !== 'web';
  return <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) close(); }}>
    <SafeAreaView style={s.overlay}>
      <KeyboardAvoidingView style={s.center} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        enabled={Platform.OS !== 'web'}>
        <View style={s.card}>
          <View style={s.header}>
            <Text accessibilityRole="header" style={s.title}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Đóng" hitSlop={10} disabled={busy} onPress={close}>
              <Icon name="close" color="#475569" size={24} />
            </Pressable>
          </View>
          <ScrollView style={s.scroll} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            {!!subtitle && <Text style={s.muted}>{subtitle}</Text>}
            {children}
            {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
          </ScrollView>
          <View style={s.footer}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={[s.button, compact && s.equal]}>
              <Text style={s.bold}>{confirm ? 'Hủy' : 'Đóng'}</Text>
            </Pressable>
            {confirm && <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={confirm}
              style={[s.button, s.primary, compact && s.equal, (busy || disabled) && s.disabled]}>
              {busy ? <ActivityIndicator color="white" /> : <Text style={[s.bold, s.white]}>{label}</Text>}
            </Pressable>}
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

export function Warning({ children }: { children: ReactNode }) {
  return <View style={s.warning}>
    <Icon name="warning-outline" size={17} color="#92400e" />
    <Text style={s.message}>{children}</Text>
  </View>;
}

export function ReasonField({ label, placeholder, value, onChange, busy }: {
  label: string; placeholder: string; value: string; onChange: (text: string) => void; busy: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return <View style={s.group}>
    <Text style={s.bold}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor="#64748b"
      multiline maxLength={500} editable={!busy} value={value} onChangeText={onChange}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={[s.input, focused && s.focus]} />
  </View>;
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: { width: '92%', maxWidth: Platform.OS === 'web' ? 480 : undefined, maxHeight: '94%',
    backgroundColor: 'white', borderRadius: 16, padding: 20, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { flexShrink: 1, fontSize: 20, fontWeight: '700', color: '#0f172a' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: 14 },
  muted: { color: '#64748b' },
  error: { color: '#b91c1c' },
  warning: { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: '#fffbeb', borderRadius: 10 },
  message: { flexShrink: 1, color: '#854d0e', lineHeight: 20 },
  group: { gap: 8 },
  input: { height: 80, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 9, padding: 11,
    color: '#0f172a', textAlignVertical: 'top', outlineWidth: 0 },
  focus: { borderColor: '#00796b' },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
  button: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1,
    borderColor: '#cbd5e1', backgroundColor: 'white', alignItems: 'center', justifyContent: 'center' },
  equal: { flexBasis: 0, flexGrow: 1 },
  primary: { backgroundColor: '#00796b', borderColor: '#00796b' },
  disabled: { opacity: 0.55 },
  bold: { fontWeight: '700', color: '#1e293b' },
  white: { color: 'white', textAlign: 'center' },
});
