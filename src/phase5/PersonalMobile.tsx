import { Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../hrm/UI';
import { theme } from '../styles/theme';

export function PlainIcon({ label, icon, onPress, disabled, white }: {
  label: string; icon: IconName; onPress: () => void; disabled?: boolean; white?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    accessibilityState={{ disabled }} onPress={onPress}
    style={({ pressed }) => [phone.icon, { opacity: disabled ? 0.35 : pressed ? 0.65 : 1 }]}>
    <Icon name={icon} size={white ? 22 : 20} color={white ? 'white' : theme.colors.action} />
  </Pressable>;
}

export function PersonalHeader({ back, reload, loading, embedded }: {
  back: () => void; reload: () => void; loading: boolean; embedded?: boolean;
}) {
  return <SafeAreaView edges={embedded ? [] : ['top']} style={phone.header}>
    <PlainIcon white label="Quay lại" icon="arrow-back" onPress={back} />
    <Text accessibilityRole="header" style={phone.title}>Tổng hợp công</Text>
    <PlainIcon white label="Làm mới" icon="refresh" disabled={loading} onPress={reload} />
  </SafeAreaView>;
}

const divider = '#e6e9ed';
export const phone = StyleSheet.create({
  header: { backgroundColor: theme.colors.navy, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 2 },
  title: { flex: 1, textAlign: 'center', color: 'white', fontSize: 18, fontWeight: '700' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  page: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16, gap: 16 },
  period: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  month: { color: '#18232c', fontWeight: '700', fontSize: 18 },
  card: { backgroundColor: 'white', borderRadius: 16, padding: 16, gap: 12 },
  caption: { color: '#656d79', fontSize: 13 },
  stamp: { borderTopWidth: 1, borderColor: divider, paddingTop: 10, fontSize: 12, color: '#656d79' },
  list: { backgroundColor: 'white', borderRadius: 16, paddingHorizontal: 10, overflow: 'hidden' },
  shift: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, gap: 6 },
  rule: { borderTopWidth: 1, borderColor: divider },
  date: { width: 50, textAlign: 'center', color: '#354151', fontSize: 13, fontWeight: '600' },
  shiftName: { flex: 1, minWidth: 0, gap: 4, paddingLeft: 10, borderLeftWidth: 1, borderColor: divider },
  strong: { color: '#151d26', fontSize: 14, fontWeight: '700' },
  credit: { width: '35%', alignItems: 'flex-end', gap: 4 },
  badge: { alignSelf: 'flex-end', maxWidth: '100%', textAlign: 'center', fontSize: 11, paddingHorizontal: 6, paddingVertical: 3 },
  more: { paddingVertical: 14, alignItems: 'center', borderTopWidth: 1, borderColor: divider },
});
