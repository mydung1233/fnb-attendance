import { StyleSheet } from 'react-native';
import { theme } from '@/src/styles/theme';
const c = theme.colors;

export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: c.background },
  content: { gap: 16, padding: 16, paddingBottom: 48, width: '100%', maxWidth: 1450, alignSelf: 'center' },
  box: { padding: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, borderRadius: 14, gap: 12 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 126, gap: 4 },
  line: { paddingVertical: 10, borderTopWidth: 1, borderColor: c.border, gap: 4 },
  title: { fontSize: 18, color: c.navy, fontWeight: '700' },
  label: { color: c.ink, fontWeight: '600', fontSize: 14 },
  link: { color: c.action, fontWeight: '700', fontSize: 14 },
  segment: { flex: 1, padding: 14, alignItems: 'center', borderRadius: 10, backgroundColor: c.surfaceSubtle },
  text: { color: c.ink, fontSize: 14 },
  muted: { color: c.muted, fontSize: 13 },
  amount: { color: c.action, fontSize: 20, fontWeight: '700', textAlign: 'right', fontVariant: ['tabular-nums'] },
  right: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  error: { color: c.danger, fontSize: 14 },
  badge: { color: c.navy, backgroundColor: c.lightBlue, fontSize: 12, fontWeight: '600',
    paddingVertical: 5, paddingHorizontal: 9, borderRadius: 16, alignSelf: 'flex-start', overflow: 'hidden' },
  warning: { backgroundColor: c.accentSoft, color: c.accentText },
  neutral: { backgroundColor: c.surfaceSubtle, color: c.muted },
  input: { borderColor: c.borderStrong, borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, minHeight: 42,
    color: c.ink, backgroundColor: c.white, fontSize: 14 },
  table: { backgroundColor: c.white, borderRadius: 12, borderWidth: 1, borderColor: c.border, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14, gap: 12 },
  hot: { backgroundColor: c.surfaceSubtle },
  focus: { backgroundColor: c.lightBlue, borderRadius: 10, padding: 14 },
});
