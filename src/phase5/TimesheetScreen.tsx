import { ToolIcon } from '@/src/components/scheduling/ToolIcon';
import { MonthPicker, TimesheetEntry, TimesheetHead, TimesheetSummary, t } from './TimesheetDashboard';
import { ui, useContentWidth } from '@/src/hrm/DashboardUI';
import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { useWindowDimensions, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppRole } from '@/src/auth/rbac';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { addDays } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import { currentAttendanceMonth, shiftMonth } from '@/src/phase4/history';
import { phase5Styles as s } from '@/src/styles/phase5.styles';
import { exportWorkbook } from './export';
import { loadLabels, loadTimesheet } from './service';
import { buildAttendanceWorkbook } from './attendanceWorkbook';
import { listAttendanceCorrections } from './attendanceCorrections';
import { Icon } from '@/src/hrm/UI';
import { isDesktopWeb } from '@/src/styles/workspace.styles';
import { readClosingEvents } from './timesheetClosing';
import { TimesheetClosingToolbar } from './TimesheetClosingToolbar';
import { summarizeTimesheet } from './timesheet';

export function Timesheet({ uid, role, embedded }: { uid: string; role: AppRole; embedded?: boolean }) {
  const width = useContentWidth();
  const { width: windowWidth } = useWindowDimensions();
  const desktop = isDesktopWeb(windowWidth);
  const table = Platform.OS === 'web' && width >= 860;
  const wide = width >= 740;
  const [showFilters, setShowFilters] = useState(false);
  const [month, setMonth] = useState(currentAttendanceMonth);
  const [department, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const [personal, setPersonal] = useState(role !== 'ADMIN');
  const [pickedBranch, setBranch] = useState<string>();
  const loadBranches = useCallback(() => managementBranches(role), [role]);
  const branches = useFocusedScheduleData(loadBranches);
  const branch = personal ? undefined : branches.data?.find(item => item.id === pickedBranch) ?? branches.data?.[0];
  const now = useScheduleClock();
  const [limit, setLimit] = useState(30);
  const load = useCallback(async () => {
    if (!personal && !branch) return null;
    const [rows, labels, events] = await Promise.all([loadTimesheet(month, uid, personal, branch?.id),
      loadLabels(), role === 'EMPLOYEE' ? [] : readClosingEvents(month + '-01', branch?.id)]);
    return { month, rows, labels, personal, branchId: branch?.id, events };
  }, [month, uid, role, personal, branch]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const result = data?.month === month && data.personal === personal && data.branchId === branch?.id ? data : null;
  const selected = result?.rows.filter(row => matchesDepartment(department, row.schedule.department_id_snapshot));
  const names = new Map(departments.data?.map(item => [item.id, item.name]));
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const lastClosingEvent = result?.events[0];
  const emptyClosing = branch && result?.rows.length === 0 && lastClosingEvent?.action === 'CLOSE' ? lastClosingEvent : undefined;
  async function download() {
    if (!result || !selected || (!selected.length && !emptyClosing) || exporting) return;
    setExporting(true); setExportError('');
    try {
      const corrections = await listAttendanceCorrections({ start: month + '-01', end: addDays(shiftMonth(month, 1) + '-01', -1),
        branchId: branch?.id, employeeId: personal ? uid : undefined });
      const report = await buildAttendanceWorkbook({ period: { kind: 'month', value: month }, rows: selected, now,
        labels: { ...result.labels, departments: names }, corrections, events: result.events, emptyClosing,
        includesCorrection: item => item.work_date.startsWith(month + '-') && (!branch || item.branch_id === branch.id)
          && (!personal || item.employee_id === uid) && matchesDepartment(department, item.department_id_snapshot) });
      await exportWorkbook(report.bytes, report.filename);
    }
    catch { setExportError('Không thể xuất bảng công trên thiết bị này.'); }
    finally { setExporting(false); }
  }
  function selectMonth(value: string) { setMonth(value); setLimit(30); setExportError(''); }
  function move(offset: number) { selectMonth(shiftMonth(month, offset)); }
  const currentMonth = currentAttendanceMonth();
  const [yearValue] = month.split('-');
  const [latestYear] = currentMonth.split('-');
  const years = Array.from({ length: 6 }, (_, index) => String(Number(latestYear) - index));
  if (!years.includes(yearValue)) years.push(yearValue);
  const totals = selected ? summarizeTimesheet(selected, now) : undefined;
  const scope = role === 'MANAGER' && <View style={t.tools}>
    <Action kind={personal ? 'primary' : 'secondary'} onPress={() => { setLimit(30); setPersonal(true); }}>Cá nhân</Action>
    <Action kind={!personal ? 'primary' : 'secondary'} onPress={() => { setLimit(30); setPersonal(false); }}>Chi nhánh</Action>
  </View>;
  const departmentOptions = departmentFilters(departments.data ?? []);
  const filters = <>
    {!personal && <View style={wide ? t.filter : undefined}>
      <FilterSelect label="Chi nhánh" value={branch?.id ?? ''} disabled={branches.loading}
        options={(branches.data ?? []).map(item => ({ id: item.id, label: item.name }))}
        onChange={id => { setBranch(id); setLimit(30); setExportError(''); }} />
    </View>}
    <View style={wide ? t.filter : undefined}>
      <FilterSelect label="Bộ phận lúc phân ca" value={department} options={departmentOptions}
        onChange={id => { setDepartment(id); setLimit(30); }} />
    </View>
  </>;
  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={[t.page, desktop && !embedded && t.desktop]} keyboardShouldPersistTaps="handled">
      {!embedded && (desktop ? <View style={t.tools}>
        <ToolIcon label="Quay lại" icon="arrow-back" onPress={() => router.canGoBack() ? router.back() : router.navigate('/dashboard')} />
        <Text accessibilityRole="header" style={t.title}>Tổng hợp công theo tháng</Text>
      </View> : <ScheduleHeader title="Tổng hợp công" />)}
      {scope}
      <View style={[t.tools, !wide && { justifyContent: 'space-between' }]}>
        <MonthPicker month={month} years={years} latest={currentMonth} move={move} select={selectMonth} />
        {wide && filters}
        <View style={[t.tools, !wide && { gap: 4 }]}>
          {!wide && <ToolIcon label={showFilters ? 'Ẩn bộ lọc' : 'Bộ lọc'} icon="options-outline" onPress={() => setShowFilters(!showFilters)} />}
          <ToolIcon label="Làm mới" icon="refresh" disabled={loading} onPress={() => { void refresh(); void departments.refresh(); }} />
          {!wide && role !== 'EMPLOYEE' && <ToolIcon label="Xuất Excel" icon="download-outline"
            disabled={loading || exporting || (!selected?.length && !emptyClosing)} onPress={() => void download()} />}
        </View>
        {wide && role !== 'EMPLOYEE' && <Action kind="primary" disabled={loading || exporting || (!selected?.length && !emptyClosing)}
          onPress={() => void download()}>Xuất Excel</Action>}
      </View>
      {!wide && showFilters && <View style={t.stack}>{filters}</View>}
      {!wide && !showFilters && !!department && <Text style={ui.caption}>
        {'Bộ phận · ' + (departmentOptions.find(item => item.id === department)?.label ?? 'Chưa có thông tin')}
      </Text>}
      {result && totals && <TimesheetSummary wide={wide} totals={totals} />}
      {branch && role !== 'EMPLOYEE' && (
        <TimesheetClosingToolbar
          key={branch.id + month}
          month={month}
          branch={branch.id}
          branchName={branch.name}
          admin={role === 'ADMIN'}
          rows={result?.rows ?? []}
          events={result?.events ?? []}
          ready={!!result && !loading}
          canCloseMonth={month < currentAttendanceMonth()}
          refresh={refresh}
        />
      )}
      <Feedback loading={loading || branches.loading} error={error || exportError || branches.error || departments.error} />
      <View style={t.between}>
        <Text style={[ui.heading, t.flex]}>Chi tiết công{selected?.length ? ' · ' + selected.length + ' ca' : ''}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Lịch sử chấm công" hitSlop={6}
          onPress={() => router.push('/attendance-history')} style={t.tools}>
          <Icon name="time-outline" size={17} />
          <Text style={t.link}>{wide ? 'Lịch sử chấm công' : 'Lịch sử'}</Text>
        </Pressable>
      </View>
      {selected?.length === 0 && <Text style={s.muted}>Không có ca phù hợp.</Text>}
      {result && !!selected?.length && <>
        <View style={t.surface}>
          {table && <TimesheetHead />}
          {selected.slice(0, limit).map(row => <TimesheetEntry now={now} key={row.schedule.id} row={row} table={table} personal={personal}
            employee={result.labels.employees.get(row.schedule.employee_id) ?? row.schedule.employee_id.slice(0, 8)}
            department={names.get(row.schedule.department_id_snapshot ?? '')} />)}
        </View>
      </>}
      {selected && limit < selected.length && <Action onPress={() => setLimit(limit + 30)}>Xem thêm</Action>}
    </ScrollView>
  </SafeAreaView>;
}
