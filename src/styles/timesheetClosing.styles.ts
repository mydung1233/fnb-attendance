import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors } = theme;

export const timesheetClosingStyles = StyleSheet.create({
  panel: { gap: 10, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: colors.white },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  info: { flexBasis: 300, flexGrow: 1, flexShrink: 1, gap: 5 },
  meta: { fontSize: 13, color: colors.muted },
  link: { paddingVertical: 10, paddingHorizontal: 3, fontSize: 13, fontWeight: '600', color: colors.action },
  warning: { color: colors.warning, fontSize: 13, fontWeight: '600' },
  row: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  heading: { maxWidth: '100%', color: colors.navy, fontSize: 16, fontWeight: '700' },
  text: { color: colors.navy, fontSize: 14 },
  badge: { fontSize: 12, color: colors.warningText, backgroundColor: colors.warningSoft, borderRadius: 14, paddingVertical: 5, paddingHorizontal: 10, fontWeight: '700' },
  closed: { color: colors.successText, backgroundColor: colors.successSoft },
  issue: { borderTopWidth: 1, borderColor: colors.primaryBorder, paddingVertical: 8, gap: 6 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.overlay, padding: 16 },
  dialog: { width: '100%', maxWidth: 540, maxHeight: '90%', flexShrink: 1, backgroundColor: colors.white, borderRadius: 12 },
  dialogContent: { padding: 16, gap: 12 },
  field: { color: colors.navy, padding: 10, minHeight: 68, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 8, textAlignVertical: 'top' },
});
