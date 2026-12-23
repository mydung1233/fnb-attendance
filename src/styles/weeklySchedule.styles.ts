import type { CSSProperties } from 'react';
import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, radius } = theme;

export const weekly = StyleSheet.create({
  pageHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  pageTitle: { color: colors.ink, fontSize: 28, fontWeight: '800' },
  description: { color: colors.muted, fontSize: 14 },
  groupTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  dayName: { fontSize: 14, color: colors.ink, fontWeight: '700' },
  date: { fontSize: 14, color: colors.muted },
  currentText: { color: colors.action, fontWeight: '700' },
  weekend: { backgroundColor: '#FAFBFC' },
  headerRow: { flexDirection: 'row', minHeight: 64 },
  panelScope: { width: '100%', maxWidth: 980, alignSelf: 'center', gap: 8 },
  stack: { gap: 12 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  formColumn: { flexBasis: 330, flexGrow: 1, minWidth: 0, maxWidth: '100%' },
  extraDate: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  bulk: { gap: 16, width: '100%', maxWidth: 980, alignSelf: 'center' },
  formActions: { justifyContent: 'flex-end' },
  matrixTable: { flexGrow: 1 },
  matrixRow: { flexDirection: 'row', minHeight: 80 },
  cell: { flex: 1, minWidth: 116, justifyContent: 'center', padding: 8, gap: 6, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  labelCell: { flexGrow: 0, justifyContent: 'center', gap: 6, width: 159, padding: 12, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  dayHeader: { alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: colors.surfaceSubtle },
  today: { backgroundColor: colors.lightBlue, borderColor: colors.primaryBorder },
  chip: { minHeight: 32, borderRadius: 8, padding: 8, backgroundColor: colors.lightBlue, borderWidth: 1, borderColor: colors.primaryBorder },
  chipText: { flexShrink: 1, color: colors.navy, fontSize: 13, fontWeight: '700' },
  availabilityChip: { backgroundColor: colors.lightBlue, borderColor: colors.primaryBorder },
  availabilitySelected: { backgroundColor: colors.action, borderColor: colors.action },
  availabilityNameHeader: { width: 104, minHeight: 48, justifyContent: 'center', paddingHorizontal: 8, borderRightWidth: 1,
    borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSubtle },
  availabilityShiftLabel: { width: 104, minHeight: 54, justifyContent: 'center', paddingHorizontal: 8, gap: 3,
    borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  availabilityDayHeader: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 1,
    borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSubtle },
  availabilityDayRow: { flexDirection: 'row' },
  availabilityCell: { width: 48, minHeight: 54, alignItems: 'center', justifyContent: 'center', padding: 2,
    borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  availabilityToggle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8,
    backgroundColor: colors.surfaceSubtle },
  availabilityToggleSelected: { backgroundColor: colors.action },
  availabilityTick: { color: colors.white, fontSize: 19, fontWeight: '800' },
  chipCancelled: { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
  add: { width: 40, height: 40, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.surfaceSubtle },
  addToday: { backgroundColor: colors.primaryBorder },
  addHover: { backgroundColor: colors.primaryBorder, borderColor: colors.action, borderWidth: 1 },
  plus: { fontSize: 23, color: colors.action },
  close: { width: 40, height: 40, borderRadius: 8, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surfaceSubtle },
  summary: { padding: 12, borderRadius: 10, gap: 4, backgroundColor: colors.lightBlue },
  hover: { borderColor: colors.action },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.overlay },
  panel: { width: '94%', maxWidth: 820, maxHeight: '89%', backgroundColor: colors.white, borderRadius: 16,
    overflow: 'hidden', boxShadow: '0 12px 40px rgba(15,23,42,0.15)' },
  panelBody: { flexShrink: 1, minHeight: 0 },
  panelContent: { gap: 10, paddingHorizontal: 22, paddingVertical: 16 },
  shiftInfo: { gap: 5, flexGrow: 1, flexBasis: 240, minWidth: 0 },
  search: { minHeight: 42, gap: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 9 },
  employment: { fontSize: 12, fontWeight: '600', color: colors.action, backgroundColor: colors.surfaceSubtle,
    borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4, alignSelf: 'flex-start' },
  person: { minHeight: 68, paddingHorizontal: 12 },
  personMeta: { fontSize: 13, lineHeight: 18, color: colors.muted },
  picked: { borderColor: colors.action, backgroundColor: colors.lightBlue },
  candidate: { padding: 8, backgroundColor: colors.white, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  selected: { borderColor: colors.primaryBorder, backgroundColor: colors.lightBlue },
  panelHeader: { paddingHorizontal: 22, paddingVertical: 16, backgroundColor: colors.white, borderBottomWidth: 1, borderColor: colors.border },
  legend: { color: colors.muted, fontSize: 12 },
});
export const matrixWeb = {
  viewport: { overflow: 'auto', maxHeight: 'min(66vh, 740px)', borderRadius: radius.medium, border: '1px solid ' + colors.border },
  table: { width: '100%', minWidth: 972 },
  availabilityViewport: { width: '100%', overflowX: 'auto', border: '1px solid ' + colors.border, borderRadius: radius.small },
  availabilityTable: {
    display: 'grid', width: '100%', minWidth: 850,
    gridTemplateColumns: 'minmax(160px, 1.35fr) repeat(7, minmax(88px, 1fr))',
  },
  availabilityHeaderCell: {
    minHeight: 54, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column',
    borderRight: '1px solid ' + colors.border, borderBottom: '1px solid ' + colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  availabilityLabel: {
    position: 'sticky', left: 0, zIndex: 2, display: 'flex', justifyContent: 'center', flexDirection: 'column',
    padding: '8px 12px', minHeight: 58, borderRight: '1px solid ' + colors.border,
    borderBottom: '1px solid ' + colors.border, backgroundColor: colors.white,
  },
  availabilityDayCell: {
    minHeight: 58, display: 'flex', alignItems: 'center', justifyContent: 'center',
    borderRight: '1px solid ' + colors.border, borderBottom: '1px solid ' + colors.border,
  },
  header: { position: 'sticky', top: 0, zIndex: 3 },
  stickyLabel: { position: 'sticky', left: 0, zIndex: 2, width: 159, flexShrink: 0, display: 'flex', backgroundColor: colors.surfaceSubtle },
} satisfies Record<string, CSSProperties>;

export const scheduleCss = `
.plan-tools, .plan-button, .plan-modes button, .plan-search input { font: 14px system-ui,sans-serif; color: ${colors.ink}; }
.plan-tools { display:grid; gap:16px; padding:16px; background:white; border:1px solid ${colors.border}; border-radius:12px; }
.plan-nav,.plan-week,.plan-actions,.plan-modes,.plan-picker,.plan-button,.plan-search { display:flex; align-items:center; gap:8px; min-width:0; }
.plan-nav { justify-content:space-between; flex-wrap:wrap; gap:12px; }
.plan-branch { flex:1 1 170px; min-width:0; max-width:300px; }
.plan-week { flex-wrap:wrap; justify-content:center; }
.plan-week strong { font-size:16px; min-width:140px; text-align:center; }
.plan-button,.plan-picker,.plan-search,.plan-tools .fnb-filter-trigger {
  box-sizing:border-box; min-height:40px; height:40px; border-radius:8px; border:1px solid ${colors.borderStrong}; background:white;
}
.plan-tools .fnb-filter-trigger { width:100%; font-size:14px; font-weight:500; }
.plan-button,.plan-picker,.plan-modes button { cursor:pointer; justify-content:center; padding:0 16px; font-weight:600; }
.plan-button.square,.plan-picker { width:40px; padding:0; border-color:transparent; background:${colors.surfaceSubtle}; }
.plan-picker { position:relative; overflow:hidden; }
.plan-picker input { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:pointer; }
.plan-button.primary { border-color:${colors.action}; background:${colors.action}; color:white; }
.plan-button:disabled { opacity:.52; cursor:not-allowed; }
.plan-modes { padding:4px; gap:2px; border-radius:9px; background:${colors.lightBlue}; }
.plan-modes button { height:32px; min-width:96px; border-radius:6px; border:0; background:transparent; color:${colors.navy}; }
.plan-modes button[aria-pressed=true] { color:white; background:${colors.action}; }
.plan-filters { display:grid; grid-template-columns:minmax(220px,2fr) repeat(2,minmax(145px,1fr)) minmax(150px,1.15fr) minmax(125px,1fr); gap:12px; }
.plan-search { padding:0 12px; }
.plan-search input { border:0; outline:0; min-width:0; flex:1; }
.plan-search input::placeholder { color:${colors.muted}; }
.plan-button:enabled:hover,.plan-picker:hover,.plan-tools .fnb-filter-trigger:hover,.plan-modes button[aria-pressed=false]:hover {
  background:${colors.lightBlue}; border-color:${colors.action};
}
.plan-button.primary:enabled:hover { background:${colors.actionHover}; }
.plan-button:focus-visible,.plan-modes button:focus-visible,.plan-search:focus-within,.plan-picker:focus-within { outline:2px solid ${colors.action}; outline-offset:2px; }
@media (max-width:1200px) {
 .plan-filters { grid-template-columns:repeat(3,minmax(0,1fr)); }
 .plan-search { grid-column:span 2; }
 .plan-actions { margin-left:auto; }
}
`;
