import { useCallback, useState } from 'react';
import { router } from 'expo-router';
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
  summarizeAttendance, timingLabels, type AttendanceRecord, type HistoryFilters, type HistoryLabels,
} from './history';
import { listAttendanceHistory } from './historyService';
import { loadLabels, loadTimesheet } from '@/src/phase5/service';
import { listAttendanceCorrections } from '@/src/phase5/attendanceCorrections';
import { supplementalLabels as adjustmentLabels } from '@/src/phase5/supplementalAttendance';
import { addDays } from '@/src/phase3/dates';
import type { TimesheetRow } from '@/src/phase5/timesheet';

const emptyFilters: HistoryFilters = { departmentId: '', branchId: '', employeeId: '', state: '' };
const pageSize = 20;
const all = (label: string) => ({ id: '', label });

export function AttendanceHistoryFilters({ role, rows, filters, supplementalLabels = [], departments = [], onChange }: {
  role: AppRole; rows: AttendanceRecord[]; supplementalLabels?: HistoryLabels[];
  departments?: Department[]; filters: HistoryFilters; onChange: (filters: HistoryFilters) => void;
}) {
  const branchRows = filterAttendance(rows, { ...emptyFilters, branchId: filters.branchId })
    .filter(row => matchesDepartment(filters.departmentId ?? '', row.schedule?.department_id_snapshot));
  const supplementalPeople = supplementalLabels.filter(row => !filters.branchId || row.branch_id === filters.branchId);
  return <View style={s.filters}>
    {canFilterPeople(role) && <>
      <View style={s.filter}><Choices anchored label="Chi nhánh" searchable selected={[filters.branchId]}
        options={[all('Tất cả chi nhánh'), ...historyOptions([...rows, ...supplementalLabels], 'branch')]}
        onSelect={(branchId) => onChange({ ...filters, branchId, employeeId: '' })} /></View>
      <View style={s.filter}><Choices anchored label="Nhân viên" searchable selected={[filters.employeeId]}
        options={[all('Tất cả nhân viên'), ...historyOptions([...branchRows, ...supplementalPeople], 'employee')]}
        onSelect={(employeeId) => onChange({ ...filters, employeeId })} /></View>
    </>}
    <View style={s.filter}><Choices anchored label="Bộ phận lúc phân ca" selected={[filters.departmentId ?? '']}
      options={departmentFilters(departments)} onSelect={departmentId => onChange({ ...filters, departmentId, employeeId: '' })} /></View>
    <View style={s.filter}><Choices anchored label="Trạng thái" selected={[filters.state]}
      options={[all('Tất cả trạng thái'), ...attendanceStates.map((id) => ({ id, label: stateLabels[id] }))]}
      onSelect={(id) => onChange({ ...filters, state: attendanceStates.find((state) => state === id) ?? '' })} /></View>
  </View>;
}

function CreditSummary({ row }: { row: TimesheetRow }) {
  return <>
    <Text style={s.muted}>{row.closing ? `Đã chốt công · Phiên bản ${row.closing.version}` : 'Tạm tính'}</Text>
    <Text style={s.muted}>Giờ công theo lịch · {row.scheduledMinutes} phút</Text>
    <Text style={s.muted}>Giờ công bổ sung được duyệt · {row.supplementalMinutes} phút</Text>
    <Text style={s.muted}>Giờ công điều chỉnh · {row.adjustedMinutes} phút</Text>
    <Text style={s.muted}>Giờ làm thêm được duyệt · {row.overtimeMinutes} phút</Text>
    <Text style={s.muted}>Tổng giờ công được ghi nhận · {row.minutes} phút</Text>
    <Text style={s.muted}>Nguồn ghi nhận · {row.source || 'Chưa ghi nhận'}</Text>
  </>;
}

