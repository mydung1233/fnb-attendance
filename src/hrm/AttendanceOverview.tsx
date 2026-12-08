import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import { ProtectedScreen } from '@/src/phase2/access';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { CompactDays } from '@/src/components/scheduling/MobileSchedule';
import { addDays, businessDate, displayDay, formatClock, weekStart } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import type { AppRole } from '@/src/auth/rbac';
import { loadLabels, loadTimesheetRange } from '@/src/phase5/service';
import type { TimesheetRow } from '@/src/phase5/timesheet';
import { hrm as s } from '@/src/styles/hrm.styles';
import { HrmPage, Icon } from './UI';

function status(row: TimesheetRow, now: number) {
  if (row.leave) return { label: 'Nghỉ đã duyệt', style: s.muted };
  if (row.session?.state === 'MISSING_CHECKOUT') return { label: 'Thiếu giờ ra', style: s.warning };
  if (row.session?.checked_out_at) return { label: 'Hoàn tất', style: s.success };
  if (row.session) return { label: 'Đang chấm công', style: s.warning };
  if (row.start && row.end) return { label: 'Điều chỉnh đã duyệt', style: s.success };
  return now >= Date.parse(row.schedule.scheduled_end_at)
    ? { label: 'Vắng mặt', style: s.danger } : { label: 'Chưa ghi nhận', style: s.muted };
}
function Cell({ row, now }: { row: TimesheetRow; now: number }) {
  const state = status(row, now);
  const start = row.session?.checked_in_at ?? row.start;
  const end = row.session?.checked_out_at ?? row.end;
  return <Pressable accessibilityRole="button" style={s.section}
    onPress={() => row.requestId ? router.push({ pathname: '/request-details/[id]', params: { id: row.requestId } })
      : router.push({ pathname: '/shift-details/[id]', params: { id: row.schedule.id } })}>
    <Text style={s.text}>{row.schedule.shift_name_snapshot}</Text>
    <Text style={s.muted}>{start ? formatClock(start) : '—'} → {end ? formatClock(end) : '—'}{end && start && businessDate(new Date(start)) !== businessDate(new Date(end)) ? ' (+1)' : ''}</Text>
    <Text style={state.style}>{state.label}</Text>
  </Pressable>;
}

function Overview({ role }: { role: AppRole }) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const [date, setDate] = useState(today);
  const [branch, setBranch] = useState('');
  const [department, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const [limit, setLimit] = useState(30);
  const monday = weekStart(date);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 990;
  const scope = useFocusedScheduleData(useCallback(() => managementBranches(role), [role]));
  const allowed = scope.data ?? [];
  const selectedBranch = allowed.find(item => item.id === branch)?.id ?? allowed[0]?.id;
  const result = useFocusedScheduleData(useCallback(async () => {
    if (!selectedBranch) return null;
    const [rows, labels] = await Promise.all([loadTimesheetRange(monday, addDays(monday, 6), { branchId: selectedBranch }), loadLabels()]);
    return { rows, labels, monday, branch: selectedBranch };
  }, [monday, selectedBranch]));
  const data = result.data?.monday === monday && result.data.branch === selectedBranch ? result.data : null;
  const byEmployee = new Map<string, TimesheetRow[]>();
  for (const row of data?.rows ?? []) {
    if (!matchesDepartment(department, row.schedule.department_id_snapshot)) continue;
    if (!desktop && row.schedule.work_date !== date) continue;
    const id = row.schedule.employee_id;
    const existing = byEmployee.get(id) ?? [];
    existing.push(row);
    byEmployee.set(id, existing);
  }
  const label = (id: string) => data?.labels.employees.get(id) ?? 'Nhân viên · ' + id.slice(0, 8);
  const entries = [...byEmployee].sort(([a], [b]) => label(a).localeCompare(label(b), 'vi'));
  return <HrmPage title="Bảng chấm công">
    <View style={s.card}>
      <Choices label="Chi nhánh" options={allowed.map(item => ({ id: item.id, label: item.name }))} selected={selectedBranch ? [selectedBranch] : []}
        onSelect={value => { setBranch(value); setLimit(30); }} />
      <Choices label="Bộ phận lúc phân ca" selected={[department]} options={departmentFilters(departments.data ?? [])}
        onSelect={id => { setDepartment(id); setLimit(30); }} />
      <CompactDays days={days} date={date} today={today} onDate={day => { setDate(day); setLimit(30); }} />
      <View style={s.wrap}>
        <Action onPress={() => { setDate(addDays(date, -7)); setLimit(30); }}>Tuần trước</Action>
        <Action onPress={() => { setDate(today); setLimit(30); }}>Tuần này</Action>
        <Action onPress={() => { setDate(addDays(date, 7)); setLimit(30); }}>Tuần sau</Action>
        <Action disabled={result.loading || scope.loading} onPress={() => {
          void scope.refresh();
          void result.refresh();
          void departments.refresh();
        }}>Làm mới</Action>
      </View>
    </View>
    <Feedback loading={scope.loading || result.loading} error={scope.error || result.error || departments.error} />
    {!scope.loading && !selectedBranch && <Text style={s.muted}>Chưa có chi nhánh được quản lý.</Text>}
    {data && !entries.length && <View style={s.card}><Text style={s.muted}>Không có ca phù hợp.</Text></View>}
    {desktop && entries.length > 0 ? <ScrollView horizontal style={s.table}>
      <View>
        <View style={s.tableRow}><Text style={[s.tableCell, s.tableHead, s.subtitle]}>Nhân viên</Text>
          {days.map(day => <Text key={day} style={[s.tableCell, s.tableHead, s.subtitle, day === date && s.tabSelected]}>{displayDay(day)}</Text>)}
        </View>
        {entries.slice(0, limit).map(([id, rows]) => <View key={id} style={s.tableRow}>
          <Text style={[s.tableCell, s.subtitle]}>{label(id)}</Text>
          {days.map(day => <View key={day} style={s.tableCell}>
            {rows.filter(row => row.schedule.work_date === day).map(row => <Cell key={row.schedule.id} row={row} now={now} />)}
          </View>)}
        </View>)}
      </View>
    </ScrollView> : entries.slice(0, limit).map(([id, rows]) => <View key={id} style={s.card}>
      <View style={s.row}><Icon name="person-outline" /><Text style={s.subtitle}>{label(id)}</Text></View>
      {rows.map(row => <Cell key={row.schedule.id} row={row} now={now} />)}
    </View>)}
    {entries.length > limit && <Action onPress={() => setLimit(limit + 30)}>Xem thêm</Action>}
    <Action onPress={() => router.push({ pathname: '/requests', params: { kind: 'ADJUSTMENT' } })}>Xem yêu cầu điều chỉnh</Action>
  </HrmPage>;
}

export default function AttendanceOverview() {
  const { profile } = useSession();
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>{profile && <Overview role={profile.role} />}</ProtectedScreen>;
}
