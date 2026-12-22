import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { theme } from '@/src/styles/theme';
import { isDesktopWeb, sidebarWidth } from '@/src/styles/workspace.styles';

const c = theme.colors;
export function useContentWidth() {
  const { width } = useWindowDimensions();
  return width - (isDesktopWeb(width) ? sidebarWidth : 0);
}

export function DataRow({ cells, weights, header, onPress, compact }: {
  cells: ReactNode[]; weights: number[]; compact?: boolean; header?: boolean; onPress?: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const content = cells.map((cell, i) => <View key={i} style={{ flex: weights[i], minWidth: 0, gap: 4 }}>
    {typeof cell === 'string' ? <Text style={header ? ui.caption : ui.body}>{cell}</Text> : cell}
  </View>);
  if (compact) return <View onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
    style={[ui.row, { paddingVertical: header ? 11 : 6, gap: 8, minHeight: header ? 40 : 49 },
      header ? ui.head : hover && { backgroundColor: c.surfaceSubtle }]}>{content}</View>;
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress}
    onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
    style={({ pressed }) => [ui.row, (pressed || hover || focus) && ui.highlight]}>{content}</Pressable>
    : <View style={[ui.row, header && ui.head]}>{content}</View>;
}

export function Badge({ children, active }: { children: string; active?: boolean }) {
  const [backgroundColor, color] = active === undefined ? [c.lightBlue, c.navy]
    : active ? [c.successSoft, c.successText] : [c.warningSoft, c.warningText];
  return <Text style={[ui.badge, { backgroundColor, color }]}>{children}</Text>;
}

export const ui = StyleSheet.create({
  panel: { backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 16, gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  control: { flexGrow: 1, flexBasis: 220, minWidth: 0, maxWidth: '100%' },
  table: { borderRadius: 12, borderColor: c.border, borderWidth: 1, overflow: 'hidden' },
  head: { backgroundColor: c.surfaceSubtle, borderTopWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderTopWidth: 1, borderColor: c.border, backgroundColor: c.white },
  highlight: { backgroundColor: c.lightBlue, borderColor: c.primaryBorder },
  caption: { fontSize: 13, color: c.muted, fontWeight: '600' },
  body: { fontSize: 14, color: c.ink },
  strong: { fontSize: 15, fontWeight: '700', color: c.navy },
  heading: { fontSize: 17, fontWeight: '700', color: c.ink },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, fontSize: 12, borderRadius: 8, fontWeight: '700' },
  metric: { fontSize: 21, fontWeight: '700', color: c.navy, fontVariant: ['tabular-nums'] },
  total: { backgroundColor: c.navy, borderColor: c.navy },
  inverse: { color: c.white },
});
