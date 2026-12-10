import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors } = theme;

export const correctionStyles = StyleSheet.create({
  card: { padding: 12, gap: 6, backgroundColor: colors.lightBlue, borderRadius: 8, borderWidth: 1, borderColor: colors.primaryBorder },
  title: { color: colors.navy, fontSize: 16, fontWeight: '700' },
  text: { color: colors.navy, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 13 },
  danger: { color: colors.danger, fontSize: 14 },
  section: { gap: 10 },
  scroll: { flexShrink: 1 },
  action: { alignSelf: 'flex-start', padding: 10, minHeight: 44, justifyContent: 'center',
    borderRadius: 6, backgroundColor: colors.action },
  actionText: { color: colors.white, fontWeight: '700' },
});
