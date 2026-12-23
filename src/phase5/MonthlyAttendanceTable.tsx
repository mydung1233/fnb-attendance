import { router } from 'expo-router';
import { phone } from './PersonalMobile';
import { Exceptions, u } from './MonthlyUI';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FilterSelect } from '../components/scheduling/FilterSelect';
import { DataRow, ui } from '../hrm/DashboardUI';
import { Avatar, Icon } from '../hrm/UI';
import { matchesAttendance, statusFilters } from '../hrm/attendanceWeek';
import { formatCalendarDate, formatClock } from '../phase3/dates';
import { theme } from '../styles/theme';
import { hours, t } from './TimesheetDashboard';
import { monthlyStatus, type monthlyGroups } from './monthlyAttendance';
import type { TimesheetRow } from './timesheet';

type Person = ReturnType<typeof monthlyGroups>[number];
type RenderShift = (row: TimesheetRow, trigger: (show: () => void) => ReactNode) => ReactNode;
const c = theme.colors;
const weights = [1, 1.8, 1, 1, 1, 1.5];
const captions: Record<string, string> = {
  all: 'Tất cả trạng thái', MISSING_IN: 'Thiếu giờ vào', MISSING_OUT: 'Thiếu giờ ra', MISSING_BOTH: 'Thiếu cả hai giờ',
};
export const shiftFilters = statusFilters.map(item => ({ ...item, label: captions[item.id] ?? item.label }))
  .concat([{ id: 'ZERO', label: 'Không tính công' }, { id: 'added', label: 'Đã bổ sung' }, { id: 'waiting', label: 'Chờ xác nhận' }]);

export function MonthlyStats({ people, wide, pending, toggle }: {
  people: Person[]; wide: boolean; pending: boolean; toggle: () => void;
}) {
  const sum = (key: 'credited' | 'complete') => people.reduce((n, p) => n + p.totals[key], 0);
  const values = [people.length, hours(sum('credited')), sum('complete'), people.reduce((n, p) => n + p.needs, 0)];
  return <View style={[m.panel, m.stats]}>
    {['Nhân viên', 'Tổng giờ công', 'Ca hoàn tất', 'Cần xử lý'].map((label, i) => {
      const style = [m.stat, { width: wide ? '25%' as const : '50%' as const },
        i % (wide ? 4 : 2) !== 0 && m.divider];
      const content = <><Text style={m.meta}>{label}</Text><Text style={[m.amount, wide && m.large]}>{values[i]}</Text></>;
      return i === 3 ? <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: pending }}
        onPress={toggle} style={({ hovered, pressed }) => [...style, (hovered || pending || pressed) && m.active]}>{content}</Pressable>
        : <View key={label} style={style}>{content}</View>;
    })}
  </View>;
}

function Shift({ row, table, now, show, personal, mobile, divided }: {
  personal?: boolean; mobile?: boolean; divided?: boolean; row: TimesheetRow; table: boolean; now: number; show: () => void;
}) {
  const status = monthlyStatus(row, now);
  const label = status === 'Đã bổ sung' && row.status.startsWith('Điều chỉnh') ? 'Đã điều chỉnh' : status;
  const day = formatCalendarDate(row.schedule.work_date).slice(0, 5);
  const name = row.schedule.shift_name_snapshot;
  const start = row.start ? formatClock(row.start) : '—';
  const end = row.end ? formatClock(row.end) : '—';
  const credit = hours(row.minutes);
  const badge = <Text key="status" style={[m.badge, label === 'Hoàn tất' ? m.success : ['Đã bổ sung', 'Đã điều chỉnh'].includes(label) ? m.added
    : label.startsWith('Thiếu') || label.startsWith('Vắng') ? m.danger
    : ['Đi muộn', 'Về sớm', 'Chờ xác nhận'].includes(label) && m.warning, mobile && phone.badge]}>{label}</Text>;
  if (mobile) return <Pressable accessibilityRole="button" accessibilityHint="Xem chi tiết công" onPress={show}
    style={({ pressed }) => [phone.shift, divided && phone.rule, pressed && m.hover]}>
    <Text style={phone.date}>{day}</Text>
    <View style={phone.shiftName}>
      <Text style={phone.strong}>{name}</Text>
      <Text style={[phone.caption, { fontSize: 12 }]}>{start}–{end}</Text>
    </View>
    <View style={phone.credit}>
      <Text style={[phone.strong, { textAlign: 'right' }]}>{credit}</Text>
      {badge}
    </View>
    <Icon name="chevron-forward" size={15} color="#7b8794" />
  </Pressable>;
  const cells = [day, name, start, end, <Text key="hours" style={m.bold}>{credit}</Text>, badge];
  if (personal) cells.push(<Icon key="detail" name="chevron-forward" size={17} />);
  return table ? <DataRow weights={personal ? [...weights, 0.85] : weights} cells={cells} onPress={show} />
    : <Pressable accessibilityRole="button" onPress={show} style={m.shift}>
      {personal && <Text style={m.meta}>{day}</Text>}
      <View style={m.flex}><Text style={ui.strong}>{!personal && day + ' · '}{name}</Text><Text style={m.meta}>{start}–{end}</Text></View>
      <View style={m.right}><Text style={ui.strong}>{credit}</Text>{badge}</View>
      {personal && <Icon name="chevron-forward" size={15} />}
    </Pressable>;
}

