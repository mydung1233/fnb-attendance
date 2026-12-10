import { useCallback, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Text, TextInput, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { newsStyles as s } from '@/src/styles/newsfeed.styles';
import { theme } from '@/src/styles/theme';
import { AuthorLine, NewsBadges, NewsConfirmation, NewsImage, NewsPage } from './NewsLayout';
import { announcementRoute, categories, changeNews, listNews, newsPageSize, newsStatuses, type NewsItem } from './service';

const categoryOptions = [{ id: '', label: 'Tất cả danh mục' }, ...Object.entries(categories).map(([id, category]) => ({ id, label: category.label }))];
const viewOptions = [{ id: 'ALL', label: 'Tất cả' }, { id: 'UNREAD', label: 'Chưa đọc' }, { id: 'PINNED', label: 'Đã ghim' }];
const manageOptions = [{ id: 'ALL', label: 'Tất cả' }, ...Object.entries(newsStatuses).map(([id, label]) => ({ id, label }))];

function Feed({ managementAllowed }: { managementAllowed: boolean }) {
  const [manage, setManage] = useState(false);
  const [mode, setMode] = useState('ALL');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [offset, setOffset] = useState(0);
  const [archive, setArchive] = useState<NewsItem>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const running = useRef(false);
  const result = useFocusedScheduleData(useCallback(() => listNews({ category, mode, search, manage, offset }),
    [category, mode, search, manage, offset]));
  async function change(item: NewsItem, action: 'ARCHIVE' | 'PIN' | 'UNPIN') {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setFailure('');
    try { await changeNews(item, action); await result.refresh(); }
    catch (error) { setFailure(error instanceof Error ? error.message : 'Không thể cập nhật bài viết.'); }
    finally { running.current = false; setPending(false); setArchive(undefined); }
  }
  const submitSearch = () => { setOffset(0); setSearch(draft.trim()); };
  const toggle = (next: boolean) => { setManage(next); setMode('ALL'); setOffset(0); setFailure(''); };
  return <NewsPage title="Bảng tin nội bộ" root wide={manage} refreshing={result.loading} refresh={() => void result.refresh()}>
    {managementAllowed && <View style={s.row}>
      <Action kind={!manage ? 'primary' : 'secondary'} onPress={() => toggle(false)}>Bảng tin</Action>
      <Action kind={manage ? 'primary' : 'secondary'} onPress={() => toggle(true)}>Quản lý bài viết</Action>
      <Action kind="primary" onPress={() => router.push('/newsfeed/compose')}>Tạo bài viết</Action>
    </View>}
    <View style={s.toolbar}>
      <View style={s.row}>
        <TextInput accessibilityLabel="Tìm bài viết" placeholder="Tìm bài viết" placeholderTextColor={theme.colors.placeholder}
          style={[s.field, s.search]} value={draft} maxLength={160} onChangeText={setDraft} onSubmitEditing={submitSearch} />
        <Action onPress={submitSearch}>Tìm</Action>
        <FilterSelect label="Danh mục" options={categoryOptions} value={category}
          onChange={value => { setOffset(0); setCategory(value); }} />
      </View>
      <View style={s.row}>{(manage ? manageOptions : viewOptions).map(option => <Action key={option.id}
        kind={option.id === mode ? 'primary' : 'secondary'} onPress={() => { setOffset(0); setMode(option.id); }}>{option.label}</Action>)}
        <Action disabled={result.loading} onPress={() => void result.refresh()}>Làm mới</Action>
      </View>
    </View>
    <Feedback loading={result.loading} error={result.error || failure} />
    {!!result.error && <Action onPress={() => void result.refresh()}>Thử lại</Action>}
    {!result.loading && result.data?.length === 0 && <View style={s.card}><Text style={s.muted}>Không có bài viết phù hợp.</Text></View>}
    {result.data?.map(({ item, first_read_at, eligible_count, read_count }) => {
      const unread = !manage && item.recipient && !first_read_at;
      return <View key={item.id} style={[s.card, unread && s.cardUnread]}>
        <NewsBadges item={item} unread={unread} />
        <Text accessibilityRole="header" style={s.heading}>{item.title}</Text>
        <AuthorLine item={item} />
        {manage ? <>
          <Text style={s.muted}>{item.audience_label || 'Toàn hệ thống'} · {newsStatuses[item.status]}
            {item.published_at ? ` · ${read_count ?? 0}/${eligible_count ?? 0} đã đọc` : ''}</Text>
        </> : <>
          {!!first_read_at && <Text style={s.muted}>Đã đọc</Text>}
          <Text style={s.text} numberOfLines={3}>{item.content}</Text>
          {!!item.image_path && <NewsImage key={item.image_path} path={item.image_path} />}
        </>}
        <View style={s.row}>
          <Action onPress={() => router.push(manage
            ? { ...announcementRoute(item.id), params: { id: item.id, manage: '1' } } : announcementRoute(item.id))}>Xem chi tiết</Action>
          {manage && item.status !== 'ARCHIVED' && <Action disabled={pending} onPress={() =>
            router.push({ pathname: '/newsfeed/compose', params: { id: item.id } })}>Chỉnh sửa</Action>}
          {manage && item.status === 'PUBLISHED' && <Action disabled={pending}
            onPress={() => void change(item, item.pinned ? 'UNPIN' : 'PIN')}>{item.pinned ? 'Bỏ ghim' : 'Ghim'}</Action>}
          {manage && item.status !== 'ARCHIVED' && <Action kind="danger" disabled={pending} onPress={() => setArchive(item)}>Gỡ bài</Action>}
        </View>
      </View>;
    })}
    <View style={s.row}>
      {offset > 0 && <Action disabled={result.loading} onPress={() => setOffset(offset - newsPageSize)}>Trang trước</Action>}
      {result.data?.length === newsPageSize && <Action disabled={result.loading} onPress={() => setOffset(offset + newsPageSize)}>Trang sau</Action>}
    </View>
    {archive && <NewsConfirmation title="Gỡ bài viết" description="Bài viết sẽ được lưu trong lịch sử quản lý và ẩn khỏi bảng tin."
      action="Xác nhận gỡ bài" pending={pending} onCancel={() => setArchive(undefined)} onConfirm={() => void change(archive, 'ARCHIVE')} />}
  </NewsPage>;
}

export function NewsFeedScreen() {
  const { profile, session } = useSession();
  return <ProtectedScreen>{profile && profile.id === session?.user.id &&
    <Feed key={profile.id + profile.role} managementAllowed={profile.role !== 'EMPLOYEE'} />}</ProtectedScreen>;
}
