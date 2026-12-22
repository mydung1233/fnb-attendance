import { useCallback, useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Modal, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useContentWidth } from '@/src/hrm/DashboardUI';
import { Icon } from '@/src/hrm/UI';
import { roleNames } from '@/src/hrm/taskNavigation';
import { isDesktopWeb } from '@/src/styles/workspace.styles';
import { formatCalendarDate, businessDate, formatClock, formatInstant } from '@/src/phase3/dates';
import { FilterPopover } from '@/src/components/scheduling/FilterPopover';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { newsTableCss, newsStyles as s } from '@/src/styles/newsfeed.styles';
import { theme } from '@/src/styles/theme';
import { AuthorLine, NewsIcon, NewsMeta, Pinned, NewsConfirmation, NewsImage, NewsPage } from './NewsLayout';
import { announcementRoute, categories, changeNews, listNews, newsPageSize, newsStatuses, type NewsItem, type NewsRow } from './service';

const categoryOptions = [{ id: '', label: 'Tất cả danh mục' }, ...Object.entries(categories).map(([id, category]) => ({ id, label: category.label }))];
const viewOptions = [{ id: 'ALL', label: 'Tất cả' }, { id: 'UNREAD', label: 'Chưa đọc' }, { id: 'PINNED', label: 'Đã ghim' }];
const manageOptions = [{ id: 'ALL', label: 'Tất cả' }, ...Object.entries(newsStatuses).map(([id, label]) => ({ id, label }))];

