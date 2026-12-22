import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData, useSchedulingData } from '@/src/phase3/hooks';
import { newsStyles as s } from '@/src/styles/newsfeed.styles';
import { AuthorLine, NewsMeta, Pinned, NewsImage, NewsPage } from './NewsLayout';
import { markNewsRead, newsStatuses, readNews, readNewsHistory, readNewsReaders, readerPageSize, type NewsItem } from './service';

const historyLabels = { CREATE: 'Tạo bản nháp', EDIT: 'Chỉnh sửa', PUBLISH: 'Đăng bài', ARCHIVE: 'Gỡ bài', PIN: 'Ghim', UNPIN: 'Bỏ ghim' };

function NewsManagementDetails({ item }: { item: NewsItem }) {
  const [readerOffset, setReaderOffset] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const readers = useSchedulingData(useCallback(() => readNewsReaders(item.id, readerOffset), [item.id, readerOffset]));
  const history = useSchedulingData(useCallback(() => readNewsHistory(item.id, historyOffset), [item.id, historyOffset]));
  const count = readers.data?.[0]?.eligible_count ?? 0;
  const read = readers.data?.[0]?.read_count ?? 0;
  return <>
    <View style={s.divider}>
      <Text accessibilityRole="header" style={s.heading}>Lượt đọc</Text>
      <Feedback error={readers.error} loading={readers.loading} />
      {!!readers.error && <Action onPress={() => void readers.refresh()}>Thử lại lượt đọc</Action>}
      {readers.data && <>
        <Text style={s.text}>{count} người nhận · {read} đã đọc · {count - read} chưa đọc · {count ? Math.round(read / count * 100) : 0}%</Text>
        {readers.data.map(row => <Text style={s.muted} key={row.user_id}>
          {row.full_name} · {row.first_read_at ? formatInstant(row.first_read_at) : 'Chưa đọc'}
        </Text>)}
        <View style={s.row}>
          {readerOffset > 0 && <Action onPress={() => setReaderOffset(readerOffset - readerPageSize)}>Người đọc trước</Action>}
          {readerOffset + readerPageSize < count && <Action onPress={() => setReaderOffset(readerOffset + readerPageSize)}>Xem thêm người đọc</Action>}
        </View>
      </>}
    </View>
    <View style={s.divider}>
      <Text accessibilityRole="header" style={s.heading}>Lịch sử bài viết</Text>
      <Feedback error={history.error} loading={history.loading} />
      {!!history.error && <Action onPress={() => void history.refresh()}>Thử lại lịch sử</Action>}
      {history.data?.map(event => <Text key={event.id} style={s.muted}>
        {historyLabels[event.action]} · {event.actor_name} · {formatInstant(event.occurred_at)}
      </Text>)}
      <View style={s.row}>
        {historyOffset > 0 && <Action onPress={() => setHistoryOffset(historyOffset - readerPageSize)}>Trang lịch sử trước</Action>}
        {history.data?.length === readerPageSize && <Action onPress={() => setHistoryOffset(historyOffset + readerPageSize)}>Xem thêm lịch sử</Action>}
      </View>
    </View>
  </>;
}

function Details({ id, manage }: { id: string; manage: boolean }) {
  const result = useFocusedScheduleData(useCallback(() => readNews(id, manage), [id, manage]));
  const item = result.data;
  const [readError, setReadError] = useState(false);
  const [retryRead, setRetryRead] = useState(0);
  useEffect(() => {
    if (!item || item.status !== 'PUBLISHED' || manage) return;
    let active = true;
    // Mark only this article once the loaded content has had a frame to render.
    const frame = requestAnimationFrame(() => {
      void markNewsRead(item.id).then(() => { if (active) setReadError(false); },
        () => { if (active) setReadError(true); });
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [item, manage, retryRead]);
  return <NewsPage title="Chi tiết bài viết" refresh={() => void result.refresh()} refreshing={result.loading}>
    <Feedback loading={result.loading} error={result.error} />
    {!!result.error && <Action onPress={() => void result.refresh()}>Thử lại</Action>}
    {!result.loading && item === null && <View style={s.card}>
      <Text style={s.text}>Bài viết không khả dụng.</Text>
    </View>}
    {item && <>
      <View style={[s.card, s.article]}>
        {item.pinned && <Pinned />}
        <Text accessibilityRole="header" style={s.title}>{item.title}</Text>
        <AuthorLine item={item} />
        <NewsMeta item={item} />
        <Text style={s.muted}>{item.audience_label || 'Toàn hệ thống'}{manage ? ` · ${newsStatuses[item.status]}` : ''}</Text>
        {manage && <Text style={s.muted}>Cập nhật {formatInstant(item.updated_at)}</Text>}
        {item.content.split(/\n\s*\n/).map((paragraph, index) => <Text key={index} style={s.paragraph} selectable>{paragraph}</Text>)}
        {!!item.image_path && <NewsImage key={item.image_path} path={item.image_path} expandable />}
        {readError && <Action onPress={() => setRetryRead(retryRead + 1)}>Thử ghi nhận đã đọc</Action>}
      </View>
      {manage && <NewsManagementDetails item={item} />}
    </>}
  </NewsPage>;
}

export function NewsDetailsScreen() {
  const { id, manage } = useLocalSearchParams<{ id: string; manage?: string }>();
  const { profile, session } = useSession();
  return <ProtectedScreen>{profile && profile.id === session?.user.id && typeof id === 'string' &&
    <Details key={profile.id + id + manage} id={id} manage={manage === '1' && profile.role !== 'EMPLOYEE'} />}</ProtectedScreen>;
}
