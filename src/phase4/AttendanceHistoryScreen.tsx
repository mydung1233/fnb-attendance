import { breakLabel } from '@/src/phase3/shiftBreak';
import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import type { Department } from '@/src/phase2/types';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { Icon } from '@/src/hrm/UI';
import { ProtectedScreen } from '@/src/phase2/access';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { attendanceHistoryStyles as s } from '@/src/styles/attendanceHistory.styles';
import { theme } from '@/src/styles/theme';
import { desktopMinWidth } from '@/src/styles/workspace.styles';
import {
  attendanceStates, canFilterPeople, currentAttendanceMonth, filterAttendance, formatAttendanceMonth,
  formatAttendanceTime, historyOptions, historyScopes, scheduledTime, shiftMonth, stateLabels,
  summarizeAttendance, timingLabels, type AttendanceRecord, type HistoryFilters, type HistoryLabels,
} from './history';
import { listAttendanceHistory } from './historyService';
import { loadLabels, loadTimesheet } from '@/src/phase5/service';
import { listAttendanceCorrections } from '@/src/phase5/attendanceCorrections';
import { supplementalLabels as adjustmentLabels } from '@/src/phase5/supplementalAttendance';
import { addDays, businessDate, formatCalendarDate, formatClock } from '@/src/phase3/dates';
import { attendanceState, effectiveAttendanceTiming, summarizeTimesheet, type TimesheetRow } from '@/src/phase5/timesheet';

const emptyFilters: HistoryFilters = { departmentId: '', branchId: '', employeeId: '', state: '' };
const pageSize = 20;
const all = (label: string) => ({ id: '', label });

function shortInstant(value: string | null, workDate?: string) {
  if (!value) return '—';
  const datePart = businessDate(new Date(value));
  const clock = formatClock(value);
  return workDate && datePart === workDate ? clock : `${clock} (${formatCalendarDate(datePart).slice(0, 5)})`;
}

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
  return <View style={s.creditBox}>
    <Text style={s.creditText}>{row.closing ? `Đã chốt công · Phiên bản ${row.closing.version}` : 'Tạm tính'}</Text>
    {row.schedule.break_minutes_snapshot > 0 && <Text style={s.creditText}>{breakLabel(row.schedule)}</Text>}
    <Text style={s.creditText}>Theo lịch {row.scheduledMinutes}p · Bổ sung {row.supplementalMinutes}p · Điều chỉnh {row.adjustedMinutes}p · OT {row.overtimeMinutes}p</Text>
    <Text style={s.creditText}>Tổng công ghi nhận: {row.minutes} phút · {row.source || 'Chưa ghi nhận'}</Text>
  </View>;
}

