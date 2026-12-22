import { StyleSheet } from 'react-native';
import { theme } from '../theme';

const { colors } = theme;

export const wifiIpStyles = StyleSheet.create({
  container: { marginTop: 18 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 5 },
  help: { color: colors.muted, fontSize: 12, lineHeight: 18, marginBottom: 8 },
  connection: { fontSize: 12, fontWeight: '700', marginBottom: 8 },
  connectionWifi: { color: colors.success },
  connectionOther: { color: colors.warning },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, minWidth: 0, backgroundColor: colors.white, borderColor: colors.borderStrong, borderWidth: 1, borderRadius: 11, minHeight: 48, paddingHorizontal: 13, color: colors.navy, fontSize: 15 },
  detectButton: { backgroundColor: colors.action, borderRadius: 11, minHeight: 48, minWidth: 78, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  detectButtonDisabled: { backgroundColor: colors.disabled },
  detectText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, minHeight: 44 },
  checkbox: { width: 22, height: 22, borderColor: colors.disabled, borderWidth: 2, borderRadius: 6, marginRight: 9 },
  checkboxActive: { backgroundColor: colors.action, borderColor: colors.action },
  checkboxTick: { color: colors.white, fontSize: 15, fontWeight: '800', lineHeight: 18, textAlign: 'center' },
  inputError: { color: colors.danger, fontSize: 12, marginTop: 5 },
  webHint: { color: colors.warning, fontSize: 12, lineHeight: 17, marginBottom: 8 },
  toggleText: { color: colors.ink, fontSize: 13, flex: 1 },
});
