import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors } = theme;
export const schedulingStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, width: '100%', maxWidth: 1560, alignSelf: 'center' },
  title: { color: colors.ink, fontSize: 29, fontWeight: '800' },
  subtitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  body: { color: colors.ink, fontSize: 14, flexShrink: 1 },
  strong: { color: colors.ink, fontWeight: '700', flexShrink: 1 },
  muted: { color: colors.muted, fontSize: 13, flexShrink: 1 },
  button: { backgroundColor: colors.navy, paddingVertical: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderRadius: 9 },
  buttonText: { color: colors.white, fontWeight: '700' },
  secondary: { backgroundColor: '#e5edf7' },
  secondaryText: { color: colors.navy },
  danger: { backgroundColor: colors.danger },
  disabled: { opacity: 0.5 },
  card: { backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 9 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  field: { gap: 5 },
  input: { backgroundColor: colors.white, color: colors.ink, borderWidth: 1, borderColor: '#a8bbd0', borderRadius: 9, padding: 10, minHeight: 44 },
  error: { color: colors.danger, fontWeight: '600' },
  success: { color: colors.success, fontWeight: '600' },
  warning: { color: '#92400e', fontSize: 13, fontWeight: '600' },
  table: { borderColor: colors.border, borderWidth: 1, borderRadius: 10, backgroundColor: colors.white, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  cell: { width: 170, padding: 8, gap: 8, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  nameCell: { width: 155, backgroundColor: '#eff4fb' },
  head: { backgroundColor: '#e5edf7' },
  schedule: { backgroundColor: '#edf4fc', borderColor: '#d0deef', borderWidth: 1, padding: 9, borderRadius: 8, gap: 4, minHeight: 44 },
  cancelled: { backgroundColor: '#f0f1f3' },
  list: { maxHeight: 280 },
});
