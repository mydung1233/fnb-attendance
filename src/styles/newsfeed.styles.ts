import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors } = theme;

export const newsStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 14, gap: 12, width: '100%', maxWidth: 790, alignSelf: 'center' },
  wide: { maxWidth: 1040 },
  title: { color: colors.navy, fontSize: 23, fontWeight: '800' },
  heading: { color: colors.navy, fontSize: 17, fontWeight: '700' },
  text: { color: colors.ink, fontSize: 15, lineHeight: 23 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  toolbar: { gap: 8 },
  search: { flexGrow: 1, flexBasis: 200 },
  card: { padding: 14, gap: 9, backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, ...theme.shadow.card },
  cardUnread: { borderLeftWidth: 3, borderLeftColor: colors.action },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 4 },
  badgeText: { color: colors.navy, fontSize: 12, fontWeight: '700' },
  important: { backgroundColor: colors.accentSoft },
  soft: { backgroundColor: colors.lightBlue },
  field: { minHeight: 42, padding: 9, borderWidth: 1, borderRadius: 8, borderColor: colors.borderStrong, backgroundColor: colors.white, color: colors.ink },
  textarea: { minHeight: 155, textAlignVertical: 'top' },
  switch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 42 },
  image: { width: '100%', height: 190, borderRadius: 7, backgroundColor: colors.lightBlue },
  imageFull: { width: '100%', minHeight: 250, flex: 1 },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', alignItems: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 510, padding: 16, gap: 12, backgroundColor: colors.white, borderRadius: 12 },
  preview: { width: '100%', maxWidth: 900, height: '85%', backgroundColor: colors.white, borderRadius: 12, padding: 10, gap: 6 },
  previewButton: { alignSelf: 'flex-end' },
});