function HistoryCard({ row, showEmployee, credit }: { row: AttendanceRecord; showEmployee: boolean; credit?: TimesheetRow }) {
  const [expanded, setExpanded] = useState(false);
  const workDate = row.schedule?.work_date ?? businessDate(new Date(row.schedule?.scheduled_start_at ?? row.checked_in_at));
  const timing = credit && effectiveAttendanceTiming(credit);
  const timings = timing
    ? [...(timing.late ? [timing.lateLabel] : []), ...(timing.early ? ['Ra sớm'] : [])]
    : timingLabels(row);
  return <View style={s.card}>
    <View style={s.cardTop}>
      <View style={s.cardHeading}>
        <View style={s.cardTitleRow}>
          <Text style={s.cardDate}>{formatCalendarDate(workDate)}</Text>
          <Text numberOfLines={1} style={s.cardTitle}>{row.schedule?.shift_name_snapshot ?? 'Ca làm việc'}</Text>
        </View>
        <Text numberOfLines={1} style={s.muted}>{row.branchName}{showEmployee ? ' · ' + row.employeeName : ''}</Text>
      </View>
      <Text style={[s.status, s[row.state]]}>{credit?.zero?.resolved ? credit.status : stateLabels[row.state]}</Text>
    </View>
    <View style={s.timesRow}>
      <View style={s.timePair}>
        <Text style={s.timeChip}>Vào {shortInstant(row.checked_in_at, workDate)}</Text>
        <Text style={s.timeArrow}>→</Text>
        <Text style={s.timeChip}>Ra {shortInstant(row.checked_out_at, workDate)}</Text>
      </View>
      {timings.length > 0 && <View style={s.indicators}>
        {timings.map((label) => <Text key={label} style={s.indicator}>{label}</Text>)}
      </View>}
    </View>
    {credit &&
      (credit.status.startsWith('Đang chờ phê duyệt') || credit.status.startsWith('Đã bổ sung chấm công')) &&
      <Text style={s.muted}>{credit.status}</Text>}
    {expanded && <>
      <Text style={s.muted}>Theo lịch: {scheduledTime(row)}</Text>
      {credit ? <CreditSummary row={credit} /> : <Text style={s.muted}>Nguồn ghi nhận · Chấm công trực tiếp</Text>}
    </>}
    <View style={s.cardFooter}>
      <Pressable accessibilityRole="button" style={s.linkBtn} onPress={() => setExpanded(!expanded)}>
        <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={theme.colors.action} />
        <Text style={s.linkText}>{expanded ? 'Thu gọn' : 'Chi tiết công'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={s.linkBtn}
        onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: row.schedule_id } })}>
        <Text style={s.linkText}>Điều chỉnh công</Text>
        <Icon name="chevron-forward" size={14} color={theme.colors.action} />
      </Pressable>
    </View>
  </View>;
}

function HistorySummary({ rows, credits, now, width }: { rows: AttendanceRecord[]; credits: TimesheetRow[]; now: number; width: number }) {
  const totals = summarizeTimesheet(credits, now);
  const counts = summarizeAttendance(rows);
  const singleRow = Platform.OS === 'web' && width >= 768;
  const twoCol = !singleRow && width < 340;
  const items = [
    ['Ca hoàn tất', totals.complete, false],
    ['Ca có công', totals.creditedShifts, false],
    [stateLabels.OPEN, counts.OPEN, false],
    ['Vắng không phép', totals.absent, totals.absent > 0],
    ['Thiếu ra', totals.missing, totals.missing > 0],
    ['Vào muộn', totals.late, totals.late > 0],
    ['Ra sớm', totals.early, totals.early > 0],
  ] as const;
  return <View style={[s.summaryPanel, singleRow && s.summarySingleRow]}>
    {items.map(([label, count, warn]) => (
      <View key={label} style={[s.stat, singleRow ? s.statOneRow : twoCol ? s.statTwoCol : s.statThreeCol]}>
        <Text style={[s.statValue, warn && s.statWarning]}>{count}</Text>
        <Text numberOfLines={1} style={s.statLabel}>{label}</Text>
      </View>
    ))}
  </View>;
}

