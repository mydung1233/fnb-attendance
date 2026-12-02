import { StyleSheet } from 'react-native';

export const branchLocationStyles = StyleSheet.create({
  empty: { backgroundColor: '#f8fafc', borderRadius: 11, padding: 13, marginTop: 10 },
  emptyText: { color: '#64748b', fontSize: 13 },
  card: { backgroundColor: '#eff6ff', borderColor: '#bfdbfe', borderWidth: 1, borderRadius: 11, padding: 13, marginTop: 10 },
  address: { color: '#0f2747', fontSize: 14, fontWeight: '700' },
  confirmed: { color: '#15803d', fontSize: 12, fontWeight: '700', marginTop: 7 },
  pending: { color: '#b45309', fontSize: 12, fontWeight: '700', marginTop: 7 },
  coordinates: { color: '#475569', fontSize: 12, marginTop: 5 },
  mapButton: { alignSelf: 'flex-start', borderColor: '#2563eb', borderWidth: 1, borderRadius: 9, minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, marginTop: 10 },
  mapButtonText: { color: '#1d4ed8', fontSize: 13, fontWeight: '700' },
  attribution: { color: '#64748b', fontSize: 11, marginTop: 10 },
});
