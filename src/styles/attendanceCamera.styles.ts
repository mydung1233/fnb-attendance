import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius } = theme;
const corner = { position: 'absolute', width: 30, height: 30, borderColor: colors.white } as const;

export const attendanceCameraStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  page: { flexGrow: 1 },
  desktopPage: {
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 24,
    padding: 28, backgroundColor: colors.background,
  },
  camera: { position: 'relative', width: '100%', backgroundColor: colors.ink },
  desktopCamera: { flex: 1, maxWidth: 580, height: 555, overflow: 'hidden', borderRadius: radius.large },
  frameLayout: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  frame: { width: '54%', maxWidth: 250, height: '50%', maxHeight: 280 },
  corner,
  topLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 12 },
  topRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 12 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 12 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 12 },
  cameraGuide: {
    position: 'absolute', top: 12, left: 48, right: 67, alignItems: 'center',
    alignSelf: 'center', paddingVertical: 7, paddingHorizontal: 10, borderRadius: radius.medium,
    backgroundColor: 'rgba(15, 42, 39, 0.72)',
  },
  guideText: { color: colors.white, fontWeight: '700', textAlign: 'center' },
  step: { color: colors.lightBlue, fontSize: 12, fontWeight: '700', marginBottom: 3 },
  close: {
    position: 'absolute', right: 14, top: 12, backgroundColor: 'rgba(15, 42, 39, 0.72)',
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
  },
  panel: {
    flexGrow: 1, marginTop: -14, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    backgroundColor: colors.white, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 16, gap: 13,
  },
  desktopPanel: { flex: 1, maxWidth: 500, marginTop: 0, borderRadius: radius.large, padding: 24 },
  title: { fontSize: 24, fontWeight: '800', color: colors.navy },
  field: { gap: 6 },
  fieldLabel: { fontSize: 15, fontWeight: '700', color: colors.navy },
  flex: { flex: 1 },
  select: {
    minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1,
    borderColor: colors.border, borderRadius: radius.medium, paddingVertical: 8, paddingHorizontal: 12,
  },
  options: { borderRadius: radius.medium, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  option: { minHeight: 48, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectedOption: { backgroundColor: colors.lightBlue },
  shiftName: { color: colors.navy, fontWeight: '700', fontSize: 15 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  info: { backgroundColor: colors.lightBlue, borderRadius: radius.medium, paddingHorizontal: 12, paddingBottom: 5 },
  infoRow: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  infoLabel: { color: colors.navy, fontSize: 13, flex: 1 },
  infoValue: { color: colors.navy, fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  detailsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  mapLink: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  link: { color: colors.action, fontWeight: '700', fontSize: 14, textAlign: 'center' },
  footer: { marginTop: 'auto', gap: 8 },
  primary: {
    width: '100%', minHeight: 50, borderRadius: radius.medium, backgroundColor: colors.action,
    alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 12,
  },
  primaryText: { color: colors.white, textAlign: 'center', fontWeight: '800', fontSize: 16 },
  disabled: { backgroundColor: colors.disabled },
  secondary: { minHeight: 46, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  successLayout: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: colors.background },
  successCard: {
    width: '100%', maxWidth: 470, backgroundColor: colors.white, borderRadius: radius.large,
    padding: 24, gap: 10, alignItems: 'center',
  },
  recordedTime: { color: colors.navy, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  successStatus: { color: colors.success, fontWeight: '700', marginBottom: 8 },
  modal: { flex: 1, backgroundColor: colors.white },
  details: { alignSelf: 'center', width: '100%', maxWidth: 650, padding: 20, gap: 10 },
});
