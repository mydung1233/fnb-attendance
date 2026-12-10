import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius, spacing } = theme;

export const dashboardAttendanceStyles = StyleSheet.create({
  card: {
    minHeight: 100, borderRadius: radius.large, backgroundColor: colors.action,
    padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    ...theme.shadow.elevated,
  },
  checkout: { backgroundColor: colors.accent },
  pressed: { opacity: 0.9 },
  neutral: {
    minHeight: 0, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border,
    ...theme.shadow.card,
  },
  neutralTitle: { color: colors.navy, fontSize: 16, fontWeight: '800' },
  neutralText: { color: colors.muted, fontSize: 14 },
  warning: {
    minHeight: 0, backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warningBorder,
    ...theme.shadow.card,
  },
  warningTitle: { color: colors.warning, fontSize: 16, fontWeight: '800' },
  warningRow: { gap: 5, marginTop: spacing.sm },
  icon: {
    width: 50, height: 50, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.medium, backgroundColor: colors.white,
  },
  content: { flex: 1, gap: 3 },
  title: { color: colors.white, fontSize: 21, fontWeight: '800' },
  shift: { color: colors.white, marginTop: 4, fontSize: 15, fontWeight: '700' },
  text: { color: colors.lightBlue, fontSize: 14 },
  checkoutText: { color: colors.accentSoft },
});
