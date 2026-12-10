import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors } = theme;

export const timesheetClosingStyles = StyleSheet.create({
  panel: { gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.primaryBorder, backgroundColor: colors.lightBlue },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  heading: { color: colors.navy, fontSize: 16, fontWeight: '700' },
  text: { color: colors.navy, fontSize: 14 },
  badge: { color: colors.warningText, backgroundColor: colors.warningSoft, borderRadius: 14, paddingVertical: 5, paddingHorizontal: 10, fontWeight: '700' },
  closed: { color: colors.successText, backgroundColor: colors.successSoft },
  issue: { borderTopWidth: 1, borderColor: colors.primaryBorder, paddingVertical: 8, gap: 6 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.overlay, padding: 16 },
  dialog: { width: '100%', maxWidth: 540, maxHeight: '90%', flexShrink: 1, backgroundColor: colors.white, borderRadius: 12 },
  dialogContent: { padding: 16, gap: 12 },
  field: { color: colors.navy, padding: 10, minHeight: 68, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 8, textAlignVertical: 'top' },
});
