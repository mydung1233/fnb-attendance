import { PersonalHeader, PlainIcon, phone } from './PersonalMobile';
import { router, useLocalSearchParams } from 'expo-router';
import { readReviews, progress } from './reconciliation';
import { MonthButton, monthLayout, MonthSheet, u } from './MonthlyUI';
import { PersonalReview, PersonalSummary, ReviewBadge, type ReviewFilter } from './ReviewControls';
import { matchesAttendance } from '../hrm/attendanceWeek';
import { AbsenceButton } from './AbsenceControls';
import { ToolIcon } from '@/src/components/scheduling/ToolIcon';
import { MonthPicker, TimesheetEntry, t } from './TimesheetDashboard';
import { ui, useContentWidth } from '@/src/hrm/DashboardUI';
import { useCallback, useEffect, useState } from 'react';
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
import type { Labels, TimesheetRow } from './timesheet';
import { useSession } from '../auth/SessionProvider';
import { extractAvatarUrl } from '../auth/accountService';
import { monthlyGroups } from './monthlyAttendance';
import { Daily, m, MonthlyAttendanceTable, MonthlyStats, shiftFilters } from './MonthlyAttendanceTable';

export function Timesheet({ uid, role, embedded, tabs, renderDetail }: {
  uid: string; role: AppRole; embedded?: boolean; tabs?: React.ReactNode;
  renderDetail?: (props: {
    detail: { row: TimesheetRow; name: string; code: string; employeeRole?: AppRole };
    labels: Labels; now: number; close: () => void; refresh: () => Promise<boolean>;
  }) => React.ReactNode;
}) {
  const { session } = useSession();
  const [detailId, setDetailId] = useState<string>();
  const width = useContentWidth();
  const { width: windowWidth } = useWindowDimensions();
  const desktop = isDesktopWeb(windowWidth);
  const [showFilters, setShowFilters] = useState(false);
  const params = useLocalSearchParams<{ month?: string; branch?: string }>();
  const [month, setMonth] = useState(() => !embedded && params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : currentAttendanceMonth());
  const [reviewBranch, setReviewBranch] = useState(embedded ? undefined : params.branch);
  const [filter, setFilter] = useState<ReviewFilter>('');
  const [department, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const [personal, setPersonal] = useState(role !== 'ADMIN');
  const { wide, fourColumns } = monthLayout(width, personal);
  const [shiftFilter, setShiftFilter] = useState('all');
  const table = wide;
  const [pickedBranch, setBranch] = useState<string>();
  const loadBranches = useCallback(() => managementBranches(role), [role]);
  const branches = useFocusedScheduleData(loadBranches);
  const branch = personal ? undefined : branches.data?.find(item => item.id === pickedBranch) ?? branches.data?.[0];
  const now = useScheduleClock();
  const load = useCallback(async () => {
    if (!personal && !branch) return null;
    // Capture the revision before loading the rows. A concurrent edit makes the reply stale.
    const reconciliation = await readReviews(month, branch?.id).catch(() => undefined);
    const [rows, labels, events] = await Promise.all([loadTimesheet(month, uid, personal, branch?.id),
      loadLabels(), role === 'EMPLOYEE' ? [] : readClosingEvents(month + '-01', branch?.id)]);
    return { reconciliation, month, rows, labels, personal, branchId: branch?.id, events };
  }, [month, uid, role, personal, branch]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const result = data?.month === month && data.personal === personal && data.branchId === branch?.id ? data : null;
  const [status, setStatus] = useState('all');
  const reviews = result?.reconciliation?.reviews ?? [];
  const locations = Array.from(new Set([...reviews.map(r => r.branch), ...(result?.rows.map(r => r.schedule.branch_id) ?? [])]),
    id => ({ id, label: result?.labels.branches.get(id) ?? reviews.find(r => r.branch === id)?.name ?? 'Chi nhánh' }));
  const location = personal ? locations.length === 1 ? locations[0].id
    : reviewBranch ?? reviews.find(r => !r.closed)?.branch ?? reviews[0]?.branch ?? '' : '';
  const review = personal ? reviews.find(r => r.branch === location) : reviews[0];
  const serverNow = Date.now() + (result?.reconciliation?.offset ?? 0);
  const clock = result?.reconciliation;
  useEffect(() => {
    if (!clock || !review || review.closed || Date.parse(clock.now) >= Date.parse(review.deadline)) return;
    const delay = Date.parse(review.deadline) - Date.now() - clock.offset + 250;
    if (delay > 2147483647) return;
    const timer = setTimeout(() => void refresh(), Math.max(delay, 0));
    return () => clearTimeout(timer);
  }, [clock, review, refresh]);
  const checking = !personal && review && !review.closed ? progress(review, serverNow) : undefined;
  const scoped = result?.rows.filter(row => (!location || row.schedule.branch_id === location)
    && ((personal && !!review) || matchesDepartment(department, row.schedule.department_id_snapshot)));
  const selected = scoped?.filter(row => matchesAttendance(row, status, now));
  const people = result && scoped ? monthlyGroups(scoped, result.labels, now) : [];
  const visible = !checking || !filter ? people : people.filter(p => {
    const state = checking.byId.get(p.id);
    if (filter === 'confirmed') return state === 'confirmed' || state === 'automatic';
    return filter === 'waiting' ? state === 'waiting' || state === 'changed' : state === filter;
  });
  const detail = result?.rows.find(row => row.schedule.id === detailId);
  const pending = status === 'needs';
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
          && (!personal || item.employee_id === uid) && (!location || item.branch_id === location)
          && ((personal && !!review) || matchesDepartment(department, item.department_id_snapshot)) });
      await exportWorkbook(report.bytes, report.filename);
    }
    catch { setExportError('Không thể xuất bảng công trên thiết bị này.'); }
    finally { setExporting(false); }
  }
  function selectMonth(value: string) { setMonth(value); setReviewBranch(undefined); setStatus('all'); setShiftFilter('all'); setDetailId(undefined); setFilter(''); setExportError(''); }
  function move(offset: number) { selectMonth(shiftMonth(month, offset)); }
  const currentMonth = currentAttendanceMonth();
  const [yearValue] = month.split('-');
  const [latestYear] = currentMonth.split('-');
  const years = Array.from({ length: 6 }, (_, index) => String(Number(latestYear) - index));
  if (!years.includes(yearValue)) years.push(yearValue);
  const scope = role === 'MANAGER' && <View style={[u.inline, wide && { alignSelf: 'flex-start' }]}>
    {[true, false].map(own => <Pressable key={String(own)} accessibilityRole="tab" accessibilityState={{ selected: personal === own }}
      onPress={() => {
        if (own === personal) return;
        setStatus('all'); setDetailId(undefined); setFilter(''); setShiftFilter('all'); setDepartment('');
        setExportError(''); setPersonal(own);
      }}
      style={[{ alignItems: 'center', padding: 10, borderBottomWidth: 2, borderColor: personal === own ? '#00796b' : 'transparent' },
        !wide && u.grow]}>
      <Text style={personal === own ? t.link : m.meta}>{own ? 'Công cá nhân' : 'Công chi nhánh'}</Text>
    </Pressable>)}
  </View>;
  const departmentOptions = departmentFilters(departments.data ?? []);
  const mobile = personal && Platform.OS !== 'web';
  const monthPicker = <MonthPicker compact={mobile} month={month} years={years} latest={currentMonth} move={move} select={selectMonth} />;
  const refreshPage = () => { void refresh(); void departments.refresh(); };
  const goBack = () => router.canGoBack() ? router.back() : router.navigate('/dashboard');
  const reload = <ToolIcon label="Làm mới" icon="refresh" disabled={loading} onPress={refreshPage} />;
  const back = <ToolIcon label="Quay lại" icon="arrow-back" onPress={goBack} />;
  const excel = role !== 'EMPLOYEE' && <MonthButton label="Xuất Excel" icon="download-outline"
    disabled={loading || exporting || (!selected?.length && !emptyClosing)}
    onPress={() => { setShowFilters(false); void download(); }} />;
  const branchPicker = !personal && <View style={wide ? { flex: 1, minWidth: 110, maxWidth: 250 } : undefined}>
    <FilterSelect label="Chi nhánh" value={branch?.id ?? ''} disabled={branches.loading}
      options={(branches.data ?? []).map(item => ({ id: item.id, label: item.name }))}
      onChange={id => { setBranch(id); setStatus('all'); setDetailId(undefined); setFilter(''); setExportError(''); }} />
  </View>;
  const deptPicker = <FilterSelect label="Bộ phận lúc phân ca" value={department} options={departmentOptions}
    onChange={id => { setDepartment(id); setStatus('all'); setDetailId(undefined); setFilter(''); }} />;
  const options = <ToolIcon label="Bộ lọc và thao tác" icon="options-outline" onPress={() => setShowFilters(true)} />;
  const renderShift = (row: TimesheetRow, trigger: (show: () => void) => React.ReactNode) =>
    renderDetail && !personal ? <View key={row.schedule.id}>{trigger(() => setDetailId(row.schedule.id))}</View>
      : <TimesheetEntry key={row.schedule.id} trigger={trigger} row={row} now={now} table={table} personal={personal}
        employee={result?.labels.employees.get(row.schedule.employee_id) ?? row.schedule.employee_id.slice(0, 8)}
        department={names.get(row.schedule.department_id_snapshot ?? '')} />;
  return <SafeAreaView edges={embedded ? [] : mobile ? ['left', 'right'] : undefined}
    style={[s.safe, { backgroundColor: '#f5f6f8' }, mobile && embedded && { margin: -10 }]}>
    {mobile && <PersonalHeader embedded={embedded} back={goBack} reload={refreshPage} loading={loading} />}
    <ScrollView contentContainerStyle={[t.page, desktop && !embedded && t.desktop,
      personal && { maxWidth: 1040 }, mobile ? phone.page : { paddingBottom: 96, gap: 16 }]} keyboardShouldPersistTaps="handled">
      {personal ? <>
        {!mobile && <View style={u.line}>{back}<Text accessibilityRole="header" style={u.title}>Tổng hợp công</Text>{reload}</View>}
        {tabs}
        {scope}
        <View style={u.line}>
          <View style={{ width: mobile ? 44 : 38 }} />{monthPicker}
          {mobile ? <PlainIcon label="Bộ lọc và thao tác" icon="options-outline" onPress={() => setShowFilters(true)} /> : options}
        </View>
        {!!locations.length && <View style={[u.inline, { alignSelf: 'center', maxWidth: '100%' }, mobile && { marginTop: -12 }]}>
          <Icon name="location-outline" size={18} />
          {locations.length === 1 ? <Text style={[mobile ? phone.caption : m.meta, { flexShrink: 1 }]}>{locations[0].label}</Text>
            : <View style={{ width: 270, maxWidth: '88%' }}>
              <FilterSelect label="Chi nhánh" value={location ?? ''}
                options={[{ id: '', label: 'Tất cả chi nhánh' }, ...locations]}
                onChange={id => { setReviewBranch(id); setStatus('all'); setDepartment(''); setShiftFilter('all'); }} />
            </View>}
        </View>}
      </> : <>
        {!desktop ? <ScheduleHeader title="Bảng chấm công" />
          : !embedded && <View style={t.tools}>{back}<Text style={u.title}>Bảng chấm công</Text></View>}
        {scope}
        {!wide && tabs}
        <View style={[t.tools, !wide && { justifyContent: 'space-between' }]}>
          {wide && tabs}
          {monthPicker}
          {wide && branchPicker}
          {wide && <View style={{ flex: 1, minWidth: 110, maxWidth: 230 }}>{deptPicker}</View>}
          <View style={[t.tools, { marginLeft: 'auto' }]}>{reload}{wide ? excel : options}</View>
        </View>
        {!wide && branchPicker}
      </>}
      {showFilters && <MonthSheet title="Bộ lọc và thao tác" close={() => setShowFilters(false)}>
        {!(personal && review) && deptPicker}
        {checking && <FilterSelect label="Đối chiếu" value={filter}
          options={[{ id: '', label: 'Tất cả trạng thái' }, { id: 'confirmed', label: 'Đã xác nhận' },
            { id: 'waiting', label: 'Chưa xác nhận' }, { id: 'pending', label: 'Có phản hồi' }]}
          onChange={v => { setFilter(v as ReviewFilter); setStatus('all'); }} />}
        {personal ? <FilterSelect label="Trạng thái ca" value={shiftFilter} options={shiftFilters}
          onChange={v => { setShiftFilter(v); setStatus(v === 'needs' ? 'needs' : 'all'); }} />
          : <FilterSelect label="Ca cần xử lý" value={status} options={[{ id: 'all', label: 'Tất cả ca' }, { id: 'needs', label: 'Cần xử lý' }]}
            onChange={v => { setStatus(v); setFilter(''); }} />}
        {excel}
        <MonthButton primary label="Xong" onPress={() => setShowFilters(false)} />
      </MonthSheet>}
      {(!wide || personal) && !!department && !(personal && review) && <Text style={ui.caption}>
        Bộ phận · {departmentOptions.find(item => item.id === department)?.label}
      </Text>}
      <Feedback loading={loading || branches.loading} error={error || exportError || branches.error || departments.error} />
      {result && !result.reconciliation && <Text style={m.meta}>Chưa tải được trạng thái đối chiếu. Hãy làm mới bảng công.</Text>}
      {personal ? result && scoped && <>
        {review ? <PersonalReview mobile={mobile} key={review.id + ':' + review.members[0].revision} review={review}
          rows={scoped} uid={uid} now={serverNow} refresh={refresh} wide={wide} />
          : <PersonalSummary mobile={mobile} rows={scoped} now={now} wide={wide} />}
        {shiftFilter !== 'all' && <Action onPress={() => { setShiftFilter('all'); setStatus('all'); }}>
          {shiftFilters.find(option => option.id === shiftFilter)?.label + '  ×'}
        </Action>}
        <Daily mobile={mobile} key={month + location + department + shiftFilter} personal personalStatus={shiftFilter} rows={people.flatMap(p => p.shifts)}
          pending={pending} table={table} now={now} renderShift={renderShift} />
      </> : <>
        {result && <MonthlyStats people={people} wide={fourColumns} pending={pending}
          toggle={() => { setFilter(''); setStatus(pending ? 'all' : 'needs'); }} />}
        <View style={table ? [m.panel, { gap: 0 }] : { gap: 12 }}>
          {branch && role !== 'EMPLOYEE' && (
            <TimesheetClosingToolbar mobile={!wide}
              key={branch.id + month}
              reconciliation={review} serverNow={serverNow} filter={filter} select={value => { setFilter(value); setStatus('all'); }}
              handleIssues={() => { setFilter(''); setDepartment(''); setStatus(result?.rows.some(row => matchesAttendance(row, 'needs', now)) ? 'needs' : 'all'); }}
              month={month}
              branch={branch.id}
              branchName={branch.name}
              admin={role === 'ADMIN'}
              rows={result?.rows ?? []}
              employeesById={result?.labels.employees}
              events={result?.events ?? []}
              ready={!!result?.reconciliation && !loading}
              canCloseMonth={month < currentAttendanceMonth()}
              refresh={refresh}
            />
          )}
          {pending && <View style={t.tools}>
            <Action onPress={() => setStatus('all')}>Xem tất cả</Action>
            {!personal && result && selected && <AbsenceButton bulk refresh={refresh}
              choices={selected.map(row => ({ row, name: result.labels.employees.get(row.schedule.employee_id) ?? row.schedule.employee_id.slice(0, 8) }))} />}
          </View>}
          {result && <MonthlyAttendanceTable key={[month, branch?.id, review?.id, department, status].join(':')}
            badge={checking ? id => { const state = checking.byId.get(id); return state && <ReviewBadge state={state} />; } : undefined}
            people={visible} table={table} pending={pending} now={now} uid={uid} avatar={extractAvatarUrl(session?.user)}
            renderShift={renderShift} />}
        </View>
        <Pressable accessibilityRole="button" hitSlop={6} onPress={() => router.push('/attendance-history')}
          style={[t.tools, { alignSelf: 'flex-end', paddingVertical: 8 }]}>
          <Icon name="time-outline" size={17} /><Text style={t.link}>Lịch sử chấm công</Text>
        </Pressable>
      </>}
      {result && detail && renderDetail?.({ now, refresh, close: () => setDetailId(undefined),
        labels: { ...result.labels, departments: names }, detail: { row: detail,
          name: result.labels.employees.get(detail.schedule.employee_id) ?? detail.schedule.employee_id.slice(0, 8),
          code: result.labels.employeeCodes.get(detail.schedule.employee_id) ?? '—',
          employeeRole: result.labels.employeeRoles.get(detail.schedule.employee_id) } })}
    </ScrollView>
  </SafeAreaView>;
}
