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
import { addDays, businessDate, displayDay, formatInstant, weekStart } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock, useSchedulingMutation } from '@/src/phase3/hooks';
import { cancelSchedule, createSchedule, managementBranches, protectedScheduleIds, schedulingEmployees } from '@/src/phase3/service';
import { exportWorkbook } from '@/src/phase5/export';
import { AttendanceCorrectionForm, AttendanceCorrectionHistory, type CorrectionContext } from '@/src/phase5/AttendanceCorrectionPanel';
import { listAttendanceCorrections, listCorrectionBranchAssignments } from '@/src/phase5/attendanceCorrections';
import { buildAttendanceWorkbook } from '@/src/phase5/attendanceWorkbook';
import { readClosingEvents } from '@/src/phase5/timesheetClosing';
import { Timesheet } from '@/src/phase5/BusinessScreen';
import { loadLabels, loadTimesheetRange } from '@/src/phase5/service';
import { periodCreditMinutes, type Labels, type TimesheetRow } from '@/src/phase5/timesheet';
import { supplementalLabels } from '@/src/phase5/supplementalAttendance';
import { attendanceWeekStyles as s } from '@/src/styles/attendanceWeek.styles';
import { theme } from '@/src/styles/theme';
import { desktopMinWidth } from '@/src/styles/workspace.styles';
import { attendanceActions, attendanceBlock, attendanceDays, attendanceEmployees, attendanceIcons, attendanceStates, workingPeriod } from './attendanceWeek';
import { AttendanceGridViewport, stickyEmployee, stickyHeader } from './AttendanceGridViewport';
import { Icon, type IconName } from './UI';

type Role = 'ADMIN' | 'MANAGER';
type Detail = { row: TimesheetRow; name: string; code: string; employeeRole?: 'ADMIN' | 'MANAGER' | 'EMPLOYEE' };
type Assignment = { employee: string; branch: Branch; date: string };
const allBranches = '*';
const weekday = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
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

function Block({ row, now, open }: { row: TimesheetRow; now: number; open: () => void }) {
  const block = attendanceBlock(row, now);
  const tone = attendanceStates[block.state];
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={`${row.schedule.shift_name_snapshot}, ${block.period}, ${block.label}`}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    onPress={open} style={({ pressed }) => [s.block, { backgroundColor: tone.backgroundColor,
      borderColor: focused || hovered || pressed ? tone.color : 'transparent' }]}>
    <Text style={[s.blockTitle, { color: tone.color }]}>{block.period}</Text>
    <Text style={[s.blockStatus, { color: tone.color }]}>{block.label}</Text>
    {!!row.closing && <Text style={[s.blockStatus, { color: tone.color }]}>Đã chốt công</Text>}
    {!!block.icons.length && <View style={s.toolbar}>{block.icons.map(item =>
      <Text key={item.name} accessibilityLabel={item.label}><Icon name={item.name} size={14} color={tone.color} /></Text>)}</View>}
  </Pressable>;
}

