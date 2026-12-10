import { StyleSheet } from 'react-native';
import { theme } from '../theme';

const { colors } = theme;

export const branchLocationStyles = StyleSheet.create({
  empty: { backgroundColor: colors.surfaceSubtle, borderRadius: 11, padding: 13, marginTop: 10 },
  emptyText: { color: colors.muted, fontSize: 13 },
  card: { backgroundColor: colors.lightBlue, borderColor: colors.primaryBorder, borderWidth: 1, borderRadius: 11, padding: 13, marginTop: 10 },
  address: { color: colors.navy, fontSize: 14, fontWeight: '700' },
  confirmed: { color: colors.success, fontSize: 12, fontWeight: '700', marginTop: 7 },
  pending: { color: colors.warning, fontSize: 12, fontWeight: '700', marginTop: 7 },
  coordinates: { color: colors.muted, fontSize: 12, marginTop: 5 },
  mapButton: { alignSelf: 'flex-start', borderColor: colors.action, borderWidth: 1, borderRadius: 9, minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, marginTop: 10 },
  mapButtonText: { color: colors.action, fontSize: 13, fontWeight: '700' },
  attribution: { color: colors.muted, fontSize: 11, marginTop: 10 },
});
