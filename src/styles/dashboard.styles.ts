import { StyleSheet } from 'react-native';

export const dashboardStyles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, paddingTop: 80, gap: 16, backgroundColor: '#f8fafc' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 30, fontWeight: '700', color: '#0f172a' },
  role: { fontWeight: '600', color: '#2563eb' },
  note: { color: '#475569', marginVertical: 16 },
  navButton: { backgroundColor: '#fff', borderColor: '#dbe4ef', borderWidth: 1, borderRadius: 12, minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 },
  navButtonText: { color: '#123b68', fontSize: 15, fontWeight: '700' },
});
