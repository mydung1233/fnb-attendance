import { StyleSheet } from 'react-native';
import { theme } from '../theme';

const { colors } = theme;

export const branchMapStyles = StyleSheet.create({
  card: { marginTop: 12, backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  header: { paddingHorizontal: 14, paddingTop: 13, paddingBottom: 10 },
  title: { color: colors.navy, fontSize: 14, fontWeight: '800' },
  help: { color: colors.muted, fontSize: 12, marginTop: 4 },
  map: { height: 340, width: '100%' },
  mapWrap: { height: 340, width: '100%', position: 'relative' },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.82)', padding: 16 },
  overlayText: { color: colors.muted, fontSize: 12, marginTop: 8 },
  retryButton: { backgroundColor: colors.action, borderRadius: 9, paddingHorizontal: 14, paddingVertical: 9, marginTop: 8 },
  retryText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  empty: { color: colors.muted, fontSize: 13, padding: 14 },
  attribution: { color: colors.muted, fontSize: 10, paddingHorizontal: 14, paddingVertical: 8 },
  error: { color: colors.danger, fontSize: 12, padding: 14 },
  skeleton: { width: '92%', height: 80, borderRadius: 12, backgroundColor: colors.lightBlue, opacity: 0.8 },
  mapControl: { width: 38, height: 38, borderRadius: 10, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', marginBottom: 8, shadowColor: colors.navy, shadowOpacity: 0.16, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  mapControlText: { color: colors.navy, fontSize: 22, fontWeight: '800', lineHeight: 24 },
  mapMeta: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  radiusText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  confirmButton: { backgroundColor: colors.action, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 8 },
  confirmButtonText: { color: colors.white, fontSize: 12, fontWeight: '800' },
  confirmButtonDisabled: { backgroundColor: colors.disabled },
  confirmHint: { color: colors.muted, fontSize: 10, marginTop: 3, textAlign: 'right' },
});
