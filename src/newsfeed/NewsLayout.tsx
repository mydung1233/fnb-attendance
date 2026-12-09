import { useCallback, useState, type ReactNode } from 'react';
import { Image, Modal, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Icon } from '@/src/hrm/UI';
import { roleNames } from '@/src/hrm/taskNavigation';
import { formatInstant } from '@/src/phase3/dates';
import { useSchedulingData } from '@/src/phase3/hooks';
import { newsStyles as s } from '@/src/styles/newsfeed.styles';
import { categories, newsImageUrl, type NewsItem } from './service';

export function NewsPage({ title, children, refresh, refreshing, wide, root }: {
  title: string; children: ReactNode; refresh?: () => void; refreshing?: boolean; wide?: boolean; root?: boolean;
}) {
  return <SafeAreaView style={s.safe} edges={root ? ['top'] : ['top', 'bottom']}>
    <ScrollView contentContainerStyle={[s.content, wide && s.wide]} keyboardShouldPersistTaps="handled"
      refreshControl={refresh ? <RefreshControl refreshing={!!refreshing} onRefresh={refresh} /> : undefined}>
      {root ? <Text accessibilityRole="header" style={s.title}>{title}</Text> : <ScheduleHeader title={title} />}
      {children}
    </ScrollView>
  </SafeAreaView>;
}

export function NewsBadges({ item, unread }: { item: NewsItem; unread?: boolean }) {
  const category = categories[item.category];
  return <View style={s.row}>
    <View style={[s.badge, { backgroundColor: category.color }]}><Icon name={category.icon} size={14} />
      <Text style={s.badgeText}>{category.label}</Text></View>
    {item.pinned && <View style={[s.badge, s.soft]}><Icon name="pin-outline" size={14} /><Text style={s.badgeText}>Đã ghim</Text></View>}
    {item.important && <View style={[s.badge, s.important]}><Text style={s.badgeText}>Quan trọng</Text></View>}
    {unread && <View style={[s.badge, s.soft]}><Text style={s.badgeText}>Chưa đọc</Text></View>}
  </View>;
}

export function AuthorLine({ item }: { item: NewsItem }) {
  return <Text style={s.muted}>{item.author_name} · {roleNames[item.author_role]} · {formatInstant(item.published_at ?? item.updated_at)}</Text>;
}

export function NewsImage({ path, expandable = false }: { path: string; expandable?: boolean }) {
  const load = useCallback(() => newsImageUrl(path), [path]);
  const { data, error, refresh, loading } = useSchedulingData(load);
  const [preview, setPreview] = useState(false);
  const [failed, setFailed] = useState('');
  if (!data || data === failed) return loading ? <Feedback loading /> :
    <Action onPress={() => void refresh()}>{error || failed ? 'Tải lại ảnh' : 'Xem ảnh'}</Action>;
  const image = <Image source={{ uri: data }} accessibilityLabel="Ảnh bài viết" style={s.image}
    resizeMode="contain" onError={() => setFailed(data)} />;
  if (!expandable) return image;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Mở ảnh bài viết" onPress={() => setPreview(true)}>{image}</Pressable>
    <Modal visible={preview} transparent onRequestClose={() => setPreview(false)}>
      <SafeAreaView style={s.overlay}><View style={s.preview}>
        <View style={s.previewButton}><Action onPress={() => setPreview(false)}>Đóng ảnh</Action></View>
        <Image source={{ uri: data }} accessibilityLabel="Ảnh bài viết phóng to" style={s.imageFull} resizeMode="contain" />
      </View></SafeAreaView>
    </Modal>
  </>;
}

export function NewsConfirmation({ title, description, action, pending, onCancel, onConfirm }: {
  title: string; description: string; action: string; pending: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  return <Modal visible transparent animationType="fade" onRequestClose={() => { if (!pending) onCancel(); }}>
    <SafeAreaView style={s.overlay}><View accessibilityViewIsModal style={s.dialog}>
      <Text accessibilityRole="header" style={s.heading}>{title}</Text>
      <Text style={s.text}>{description}</Text>
      <View style={s.row}>
        <Action onPress={onCancel} disabled={pending}>Hủy</Action>
        <Action kind="primary" onPress={onConfirm} disabled={pending}>{action}</Action>
      </View>
    </View></SafeAreaView>
  </Modal>;
}