function HistoryCard({ row, showEmployee, credit }: { row: AttendanceRecord; showEmployee: boolean; credit?: TimesheetRow }) {
  return <View style={s.card}>
    <View style={s.cardTop}>
      <View style={s.cardHeading}>
        <Text style={s.cardTitle}>{row.schedule?.shift_name_snapshot ?? 'Ca làm việc'}</Text>
        <Text style={s.muted}>{row.branchName}{showEmployee ? ' · ' + row.employeeName : ''}</Text>
      </View>
      <Text style={[s.status, s[row.state]]}>{stateLabels[row.state]}</Text>
    </View>
    {row.state === 'MISSING_CHECKOUT' && credit &&
      (credit.status.startsWith('Đang chờ phê duyệt') || credit.status.startsWith('Đã bổ sung chấm công')) &&
      <Text style={s.muted}>{credit.status}</Text>}
    <Text style={s.schedule}>Theo lịch: {scheduledTime(row)}</Text>
    <View style={s.times}>
      <View style={s.time}><Text style={s.muted}>Chấm công vào</Text><Text style={s.timeValue}>{formatAttendanceTime(row.checked_in_at)}</Text></View>
      <View style={s.time}><Text style={s.muted}>Chấm công ra</Text><Text style={s.timeValue}>{formatAttendanceTime(row.checked_out_at)}</Text></View>
    </View>
    {timingLabels(row).length > 0 && <View style={s.indicators}>
      {timingLabels(row).map((label) => <Text key={label} style={s.indicator}>{label}</Text>)}
    </View>}
    {credit ? <CreditSummary row={credit} /> : <Text style={s.muted}>Nguồn ghi nhận · Chấm công trực tiếp</Text>}
    <Action onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: row.schedule_id } })}>Xem lịch sử điều chỉnh công</Action>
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
  const load = useCallback(async () => {
    const [rows, credits, audit] = await Promise.all([
      listAttendanceHistory(month, role, uid), loadTimesheet(month, uid, role === 'EMPLOYEE'),
      listAttendanceCorrections({ start: month + '-01', end: addDays(shiftMonth(month, 1) + '-01', -1),
        employeeId: role === 'EMPLOYEE' ? uid : undefined }),
    ]);
    const direct = new Set(rows.map(row => row.schedule_id));
    const labels = credits.some(row => !direct.has(row.schedule.id) && (row.adjustment || row.approval || row.overtimeMinutes || row.closing))
      ? await loadLabels() : undefined;
    return { month, rows, credits, labels, audit };
  }, [month, role, uid]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const departments = useFocusedScheduleData(listDepartments);
  const result = data?.month === month ? data.rows : undefined;
  const credits = data?.month === month ? data.credits : [];
  const creditBySchedule = new Map(credits.map(row => [row.schedule.id, row]));
  const directIds = new Set(result?.map(row => row.schedule_id));
  const supplementalOnly = credits.filter(row => !directIds.has(row.schedule.id) && (row.adjustment || row.approval || row.overtimeMinutes || row.closing));
  const supplementalLabels = supplementalOnly.map(({ schedule }) => ({
    branch_id: schedule.branch_id, employee_id: schedule.employee_id,
    branchName: data?.labels?.branches.get(schedule.branch_id) ?? 'Chi nhánh · ' + schedule.branch_id.slice(0,8),
    employeeName: data?.labels?.employees.get(schedule.employee_id) ?? 'Nhân viên · ' + schedule.employee_id.slice(0,8),
  }));
  const supplemental = supplementalOnly.filter(row =>
    (!filters.state || (filters.state === 'COMPLETED' && !!row.start && !!row.end))
    && (!filters.branchId || row.schedule.branch_id === filters.branchId)
    && (!filters.employeeId || row.schedule.employee_id === filters.employeeId)
    && matchesDepartment(filters.departmentId ?? '', row.schedule.department_id_snapshot));
  const selected = filterAttendance(result ?? [], filters)
    .filter(row => matchesDepartment(filters.departmentId ?? '', row.schedule?.department_id_snapshot));
  const revoked = (data?.month === month ? data.audit : []).filter(row => row.status === 'REVOKED' &&
    (!filters.branchId || row.branch_id === filters.branchId) && (!filters.employeeId || row.employee_id === filters.employeeId) &&
    matchesDepartment(filters.departmentId ?? '', row.department_id_snapshot));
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
        <Text style={s.muted}>Chấm công trực tiếp theo ngày vào, công bổ sung theo ngày làm việc.</Text>
      </View>
      <Feedback loading={busy} error={error || departments.error} />
      <View style={s.actions}><Action disabled={busy} onPress={() => { void refresh(); void departments.refresh(); }}>
        {error || departments.error ? 'Thử tải lại' : 'Làm mới'}
      </Action></View>
      {result && !busy && <>
        <AttendanceHistoryFilters role={role} rows={result} filters={filters} supplementalLabels={supplementalLabels}
          departments={departments.data ?? []} onChange={changeFilters} />
        <HistorySummary rows={selected} />
        {selected.length === 0 && supplemental.length === 0 && <View style={s.card}>
          <Text style={s.cardTitle}>{result.length === 0 ? 'Chưa có bản ghi chấm công' : 'Không có kết quả phù hợp'}</Text>
          {result.length > 0 && <Action onPress={() => changeFilters(emptyFilters)}>Xóa bộ lọc</Action>}
        </View>}
        {selected.slice(0, limit).map((row) => <HistoryCard key={row.schedule_id} row={row} showEmployee={canFilterPeople(role)}
          credit={creditBySchedule.get(row.schedule_id)} />)}
        {supplemental.slice(0, Math.max(0, limit - selected.length)).map(row => <View key={row.schedule.id} style={s.card}>
          <Text style={s.cardTitle}>{row.schedule.shift_name_snapshot}</Text>
          <Text style={s.muted}>{data?.labels?.branches.get(row.schedule.branch_id) ?? 'Chi nhánh'}
            {canFilterPeople(role) ? ' · ' + (data?.labels?.employees.get(row.schedule.employee_id) ?? 'Nhân viên') : ''}</Text>
          <Text style={s.schedule}>Ngày làm việc · {row.schedule.work_date}</Text>
          <Text style={s.muted}>Giờ chấm công thực tế · {formatAttendanceTime(row.session?.checked_in_at ?? null)} → {formatAttendanceTime(row.session?.checked_out_at ?? null)}</Text>
          {!!row.start && <Text style={s.muted}>Khoảng đã duyệt · {formatAttendanceTime(row.start)} → {formatAttendanceTime(row.end)}</Text>}
          <CreditSummary row={row} />
          {row.correction ? <Action onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: row.correction!.id, correction: '1' } })}>
            Xem lịch sử điều chỉnh công
          </Action> : row.requestId && <Action onPress={() => router.push({ pathname: '/request-details/[id]', params: { id: row.requestId! } })}>
            Xem yêu cầu đã duyệt
          </Action>}
        </View>)}
        {selected.length + supplemental.length > limit && <View style={s.actions}>
          <Text style={s.muted}>Đã hiển thị {limit}/{selected.length + supplemental.length} ca</Text>
          <Action onPress={() => setLimit(limit + pageSize)}>Xem thêm</Action>
        </View>}
        {!!revoked.length && <View style={s.card}>
          <Text style={s.cardTitle}>Điều chỉnh công đã thu hồi</Text>
          {revoked.map(row => <Action key={row.id} onPress={() => router.push({
            pathname: '/shift-details/[id]', params: { id: row.id, correction: '1' },
          })}>{`${adjustmentLabels[row.correction_type]} · ${row.work_date.split('-').reverse().join('/')}`}</Action>)}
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
