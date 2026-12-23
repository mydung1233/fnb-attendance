import { ui } from './DashboardUI';
import { useCallback, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Modal, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import { ProtectedScreen } from '@/src/phase2/access';
import type { Branch } from '@/src/phase2/types';
import { ScheduleForm } from '@/src/components/scheduling/ScheduleForm';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Feedback } from '@/src/components/scheduling/Workspace';
import { FilterPopover } from '@/src/components/scheduling/FilterPopover';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { WeekPicker } from '@/src/components/scheduling/WeekPicker';
import { formatCalendarDate, addDays, businessDate, displayDay, formatClock, formatInstant, weekStart } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock, useSchedulingMutation } from '@/src/phase3/hooks';
import { cancelSchedule, createSchedule, managementBranches, protectedScheduleIds, schedulingEmployees } from '@/src/phase3/service';
import { exportWorkbook } from '@/src/phase5/export';
import { AttendanceCorrectionForm, AttendanceCorrectionHistory, type CorrectionContext, type CorrectionHistoryView } from '@/src/phase5/AttendanceCorrectionPanel';
import { listAttendanceCorrections, listCorrectionBranchAssignments } from '@/src/phase5/attendanceCorrections';
import { buildAttendanceWorkbook } from '@/src/phase5/attendanceWorkbook';
import { readClosingEvents } from '@/src/phase5/timesheetClosing';
import { Timesheet } from '@/src/phase5/TimesheetScreen';
import { loadLabels, loadTimesheetRange } from '@/src/phase5/service';
import { historyCredit, type Labels, type TimesheetRow } from '@/src/phase5/timesheet';
import { supplementalLabels } from '@/src/phase5/supplementalAttendance';
import { attendanceWeekStyles as s } from '@/src/styles/attendanceWeek.styles';
import { theme } from '@/src/styles/theme';
import { isDesktopWeb } from '@/src/styles/workspace.styles';
import { AbsenceButton, AbsenceInfo } from '../phase5/AbsenceControls';
import { matchesAttendance, statusFilters, attendanceActions, attendanceBlock, attendanceDays, attendanceEmployees, attendanceStates, workingPeriod } from './attendanceWeek';
import { AttendanceGridViewport, stickyEmployee, stickyHeader } from './AttendanceGridViewport';
import { Icon, type IconName } from './UI';

