import type { CSSProperties } from 'react';
import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius } = theme;

export const weekly = StyleSheet.create({
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10 },
  filter: { flexGrow: 1, flexBasis: 170, maxWidth: 330, zIndex: 4 },
  matrix: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.medium, backgroundColor: colors.white },
  matrixContent: { flexGrow: 1 },
  matrixTable: { flexGrow: 1 },
  matrixRow: { flexDirection: 'row', minHeight: 69 },
  cell: { flex: 1, minWidth: 120, padding: 8, gap: 6, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  labelCell: { flexGrow: 0, width: 159, padding: 10, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: '#F1F3F5' },
  dayHeader: { backgroundColor: '#F1F3F5' },
  today: { backgroundColor: colors.lightBlue },
  chip: { minHeight: 32, borderRadius: 9, padding: 6, backgroundColor: '#DCF3E3' },
  chipText: { color: '#205438', fontSize: 13, fontWeight: '700' },
  chipCancelled: { backgroundColor: '#ECEEF0' },
  add: { minHeight: 36, borderWidth: 1, borderColor: colors.action, borderStyle: 'dashed', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', backgroundColor: 'rgba(21,57,94,0.45)' },
  panel: { width: '100%', maxWidth: 580, backgroundColor: colors.background },
  panelHeader: { padding: 16, backgroundColor: colors.white, borderBottomWidth: 1, borderColor: colors.border },
  legend: { color: colors.muted, fontSize: 12 },
});
export const matrixWeb = {
  viewport: { overflow: 'auto', maxHeight: 'min(66vh, 740px)', borderRadius: radius.medium, border: '1px solid ' + colors.border },
  table: { width: '100%', minWidth: 1000 },
  header: { position: 'sticky', top: 0, zIndex: 3 },
  stickyLabel: { position: 'sticky', left: 0, zIndex: 2, width: 159, flexShrink: 0, display: 'flex', backgroundColor: '#F1F3F5' },
  dateInput: { minWidth: 142, minHeight: 44, padding: '0 8px', border: '1px solid ' + colors.border, borderRadius: 9, color: colors.ink, backgroundColor: colors.white, font: 'inherit' },
} satisfies Record<string, CSSProperties>;
