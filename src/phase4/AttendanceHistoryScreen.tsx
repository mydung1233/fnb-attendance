import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import type { Department } from '@/src/phase2/types';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { ProtectedScreen } from '@/src/phase2/access';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { attendanceHistoryStyles as s } from '@/src/styles/attendanceHistory.styles';
import {
  attendanceStates, canFilterPeople, currentAttendanceMonth, filterAttendance, formatAttendanceMonth,
  formatAttendanceTime, historyOptions, historyScopes, scheduledTime, shiftMonth, stateLabels,
  summarizeAttendance, timingLabels, type AttendanceRecord, type HistoryFilters,
} from './history';
import { listAttendanceHistory } from './historyService';

const emptyFilters: HistoryFilters = { departmentId: '', branchId: '', employeeId: '', state: '' };
const pageSize = 20;
const all = (label: string) => ({ id: '', label });

export function AttendanceHistoryFilters({ role, rows, filters, departments = [], onChange }: {
  role: AppRole; rows: AttendanceRecord[]; departments?: Department[]; filters: HistoryFilters; onChange: (filters: HistoryFilters) => void;
}) {
  const branchRows = filterAttendance(rows, { ...emptyFilters, branchId: filters.branchId })
    .filter(row => matchesDepartment(filters.departmentId ?? '', row.schedule?.department_id_snapshot));
  return <View style={s.filters}>
    {canFilterPeople(role) && <>
      <View style={s.filter}><Choices label="Chi nhánh" searchable selected={[filters.branchId]}
        options={[all('Tất cả chi nhánh'), ...historyOptions(rows, 'branch')]}
        onSelect={(branchId) => onChange({ ...filters, branchId, employeeId: '' })} /></View>
      <View style={s.filter}><Choices label="Nhân viên" searchable selected={[filters.employeeId]}
        options={[all('Tất cả nhân viên'), ...historyOptions(branchRows, 'employee')]}
        onSelect={(employeeId) => onChange({ ...filters, employeeId })} /></View>
    </>}
    <View style={s.filter}><Choices label="Bộ phận lúc phân ca" selected={[filters.departmentId ?? '']}
      options={departmentFilters(departments)} onSelect={departmentId => onChange({ ...filters, departmentId, employeeId: '' })} /></View>
    <View style={s.filter}><Choices label="Trạng thái" selected={[filters.state]}
      options={[all('Tất cả trạng thái'), ...attendanceStates.map((id) => ({ id, label: stateLabels[id] }))]}
      onSelect={(id) => onChange({ ...filters, state: attendanceStates.find((state) => state === id) ?? '' })} /></View>
  </View>;
}

function HistoryCard({ row, showEmployee }: { row: AttendanceRecord; showEmployee: boolean }) {
  return <View style={s.card}>
    <View style={s.cardTop}>
      <View style={s.cardHeading}>
        <Text style={s.cardTitle}>{row.schedule?.shift_name_snapshot ?? 'Ca làm việc'}</Text>
        <Text style={s.muted}>{row.branchName}{showEmployee ? ' · ' + row.employeeName : ''}</Text>
      </View>
      <Text style={[s.status, s[row.state]]}>{stateLabels[row.state]}</Text>
    </View>
    <Text style={s.schedule}>Theo lịch: {scheduledTime(row)}</Text>
    <View style={s.times}>
      <View style={s.time}><Text style={s.muted}>Chấm công vào</Text><Text style={s.timeValue}>{formatAttendanceTime(row.checked_in_at)}</Text></View>
      <View style={s.time}><Text style={s.muted}>Chấm công ra</Text><Text style={s.timeValue}>{formatAttendanceTime(row.checked_out_at)}</Text></View>
    </View>
    {timingLabels(row).length > 0 && <View style={s.indicators}>
      {timingLabels(row).map((label) => <Text key={label} style={s.indicator}>{label}</Text>)}
    </View>}
  </View>;
}