function AttendanceDetails({ detail, labels, now, uid, role, protectedIds, desktop, close, refresh }: {
  detail: Detail; labels: Labels; now: number; uid: string; role: Role;
  protectedIds: Set<string>; desktop: boolean; close: () => void; refresh: () => Promise<boolean>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [correction, setCorrection] = useState<CorrectionContext>();
  const mutation = useSchedulingMutation(refresh);
  const { row } = detail;
  const block = attendanceBlock(row, now);
  const tone = attendanceStates[block.state];
  const actions = attendanceActions(row, uid, role === 'MANAGER', protectedIds, now);
  const mayCorrect = !row.closing && row.schedule.employee_id !== uid && (role === 'ADMIN' || detail.employeeRole === 'EMPLOYEE') &&
    row.assignment?.status === 'SCHEDULED' && !row.leave && Date.parse(row.schedule.scheduled_end_at) <= now;
  if (correction) return <Dialog title="Bổ sung công cho nhân viên" close={() => setCorrection(undefined)} desktop={desktop}>
    <AttendanceCorrectionForm context={correction} uid={uid} close={() => setCorrection(undefined)} saved={refresh} />
  </Dialog>;
  const fields = [
    ['Chi nhánh', labels.branches.get(row.schedule.branch_id) ?? 'Chưa ghi nhận'],
    ['Ngày tính công', row.schedule.work_date.split('-').reverse().join('/')],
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
  return <Dialog title="Thông tin lịch làm việc" close={close} desktop={desktop}>
    <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={s.dialogBody}>
      {fields.map(([label, value]) => <View key={label} style={s.field}><Text style={s.fieldLabel}>{label}</Text>
        <Text style={s.fieldValue}>{value}</Text></View>)}
      <View style={s.field}><Text style={s.fieldLabel}>Trạng thái</Text>
        <Text style={[s.badge, { backgroundColor: tone.backgroundColor, color: tone.color }]}>{block.label}</Text></View>
      <View style={s.field}><Text style={s.fieldLabel}>Nguồn lịch làm việc</Text>
        <Text style={s.fieldValue}>{row.requestId ? row.source
          : row.assignment?.assignment_request_id ? 'Theo yêu cầu đã duyệt'
            : row.assignment?.created_by ? 'Phân lịch thủ công' : 'Chưa ghi nhận'}</Text></View>
      <Feedback loading={mutation.pending} error={mutation.error} />
      {(row.assignment || row.correction || row.approval) && <AttendanceCorrectionHistory
        scheduleId={row.assignment?.id} correctionId={row.assignment ? undefined : row.correction?.id}
        canRevoke={role === 'ADMIN' && !row.closing} refresh={refresh}
        prior={[
          ...(row.session ? [{ id: 'original', title: 'Chấm công gốc', source: 'Chấm công trực tiếp',
            start: row.session.checked_in_at, end: row.session.checked_out_at, at: row.session.checked_out_at ?? row.session.checked_in_at,
            replaced: !!row.adjustment,
            minutes: row.session.checked_out_at ? periodCreditMinutes(row.session.checked_in_at, row.session.checked_out_at,
              row.schedule.break_minutes_snapshot, row.temporary) : 0 }] : []),
          ...row.requestAdjustments.map((item, index) => ({
            id: item.id ?? String(index), title: item.supplemental_type ? supplementalLabels[item.supplemental_type] : 'Điều chỉnh giờ chấm công',
            source: 'Yêu cầu bổ sung được duyệt', start: item.proposed_in, end: item.proposed_out, at: item.decided_at,
            reason: item.reason, attachment: item.attachment_path, actor: item.decided_by && (labels.employees.get(item.decided_by) ?? item.decided_by),
            previousStart: item.original_in, previousEnd: item.original_out, replaced: !!row.adjustment?.correction && item.supplemental_type !== 'OVERTIME',
            minutes: item.proposed_in && item.proposed_out ? periodCreditMinutes(item.proposed_in, item.proposed_out,
              item.supplemental_type === 'OVERTIME' ? 0 : row.schedule.break_minutes_snapshot, row.temporary) : 0,
          })),
          ...(row.approval && !row.correction ? [{ id: row.approval.id, title: row.schedule.shift_name_snapshot,
            source: 'Yêu cầu bổ sung được duyệt', start: row.start, end: row.end, at: row.approval.decided_at, minutes: row.minutes,
            actor: row.approval.decided_by && (labels.employees.get(row.approval.decided_by) ?? row.approval.decided_by) }] : []),
        ]}
        onEdit={mayCorrect ? revision => setCorrection({ employee: row.schedule.employee_id, name: detail.name, code: detail.code,
          department: fields[4][1], branch: row.schedule.branch_id, branchName: fields[0][1], date: row.schedule.work_date,
          row, status: block.label, revision }) : undefined} />}
      {confirm && <Text style={s.danger}>Xác nhận hủy lịch đã chọn?</Text>}
    </ScrollView>
    <View style={s.footer}>
      {row.requestId && !row.correction && <Button label="Xem yêu cầu" onPress={() => {
        if (row.requestId) router.push({ pathname: '/request-details/[id]', params: { id: row.requestId } });
      }} />}
      {actions.cancel && <Button danger disabled={mutation.pending} label={confirm ? 'Xác nhận hủy lịch' : 'Xóa lịch làm việc'}
        onPress={() => {
          if (!confirm) { setConfirm(true); return; }
          void mutation.submit(() => cancelSchedule(row.schedule.id, 'Hủy từ bảng chấm công'), 'Đã hủy lịch.').then(ok => { if (ok) close(); });
        }} />}
      {actions.supplement && !row.closing && <Button label="Gửi yêu cầu bổ sung cá nhân" onPress={() => router.push({
        pathname: '/supplemental-attendance', params: { scheduleId: row.schedule.id, date: row.schedule.work_date },
      })} />}
      {actions.supplement && <Button primary label="Bổ sung công" onPress={() => router.push({
        pathname: '/supplemental-attendance', params: { scheduleId: row.schedule.id, date: row.schedule.work_date,
          ...(block.state === 'missing' && row.session ? { checkout: '1' } : {}) },
      })} />}
    </View>
  </Dialog>;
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
  const [gridWidth, setGridWidth] = useState(0);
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
  const people = data ? attendanceEmployees(data.directory, data.eligible, data.rows, department, search) : [];
  const dayWidth = desktop ? Math.max(127, Math.floor((gridWidth - 176) / 7)) : 142;
  const tableWidth = 174 + dayWidth * 7;
  const cellDay = { width: dayWidth };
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
    <View style={s.filters}>
      <View style={s.weekControls}>
        <Button label="Tuần trước" icon="chevron-back-outline" iconOnly onPress={() => openWeek(addDays(monday, -7))} />
        <WeekPicker monday={monday} today={today} onChange={openWeek} />
        <Button label="Tuần sau" icon="chevron-forward-outline" iconOnly onPress={() => openWeek(addDays(monday, 7))} />
      </View>
      <Button label="Tuần này" onPress={() => { openWeek(today); setPicked(undefined); }} />
      <FilterSelect label="Chi nhánh" value={selected} prefix options={[
        ...(role === 'ADMIN' ? [{ id: allBranches, label: 'Tất cả' }] : []),
        ...allowed.map(item => ({ id: item.id, label: item.name })),
      ]} onChange={setBranch} />
      <FilterSelect label="Bộ phận" value={department} prefix options={departmentFilters(departments.data ?? [])} onChange={setDepartment} />
      <View style={s.searchControls}>
        <TextInput accessibilityLabel="Tìm nhân viên" placeholder="Tên hoặc mã nhân viên" placeholderTextColor={theme.colors.placeholder}
          style={[s.control, s.search]} value={draft} onChangeText={setDraft} onSubmitEditing={() => setSearch(draft)} />
        <Button label="Lọc" icon="filter-outline" primary onPress={() => setSearch(draft)} />
        <Button label="Excel" icon="download-outline" disabled={!data || !people.some(item => item.rows.length)} onPress={() => void exportWeek()} />
      </View>
      <View style={s.legendControl}><FilterPopover label="Chú thích" caption="Chú thích" minWidth={220}>
        {() => <View style={s.legendBody}>
          <Text style={s.legendHeading}>Trạng thái</Text>
          {Object.values(attendanceStates).map(item => <View key={item.label} style={s.legendItem}>
            <Text style={[s.badge, { backgroundColor: item.backgroundColor, color: item.color }]}>{item.label}</Text>
          </View>)}
          <Text style={s.legendHeading}>Biểu tượng</Text>
          {attendanceIcons.map(item => <View key={item.name} style={s.legendItem}><Icon name={item.name} size={16} />
            <Text style={s.text}>{item.label}</Text></View>)}
        </View>}
      </FilterPopover></View>
    </View>
    <Feedback error={scope.error || result.error || departments.error || exportError || mutation.error} loading={scope.loading || result.loading} success={mutation.success} />
    {(scope.error || result.error || departments.error) && <Button label="Tải lại" onPress={() => {
      void scope.refresh(); void result.refresh(); void departments.refresh();
    }} />}
    <View style={s.viewport} onLayout={event => setGridWidth(event.nativeEvent.layout.width)}>
      <AttendanceGridViewport>
        <View style={{ width: tableWidth }}>
          <View style={[s.row, s.header, stickyHeader]}>
            <View style={[s.cell, s.employee, s.headCell, stickyEmployee]}><Text style={s.strong}>Nhân viên · Mã NV</Text></View>
            {days.map((day, index) => <View key={day} style={[s.cell, s.headCell, cellDay, day === today && s.today]}>
              <Text style={s.strong}>{weekday[index]}</Text><Text style={s.muted}>{displayDay(day)}</Text>
            </View>)}
          </View>
          {people.map(person => {
            const home = allowed.find(item => item.id === data?.home.get(person.id) && item.is_active);
            const record = data?.directory.find(item => item.user_id === person.id);
            return <View key={person.id} style={s.row}>
              <View style={[s.cell, s.employee, stickyEmployee]}><Text style={s.strong}>{person.name}</Text>
                <Text style={s.muted}>{person.code}</Text></View>
              {days.map(day => {
                const blocks = person.rows.filter(row => row.schedule.work_date === day);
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
                return <View key={day} style={[s.cell, cellDay, day === today && s.todayCell]}>
                  {blocks.map(row => <Block key={row.requestId ?? row.schedule.id} row={row} now={now}
                    open={() => setDetails({ row, name: person.name, code: person.code, employeeRole: record?.role })} />)}
                  {(planned || context) && <Pressable accessibilityRole="button"
                    accessibilityLabel={`Thêm ca cho ${person.name} ngày ${displayDay(day)}`} style={({ pressed }) => [s.add, pressed && s.focus]}
                    onPress={() => {
                      if (context) setCellChoice({ assignment: planned, correction: context });
                      else setAssignment(planned);
                    }}>
                    <Icon name="add-outline" size={19} />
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

function Overview({ uid, role }: { uid: string; role: Role }) {
  const [monthly, setMonthly] = useState(false);
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= desktopMinWidth;
  return <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
    <View style={s.page}>
      {!desktop && <ScheduleHeader title="Bảng chấm công" />}
      <View style={s.toolbar}>
        <Button label="Bảng chấm công theo tuần" primary={!monthly} onPress={() => setMonthly(false)} />
        <Button label="Tổng hợp công theo tháng" primary={monthly} onPress={() => setMonthly(true)} />
      </View>
      {monthly ? <Timesheet uid={uid} role={role} embedded /> : <Week uid={uid} role={role} desktop={desktop} />}
    </View>
  </SafeAreaView>;
}

export default function AttendanceOverview() {
  const { profile } = useSession();
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>{profile && profile.role !== 'EMPLOYEE' &&
    <Overview key={profile.id + profile.role} uid={profile.id} role={profile.role} />}</ProtectedScreen>;
}