function CategoryFilter({ category, select }: { category: string; select: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <NewsIcon name="options-outline" label="Lọc danh mục" active={!!category} onPress={() => setOpen(true)} />
    {open && <Modal transparent visible onRequestClose={close}>
      <SafeAreaView style={s.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng bộ lọc" style={{ position: 'absolute', inset: 0 }} onPress={close} />
        <View accessibilityViewIsModal style={[s.dialog, { maxHeight: '90%' }]}>
          <View style={s.between}>
            <Text style={s.heading}>Danh mục</Text>
            <NewsIcon label="Đóng" name="close" onPress={close} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {categoryOptions.map(({ id, label }) => <Pressable key={id} accessibilityRole="button"
              accessibilityState={{ selected: id === category }} style={[s.menuItem, id === category && s.selected]}
              onPress={() => { select(id); close(); }}>
              <Text style={[s.text, s.fill]}>{label}</Text>
              {category === id && <Icon name="checkmark" size={18} />}
            </Pressable>)}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>}
  </>;
}

function ManagedPost({ row, table, pending, change, archive }: {
  row: NewsRow; table: boolean; pending: boolean;
  change: (item: NewsItem, action: 'PIN' | 'UNPIN') => void; archive: (item: NewsItem) => void;
}) {
  const { item, read_count, eligible_count } = row;
  const [expanded, setExpanded] = useState(false);
  const view = () => router.push({ ...announcementRoute(item.id), params: { id: item.id, manage: '1' } });
  const menu = (close: () => void) => <View style={s.menu}>
    <Pressable accessibilityRole="button" accessibilityLabel="Chỉnh sửa" style={s.menuItem} disabled={pending} onPress={() => {
      close(); router.push({ pathname: '/newsfeed/compose', params: { id: item.id } });
    }}>
      <Icon name="create-outline" size={17} /><Text style={s.text}>Chỉnh sửa</Text>
    </Pressable>
    {item.status === 'PUBLISHED' && <Pressable accessibilityRole="button" accessibilityLabel={item.pinned ? 'Bỏ ghim' : 'Ghim'} style={s.menuItem} disabled={pending}
      onPress={() => { close(); change(item, item.pinned ? 'UNPIN' : 'PIN'); }}>
      <Icon name="pin-outline" size={17} /><Text style={s.text}>{item.pinned ? 'Bỏ ghim' : 'Ghim'}</Text>
    </Pressable>}
    <Pressable accessibilityRole="button" accessibilityLabel="Gỡ bài" style={s.menuItem} disabled={pending} onPress={() => { close(); archive(item); }}>
      <Icon name="archive-outline" size={17} color={theme.colors.dangerText} /><Text style={[s.text, s.danger]}>Gỡ bài</Text>
    </Pressable>
  </View>;
  const actions = <View key="actions" style={s.actions}>
    <NewsIcon small={table} name="eye-outline" label="Xem chi tiết" onPress={view} />
    {item.status !== 'ARCHIVED' && (table ?
      <div className="news-more"><FilterPopover label="Thao tác bài viết" caption="•••" disabled={pending}>{menu}</FilterPopover></div> :
      <NewsIcon name="ellipsis-horizontal" label="Thao tác bài viết" active={expanded} disabled={pending} onPress={() => setExpanded(!expanded)} />)}
  </View>;
  const title = <Pressable key="title" accessibilityRole="button" onPress={view} style={s.stack}>
    <Text style={s.author}>{item.title}</Text>
    <Text style={s.muted}>{item.audience_label || 'Toàn hệ thống'}{item.published_at ? ' · ' + (read_count ?? 0) + '/' + (eligible_count ?? 0) + ' đã đọc' : ''}</Text>
    {item.pinned && <Pinned />}
  </Pressable>;
  const status = <Text key="status" style={[s.muted, item.status === 'PUBLISHED' && s.published]}>{newsStatuses[item.status]}</Text>;
  if (table) return <tr>
    <td>
      <Pressable accessibilityRole="button" onPress={view} style={{ gap: 4 }}>
        <View style={s.inline}>
          {item.pinned && <span title="Đã ghim" aria-label="Đã ghim"><Icon name="pin" size={14} color={theme.colors.muted} /></span>}
          <Text style={[s.author, s.fill]}>{item.title}</Text>
        </View>
        <View style={s.row}>
          <Text style={s.muted}>{item.author_name} · {item.audience_label || 'Toàn hệ thống'}
            {item.published_at && read_count != null ? ' · ' + read_count + (eligible_count != null ? '/' + eligible_count : '') + ' đã đọc' : ''}
          </Text>
          {item.important && <Text style={s.important}>Quan trọng</Text>}
        </View>
      </Pressable>
    </td>
    <td>{categories[item.category].label}</td>
    <td>{item.published_at ? <View>
      <Text style={s.text}>{formatCalendarDate(businessDate(new Date(item.published_at)))}</Text>
      <Text style={s.muted}>{formatClock(item.published_at)}</Text>
    </View> : '—'}</td>
    <td>{status}</td>
    <td>{actions}</td>
  </tr>;
  return <View style={s.card}>
    <View style={s.between}>{status}{actions}</View>
    {title}
    <NewsMeta item={item} />
    <Text style={s.muted}>{item.author_name} · {roleNames[item.author_role]} · {formatInstant(item.published_at ?? item.updated_at)}</Text>
    {expanded && item.status !== 'ARCHIVED' && menu(() => setExpanded(false))}
  </View>;
}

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
  const width = useContentWidth();
  const compact = width < 700;
  const viewport = useWindowDimensions();
  const shellTitle = isDesktopWeb(viewport.width);
  const table = manage && Platform.OS === 'web' && !compact;
  const count = result.data?.length ?? 0;
  const submitSearch = useCallback(() => { setOffset(0); setSearch(draft.trim()); }, [draft]);
  useEffect(() => {
    if (draft.trim() === search) return;
    const timer = setTimeout(submitSearch, 350);
    return () => clearTimeout(timer);
  }, [draft, search, submitSearch]);
  const toggle = (next: boolean) => { setManage(next); setMode('ALL'); setOffset(0); setFailure(''); };
  const select = (value: string) => { setOffset(0); setCategory(value); };
  const create = () => router.push('/newsfeed/compose');
  const refresh = () => void result.refresh();
  const action = managementAllowed && (compact ? <NewsIcon label="Tạo bài viết" primary name="add" onPress={create} />
    : <Action kind="primary" onPress={create}>Tạo bài viết</Action>);
  const rows = manage && result.data?.map(row => <ManagedPost key={row.item.id} row={row} table={table}
    pending={pending} change={change} archive={setArchive} />);
  return <NewsPage table={table} shellTitle={shellTitle} title="Bảng tin nội bộ" root action={!table && action} refreshing={result.loading} refresh={refresh}>
    {managementAllowed && <View style={[s.tabs, table && { paddingHorizontal: 16 }]}>
      {['Bảng tin', 'Quản lý bài viết'].map((label, index) => {
        const selected = manage === (index === 1);
        return <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected }}
          style={[s.tab, selected && s.tabActive]} onPress={() => toggle(index === 1)}>
          <Text style={[s.text, selected && s.activeText]}>{label}</Text>
        </Pressable>;
      })}
    </View>}
    {table && <style>{newsTableCss}</style>}
    <View style={table ? [s.row, s.toolbar] : s.inline}>
      <View style={[s.searchBox, table && { maxWidth: 300, minWidth: 125 }]}>
        <Icon name="search-outline" size={18} color={theme.colors.muted} />
        <TextInput accessibilityLabel="Tìm bài viết" placeholder="Tìm bài viết" placeholderTextColor={theme.colors.placeholder}
          style={[s.search, table && { height: 36 }]} value={draft} maxLength={160} onChangeText={setDraft} onSubmitEditing={submitSearch} returnKeyType="search" />
        {!!draft && <NewsIcon small={table} name="close" label="Xóa tìm kiếm" onPress={() => setDraft('')} />}
      </View>
      {compact ? <CategoryFilter category={category} select={select} /> : <View style={table ? { width: 164 } : s.category}>
        <FilterSelect label="Danh mục" options={categoryOptions} value={category} onChange={select} />
      </View>}
      {table && <View style={{ width: 164 }}>
        <FilterSelect label="Trạng thái" options={manageOptions} prefix={mode === 'ALL'} value={mode}
          onChange={value => { setOffset(0); setMode(value); }} />
      </View>}
      <NewsIcon small={table} name="refresh" label="Làm mới" disabled={result.loading} onPress={refresh} />
      {(table || shellTitle) && managementAllowed && <Pressable accessibilityRole="button" accessibilityLabel="Tạo bài viết"
        style={[s.inline, s.primary, s.create]} onPress={create}>
        <Icon name="add" size={18} color={theme.colors.white} /><Text style={s.createLabel}>Tạo bài viết</Text>
      </Pressable>}
    </View>
    {!table && <View style={[s.row, { gap: 3 }]}>
      {(manage ? manageOptions : viewOptions).map(option => <Pressable key={option.id} accessibilityRole="button"
        accessibilityState={{ selected: option.id === mode }} hitSlop={3} style={[s.filter, option.id === mode && s.selected]}
        onPress={() => { setOffset(0); setMode(option.id); }}>
        <Text style={[s.muted, option.id === mode && s.activeText]}>{option.label}</Text>
      </Pressable>)}
      {compact && !!category && <Pressable accessibilityRole="button" accessibilityLabel="Bỏ lọc danh mục" style={s.inline} onPress={() => select('')}>
        <Text style={s.link}>{categoryOptions.find(option => option.id === category)?.label}</Text><Icon name="close" size={15} />
      </Pressable>}
    </View>}
    <Feedback loading={result.loading} error={result.error || failure} />
    {!!result.error && <Action onPress={() => void result.refresh()}>Thử lại</Action>}
    {!table && !result.loading && result.data?.length === 0 && <View style={s.card}><Text style={s.muted}>Không có bài viết phù hợp.</Text></View>}
    {manage && (table ? <table aria-label="Quản lý bài viết">
      <thead><tr>{['Tiêu đề', 'Danh mục', 'Ngày đăng', 'Trạng thái', 'Thao tác'].map(label =>
        <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>
        {rows}
        {!result.loading && result.data?.length === 0 && <tr>
          <td colSpan={5}><Text style={s.muted}>Không có bài viết phù hợp.</Text></td>
        </tr>}
      </tbody>
    </table> : <View style={{ gap: 12 }}>{rows}</View>)}
    {!manage && result.data?.map(({ item, first_read_at }) => {
      const view = () => router.push(announcementRoute(item.id));
      return <View key={item.id} style={[s.card, !compact && s.roomy]}>
        {item.pinned && <Pinned />}
        <AuthorLine item={item} unread={item.recipient && !first_read_at} />
        <View style={s.stack}>
          <Pressable accessibilityRole="button" onPress={view}><Text accessibilityRole="header" style={s.heading}>{item.title}</Text></Pressable>
          <NewsMeta item={item} />
        </View>
        <Text style={s.text} numberOfLines={3}>{item.content}</Text>
        {!!item.image_path && <NewsImage key={item.image_path} path={item.image_path} />}
        <View style={s.between}>
          <Pressable accessibilityRole="button" accessibilityLabel="Đọc tiếp" hitSlop={6} style={s.readLink} onPress={view}>
            <Text style={s.link}>Đọc tiếp</Text><Icon name="arrow-forward" size={15} />
          </Pressable>
          {!!first_read_at && <Text style={s.muted}>Đã đọc</Text>}
        </View>
      </View>;
    })}
    <View style={[s.row, table && s.toolbar]}>
      {table && !result.loading && !result.error && result.data && <Text style={[s.muted, s.fill]}>
        {count === newsPageSize ? 'Bài ' + (offset + 1) + '–' + (offset + count)
          : count || !offset ? 'Tổng cộng ' + (offset + count) + ' bài viết' : 'Hết bài viết'}
      </Text>}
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