function HistorySummary({ rows }: { rows: AttendanceRecord[] }) {
  const counts = summarizeAttendance(rows);
  const items = [
    ['Tổng số ca', counts.total], [stateLabels.COMPLETED, counts.COMPLETED],
    [stateLabels.OPEN, counts.OPEN], [stateLabels.MISSING_CHECKOUT, counts.MISSING_CHECKOUT],
    ['Vào muộn', counts.lateIn], ['Ra sớm', counts.earlyOut],
  ] as const;
  return <View style={s.summary}>
    {items.map(([label, count]) => <View key={label} style={s.stat}>
      <Text style={s.statValue}>{count}</Text><Text style={s.muted}>{label}</Text>
    </View>)}
  </View>;
}

function History({ role, uid }: { role: AppRole; uid: string }) {
  const [month, setMonth] = useState(currentAttendanceMonth);
  const [filters, setFilters] = useState(emptyFilters);
  const [limit, setLimit] = useState(pageSize);
  const load = useCallback(async () => ({ month, rows: await listAttendanceHistory(month, role, uid) }), [month, role, uid]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const departments = useFocusedScheduleData(listDepartments);
  const result = data?.month === month ? data.rows : undefined;
  const selected = filterAttendance(result ?? [], filters)
    .filter(row => matchesDepartment(filters.departmentId ?? '', row.schedule?.department_id_snapshot));
  const busy = loading || (!result && !error);

  function changeMonth(offset: number) {
    setMonth(shiftMonth(month, offset));
    changeFilters(emptyFilters);
  }

  function changeFilters(next: HistoryFilters) {
    setFilters(next);
    setLimit(pageSize);
  }

  return <SafeAreaView style={s.safe}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <ScheduleHeader title="Lịch sử chấm công" />
      <Text style={s.muted}>{historyScopes[role]} · Giờ Việt Nam</Text>
      <View style={s.monthPanel}>
        <View style={s.monthControls}>
          <Action onPress={() => changeMonth(-1)}>Tháng trước</Action>
          <Text accessibilityRole="header" style={s.month}>Tháng {formatAttendanceMonth(month)}</Text>
          <Action disabled={month >= currentAttendanceMonth()} onPress={() => changeMonth(1)}>Tháng sau</Action>
        </View>
        <Text style={s.muted}>Tháng được tính theo ngày chấm công vào.</Text>
      </View>
      <Feedback loading={busy} error={error || departments.error} />
      <View style={s.actions}><Action disabled={busy} onPress={() => { void refresh(); void departments.refresh(); }}>
        {error || departments.error ? 'Thử tải lại' : 'Làm mới'}
      </Action></View>
      {result && !busy && <>
        <AttendanceHistoryFilters role={role} rows={result} filters={filters} departments={departments.data ?? []} onChange={changeFilters} />
        <HistorySummary rows={selected} />
        {selected.length === 0 && <View style={s.card}>
          <Text style={s.cardTitle}>{result.length === 0 ? 'Chưa có bản ghi chấm công' : 'Không có kết quả phù hợp'}</Text>
          {result.length > 0 && <Action onPress={() => changeFilters(emptyFilters)}>Xóa bộ lọc</Action>}
        </View>}
        {selected.slice(0, limit).map((row) => <HistoryCard key={row.schedule_id} row={row} showEmployee={canFilterPeople(role)} />)}
        {selected.length > limit && <View style={s.actions}>
          <Text style={s.muted}>Đã hiển thị {limit}/{selected.length} ca</Text>
          <Action onPress={() => setLimit(limit + pageSize)}>Xem thêm</Action>
        </View>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

export function AttendanceHistoryScreen() {
  const { session, profile } = useSession();
  return <ProtectedScreen roles={['ADMIN', 'MANAGER', 'EMPLOYEE']}>
    {session && profile?.id === session.user.id &&
      <History key={session.user.id + profile.role} uid={session.user.id} role={profile.role} />}
  </ProtectedScreen>;
}
