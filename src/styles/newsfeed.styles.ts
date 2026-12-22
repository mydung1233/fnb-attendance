import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors } = theme;

export const newsStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 14, paddingBottom: 40, gap: 12, width: '100%', maxWidth: 800, alignSelf: 'center' },
  wide: { maxWidth: 1000 },
  desktop: { paddingHorizontal: 22, paddingTop: 20, gap: 16 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '700', flexShrink: 1 },
  largeTitle: { fontSize: 26 },
  heading: { color: colors.ink, fontSize: 17, lineHeight: 24, fontWeight: '600' },
  text: { color: colors.ink, fontSize: 14, lineHeight: 22, flexShrink: 1 },
  paragraph: { color: colors.ink, fontSize: 16, lineHeight: 27 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19, flexShrink: 1 },
  link: { color: colors.action, fontWeight: '600', fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  fill: { flex: 1, minWidth: 0 },
  stack: { gap: 6 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.border, gap: 22 },
  tab: { justifyContent: 'center', minHeight: 42, borderBottomWidth: 2, borderBottomColor: 'transparent', flexShrink: 1 },
  tabActive: { borderBottomColor: colors.action },
  filter: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  selected: { backgroundColor: colors.lightBlue },
  activeText: { color: colors.action, fontWeight: '600' },
  search: { flex: 1, minWidth: 0, height: 42, color: colors.ink, fontSize: 14 },
  searchBox: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 12, borderRadius: 8,
    backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1 },
  category: { width: 205 },
  icon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  primary: { backgroundColor: colors.action },
  card: { padding: 15, gap: 10, backgroundColor: colors.white, borderRadius: 11, borderWidth: 1, borderColor: colors.border },
  roomy: { paddingHorizontal: 22, paddingVertical: 18, gap: 12 },
  article: { paddingVertical: 20, gap: 16 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSubtle },
  author: { fontWeight: '600', fontSize: 14, color: colors.ink },
  unread: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.action },
  important: { color: colors.warning, fontSize: 13, fontWeight: '600' },
  pin: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  readLink: { alignSelf: 'flex-start', paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 5 },
  full: { maxWidth: '100%' },
  smallIcon: { width: 36, height: 36 },
  toolbar: { paddingVertical: 12, paddingHorizontal: 16 },
  create: { marginLeft: 'auto', paddingHorizontal: 13, height: 38, borderRadius: 7 },
  createLabel: { color: colors.white, fontSize: 14, fontWeight: '600' },
  table: { backgroundColor: colors.white, borderRadius: 8, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  published: { color: colors.success },
  danger: { color: colors.dangerText },
  menu: { gap: 4, padding: 6 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 10, borderRadius: 8 },
  divider: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, borderTopWidth: 1, borderColor: colors.border, paddingTop: 14 },
  field: { minHeight: 44, padding: 9, borderWidth: 1, borderRadius: 8, borderColor: colors.border, backgroundColor: colors.white, color: colors.ink },
  textarea: { minHeight: 170, textAlignVertical: 'top' },
  switch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 42 },
  image: { width: '100%', height: 190, borderRadius: 7, backgroundColor: colors.surfaceSubtle },
  imageFull: { width: '100%', minHeight: 250, flex: 1 },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', alignItems: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 510, padding: 16, gap: 12, backgroundColor: colors.white, borderRadius: 12 },
  preview: { width: '100%', maxWidth: 900, height: '85%', backgroundColor: colors.white, borderRadius: 12, padding: 10, gap: 6 },
  previewButton: { alignSelf: 'flex-end' },
});

export const newsTableCss = `
#news-management .fnb-filter-trigger { min-height:38px; height:38px; border-radius:7px; font-size:14px; font-weight:500; padding:0 10px }
#news-management .news-more .fnb-filter-trigger { width:36px; min-height:36px; height:36px; justify-content:center; padding:0; border:none; background:transparent; color:${colors.muted} }
#news-management .news-more .fnb-filter-trigger:hover { background:${colors.lightBlue} }
#news-management .news-more span[aria-hidden] { display:none }
#news-management table { width:100%; table-layout:fixed; border-collapse:collapse; font:14px system-ui,sans-serif; color:${colors.ink}; text-align:left }
#news-management th, #news-management td { padding:11px 12px; border-block:1px solid ${colors.border}; overflow-wrap:anywhere }
#news-management th { background:${colors.surfaceSubtle}; font-size:13px; font-weight:600; color:${colors.muted} }
#news-management tbody tr:hover { background:#f8fafc }
#news-management th:first-child, #news-management td:first-child { padding-left:16px }
#news-management th:nth-child(2) { width:17% }
#news-management th:nth-child(3) { width:100px }
#news-management th:nth-child(4) { width:84px }
#news-management th:last-child { width:80px }
`;