export function Daily({ rows, pending, table, now, renderShift, personal, personalStatus, mobile }: {
  mobile?: boolean;
  personalStatus?: string;
  rows: TimesheetRow[]; personal?: boolean; pending: boolean; table: boolean; now: number; renderShift: RenderShift;
}) {
  const [current, setStatus] = useState('all');
  const status = personalStatus ?? current;
  const [all, setAll] = useState(false);
  const shifts = rows.filter(row => {
    if (pending && !matchesAttendance(row, 'needs', now)) return false;
    if (status === 'added') return monthlyStatus(row, now) === 'Đã bổ sung';
    if (status === 'waiting') return monthlyStatus(row, now) === 'Chờ xác nhận';
    return matchesAttendance(row, status, now);
  });
  const more = shifts.length > 5 && <Pressable accessibilityRole="button" hitSlop={6} style={mobile && phone.more} onPress={() => setAll(!all)}>
    <Text style={t.link}>{all ? 'Thu gọn' : personal ? 'Xem tất cả ' + shifts.length + ' ca' : 'Xem tất cả các ca'}</Text>
  </Pressable>;
  return <View style={mobile ? { gap: 12 } : personal ? [m.panel, { gap: 14 }] : m.daily}>
    <View style={personal ? u.line : t.tools}>
      <Text style={[ui.heading, { flexShrink: 1 }]}>Chi tiết theo ngày</Text>
      {!personal && <View style={t.filter}><FilterSelect label="Trạng thái" options={shiftFilters} value={status}
        onChange={value => { setStatus(value); setAll(false); }} /></View>}
      {personal && <Pressable accessibilityRole="button" accessibilityLabel="Lịch sử chấm công"
        style={u.inline} hitSlop={6} onPress={() => router.push('/attendance-history')}>
        <Icon name="time-outline" size={17} /><Text style={t.link}>Lịch sử</Text>
      </Pressable>}
    </View>
    <View style={mobile && phone.list}>
      {table && <DataRow header weights={personal ? [...weights, 0.85] : weights} cells={['Ngày', 'Ca làm', 'Giờ vào', 'Giờ ra', 'Giờ công', 'Trạng thái', ...(personal ? ['Chi tiết'] : [])]} />}
      {!shifts.length && <Text style={[m.meta, mobile && { paddingVertical: 16 }]}>Không có ca phù hợp.</Text>}
      {shifts.slice(0, all ? undefined : 5).map((row, index) => renderShift(row,
        show => <Shift personal={personal} mobile={mobile} divided={index > 0} row={row} table={table} now={now} show={show} />))}
      {mobile && more}
    </View>
    {!mobile && more}
  </View>;
}

function columns(values: (string | number)[], header = false) {
  return values.map((value, i) => <Text key={i} style={[m.number, i === 4 && m.last, (header || i === 1) && m.bold]}>{value}</Text>);
}