function History({ role, uid }: { role: AppRole; uid: string }) {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= desktopMinWidth;
  const wideToolbar = Platform.OS === 'web' && width >= 768;
  const [month, setMonth] = useState(currentAttendanceMonth);
  const [filters, setFilters] = useState(emptyFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [limit, setLimit] = useState(pageSize);

  const load = useCallback(async () => {
    const [rows, credits, audit] = await Promise.all([
      listAttendanceHistory(month, role, uid), loadTimesheet(month, uid, role === 'EMPLOYEE'),
      listAttendanceCorrections({ start: month + '-01', end: addDays(shiftMonth(month, 1) + '-01', -1),
        employeeId: role === 'EMPLOYEE' ? uid : undefined }),
    ]);
    const direct = new Set(rows.map(row => row.schedule_id));
    const labels = credits.some(row => !direct.has(row.schedule.id) && (row.leave || row.zero?.resolved || Date.parse(row.schedule.scheduled_end_at) <= Date.now() || row.adjustment || row.approval || row.overtimeMinutes || row.closing))
      ? await loadLabels() : undefined;
    return { month, rows, credits, labels, audit };
  }, [month, role, uid]);

  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const departments = useFocusedScheduleData(listDepartments);
  const now = useScheduleClock();
  const credits = data?.month === month ? data.credits : [];
  const creditBySchedule = new Map(credits.map(row => [row.schedule.id, row]));
  const result = data?.month === month ? data.rows.map(row => {
    const credit = creditBySchedule.get(row.schedule_id);
    if (!credit) return row;
    const state = attendanceState(credit, now);
    if (state === 'COMPLETED') return { ...row, state: 'COMPLETED' as const };
    if (state === 'MISSING_OUT') return { ...row, state: 'MISSING_CHECKOUT' as const };
    return row;
  }) : undefined;
  const directIds = new Set(result?.map(row => row.schedule_id));
  const supplementalOnly = credits.filter(row => !directIds.has(row.schedule.id) && (row.leave || row.zero?.resolved || attendanceState(row, now) === 'MISSING_BOTH' || row.adjustment || row.approval || row.overtimeMinutes || row.closing));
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
  const nextDisabled = month >= currentAttendanceMonth();
  const hasFilters = !!(filters.branchId || filters.employeeId || filters.departmentId || filters.state);
  const counts = summarizeAttendance(selected);

  function changeMonth(offset: number) {
    setMonth(shiftMonth(month, offset));
    changeFilters(emptyFilters);
  }

  function changeFilters(next: HistoryFilters) {
    setFilters(next);
    setLimit(pageSize);
  }

  const refreshIcon = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={error || departments.error ? 'Thử tải lại' : 'Làm mới'}
      disabled={busy}
      style={({ pressed }) => [s.iconBtn, busy && s.disabled, pressed && s.iconPressed]}
      onPress={() => { void refresh(); void departments.refresh(); }}
    >
      <Icon name="refresh-outline" size={20} color={theme.colors.navy} />
    </Pressable>
  );

  return <SafeAreaView edges={['top']} style={s.safe}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, desktop && s.desktopContent]}>
      {desktop ? (
        <View style={s.desktopHeader}>
          <Text accessibilityRole="header" style={s.desktopTitle}>Lịch sử chấm công</Text>
          {refreshIcon}
        </View>
      ) : (
        <ScheduleHeader title="Lịch sử chấm công">
          {refreshIcon}
        </ScheduleHeader>
      )}

      <View style={s.monthBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Tháng trước"
          style={({ pressed }) => [s.iconBtn, pressed && s.iconPressed]} onPress={() => changeMonth(-1)}>
          <Icon name="chevron-back" size={22} color={theme.colors.navy} />
        </Pressable>
        <View style={s.monthCenter}>
          <Text accessibilityRole="header" style={s.month}>Tháng {formatAttendanceMonth(month)}</Text>
          <Text style={s.metaLine}>{historyScopes[role]}{result ? ` · ${counts.total} phiên chấm công` : ''} · Giờ Việt Nam</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Tháng sau" disabled={nextDisabled}
          style={({ pressed }) => [s.iconBtn, nextDisabled && s.disabled, pressed && !nextDisabled && s.iconPressed]}
          onPress={() => changeMonth(1)}>
          <Icon name="chevron-forward" size={22} color={theme.colors.navy} />
        </Pressable>
      </View>

      <Feedback loading={busy} error={error || departments.error} />

      {result && !busy && <>
        <HistorySummary rows={selected} width={width} now={now} credits={[
          ...selected.flatMap(item => creditBySchedule.get(item.schedule_id) ?? []), ...supplemental,
        ]} />

        <View style={s.toolbar}>
          {!wideToolbar && (
            <View style={s.toolbarTop}>
              <Pressable accessibilityRole="button" style={[s.filterToggle, (showFilters || hasFilters) && s.filterToggleActive]}
                onPress={() => setShowFilters(!showFilters)}>
                <Icon name="options-outline" size={16} color={showFilters || hasFilters ? theme.colors.action : theme.colors.ink} />
                <Text style={[s.filterToggleText, (showFilters || hasFilters) && { color: theme.colors.action }]}>
                  Bộ lọc{hasFilters ? ' (đang bật)' : ''}
                </Text>
              </Pressable>
              {hasFilters && <Pressable accessibilityRole="button" onPress={() => changeFilters(emptyFilters)}>
                <Text style={s.clearText}>Xóa lọc</Text>
              </Pressable>}
            </View>
          )}
          {(wideToolbar || showFilters) && (
            <AttendanceHistoryFilters role={role} rows={result} filters={filters} supplementalLabels={supplementalLabels}
              departments={departments.data ?? []} onChange={changeFilters} />
          )}
        </View>

        {selected.length === 0 && supplemental.length === 0 && <View style={s.emptyCard}>
          <Text style={s.cardTitle}>{result.length === 0 ? 'Chưa có bản ghi chấm công' : 'Không có kết quả phù hợp'}</Text>
          {result.length > 0 && <Action onPress={() => changeFilters(emptyFilters)}>Xóa bộ lọc</Action>}
        </View>}

        <View style={s.list}>
          {selected.slice(0, limit).map((row) => <HistoryCard key={row.schedule_id} row={row} showEmployee={canFilterPeople(role)}
            credit={creditBySchedule.get(row.schedule_id)} />)}
          {supplemental.slice(0, Math.max(0, limit - selected.length)).map(row => <View key={row.schedule.id} style={s.card}>
            <View style={s.cardTop}>
              <View style={s.cardHeading}>
                <View style={s.cardTitleRow}>
                  <Text style={s.cardDate}>{formatCalendarDate(row.schedule.work_date)}</Text>
                  <Text numberOfLines={1} style={s.cardTitle}>{row.schedule.shift_name_snapshot}</Text>
                </View>
                <Text numberOfLines={1} style={s.muted}>{data?.labels?.branches.get(row.schedule.branch_id) ?? 'Chi nhánh'}
                  {canFilterPeople(role) ? ' · ' + (data?.labels?.employees.get(row.schedule.employee_id) ?? 'Nhân viên') : ''}</Text>
              </View>
              <Text style={[s.status, s.COMPLETED]}>{row.start && row.end ? 'Bổ sung' : row.status}</Text>
            </View>
            <Text style={s.muted}>Thực tế: {formatAttendanceTime(row.session?.checked_in_at ?? null)} → {formatAttendanceTime(row.session?.checked_out_at ?? null)}</Text>
            {!!row.start && <Text style={s.timeChip}>Đã duyệt: {shortInstant(row.start, row.schedule.work_date)} → {shortInstant(row.end, row.schedule.work_date)}</Text>}
            <CreditSummary row={row} />
            <View style={s.cardFooter}>
              {row.correction ? <Pressable accessibilityRole="button" style={s.linkBtn}
                onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: row.correction!.id, correction: '1' } })}>
                <Text style={s.linkText}>Xem lịch sử điều chỉnh công</Text>
                <Icon name="chevron-forward" size={14} color={theme.colors.action} />
              </Pressable> : row.requestId && <Pressable accessibilityRole="button" style={s.linkBtn}
                onPress={() => router.push({ pathname: '/request-details/[id]', params: { id: row.requestId! } })}>
                <Text style={s.linkText}>Xem yêu cầu đã duyệt</Text>
                <Icon name="chevron-forward" size={14} color={theme.colors.action} />
              </Pressable>}
            </View>
          </View>)}
        </View>

        {selected.length + supplemental.length > limit && <View style={s.actions}>
          <Text style={s.muted}>Đã hiển thị {limit}/{selected.length + supplemental.length} ca</Text>
          <Action onPress={() => setLimit(limit + pageSize)}>Xem thêm</Action>
        </View>}
        {!!revoked.length && <View style={s.card}>
          <Text style={s.cardTitle}>Điều chỉnh công đã thu hồi</Text>
          {revoked.map(row => <Action key={row.id} onPress={() => router.push({
            pathname: '/shift-details/[id]', params: { id: row.id, correction: '1' },
          })}>{`${adjustmentLabels[row.correction_type]} · ${formatCalendarDate(row.work_date)}`}</Action>)}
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