type Role = 'ADMIN' | 'MANAGER';
type Detail = { row: TimesheetRow; name: string; code: string; employeeRole?: 'ADMIN' | 'MANAGER' | 'EMPLOYEE' };
type Assignment = { employee: string; branch: Branch; date: string };
const allBranches = '*';
const weekday = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'Chủ nhật'];
const hours = (minutes: number) => `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
const instant = (value?: string | null) => value ? formatInstant(value) : 'Chưa ghi nhận';

function Button({ label, icon, onPress, primary, danger, disabled, iconOnly }: {
  label: string; icon?: IconName; onPress: () => void; primary?: boolean; danger?: boolean; disabled?: boolean; iconOnly?: boolean;
}) {
  const [focused, setFocus] = useState(false);
  const [hovered, setHover] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
    onPress={onPress} style={({ pressed }) => [s.control, primary && s.primary, (focused || hovered) && !primary && s.focus,
      (pressed || disabled || (primary && (hovered || focused))) && s.pressed]}>
    {icon && <Icon name={icon} size={17} color={primary ? 'white' : undefined} />}
    {!iconOnly && <Text style={[s.controlText, primary && s.primaryText, danger && s.danger]}>{label}</Text>}
  </Pressable>;
}

function Dialog({ title, close, desktop, children }: {
  title: string; close: () => void; desktop: boolean; children: ReactNode;
}) {
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <SafeAreaView style={s.overlay}>
      <Pressable style={s.outside} accessibilityRole="button" accessibilityLabel="Đóng hộp thoại" onPress={close} />
      <View accessibilityViewIsModal style={[s.dialog, !desktop && s.phoneDialog]}>
        <View style={s.dialogHeader}>
          <Text accessibilityRole="header" style={s.dialogTitle}>{title}</Text>
          <Button label="Đóng" icon="close-outline" onPress={close} iconOnly />
        </View>
        {children}
      </View>
    </SafeAreaView>
  </Modal>;
}

type WeekState = keyof typeof attendanceStates;

function barText(row: TimesheetRow, state: WeekState) {
  const range = (start: string, end: string) => formatClock(start) + ' - ' + formatClock(end);
  if (state === 'leave' || state === 'working') return attendanceStates[state].label;
  if (row.start && row.end) return range(row.start, row.end);
  if (state === 'upcoming') return range(row.schedule.scheduled_start_at, row.schedule.scheduled_end_at);
  if (state === 'missing') {
    if (!row.start && !row.end) return 'Chờ xác nhận';
    const start = row.start ? formatClock(row.start) : 'QCI';
    const end = row.end ? formatClock(row.end) : 'QCO';
    return start + ' - ' + end;
  }
  if (state === 'irregular' && row.correction?.correction_type === 'OVERTIME') {
    return range(row.correction.proposed_in, row.correction.proposed_out);
  }
  return attendanceStates[state].label;
}

const legend = [
  ['upcoming', 'Chưa đến giờ'], ['onTime', 'Đúng giờ / Đang làm việc'],
  ['irregular', 'Không đúng giờ'], ['missing', 'Thiếu chấm công'],
  ['absent', 'Vắng không phép'], ['leave', 'Nghỉ có phép'], ['pending', 'Chờ duyệt'],
] as const;

function Legend() {
  return <View style={s.legendControl}>
    <View style={s.swatches}>
      {legend.map(([key]) => <View key={key} style={[s.swatch, { backgroundColor: attendanceStates[key].backgroundColor }]} />)}
    </View>
    <FilterPopover label="Chú thích" caption="Chú thích" minWidth={260}>
      {() => <View style={s.legendBody}>
        {legend.map(([key, label]) => <View key={key} style={s.legendItem}>
          <View style={[s.swatch, { backgroundColor: attendanceStates[key].backgroundColor }]} />
          <Text style={s.text}>{label}</Text>
        </View>)}
        <Text style={s.muted}>QCI · Thiếu giờ vào</Text>
        <Text style={s.muted}>QCO · Thiếu giờ ra</Text>
      </View>}
    </FilterPopover>
  </View>;
}

function Block({ row, now, open }: { row: TimesheetRow; now: number; open: () => void }) {
  const block = attendanceBlock(row, now);
  const tone = attendanceStates[block.state === 'working' ? 'onTime' : block.state];
  const label = [row.schedule.shift_name_snapshot, block.period, block.label,
    ...block.icons.map(item => item.label), row.closing && 'Đã chốt công'].filter(Boolean).join(', ');
  const [focused, setFocused] = useState(false);
  const bar = <Pressable onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} accessibilityRole="button" accessibilityLabel={label} onPress={open}
    style={({ pressed, hovered }) => [s.block, { backgroundColor: tone.backgroundColor,
      borderColor: hovered || focused || pressed ? tone.color : 'transparent' }]}>
    <Text style={[s.blockTitle, { color: tone.color }]}>{barText(row, block.state)}</Text>
  </Pressable>;
  return Platform.OS === 'web' ? <div title={label}>{bar}</div> : bar;
}

function correctionUnavailable(detail: Detail, uid: string, role: Role, now: number) {
  const { row } = detail;
  const own = row.schedule.employee_id === uid;
  if (row.closing) return 'Bảng công đã chốt, không thể bổ sung trực tiếp.';
  if (own && role !== 'MANAGER') return 'Bạn không thể tự điều chỉnh công của mình.';
  if (!own && role !== 'ADMIN' && detail.employeeRole !== 'EMPLOYEE') return 'Bạn không có quyền điều chỉnh công cho tài khoản này.';
  if (!row.assignment) return 'Không có lịch phân ca để bổ sung công.';
  if (row.assignment.status !== 'SCHEDULED') return 'Lịch làm việc này không còn hiệu lực.';
  if (row.leave) return 'Ca này đã được duyệt nghỉ.';
  if (!(Date.parse(row.schedule.scheduled_end_at) <= now)) return 'Chỉ có thể bổ sung công sau khi ca kết thúc.';
  if (own && row.pendingSupplement) return 'Ca này đã có yêu cầu bổ sung đang chờ duyệt.';
  if (own && row.adjustment) return 'Ca này đã được điều chỉnh công.';
  return own ? 'Ca này không đủ điều kiện gửi yêu cầu bổ sung.' : '';
}

function AttendanceDetails({ detail, labels, now, uid, role, protectedIds, desktop, close, refresh }: {
  detail: Detail; labels: Labels; now: number; uid: string; role: Role;
  protectedIds?: Set<string>; desktop: boolean; close: () => void; refresh: () => Promise<boolean>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [correction, setCorrection] = useState<CorrectionContext>();
  const mutation = useSchedulingMutation(refresh);
  const { row } = detail;
  const block = attendanceBlock(row, now);
  const tone = attendanceStates[block.state];
  const actions = attendanceActions(row, uid, role === 'MANAGER', protectedIds ?? new Set(), now);
  // Only the weekly schedule loads the protection list for deleting shifts.
  const showCancel = !!protectedIds && actions.cancel;
  if (correction) return <Dialog title="Bổ sung công cho nhân viên" close={() => setCorrection(undefined)} desktop={desktop}>
    <AttendanceCorrectionForm context={correction} uid={uid} close={() => setCorrection(undefined)} saved={refresh} />
  </Dialog>;
  const fields = [
    ['Chi nhánh', labels.branches.get(row.schedule.branch_id) ?? 'Chưa ghi nhận'],
    ['Ngày tính công', formatCalendarDate(row.schedule.work_date)],
    ['Nhân viên', detail.name], ['Mã nhân viên', detail.code],
    ['Bộ phận', labels.departments?.get(row.schedule.department_id_snapshot ?? '') ?? 'Chưa ghi nhận'],
    ['Ca làm việc', row.schedule.shift_name_snapshot],
    ['Giờ làm việc theo lịch', row.assignment ? workingPeriod(row.schedule.scheduled_start_at, row.schedule.scheduled_end_at) : 'Không có'],
    ['Giờ Check-in gốc', instant(row.session?.checked_in_at)],
    ['Giờ Check-out gốc', instant(row.session?.checked_out_at)],
    ['Giờ vào được bổ sung', instant(row.adjustment?.proposed_in ?? row.approval?.proposed_in)],
    ['Giờ ra được bổ sung', instant(row.adjustment?.proposed_out ?? row.approval?.proposed_out)],
    ['Số giờ tính công', hours(row.minutes)],
    ['Số giờ làm thêm được duyệt', hours(row.overtimeMinutes)],
    ['Nguồn ghi nhận', row.source || 'Chưa ghi nhận'],
    ['Trạng thái bảng công', row.closing ? `Đã chốt công · Phiên bản ${row.closing.version}` : 'Tạm tính'],
    ['Xin ra ngoài trong ca', row.temporary ? workingPeriod(row.temporary.proposed_in, row.temporary.proposed_out) : 'Không có'],
  ];
  const groups = [
    { title: 'Nhân viên và chi nhánh', keys: [2, 3, 4, 0] },
    { title: 'Ca làm việc', keys: [5, 1, 6, 15] },
    { title: 'Chấm công gốc', keys: [7, 8] },
    { title: 'Bổ sung và điều chỉnh', keys: [9, 10] },
    { title: 'Kết quả tính công', keys: [11, 12, 13, 14] },
  ];
  function renderDetails({ content, revision, blockedReason }: CorrectionHistoryView) {
    const reason = row.zero?.absent ? 'Hủy xác nhận vắng trước khi bổ sung công.' : actions.supplement ? '' : correctionUnavailable(detail, uid, role, now) || blockedReason;
    function supplement() {
      if (reason) return;
      if (actions.supplement) {
        router.push({
          pathname: '/supplemental-attendance', params: { scheduleId: row.schedule.id, date: row.schedule.work_date,
            ...(block.state === 'missing' && row.session ? { checkout: '1' } : {}) },
        });
        return;
      }
      setCorrection({
        employee: row.schedule.employee_id, name: detail.name, code: detail.code, department: fields[4][1],
        branch: row.schedule.branch_id, branchName: fields[0][1], date: row.schedule.work_date,
        row, status: block.label, revision,
      });
    }
    return <Dialog title="Thông tin lịch làm việc" close={close} desktop={desktop}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={s.dialogBody}>
        <View style={[ui.wrap, { justifyContent: 'space-between' }]}>
          <Text style={ui.metric}>{hours(row.minutes)}</Text>
          <Text style={[s.badge, { backgroundColor: tone.backgroundColor, color: tone.color }]}>{block.label}</Text>
        </View>
        <View style={[ui.wrap, { alignItems: 'stretch' }]}>
          {groups.map(group => <View key={group.title} style={[ui.panel, { flexGrow: 1, flexBasis: desktop ? '48%' : '100%' }]}>
            <Text style={ui.heading}>{group.title}</Text>
            <View style={[ui.wrap, { alignItems: 'flex-start' }]}>
              {group.keys.map(index => {
                const [label, value] = fields[index];
                return <View key={label} style={[s.field, { width: desktop ? '48%' : '100%' }]}>
                  <Text style={s.fieldLabel}>{label}</Text>
                  <Text style={index === 7 || index === 8 || index === 11 ? ui.strong : s.fieldValue}>{value}</Text>
                </View>;
              })}
            </View>
            {group.keys.includes(5) && <View style={s.field}><Text style={s.fieldLabel}>Nguồn lịch làm việc</Text>
            <Text style={s.fieldValue}>{row.requestId ? row.source
              : row.assignment?.assignment_request_id ? 'Theo yêu cầu đã duyệt'
                : row.assignment?.created_by ? 'Phân lịch thủ công' : 'Chưa ghi nhận'}</Text></View>}
          </View>)}
        </View>
        <Feedback loading={mutation.pending} error={mutation.error} />
        {confirm && <Text style={s.danger}>Xác nhận hủy lịch đã chọn?</Text>}
        {(showCancel || (row.requestId && !row.correction)) && <View style={ui.wrap}>
          {row.requestId && !row.correction && <Button label="Xem yêu cầu" onPress={() => {
            if (row.requestId) router.push({ pathname: '/request-details/[id]', params: { id: row.requestId } });
          }} />}
          {showCancel && <Button danger disabled={mutation.pending} label={confirm ? 'Xác nhận hủy lịch' : 'Xóa lịch làm việc'}
            onPress={() => {
              if (!confirm) { setConfirm(true); return; }
              void mutation.submit(() => cancelSchedule(row.schedule.id, 'Hủy từ bảng chấm công'), 'Đã hủy lịch.').then(ok => { if (ok) close(); });
            }} />}
        </View>}
        <AbsenceInfo row={row} />
        {content}
      </ScrollView>
      {!!reason && <Text accessibilityLiveRegion="polite" style={[s.muted, { paddingHorizontal: 14, paddingVertical: 8 }]}>{reason}</Text>}
      <View style={s.footer}>
        <Button label="Đóng" onPress={close} />
        <AbsenceButton choices={[{ row, name: detail.name }]} refresh={refresh} />
        <Button primary label="Bổ sung công" disabled={!!reason} onPress={supplement} />
      </View>
    </Dialog>;
  }
  return <AttendanceCorrectionHistory
    scheduleId={row.assignment?.id} correctionId={row.assignment ? undefined : row.correction?.id}
    canRevoke={role === 'ADMIN' && !row.closing} refresh={refresh}
    prior={[
      ...(row.session ? [{ id: 'original', title: 'Chấm công gốc', source: 'Chấm công trực tiếp',
        start: row.session.checked_in_at, end: row.session.checked_out_at, at: row.session.checked_out_at ?? row.session.checked_in_at,
        replaced: !!row.adjustment,
        minutes: row.session.checked_out_at ? historyCredit(row, row.session.checked_in_at, row.session.checked_out_at) : 0 }] : []),
      ...row.requestAdjustments.map((item, index) => ({
        id: item.id ?? String(index), title: item.supplemental_type ? supplementalLabels[item.supplemental_type] : 'Điều chỉnh giờ chấm công',
        source: 'Yêu cầu bổ sung được duyệt', start: item.proposed_in, end: item.proposed_out, at: item.decided_at,
        reason: item.reason, attachment: item.attachment_path, actor: item.decided_by && (labels.employees.get(item.decided_by) ?? item.decided_by),
        previousStart: item.original_in, previousEnd: item.original_out, replaced: !!row.adjustment?.correction && item.supplemental_type !== 'OVERTIME',
        minutes: item.proposed_in && item.proposed_out ? historyCredit(row, item.proposed_in, item.proposed_out, item.supplemental_type === 'OVERTIME') : 0,
      })),
      ...(row.approval && !row.correction ? [{ id: row.approval.id, title: row.schedule.shift_name_snapshot,
        source: 'Yêu cầu bổ sung được duyệt', start: row.start, end: row.end, at: row.approval.decided_at, minutes: row.minutes,
        actor: row.approval.decided_by && (labels.employees.get(row.approval.decided_by) ?? row.approval.decided_by) }] : []),
    ]}>
    {renderDetails}
  </AttendanceCorrectionHistory>;
}

function Week({ role, uid, desktop }: { role: Role; uid: string; desktop: boolean }) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const [picked, setPicked] = useState<string>();
  const monday = picked ?? weekStart(today);
  const days = attendanceDays(monday);
  const sunday = addDays(monday, 6);
  const [branch, setBranch] = useState(role === 'ADMIN' ? allBranches : '');
  const [department, setDepartment] = useState('');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [details, setDetails] = useState<Detail>();
  const [assignment, setAssignment] = useState<Assignment>();
  const [cellChoice, setCellChoice] = useState<{ assignment?: Assignment; correction: CorrectionContext }>();
  const [correction, setCorrection] = useState<CorrectionContext>();
  const [exportError, setExportError] = useState('');
  const scope = useFocusedScheduleData(useCallback(() => managementBranches(role), [role]));
  const allowed = scope.data ?? [];
  const fallbackBranch = scope.data?.[0]?.id;
  const selected = branch === allBranches && role === 'ADMIN' ? allBranches
    : allowed.find(item => item.id === branch)?.id ?? allowed[0]?.id;
  const departments = useFocusedScheduleData(listDepartments);
  const result = useFocusedScheduleData(useCallback(async () => {
    if (!selected || !fallbackBranch) return null;
    const branchId = selected === allBranches ? undefined : selected;
    const [rows, labels, directory, assignments] = await Promise.all([
      loadTimesheetRange(monday, sunday, { branchId }), loadLabels(),
      schedulingEmployees(branchId ?? fallbackBranch),
      listCorrectionBranchAssignments(monday, sunday, branchId),
    ]);
    const protectedIds = await protectedScheduleIds(rows.flatMap(row => row.assignment && canCancelSoon(row, today) ? [row.assignment.id] : []));
    const current = new Set((branchId ? directory.eligible : directory.employees).map(person => person.user_id));
    const eligible = new Set([...current, ...assignments.map(item => item.user_id)]);
    const home = new Map(directory.employees.map(person => [person.user_id, branchId && current.has(person.user_id) ? branchId : person.branch_id]));
    const people = new Map([...assignments, ...directory.employees].map(item => [item.user_id, item]));
    return { rows, labels, directory: [...people.values()], eligible, home, assignments, protectedIds, selected, monday };
  }, [monday, sunday, selected, fallbackBranch, today]));
  const mutation = useSchedulingMutation(result.refresh);
  const data = result.data?.monday === monday && result.data.selected === selected ? result.data : null;
  const [status, setStatus] = useState('all');
  const allPeople = data ? attendanceEmployees(data.directory, data.eligible, data.rows, department, search) : [];
  const needs = allPeople.flatMap(person => person.rows).filter(row => matchesAttendance(row, 'needs', now)).length;
  const people = status === 'all' ? allPeople : allPeople.map(person => ({
    ...person, rows: person.rows.filter(row => matchesAttendance(row, status, now)),
  })).filter(person => person.rows.length);
  const web = Platform.OS === 'web';
  const dayWidth = web ? 108 : 142;
  const gridWidth = s.identity.width + dayWidth * days.length;
  const cellDay = web ? { flex: 1, minWidth: dayWidth } : { width: dayWidth };
  const gridSize = web ? { width: '100%' as const, minWidth: gridWidth } : { width: gridWidth };
  const openWeek = (date: string) => {
    setPicked(weekStart(date)); setDetails(undefined); setAssignment(undefined); setCellChoice(undefined); setCorrection(undefined);
  };
  const currentDetails = details && data?.rows.find(row => row.schedule.id === details.row.schedule.id && row.requestId === details.row.requestId);

  async function exportWeek() {
    if (!data) return;
    setExportError('');
    try {
      const rows = people.flatMap(item => item.rows);
      const months = new Set(rows.flatMap(row => row.closing ? [row.closing.month] : []));
      const [events, corrections] = await Promise.all([
        Promise.all([...months].map(month => readClosingEvents(month))),
        listAttendanceCorrections({ start: monday, end: sunday, branchId: selected === allBranches ? undefined : selected }),
      ]);
      const employeeCodes = new Map(data.directory.map(item => [item.user_id, item.employee_code]));
      const employeeNames = new Map([...data.labels.employees, ...data.directory.map(item =>
        [item.user_id, item.full_name || item.employee_code] as const)]);
      const query = search.trim().toLocaleLowerCase('vi');
      const report = await buildAttendanceWorkbook({ period: { kind: 'week', value: monday }, rows, now,
        labels: { ...data.labels, employees: employeeNames, employeeCodes, departments: new Map(departments.data?.map(item => [item.id, item.name])) },
        events: events.flat(), corrections, includesCorrection: item => item.work_date >= monday && item.work_date <= sunday
          && (selected === allBranches || item.branch_id === selected)
          && matchesDepartment(department, item.department_id_snapshot)
          && `${employeeNames.get(item.employee_id) ?? ''} ${employeeCodes.get(item.employee_id) ?? ''}`.toLocaleLowerCase('vi').includes(query) });
      await exportWorkbook(report.bytes, report.filename);
    }
    catch { setExportError('Không thể xuất bảng chấm công.'); }
  }

  return <>
    <View nativeID="attendance-week-filters" style={s.filters}>
      <View style={s.weekControls}>
        <Button label="Tuần trước" icon="chevron-back-outline" iconOnly onPress={() => openWeek(addDays(monday, -7))} />
        <WeekPicker monday={monday} today={today} onChange={openWeek} />
        <Button label="Tuần sau" icon="chevron-forward-outline" iconOnly onPress={() => openWeek(addDays(monday, 7))} />
      </View>
      <Button label="Tuần này" onPress={() => { openWeek(today); setPicked(undefined); }} />
      <View style={s.filter}><FilterSelect label="Chi nhánh" value={selected} options={[
        ...(role === 'ADMIN' ? [{ id: allBranches, label: 'Tất cả chi nhánh' }] : []),
        ...allowed.map(item => ({ id: item.id, label: item.name })),
      ]} onChange={setBranch} /></View>
      <View style={s.filter}><FilterSelect label="Bộ phận" value={department} options={departmentFilters(departments.data ?? [])} onChange={setDepartment} /></View>
      <View style={s.searchControls}>
        <TextInput accessibilityLabel="Tìm nhân viên" placeholder="Tên hoặc mã NV" placeholderTextColor={theme.colors.placeholder}
          style={[s.control, s.search]} value={draft} onChangeText={setDraft} onSubmitEditing={() => setSearch(draft)} />
        <Button label="Lọc" primary onPress={() => setSearch(draft)} />
        <Button label="Xuất Excel" iconOnly icon="download-outline" disabled={!data || !people.some(item => item.rows.length)} onPress={() => void exportWeek()} />
      </View>
      <View style={s.filter}><FilterSelect label="Trạng thái" value={status} options={statusFilters} onChange={setStatus} /></View>
      <Button label={'Cần xử lý · ' + needs} onPress={() => setStatus('needs')} />
      <AbsenceButton bulk choices={people.flatMap(person => person.rows.map(row => ({ row, name: person.name })))} refresh={result.refresh} />
      <Legend />
    </View>
    <Feedback error={scope.error || result.error || departments.error || exportError || mutation.error} loading={scope.loading || result.loading} success={mutation.success} />
    {(scope.error || result.error || departments.error) && <Button label="Tải lại" onPress={() => {
      void scope.refresh(); void result.refresh(); void departments.refresh();
    }} />}
    <View style={s.viewport}>
      <AttendanceGridViewport>
        <View style={gridSize}>
          <View style={[s.row, s.header, stickyHeader]}>
            <View style={[s.identity, stickyEmployee]}>
              <View style={[s.cell, s.serial, s.headCell]}><Text style={s.heading}>STT</Text></View>
              <View style={[s.cell, s.employee, s.headCell]}><Text style={s.heading}>Nhân viên</Text></View>
            </View>
            {days.map((day, index) => <View key={day} style={[s.cell, s.headCell, cellDay, day === today && s.today]}>
              <Text style={[s.heading, s.day]}>{weekday[index]} - {displayDay(day)}</Text>
            </View>)}
          </View>
          {people.map((person, index) => {
            const home = allowed.find(item => item.id === data?.home.get(person.id) && item.is_active);
            const record = data?.directory.find(item => item.user_id === person.id);
            return <View key={person.id} style={s.row}>
              <View style={[s.identity, stickyEmployee]}>
                <View style={[s.cell, s.serial]}><Text style={s.muted}>{index + 1}</Text></View>
                <View style={[s.cell, s.employee]}><Text style={s.strong}>{person.name}</Text>
                  <Text style={s.muted}>{person.code}</Text></View>
              </View>
              {days.map(day => {
                const blocks = person.rows.filter(row => row.schedule.work_date === day)
                  .sort((a, b) => Date.parse(a.schedule.scheduled_start_at) - Date.parse(b.schedule.scheduled_start_at));
                const historical = data?.assignments.find(item => item.user_id === person.id && item.assigned_at <= day &&
                  (!item.ended_at || item.ended_at > day));
                const historicalBranch = historical && (allowed.find(item => item.id === historical.branch_id) ??
                  (role === 'ADMIN' ? { id: historical.branch_id, name: data?.labels.branches.get(historical.branch_id) ?? 'Chi nhánh' } : undefined));
                const planned = home && record?.is_active && day >= today && day >= record.start_date
                  ? { branch: home, employee: person.id, date: day } : undefined;
                const context = historicalBranch && record && day <= today && day >= record.start_date && person.id !== uid &&
                  !blocks.some(row => row.assignment) && (record.role === 'EMPLOYEE' || role === 'ADMIN' && record.role === 'MANAGER')
                  ? { employee: person.id, name: person.name, code: person.code, department: record.department_name ?? 'Chưa ghi nhận',
                    branch: historicalBranch.id, branchName: historicalBranch.name, date: day } : undefined;
                return <View key={day} style={[s.cell, cellDay]}>
                  {blocks.map(row => <Block key={row.requestId ?? row.schedule.id} row={row} now={now}
                    open={() => setDetails({ row, name: person.name, code: person.code, employeeRole: record?.role })} />)}
                  {status === 'all' && (planned || context) && <Pressable accessibilityRole="button"
                    accessibilityLabel={`Thêm ca cho ${person.name} ngày ${displayDay(day)}`} style={({ pressed, hovered }) => [s.add, (pressed || hovered) && s.focus]}
                    onPress={() => {
                      if (context) setCellChoice({ assignment: planned, correction: context });
                      else setAssignment(planned);
                    }}>
                    <Icon name="add-outline" size={16} color={theme.colors.muted} />
                  </Pressable>}
                </View>;
              })}
            </View>;
          })}
          {!people.length && !result.loading && <Text style={s.empty}>Không có nhân viên phù hợp.</Text>}
        </View>
      </AttendanceGridViewport>
    </View>
    {details && currentDetails && data && <AttendanceDetails key={currentDetails.schedule.id} detail={{ ...details, row: currentDetails }}
      labels={{ ...data.labels, departments: new Map(departments.data?.map(item => [item.id, item.name])) }}
      now={now} uid={uid} role={role} protectedIds={data.protectedIds} desktop={desktop} close={() => setDetails(undefined)} refresh={result.refresh} />}
    {assignment && <Dialog title="Phân lịch làm việc" desktop={desktop} close={() => setAssignment(undefined)}>
      <ScheduleForm initialEmployeeId={assignment.employee} initialDate={assignment.date} weekDays={days}
        branch={assignment.branch} branches={allowed} isAdmin={role === 'ADMIN'} bulk={false}
        pending={mutation.pending} blocked={false} employeeLabel={id => data?.labels.employees.get(id) ?? id}
        onClose={() => setAssignment(undefined)}
        onSubmit={submission => {
          if (submission.kind === 'single') void mutation.submit(() => createSchedule(submission.input), 'Đã phân lịch.')
            .then(ok => { if (ok) setAssignment(undefined); });
        }} />
      <Feedback loading={mutation.pending} error={mutation.error} />
    </Dialog>}
    {cellChoice && <Dialog title="Thêm công việc trong ngày" desktop={desktop} close={() => setCellChoice(undefined)}>
      <View style={s.dialogBody}>
        <Button label="Thêm lịch làm việc" disabled={!cellChoice.assignment} onPress={() => {
          setAssignment(cellChoice.assignment); setCellChoice(undefined);
        }} />
        <Button label="Bổ sung công" primary onPress={() => {
          setCorrection(cellChoice.correction); setCellChoice(undefined);
        }} />
      </View>
    </Dialog>}
    {correction && <Dialog title="Bổ sung công cho nhân viên" desktop={desktop} close={() => setCorrection(undefined)}>
      <AttendanceCorrectionForm context={correction} uid={uid} close={() => setCorrection(undefined)} saved={result.refresh} />
    </Dialog>}
  </>;
}

function canCancelSoon(row: TimesheetRow, today: string) {
  return row.schedule.work_date >= today && !row.session && !row.adjustment && !row.leave;
}

export function ManagedTimesheet({ uid, role, tabs }: { uid: string; role: Role; tabs?: ReactNode }) {
  const { width } = useWindowDimensions();
  return <Timesheet uid={uid} role={role} embedded={!!tabs} tabs={tabs}
    renderDetail={({ detail, ...props }) => <AttendanceDetails {...props} detail={detail} uid={uid} role={role}
      desktop={isDesktopWeb(width)} />} />;
}

function Overview({ uid, role }: { uid: string; role: Role }) {
  const [monthly, setMonthly] = useState(false);
  const { width } = useWindowDimensions();
  const desktop = isDesktopWeb(width);
  const tabs = <View style={[s.modeBar, monthly && !desktop && { alignSelf: 'stretch' }]}>
        {['Theo tuần', 'Theo tháng'].map((caption, index) => <Pressable key={caption} accessibilityRole="tab"
          accessibilityLabel={index ? 'Tổng hợp công theo tháng' : 'Bảng chấm công theo tuần'}
          accessibilityState={{ selected: monthly === !!index }} onPress={() => setMonthly(!!index)}
          style={[s.mode, monthly && !desktop && { flex: 1, alignItems: 'center' }, monthly === !!index && s.primary,
            monthly && !!index && { backgroundColor: '#00796b' }]}>
          <Text style={[s.controlText, monthly === !!index && s.primaryText]}>{caption}</Text>
        </Pressable>)}
      </View>;
  return <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
    <View style={s.page}>
      {!desktop && !monthly && <ScheduleHeader title="Bảng chấm công" />}
      {monthly ? <ManagedTimesheet uid={uid} role={role} tabs={tabs} />
        : <>{tabs}<Week uid={uid} role={role} desktop={desktop} /></>}
    </View>
  </SafeAreaView>;
}

export default function AttendanceOverview() {
  const { profile } = useSession();
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>{profile && profile.role !== 'EMPLOYEE' &&
    <Overview key={profile.id + profile.role} uid={profile.id} role={profile.role} />}</ProtectedScreen>;
}
