import type { ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../hrm/UI';
import { businessDate, formatCalendarDate, formatClock } from '../phase3/dates';

export const stamp = (value: string) => formatClock(value) + ' · ' + formatCalendarDate(businessDate(new Date(value)));

export function monthLayout(width: number, personal: boolean) {
  return { wide: Platform.OS === 'web' && width >= (personal ? 720 : 900), fourColumns: width >= 620 };
}

export function MonthButton({ label, onPress, icon, primary, grow, disabled }: {
  label: string; onPress: () => void; icon?: IconName; primary?: boolean; grow?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ hovered, pressed }) => [u.button, grow && u.grow, primary && u.primary,
      (hovered || pressed) && { opacity: 0.8 }, disabled && { opacity: 0.5 }]}>
    {icon && <Icon name={icon} size={17} color={primary ? 'white' : '#00796b'} />}
    <Text style={[u.label, primary && { color: 'white' }]}>{label}</Text>
  </Pressable>;
}

export function MonthSheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return <Modal transparent animationType="fade" onRequestClose={close}>
    <View style={u.overlay}>
      <Pressable accessibilityLabel="Đóng" accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={close} />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={u.sheet}>
        <View style={u.line}>
          <Text accessibilityRole="header" style={u.title}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng" hitSlop={10} onPress={close}><Icon name="close" /></Pressable>
        </View>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 14 }}>{children}</ScrollView>
      </SafeAreaView>
    </View>
  </Modal>;
}

export function Exceptions({ late, early, absent }: { late: number; early: number; absent: number }) {
  if (!late && !early && !absent) return null;
  return <View style={u.wrap}>
    {([['Đi muộn', late], ['Về sớm', early], ['Vắng không phép', absent]] as const).map(([label, n], i) =>
      n > 0 && <View key={label} style={u.inline}>
        <Icon name={i === 2 ? 'alert-circle-outline' : 'time-outline'} color={i === 2 ? '#b42318' : '#c0660e'} size={16} />
        <Text style={{ fontSize: 13, color: i === 2 ? '#b42318' : '#9a5009' }}>{label} {n} lần</Text>
      </View>)}
  </View>;
}

export const u = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { backgroundColor: 'white', padding: 20, gap: 18, maxHeight: '85%', borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { color: '#192530', fontWeight: '700', fontSize: 19, flexShrink: 1 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  inline: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: 'white', gap: 6,
    borderColor: '#00796b', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12 },
  grow: { flex: 1, minWidth: 0 },
  primary: { backgroundColor: '#00796b' },
  label: { color: '#00796b', fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  amount: { fontSize: 32, fontWeight: '700', color: '#005e54' },
  metric: { flex: 1, alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  number: { fontSize: 19, color: '#13232c', fontWeight: '700' },
  track: { height: 8, borderRadius: 6, backgroundColor: '#e9edef', overflow: 'hidden' },
});
