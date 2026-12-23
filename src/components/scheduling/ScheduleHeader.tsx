import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';

export function IconAction({ label, glyph, onPress, selected, disabled }: {
  label: string; glyph: string; onPress: () => void; selected?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }}
    disabled={disabled} onPress={onPress} style={[s.icon, selected && s.selected, disabled && s.disabled]}>
    <Text style={[s.iconText, selected && s.selectedText]}>{glyph}</Text>
  </Pressable>;
}

export function ScheduleHeader({ title, onBack, disabled, children, flat = false }: {
  title: string; onBack?: () => void; disabled?: boolean; children?: ReactNode; flat?: boolean;
}) {
  const home = () => router.navigate('/dashboard');
  return <View style={[s.pageHeader, flat && s.pageHeaderFlat]}>
    <IconAction label="Quay lại" glyph="‹" disabled={disabled} onPress={onBack ?? (() => router.canGoBack() ? router.back() : home())} />
    <Text accessibilityRole="header" numberOfLines={1} style={[s.headerTitle, { minWidth: 0 }]}>{title}</Text>
    {children}
    <IconAction label="Về tổng quan" glyph="⌂" disabled={disabled} onPress={home} />
  </View>;
}
