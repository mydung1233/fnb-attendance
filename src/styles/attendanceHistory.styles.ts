import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius, spacing } = theme;

export const attendanceHistoryStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 960, alignSelf: 'center', padding: spacing.lg, gap: spacing.md },
  muted: { color: colors.muted, fontSize: 14 },
  monthPanel: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.medium, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  monthControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  month: { color: colors.navy, fontWeight: '700', fontSize: 17 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'flex-start' },
  filter: { flexGrow: 1, flexBasis: 170, minWidth: 0 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stat: { flexGrow: 1, flexBasis: 125, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.medium, padding: spacing.md, gap: 4 },
  statValue: { color: colors.navy, fontSize: 24, fontWeight: '700' },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.large, padding: spacing.md, gap: spacing.sm },
  cardTop: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  cardHeading: { flexGrow: 1, flexBasis: 160, gap: 4 },
  cardTitle: { color: colors.ink, fontWeight: '700', fontSize: 16 },
  status: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.pill, fontWeight: '700' },
  OPEN: { backgroundColor: colors.lightBlue, color: colors.navy },
  COMPLETED: { backgroundColor: colors.successSoft, color: colors.success },
  MISSING_CHECKOUT: { backgroundColor: colors.warningSoft, color: colors.warning },
  schedule: { color: colors.ink },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  time: { flexGrow: 1, flexBasis: 120, gap: 4 },
  timeValue: { color: colors.ink, fontWeight: '600' },
  indicators: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  indicator: { color: colors.warning, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
});
