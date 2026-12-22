import { Platform, StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors } = theme;

export const filterPopoverStyles = StyleSheet.create({
  trigger: { minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.white, flexDirection: 'row', gap: 8, borderWidth: 1, borderRadius: 8, borderColor: colors.border },
  caption: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: colors.navy },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheet: { width: '100%', maxHeight: '75%', alignSelf: 'center', padding: 10, backgroundColor: colors.white,
    borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 10 },
  options: { flexGrow: 0 },
  option: { minHeight: Platform.OS === 'web' ? 36 : 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: 'transparent' },
  active: { backgroundColor: colors.lightBlue },
  focus: { borderColor: colors.action, backgroundColor: colors.lightBlue },
  label: { flexShrink: 1, fontSize: 13, color: colors.navy },
  check: { color: colors.action, fontWeight: '700' },
  search: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, color: colors.navy, padding: 8, marginBottom: 5 },
  calendar: { padding: 5, gap: 4 },
  calendarRow: { flexDirection: 'row', alignItems: 'center' },
  calendarTitle: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '700', color: colors.navy },
  day: { flex: 1, minWidth: 0, minHeight: Platform.OS === 'web' ? 36 : 44,
    justifyContent: 'center', alignItems: 'center', borderRadius: 6 },
  outsideMonth: { opacity: 0.55 },
});
