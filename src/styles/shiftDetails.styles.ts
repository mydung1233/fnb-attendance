import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius, spacing } = theme;

export const shiftDetailsStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { alignSelf: 'center', width: '100%', maxWidth: 760, padding: spacing.md, gap: spacing.md },
  hero: { backgroundColor: colors.navy, borderRadius: radius.large, padding: spacing.lg, gap: spacing.xs },
  heroTitle: { color: colors.white, fontSize: 25, fontWeight: '700' },
  heroText: { color: colors.white, fontSize: 15 },
  badge: { alignSelf: 'flex-start', backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  badgeText: { color: colors.navy, fontWeight: '700' },
  card: { backgroundColor: colors.white, borderRadius: radius.medium, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.sm },
  subcard: { backgroundColor: colors.background, borderRadius: radius.small, borderWidth: 1, borderColor: colors.border, padding: spacing.sm, gap: spacing.xs },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  label: { color: colors.muted },
  value: { color: colors.ink, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.md, rowGap: spacing.xs },
  metric: { flexGrow: 1, minWidth: 105, paddingVertical: spacing.xs, gap: 4 },
  menu: { borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: spacing.sm, minHeight: 54, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  menuIcon: { padding: 8, borderRadius: radius.small, backgroundColor: colors.lightBlue },
  menuLabel: { color: colors.navy, fontWeight: '600', flex: 1 },
  menuMeta: { color: colors.muted, fontSize: 13 },
  menuDisabled: { opacity: 0.48 },
  note: { color: colors.muted, fontSize: 13 },
});
