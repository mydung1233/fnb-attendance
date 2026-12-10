import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius, spacing } = theme;

export const attendanceStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 960, alignSelf: 'center', padding: spacing.lg, gap: spacing.md },
  layout: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, alignItems: 'flex-start' },
  column: { flexGrow: 1, flexShrink: 1, flexBasis: 350, minWidth: 0, gap: spacing.md },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.large, padding: spacing.md, gap: spacing.sm },
  notice: { backgroundColor: colors.lightBlue, borderRadius: radius.medium, padding: spacing.md, gap: spacing.xs },
  demoNotice: { backgroundColor: colors.warningSoft, borderRadius: radius.medium, padding: spacing.md, gap: spacing.xs },
  title: { color: colors.navy, fontWeight: '700', fontSize: 17 },
  body: { color: colors.ink, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 14 },
  warning: { color: colors.warning, fontWeight: '600' },
  error: { color: colors.danger, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
});