export function MonthlyAttendanceTable({ people, pending, table, now, renderShift, uid, avatar, badge }: {
  badge?: (id: string) => ReactNode;
  people: Person[]; pending: boolean; table: boolean; now: number; renderShift: RenderShift; uid: string; avatar?: string;
}) {
  const [expanded, setExpanded] = useState<string>();
  const visible = people.filter(person => !pending || person.needs);
  return <>
    {table && !!visible.length && <View style={[m.row, m.head]}>
      <Text style={[m.person, m.bold]}>Nhân viên</Text>
      {columns(['Ca hoàn tất', 'Giờ công', 'Đi muộn', 'Về sớm', 'Vắng không phép'], true)}
      {badge && <Text style={[m.number, m.last, m.bold]}>Đối chiếu</Text>}
      <View style={{ width: 18 }} />
    </View>}
    {!visible.length && <Text style={m.meta}>{pending ? 'Không có ca cần xử lý.' : 'Không có ca phù hợp.'}</Text>}
    {visible.map(person => {
      const { id, name, code, totals: v, needs } = person;
      const open = expanded === id;
      return <View key={id} style={table ? m.tableRow : m.personCard}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setExpanded(open ? undefined : id)}
          style={({ hovered, pressed }) => [m.summary, (hovered || pressed) && m.hover, open && m.active]}>
          <View style={m.row}>
            <View style={[m.person, m.identity]}>
              <Avatar name={name} uri={id === uid ? avatar : undefined} size={table ? 44 : 36} />
              <View style={m.flex}>
                <Text style={ui.strong}>{name}</Text>
                <View style={t.tools}>
                  {!!code && <Text style={m.meta}>{code}</Text>}
                  {!!needs && <Text style={[m.badge, m.warning]}>{needs} cần xử lý</Text>}
                </View>
              </View>
            </View>
            {table && columns([v.complete, hours(v.credited), v.late, v.early, v.absent])}
            {table && badge && <View style={{ flex: 1.35, alignItems: 'center' }}>{badge(id)}</View>}
            <Icon name={open ? 'chevron-down' : 'chevron-forward'} size={18} />
          </View>
          {!table && <>
            <View style={u.wrap}>
              <Text style={[u.number, { color: '#00675d' }]}>{hours(v.credited)}</Text>
              <Text style={m.meta}>{v.complete} ca hoàn tất</Text>
              {badge?.(id)}
            </View>
            <Exceptions {...v} />
          </>}
        </Pressable>
        {open && <Daily rows={person.shifts} pending={pending} table={table} now={now} renderShift={renderShift} />}
      </View>;
    })}
  </>;
}

const borderColor = '#e2e6eb';
export const m = StyleSheet.create({
  panel: { backgroundColor: 'white', borderRadius: 12, borderWidth: 1, borderColor, padding: 14, gap: 9 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 0, rowGap: 14, paddingHorizontal: 4, paddingVertical: 16 },
  stat: { paddingHorizontal: 16, gap: 6, paddingVertical: 4 },
  divider: { borderLeftWidth: 1, borderColor },
  amount: { fontSize: 22, fontWeight: '700', color: '#171e28' },
  large: { fontSize: 30 },
  meta: { color: '#576272', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  head: { backgroundColor: '#f1f3f6', borderRadius: 8, padding: 12 },
  tableRow: { borderBottomWidth: 1, borderColor },
  personCard: { backgroundColor: 'white', borderWidth: 1, borderColor, borderRadius: 14, overflow: 'hidden' },
  summary: { padding: 12, gap: 10 },
  hover: { backgroundColor: '#f6f8fa' },
  active: { backgroundColor: '#e8f7f4' },
  person: { flex: 2.35, minWidth: 0 },
  identity: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  right: { alignItems: 'flex-end', gap: 4, maxWidth: '48%' },
  number: { flex: 1, textAlign: 'center', color: '#202936', fontSize: 14 },
  last: { flex: 1.35 },
  bold: { fontWeight: '700', color: '#18212e' },
  daily: { padding: 12, gap: 12 },
  shift: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, borderTopWidth: 1, borderColor },
  badge: { alignSelf: 'flex-start', backgroundColor: '#edf0f4', color: c.navy, fontSize: 12, fontWeight: '600',
    borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  warning: { backgroundColor: c.warningSoft, color: c.warningText },
  success: { backgroundColor: c.successSoft, color: c.successText },
  added: { backgroundColor: '#d7f2ed', color: '#00675d' },
  danger: { backgroundColor: '#feecec', color: '#a12c30' },
});
