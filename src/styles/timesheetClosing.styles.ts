import { StyleSheet } from 'react-native';

export const timesheetClosingStyles = StyleSheet.create({
  panel: { gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#C9DBE8', backgroundColor: '#E6F0F7' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  heading: { color: '#15395E', fontSize: 16, fontWeight: '700' },
  text: { color: '#15395E', fontSize: 14 },
  badge: { color: '#704900', backgroundColor: '#FFF0CA', borderRadius: 14, paddingVertical: 5, paddingHorizontal: 10, fontWeight: '700' },
  closed: { color: '#115738', backgroundColor: '#DDF2E5' },
  issue: { borderTopWidth: 1, borderColor: '#C9DBE8', paddingVertical: 8, gap: 6 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#15395E99', padding: 16 },
  dialog: { width: '100%', maxWidth: 540, maxHeight: '90%', flexShrink: 1, backgroundColor: '#FFFFFF', borderRadius: 12 },
  dialogContent: { padding: 16, gap: 12 },
  field: { color: '#15395E', padding: 10, minHeight: 68, borderWidth: 1, borderColor: '#94AEC2', borderRadius: 8, textAlignVertical: 'top' },
});
