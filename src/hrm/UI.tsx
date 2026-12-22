import { useState, type ComponentProps, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { hrm as s } from '@/src/styles/hrm.styles';
import { theme } from '@/src/styles/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export function Icon({ name, size = 22, color = theme.colors.action }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}
export function Avatar({ name, uri, size }: { name: string; uri?: string; size?: number }) {
  const [failedUri, setFailedUri] = useState<string>();
  const initials = name.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toLocaleUpperCase();
  return <View style={[s.avatar, { overflow: 'hidden', flexShrink: 0 }, size !== undefined && { width: size, height: size }]}>{uri && uri !== failedUri
    ? <Image key={uri} resizeMode="cover" source={{ uri }} style={s.avatarImage} onError={() => setFailedUri(uri)} />
    : <Text style={[s.avatarText, size !== undefined && { fontSize: Math.round(size * 0.35) }]}>{initials}</Text>}</View>;
}
export function HrmPage({ title, children, root = false }: { title?: string; children: ReactNode; root?: boolean }) {
  return <SafeAreaView style={s.shell} edges={root ? ['top'] : ['top', 'bottom']}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
      {!!title && (root ? <Text accessibilityRole="header" style={s.title}>{title}</Text> : <ScheduleHeader title={title} />)}
      {children}
    </ScrollView>
  </SafeAreaView>;
}
export type Entry = { label: string; icon: IconName; href: Href };
export function EntryTile({ entry, desktop = false, subtitle }: { entry: Entry; desktop?: boolean; subtitle?: string }) {
  return <Pressable accessibilityRole="button" style={({ pressed }) => [s.card, s.tile, desktop && s.desktopTile, pressed && s.tilePressed]} onPress={() => router.push(entry.href)}>
    <View style={s.iconTile}><Icon name={entry.icon} /></View>
    <View><Text style={s.subtitle}>{entry.label}</Text>{subtitle && <Text style={s.muted}>{subtitle}</Text>}</View>
  </Pressable>;
}
