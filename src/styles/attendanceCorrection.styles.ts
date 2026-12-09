import { StyleSheet } from 'react-native';

export const correctionStyles = StyleSheet.create({
  card: { padding: 12, gap: 6, backgroundColor: '#E6F0F7', borderRadius: 8, borderWidth: 1, borderColor: '#D2E1EC' },
  title: { color: '#15395E', fontSize: 16, fontWeight: '700' },
  text: { color: '#15395E', fontSize: 14 },
  muted: { color: '#526678', fontSize: 13 },
  danger: { color: '#9C2B2B', fontSize: 14 },
  section: { gap: 10 },
  scroll: { flexShrink: 1 },
  action: { alignSelf: 'flex-start', padding: 10, minHeight: 44, justifyContent: 'center',
    borderRadius: 6, backgroundColor: '#1063A1' },
  actionText: { color: '#FFF', fontWeight: '700' },
});
