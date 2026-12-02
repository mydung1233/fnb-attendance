import { StyleSheet } from 'react-native';

export const wifiIpStyles = StyleSheet.create({
  container: { marginTop: 18 },
  label: { color: '#334155', fontSize: 13, fontWeight: '700', marginBottom: 5 },
  help: { color: '#64748b', fontSize: 12, lineHeight: 18, marginBottom: 8 },
  connection: { fontSize: 12, fontWeight: '700', marginBottom: 8 },
  connectionWifi: { color: '#15803d' },
  connectionOther: { color: '#b45309' },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, backgroundColor: '#fff', borderColor: '#dbe4ef', borderWidth: 1, borderRadius: 11, minHeight: 48, paddingHorizontal: 13, color: '#0f2747', fontSize: 15 },
  detectButton: { backgroundColor: '#123b68', borderRadius: 11, minHeight: 48, minWidth: 78, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  detectButtonDisabled: { backgroundColor: '#94a3b8' },
  detectText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, minHeight: 44 },
  checkbox: { width: 22, height: 22, borderColor: '#94a3b8', borderWidth: 2, borderRadius: 6, marginRight: 9 },
  checkboxActive: { backgroundColor: '#123b68', borderColor: '#123b68' },
  checkboxTick: { color: '#fff', fontSize: 15, fontWeight: '800', lineHeight: 18, textAlign: 'center' },
  inputError: { color: '#b91c1c', fontSize: 12, marginTop: 5 },
  webHint: { color: '#92400e', fontSize: 12, lineHeight: 17, marginBottom: 8 },
  toggleText: { color: '#334155', fontSize: 13, flex: 1 },
});
