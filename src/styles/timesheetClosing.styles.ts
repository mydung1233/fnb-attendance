import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors } = theme;

export const timesheetClosingStyles = StyleSheet.create({
  panel: { gap: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: colors.white },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  info: { flexBasis: 300, flexGrow: 1, flexShrink: 1, gap: 5 },
  meta: { fontSize: 13, color: colors.muted },
  link: { paddingVertical: 10, paddingHorizontal: 3, fontSize: 13, fontWeight: '600', color: colors.action },
  warning: { color: colors.warning, fontSize: 13, fontWeight: '600' },
  row: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  heading: { maxWidth: '100%', color: colors.navy, fontSize: 20, fontWeight: '700' },
  text: { color: colors.navy, fontSize: 14 },
  badge: { fontSize: 12, color: colors.warningText, backgroundColor: colors.warningSoft, borderRadius: 14, paddingVertical: 5, paddingHorizontal: 10, fontWeight: '700' },
  closed: { color: colors.successText, backgroundColor: colors.successSoft },
  issue: { borderTopWidth: 1, borderColor: colors.primaryBorder, paddingVertical: 8, gap: 6 },
  bold: { fontWeight: '700' },
});
