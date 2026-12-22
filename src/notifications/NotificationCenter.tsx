import { Fragment, useCallback, useContext, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { Feedback } from '@/src/components/scheduling/Workspace';
import { useContentWidth } from '@/src/hrm/DashboardUI';
import { Icon } from '@/src/hrm/UI';
import { formatCalendarDate, addDays, businessDate, formatClock } from '@/src/phase3/dates';
import { useScheduleClock } from '@/src/phase3/hooks';
import { ToolIcon } from '@/src/components/scheduling/ToolIcon';
import { theme } from '@/src/styles/theme';
import { InboxContext, kinds, type Notice } from './inbox';

const c = theme.colors;
const pageSize = 30;
const markLabel = 'Đánh dấu tất cả đã đọc';

export function NotificationCenter() {
  const inbox = useContext(InboxContext);
  const wide = useContentWidth() >= 740;
  const today = businessDate(new Date(useScheduleClock()));
  const yesterday = addDays(today, -1);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [kind, setKind] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const [saveError, setSaveError] = useState('');
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));
  if (!inbox) return null;
  const { items, unread, refresh, markRead, error, loading, saving } = inbox;
  const options = [{ id: '', label: 'Tất cả loại' }, ...Object.entries(kinds)
    .filter(([id]) => id === kind || items.some(item => item.kind === id)).map(([id, label]) => ({ id, label }))];
  const filtered = items.filter(item => (!onlyUnread || !item.read) && (!kind || kind === item.kind));
  async function open(item?: Notice) {
    setSaveError('');
    const saved = await markRead(item ? [item] : items);
    if (!focused.current) return;
    if (!saved) setSaveError('Không lưu được trạng thái đã đọc. Vui lòng thử lại.');
    else if (item?.href) router.push(item.href);
  }
  const mark = <Pressable accessibilityRole="button" accessibilityLabel={markLabel} disabled={!unread || saving}
    onPress={() => void open()} style={s.mark}>
    <Icon name="checkmark-done-outline" size={18} color={unread ? c.action : c.disabled} />
    <Text style={[s.link, !unread && s.disabled]}>{wide ? markLabel : 'Đọc tất cả'}</Text>
  </Pressable>;
  const reload = <ToolIcon icon="refresh" label="Làm mới" disabled={loading || saving}
    onPress={() => { setSaveError(''); void refresh(); }} />;
  const page = filtered.slice(0, limit).map(item => ({ item, date: businessDate(new Date(item.at)) }));
  return <SafeAreaView edges={['top']} style={s.safe}>
    <ScrollView contentContainerStyle={[s.page, wide && s.wide]}>
      <View style={s.line}>
        <Text accessibilityRole="header" style={[s.title, wide && { fontSize: 23 }]}>Thông báo</Text>
        {!wide && <>{mark}{reload}</>}
      </View>
      <View style={s.panel}>
        <View style={[s.line, s.toolbar, wide && { paddingHorizontal: 18, gap: 20 }]}>
          {[false, true].map(value => {
            const active = value === onlyUnread;
            return <Pressable key={String(value)} accessibilityRole="tab" accessibilityState={{ selected: active }}
              onPress={() => { setOnlyUnread(value); setLimit(pageSize); }} style={[s.tab, active && s.active]}>
              <Text style={[s.tabText, active && s.link]}>{value ? 'Chưa đọc' + (unread ? ' (' + unread + ')' : '') : 'Tất cả'}</Text>
            </Pressable>;
          })}
          <View style={s.spacer} />
          {options.length > 1 && <View style={wide ? { width: 176 } : s.filter}>
            <FilterSelect label="Loại thông báo" value={kind} options={options}
              onChange={id => { setKind(id); setLimit(pageSize); }} />
          </View>}
          {wide && <>{mark}{reload}</>}
        </View>
        {(!!error || !!saveError || (loading && !items.length)) && <View style={s.message}>
          <Feedback loading={loading} error={saveError || error} />
        </View>}
        {!loading && !error && !filtered.length && <View style={s.message}>
          <Text style={s.summary}>{!items.length ? 'Chưa có thông báo.' : onlyUnread ? 'Không có thông báo chưa đọc.' : 'Không có thông báo phù hợp.'}</Text>
        </View>}
        {page.map(({ item, date }, index) => {
          const first = date !== page[index - 1]?.date;
          const heading = date === today ? 'Hôm nay' : date === yesterday ? 'Hôm qua' : formatCalendarDate(date);
          const time = formatClock(new Date(item.at).toISOString());
          return <Fragment key={item.kind + ':' + item.id}>
            {first && <Text accessibilityRole="header" style={s.day}>{heading}</Text>}
            <Pressable accessibilityRole="button" disabled={saving}
              accessibilityLabel={[item.title, item.summary, time, item.read ? 'Đã đọc' : 'Chưa đọc'].join(', ')}
              style={({ pressed, hovered }) => [s.line, s.row, wide && s.desktopRow, (pressed || hovered) && s.hover]}
              onPress={() => void open(item)}>
              <Icon name={item.icon} size={wide ? 22 : 20} color={item.color} />
              <View style={s.body}>
                <Text style={[s.subject, !item.read && s.bold]} numberOfLines={1}>{item.title}</Text>
                <Text style={s.summary} numberOfLines={2}>{item.summary.replace(/\s+/g, ' ').trim()}</Text>
                {!wide && <Text style={s.time}>{time}</Text>}
              </View>
              {wide && <Text style={s.time}>{time}</Text>}
              <View style={[s.dot, !item.read && s.unread]} />
            </Pressable>
          </Fragment>;
        })}
        {filtered.length > limit && <Pressable accessibilityRole="button" style={s.message} onPress={() => setLimit(limit + pageSize)}>
          <Text style={s.link}>Xem thêm</Text>
        </Pressable>}
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.background },
  page: { width: '100%', maxWidth: 1200, alignSelf: 'center', padding: 12, paddingBottom: 24, gap: 10 },
  wide: { padding: 20, gap: 16 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, color: c.ink, fontSize: 19, fontWeight: '600' },
  panel: { backgroundColor: c.white, borderRadius: 12, borderWidth: 1, borderColor: c.border, overflow: 'hidden' },
  toolbar: { paddingHorizontal: 12, flexWrap: 'wrap', rowGap: 0 },
  spacer: { flexGrow: 1 },
  filter: { minWidth: 110, maxWidth: 150, flexShrink: 1, paddingVertical: 4 },
  tab: { minHeight: 54, justifyContent: 'center', borderBottomWidth: 2, borderColor: 'transparent' },
  active: { borderColor: c.action },
  tabText: { color: c.muted, fontSize: 14, fontWeight: '500' },
  link: { color: c.action, fontSize: 14, fontWeight: '600' },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44 },
  disabled: { color: c.disabled },
  day: { backgroundColor: c.surfaceSubtle, paddingHorizontal: 16, paddingVertical: 8, color: c.muted, fontSize: 13, fontWeight: '600' },
  row: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: c.border },
  desktopRow: { minHeight: 68, paddingHorizontal: 18, gap: 14 },
  hover: { backgroundColor: c.surfaceSubtle },
  body: { flex: 1, minWidth: 0, gap: 3 },
  subject: { color: c.ink, fontSize: 15, lineHeight: 20, fontWeight: '500' },
  bold: { fontWeight: '600' },
  summary: { color: c.muted, fontSize: 14, lineHeight: 19 },
  time: { color: c.muted, fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'] },
  dot: { width: 7, height: 7, borderRadius: 4 },
  unread: { backgroundColor: c.action },
  message: { padding: 20, alignItems: 'center' },
});
