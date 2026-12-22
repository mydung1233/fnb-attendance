import { EmployeeAvatar } from '@/src/hrm/EmployeeAvatar';
import { useCallback, useState, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { router } from 'expo-router';
import { useContentWidth } from '@/src/hrm/DashboardUI';
import { theme } from '@/src/styles/theme';
import { Icon, type IconName } from '@/src/hrm/UI';
import { roleNames } from '@/src/hrm/taskNavigation';
import { formatInstant } from '@/src/phase3/dates';
import { useSchedulingData } from '@/src/phase3/hooks';
import { newsStyles as s } from '@/src/styles/newsfeed.styles';
import { categories, newsImageUrl, type NewsItem } from './service';

export function NewsIcon({ label, name, onPress, primary, active, disabled, small }: {
  label: string; name: IconName; onPress: () => void; primary?: boolean; active?: boolean; disabled?: boolean; small?: boolean;
}) {
  const button = <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    accessibilityState={{ disabled }} onPress={onPress}
    style={({ pressed, hovered }) => [s.icon, small && s.smallIcon, (active || hovered || pressed) && s.selected, primary && s.primary]}>
    <Icon name={name} size={primary ? 23 : 19} color={primary ? theme.colors.white : disabled ? theme.colors.disabled :
      active ? theme.colors.action : theme.colors.muted} />
  </Pressable>;
  return Platform.OS === 'web' ? <div title={label}>{button}</div> : button;
}

export function NewsPage({ title, children, refresh, refreshing, root, action, shellTitle, table }: {
  title: string; children: ReactNode; refresh?: () => void; refreshing?: boolean; root?: boolean; shellTitle?: boolean; table?: boolean; action?: ReactNode;
}) {
  const desktop = useContentWidth() >= 700;
  return <SafeAreaView style={s.safe} edges={root ? ['top'] : ['top', 'bottom']}>
    <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
      <ScrollView contentContainerStyle={[s.content, root && (table ? s.full : s.wide), desktop && s.desktop]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={refresh ? <RefreshControl refreshing={!!refreshing} onRefresh={refresh} /> : undefined}>
        {!shellTitle && <View style={s.between}>
          {!root && <NewsIcon label="Quay lại" name="arrow-back" onPress={() => router.canGoBack() ? router.back() : router.navigate('/dashboard')} />}
          <Text accessibilityRole="header" style={[s.title, desktop && s.largeTitle, s.fill]}>{title}</Text>
          {root ? action : <NewsIcon label="Về tổng quan" name="home-outline" onPress={() => router.navigate('/dashboard')} />}
        </View>}
        {table ? <View nativeID="news-management" style={s.table}>{children}</View> : children}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function NewsMeta({ item }: { item: NewsItem }) {
  return <View style={s.row}>
    <Text style={s.muted}>{categories[item.category].label}</Text>
    {item.important && <Text style={s.important}>·  Quan trọng</Text>}
  </View>;
}

export function Pinned() {
  return <View style={s.pin}>
    <Icon name="pin-outline" size={14} color={theme.colors.muted} />
    <Text style={s.muted}>Đã ghim</Text>
  </View>;
}

export function AuthorLine({ item, unread }: { item: NewsItem; unread?: boolean }) {
  return <View style={s.inline}>
    <EmployeeAvatar name={item.author_name} userId={item.author_id} size={38} />
    <View style={s.fill}>
      <Text style={s.author}>{item.author_name}</Text>
      <Text style={s.muted}>{roleNames[item.author_role]} · {formatInstant(item.published_at ?? item.updated_at)}</Text>
    </View>
    {unread && <View accessible accessibilityLabel="Chưa đọc" style={s.unread} />}
  </View>;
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
  return <Modal visible transparent onRequestClose={() => { if (!pending) onCancel(); }}>
    <SafeAreaView style={s.overlay}><View accessibilityViewIsModal style={s.dialog}>
      <Text accessibilityRole="header" style={s.heading}>{title}</Text>
      <Text style={s.text}>{description}</Text>
      <View style={s.footer}>
        <Action onPress={onCancel} disabled={pending}>Hủy</Action>
        <Action kind="primary" onPress={onConfirm} disabled={pending}>{action}</Action>
      </View>
    </View></SafeAreaView>
  </Modal>;
}
