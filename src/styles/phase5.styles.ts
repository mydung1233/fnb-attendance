import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius, spacing } = theme;

export const phase5Styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  page: { alignSelf: 'center', width: '100%', maxWidth: 1100, padding: spacing.md, gap: spacing.sm },
  report: { maxWidth: 1720, gap: 16 },
  card: { backgroundColor: colors.white, padding: spacing.md, borderRadius: radius.medium, borderWidth: 1, borderColor: colors.border, gap: spacing.sm, ...theme.shadow.card },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  title: { fontWeight: '700', color: colors.ink, fontSize: 16 },
  muted: { color: colors.muted },
  input: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, padding: spacing.sm, borderRadius: radius.small, color: colors.ink },
});
