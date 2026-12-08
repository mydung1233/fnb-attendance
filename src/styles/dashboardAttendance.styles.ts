import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius, spacing } = theme;

export const dashboardAttendanceStyles = StyleSheet.create({
  card: {
    minHeight: 100, borderRadius: radius.large, backgroundColor: colors.action,
    padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md,
  },
  checkout: { backgroundColor: colors.navy },
  completed: { backgroundColor: '#14633C' },
  icon: {
    width: 50, height: 50, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.medium, backgroundColor: colors.white,
  },
  content: { flex: 1, gap: 3 },
  title: { color: colors.white, fontSize: 21, fontWeight: '800' },
  shift: { color: colors.white, marginTop: 4, fontSize: 15, fontWeight: '700' },
  text: { color: colors.lightBlue, fontSize: 14 },
  reason: { color: colors.white, marginTop: 4, fontSize: 14, fontWeight: '600' },
});
