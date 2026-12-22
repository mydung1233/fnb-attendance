import { Platform, StyleSheet } from 'react-native';
import { theme, workspaceColors as c } from './theme';

export const desktopMinWidth = 980;

export function isDesktopWeb(width: number) {
  return Platform.OS === 'web' && width >= desktopMinWidth;
}

export const sidebarWidth = 244;
export const workspaceMaxWidth = 1320;
export const desktopPadding = 24;
export const mobilePadding = 16;
export const desktopSectionPadding = 18;
export const mobileSectionPadding = 12;
export const taskGap = 10;

export const workspace = StyleSheet.create({
  surface: { flex: 1, backgroundColor: c.background },
  sidebar: { width: sidebarWidth, backgroundColor: c.white, borderRightWidth: 1, borderRightColor: c.border },
  brand: { minHeight: 64, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderColor: c.border },
  brandIcon: { width: 35, height: 35, borderRadius: 10, backgroundColor: c.navy, alignItems: 'center', justifyContent: 'center' },
  brandTitle: { color: c.navy, fontSize: 17, fontWeight: '800' },
  sidebarBody: { padding: 12, gap: 3 },
  navLink: { minHeight: 40, borderRadius: 8, borderLeftWidth: 3, borderLeftColor: 'transparent',
    paddingLeft: 7, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 9 },
  shortLink: { minHeight: 32 },
  shortGroup: { marginTop: 2, paddingTop: 2, gap: 0 },
  shortGroupButton: { minHeight: 24 },
  navText: { color: c.ink, fontSize: 13, fontWeight: '600', flex: 1 },
  navActive: { backgroundColor: c.lightBlue, borderLeftColor: c.action },
  navActiveText: { color: c.action, fontWeight: '700' },
  navHover: { backgroundColor: c.background },
  navGroup: { marginTop: 7, paddingTop: 6, borderTopWidth: 1, borderTopColor: c.border, gap: 2 },
  navGroupButton: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 8 },
  navGroupText: { color: c.muted, fontSize: 12, fontWeight: '700', flex: 1 },
  top: { minHeight: 64, paddingHorizontal: desktopPadding, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16,
    backgroundColor: c.navy },
  topTitle: { color: c.white, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerControl: { minHeight: 44, minWidth: 44, paddingHorizontal: 5, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9 },
  headerHover: { backgroundColor: c.headerHover },
  headerFocus: { outlineColor: c.headerFocus, outlineStyle: 'solid', outlineWidth: 2 },
  count: { color: c.navy, backgroundColor: c.headerBadgeBg, fontSize: 11, fontWeight: '800', minWidth: 20, textAlign: 'center', borderRadius: 12, paddingHorizontal: 4, paddingVertical: 2 },
  accountName: { color: c.white, fontSize: 14, fontWeight: '700', maxWidth: 220 },
  accountRole: { color: c.headerSubtleText, fontSize: 12, marginTop: 2 },
  headerDivider: { width: 1, height: 28, backgroundColor: c.headerDivider },
  page: { width: '100%', maxWidth: workspaceMaxWidth, alignSelf: 'center', padding: mobilePadding, paddingBottom: 28, gap: 16 },
  desktopPage: { paddingHorizontal: desktopPadding, paddingTop: 24, gap: 16 },
  breadcrumbs: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  crumbLink: { paddingVertical: 5, borderRadius: 4 },
  crumbText: { color: c.action, fontSize: 13, fontWeight: '600' },
  crumbCurrent: { color: c.muted, fontSize: 13 },
  intro: { gap: 12 },
  desktopIntro: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  introText: { flexShrink: 1, gap: 5 },
  title: { color: c.navy, fontSize: 29, lineHeight: 36, fontWeight: '800' },
  subtext: { color: c.muted, fontSize: 14, lineHeight: 20 },
  search: { minHeight: 46, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 12,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12 },
  desktopSearch: { width: 296, flexShrink: 0 },
  searchFocus: { borderColor: c.action },
  searchInput: { flex: 1, color: c.ink, fontSize: 14, minHeight: 44, minWidth: 0, paddingRight: 8 },
  searchInputWeb: { outlineWidth: 0 },
  clear: { width: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  section: { backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: mobileSectionPadding, gap: 12,
    ...theme.shadow.card },
  desktopSection: { padding: desktopSectionPadding },
  sectionHeading: { color: c.ink, fontSize: 17, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: taskGap, rowGap: taskGap, alignItems: 'stretch' },
  task: { minHeight: 102, flexGrow: 0, flexShrink: 0, backgroundColor: c.white, padding: 10, borderRadius: 12,
    borderWidth: 1, borderColor: c.border, gap: 7, ...theme.shadow.card },
  desktopTask: { minHeight: 94, padding: 12 },
  taskTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskIcon: { width: 30, height: 30, borderRadius: 8, backgroundColor: c.lightBlue, alignItems: 'center', justifyContent: 'center' },
  taskTitle: { color: c.ink, flex: 1, minWidth: 0, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  taskDescription: { color: c.muted, fontSize: 12, lineHeight: 17 },
  taskHover: { borderColor: c.primaryBorder, backgroundColor: c.lightBlue },
  taskPressed: { backgroundColor: c.lightBlue, borderColor: c.action },
  focus: { outlineColor: c.action, outlineStyle: 'solid', outlineWidth: 2, outlineOffset: 2 },
});
