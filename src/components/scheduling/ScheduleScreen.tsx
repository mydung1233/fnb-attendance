import { useCallback, useState } from 'react';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import type { Branch } from '@/src/phase2/types';
import { addDays, businessDate, displayDay, formatInstant, isWorkDate, weekStart } from '@/src/phase3/dates';
import { canAssignFromShift, groupDailyShifts, groupSchedulesByEmployee, scheduleGroupKey, templateGroupKey } from '@/src/phase3/grouping';
import { loadTimesheetRange } from '@/src/phase5/service';
import type { TimesheetRow } from '@/src/phase5/timesheet';
import { SupplementalShiftCard } from './SupplementalShiftCard';
import { useScheduleClock, useFocusedScheduleData, useSchedulingMutation } from '@/src/phase3/hooks';
import { bulkCreateSchedules, cancelSchedule, createSchedule, listSchedules, listShifts, listValidity, readCreatedSchedule, resolveBranchActorLabels, SchedulingError, schedulingEmployees, updateSchedule } from '@/src/phase3/service';
import type { ScheduleValidityWarning, WorkSchedule, WorkScheduleStatus } from '@/src/phase3/types';
import { canEditSchedule, validateReason } from '@/src/phase3/validation';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { ScheduleForm, type ScheduleSubmission } from './ScheduleForm';
import { Snapshot } from './Snapshot';
import { Action, branchOption, Choices, Feedback, Field, SchedulingWorkspace } from './Workspace';
import { CompactDays, DailyShiftCards } from './MobileSchedule';
import { WeeklyShiftMatrix } from './WeeklyShiftMatrix';
import { matrixWeb, weekly as w } from '@/src/styles/weeklySchedule.styles';
import { AssignmentPanel } from '@/src/hrm/AssignmentScreen';
import { IconAction, ScheduleHeader } from './ScheduleHeader';

const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const statusOptions = [
  { id: 'all', label: 'Tất cả' }, { id: 'SCHEDULED', label: 'Đã phân lịch' }, { id: 'CANCELLED', label: 'Đã hủy' },
];

type CalendarEmployee = { id: string; label: string; days: Map<string, WorkSchedule[]> };

function WeeklyCalendar({ days, selectedDate, employees, warnings, inspect, desktop }: {
  days: string[]; selectedDate: string; employees: CalendarEmployee[]; desktop: boolean;
  warnings: Map<string, ScheduleValidityWarning>; inspect: (id: string) => void;
}) {
  const cards = (rows?: WorkSchedule[]) => rows?.map((row) =>
    <Pressable accessibilityRole="button" accessibilityLabel={`Xem lịch ${row.shift_code_snapshot} ${row.work_date}`}
      style={[s.schedule, row.status === 'CANCELLED' && s.cancelled]} key={row.id} onPress={() => inspect(row.id)}>
      <Snapshot row={row} warning={warnings.get(row.id)} />
    </Pressable>);
  if (desktop) return <ScrollView horizontal style={s.table}>
    <View accessibilityLabel="Lịch làm việc theo tuần">
      <View style={s.tableRow}>
        <View style={[s.cell, s.nameCell, s.head]}><Text style={s.strong}>Nhân viên</Text></View>
        {days.map((day, index) => <View style={[s.cell, s.head]} key={day}>
          <Text style={s.strong}>{weekdays[index]} · {displayDay(day)}</Text>
        </View>)}
      </View>
      {employees.map((employee) => <View key={employee.id} style={s.tableRow}>
        <View style={[s.cell, s.nameCell]}><Text style={s.strong}>{employee.label}</Text></View>
        {days.map((day) => <View key={day} style={s.cell}>{cards(employee.days.get(day))}</View>)}
      </View>)}
    </View>
  </ScrollView>;

  const daily = employees.filter((employee) => employee.days.has(selectedDate));
  return <>
    {!daily.length && <Text style={s.muted}>Chưa có ca phù hợp trong ngày này.</Text>}
    {daily.map((employee) => <View key={employee.id} style={s.mobileCard}>
      <Text style={s.subtitle}>{employee.label}</Text>{cards(employee.days.get(selectedDate))}
    </View>)}
  </>;
}

function ScheduleDetails({ row, branch, employee, actor, warning, credit, pending, allowActions, onEdit, onCancel, onClose }: {
  row: WorkSchedule; branch: Branch; employee: string; actor: string; warning?: ScheduleValidityWarning;
  pending: boolean; allowActions: boolean; onEdit: () => void; onCancel: (reason: string) => void; onClose: () => void;
  credit?: TimesheetRow;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  return <View style={s.card}>
    <Text style={s.subtitle}>{cancelling ? 'Xác nhận hủy lịch' : 'Chi tiết lịch'}</Text>
    <Text style={s.body}>{employee} · {branch.name} · {row.work_date}</Text>
    <Snapshot row={row} warning={warning} />
    {!!credit?.closing && <Text style={s.body}>Đã chốt công · {credit.minutes} phút công</Text>}
    {!!credit?.correction && <>
      <Text style={s.body}>{credit.source} · {credit.minutes} phút công · {credit.overtimeMinutes} phút làm thêm</Text>
      {credit.adjustment?.correction && credit.start && credit.end && <Text style={s.body}>
        Giờ công điều chỉnh · {formatInstant(credit.start)} → {formatInstant(credit.end)}
      </Text>}
    </>}
    <Text style={s.body}>Ghi chú · {row.note || 'Không có'}</Text>
    {!!row.cancelled_at && <Text style={s.body}>Đã hủy lúc {formatInstant(row.cancelled_at)} · {actor}{'\n'}Lý do · {row.cancel_reason}</Text>}
    <Link href={{ pathname: '/shift-details/[id]', params: { id: row.id } }} style={s.accent}>Công việc và chi tiết ca</Link>
    {cancelling && <>
      <Field label="Lý do hủy (1–500 ký tự)" value={reason} onChange={setReason} multiline />
      <Feedback error={error} />
    </>}
    <View style={s.row}>
      {canEditSchedule(row) && (cancelling ?
        <Action kind="danger" disabled={pending || !allowActions} onPress={() => {
          const problem = validateReason(reason);
          if (problem) return setError(problem);
          setError('');
          onCancel(reason);
        }}>Xác nhận hủy lịch</Action> : <>
          <Action kind="primary" disabled={pending || !allowActions} onPress={onEdit}>Chỉnh sửa lịch</Action>
          <Action kind="danger" disabled={pending || !allowActions} onPress={() => setCancelling(true)}>Hủy lịch</Action>
        </>)}
      <Action disabled={pending} onPress={cancelling ? () => setCancelling(false) : onClose}>Quay lại</Action>
    </View>
  </View>;
}

type Panel = { kind: 'single'; shiftId?: string } | { kind: 'bulk' } | { kind: 'detail'; id: string } | { kind: 'edit'; original: WorkSchedule };

function useWeekData(branchId: string, monday: string, sunday: string, status: string, withTemplates: boolean) {
  const load = useCallback(async () => {
    const [rows, directory, validity, templates, credits] = await Promise.all([
      listSchedules({ start: monday, end: sunday, branchId, status: status === 'all' ? undefined : status as WorkScheduleStatus }),
      schedulingEmployees(branchId), listValidity(), withTemplates ? listShifts(branchId, true) : [],
      status === 'CANCELLED' ? [] : loadTimesheetRange(monday, sunday, { branchId }),
    ]);
    const knownIds = new Set(directory.employees.map((employee) => employee.user_id));
    const missingIds = [...new Set([
      ...rows.flatMap((row) => [row.employee_id, row.cancelled_by].filter((id): id is string => !!id)),
      ...credits.map((row) => row.schedule.employee_id),
    ])].filter((id) => !knownIds.has(id));
    const historicalLabels = missingIds.length && typeof resolveBranchActorLabels === 'function'
      ? await resolveBranchActorLabels(branchId, missingIds).catch(() => new Map<string, string>())
      : new Map<string, string>();
    return { rows, directory, historicalLabels, validity, monday, status, templates, withTemplates, credits, supplemental: credits.filter(row => row.requestId) };
  }, [branchId, monday, sunday, status, withTemplates]);
  return useFocusedScheduleData(load);
}

function WeekWorkspace({ branch, branches, isAdmin, reloadScope, selectBranch, date, setDate, showResult, desktop }: {
  branch: Branch; branches: Branch[]; isAdmin: boolean; reloadScope: () => Promise<boolean>;
  date: string; setDate: (date: string) => void; showResult: (branch: string, date: string, message: string, warning?: string) => void;
  desktop: boolean; selectBranch: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const [employment, setEmployment] = useState('');
  const [employeeRole, setEmployeeRole] = useState('');
  const [assignment, setAssignment] = useState<{ shiftId: string; date: string }>();
  const [status, setStatus] = useState('all');
  const [panel, setPanel] = useState<Panel>();
  const [mode, setMode] = useState<'shift' | 'employee'>('shift');
  const [filters, setFilters] = useState(false);
  const now = useScheduleClock();
  const branchId = branch.id;
  const monday = weekStart(date);
  const sunday = addDays(monday, 6);
  const days = weekdays.map((_, index) => addDays(monday, index));
  const queriedStatus = desktop ? status : 'all';
  const { data, error, loading, refresh } = useWeekData(branchId, monday, sunday, queriedStatus, true);
  const current = data?.monday === monday && data.status === queriedStatus && data.withTemplates ? data : undefined;
  const mutation = useSchedulingMutation(refresh);
  const warnings = new Map<string, ScheduleValidityWarning>();
  for (const row of current?.validity ?? []) if (row.validity_warning) warnings.set(row.schedule_id, row.validity_warning);
  const directory = new Map(current?.directory.employees.map((employee) => [employee.user_id, employee]));
  const employeeLabel = (id: string) => {
    const employee = directory.get(id);
    if (employee) return [employee.full_name, employee.employee_code].filter(Boolean).join(' · ');
    return current?.historicalLabels.get(id) ?? `Nhân viên (${id.slice(0, 8)})`;
  };
  const rows = current?.rows.filter((row) => status === 'all' || row.status === status) ?? [];
  const employeeDays = groupSchedulesByEmployee(rows);
  for (const { user_id } of current?.directory.eligible ?? []) {
    if (!employeeDays.has(user_id)) employeeDays.set(user_id, new Map());
  }
  const employees: CalendarEmployee[] = [...employeeDays]
    .map(([id, days]) => ({ id, label: employeeLabel(id), days }))
    .filter((item) => {
      const person = directory.get(item.id);
      return item.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
        && matchesDepartment(department, person?.department_id)
        && (!employment || person?.employment_type === employment) && (!employeeRole || person?.role === employeeRole);
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  const selected = panel?.kind === 'detail' ? current?.rows.find(({ id }) => id === panel.id) : undefined;
  const original = panel?.kind === 'edit' ? panel.original : undefined;
  const originalChanged = !!original && !current?.rows.some((row) => row.id === original.id && row.updated_at === original.updated_at);
  const canCreate = branch.is_active && !loading && !!current && !mutation.pending;
  const employeeIds = new Set(employees.map(employee => employee.id));
  const employeeFilters = <>
    <Choices anchored label="Bộ phận" selected={[department]} options={departmentFilters(departments.data ?? [])} onSelect={setDepartment} />
    <Choices anchored label="Loại hình làm việc" selected={[employment]} onSelect={setEmployment} options={[
      { id: '', label: 'Tất cả' }, { id: 'FULL_TIME', label: 'Toàn thời gian' }, { id: 'PART_TIME', label: 'Bán thời gian' },
    ]} />
    <Choices anchored label="Vai trò" selected={[employeeRole]} onSelect={setEmployeeRole} options={[
      { id: '', label: 'Tất cả' }, { id: 'EMPLOYEE', label: 'Nhân viên' }, { id: 'MANAGER', label: 'Quản lý' },
    ]} />
  </>;
  const reload = () => { void refresh(); void reloadScope(); void departments.refresh(); };

  function open(next?: Panel) { setPanel(next); mutation.clear(); }

  async function submit(submission: ScheduleSubmission, label: (id: string) => string) {
    const message = submission.kind === 'bulk' ? `Đã phân ${submission.entries.length} lịch.` : 'Đã lưu lịch.';
    let warning: string | undefined;
    const success = await mutation.submit(async () => {
      switch (submission.kind) {
        case 'single': {
          if (submission.confirmedTemplate) {
            const { branch_id, shift_id, work_date } = submission.input;
            const template = (await listShifts(branch_id, true)).find(({ id }) => id === shift_id);
            if (!template || !canAssignFromShift(template, work_date, Date.now()) ||
                templateGroupKey(template, work_date) !== submission.confirmedTemplate) throw new SchedulingError({ code: '40001' });
          }
          const id = await createSchedule(submission.input, submission.expectedShiftVersion);
          if (submission.confirmedTemplate) {
            const row = await readCreatedSchedule(id, submission.input.branch_id).catch(() => null);
            if (!row) warning = 'Chưa thể đối chiếu khung giờ vừa lưu. Hãy kiểm tra chi tiết lịch.';
            else if (scheduleGroupKey(row) !== submission.confirmedTemplate) {
              warning = `Mẫu ca đã thay đổi trong lúc lưu. Khung giờ đã lưu: ${formatInstant(row.scheduled_start_at)} – ${formatInstant(row.scheduled_end_at)}. Hãy kiểm tra chi tiết lịch.`;
            }
          }
          break;
        }
        case 'edit': await updateSchedule({ ...submission.input, id: submission.id }); break;
        case 'bulk': await bulkCreateSchedules(submission.branchId, submission.shiftId, submission.entries, submission.expectedShiftVersion); break;
      }
    }, message, label);
    if (!success) return;
    setPanel(undefined);
    setStatus('all');
    mutation.clear();
    if (submission.kind === 'bulk') showResult(submission.branchId, submission.entries[0].work_date, message);
    else showResult(submission.input.branch_id, submission.input.work_date, message, warning);
  }

  const supplemental = status === 'CANCELLED' ? [] : current?.supplemental.filter(({ schedule }) => {
    const person = directory.get(schedule.employee_id);
    return employeeLabel(schedule.employee_id).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
      && matchesDepartment(department, schedule.department_id_snapshot)
      && (!employment || person?.employment_type === employment) && (!employeeRole || person?.role === employeeRole);
  }) ?? [];

  return <>
    {!desktop && <ScheduleHeader title="Lịch làm việc" disabled={mutation.pending} onBack={panel ? () => open() : undefined}>
      {!panel && <IconAction label="Phân lịch hàng loạt" glyph="⊞" disabled={!canCreate} onPress={() => open({ kind: 'bulk' })} />}
    </ScheduleHeader>}
    <Feedback error={mutation.error || error || departments.error} success={mutation.success} loading={loading || mutation.pending} />
    {(!!error || !!departments.error) && <Action disabled={mutation.pending || loading} onPress={reload}>Thử tải lại</Action>}
    {panel ? panel.kind === 'detail' ? selected ?
      <ScheduleDetails key={selected.id + selected.updated_at} row={selected} branch={branch} employee={employeeLabel(selected.employee_id)}
        credit={current?.credits.find(row => row.schedule.id === selected.id)}
        actor={selected.cancelled_by ? employeeLabel(selected.cancelled_by) : ''} warning={warnings.get(selected.id)}
        pending={mutation.pending} allowActions={!loading && !!current} onClose={() => open()}
        onEdit={() => open({ kind: 'edit', original: selected })}
        onCancel={async (reason) => {
          if (await mutation.submit(() => cancelSchedule(selected.id, reason), 'Đã hủy lịch.')) setPanel(undefined);
        }} /> : <>
          {!loading && <Text style={s.muted}>Lịch không còn trong danh sách hiện tại.</Text>}
          <Action disabled={mutation.pending} onPress={() => open()}>Quay lại</Action>
        </> : <>
      {originalChanged && !loading && <Feedback error="Lịch đã thay đổi hoặc không còn hiển thị. Hãy mở lại lịch trước khi chỉnh sửa." />}
      <ScheduleForm original={original} initialShiftId={panel.kind === 'single' ? panel.shiftId : undefined}
        initialDate={date} weekDays={days} branch={branch} branches={branches} isAdmin={isAdmin}
        employeeLabel={employeeLabel} bulk={panel.kind === 'bulk'} pending={mutation.pending}
        blocked={loading || !current || originalChanged} onSubmit={(submission, label) => void submit(submission, label)} onClose={() => open()} />
    </> : !desktop ? <>
      <View style={s.header}>
        <IconAction label="Theo ca làm" glyph="◷" selected={mode === 'shift'} onPress={() => setMode('shift')} />
        <IconAction label="Theo nhân viên" glyph="♙" selected={mode === 'employee'} onPress={() => setMode('employee')} />
        <View style={s.grow}>{isAdmin ? <Choices anchored compact label="Chi nhánh" options={branches.map(branchOption)} selected={[branchId]} onSelect={selectBranch} /> :
          <Text style={s.strong}>{branch.name}</Text>}</View>
      </View>
      <CompactDays days={days} date={date} today={businessDate(new Date(now))} onDate={setDate} />
      <View style={s.row}>
        <Action kind="primary" disabled={!canCreate} onPress={() => open({ kind: 'single' })}>Phân lịch</Action>
        <IconAction label="Tìm kiếm và lọc lịch" glyph="≡" selected={filters} onPress={() => setFilters(!filters)} />
        <IconAction label="Làm mới lịch và phạm vi chi nhánh" glyph="↻" disabled={loading || mutation.pending} onPress={reload} />
        {(!!search || !!employment || !!department || !!employeeRole || status !== 'all') && <Text style={s.muted}>Đang lọc</Text>}
      </View>
      {filters && <View style={s.mobileCard}>
        <Field label="Tìm theo tên hoặc mã nhân viên" value={search} onChange={setSearch} />
        <Choices anchored label="Trạng thái lịch" selected={[status]} onSelect={setStatus} options={statusOptions} />
        {employeeFilters}
        <Link href="./shifts" style={s.accent}>Quản lý ca làm</Link>
      </View>}
      {current && (mode === 'shift' ?
        <DailyShiftCards groups={groupDailyShifts(current.rows, current.templates, branchId, date)} date={date}
          now={now} canAssign={canCreate} status={status} searching={!!(search.trim() || employment || employeeRole || department)}
          allowedEmployees={employeeIds} directory={directory} warningById={warnings}
          inspect={(id) => open({ kind: 'detail', id })} assign={(shiftId) => router.push({ pathname: '/assign-employees', params: { branch: branchId, shift: shiftId, date } })} /> :
        <WeeklyCalendar desktop={false} days={days} selectedDate={date} employees={employees} warnings={warnings}
          inspect={(id) => open({ kind: 'detail', id })} />)}
    </> : <>
      <View style={s.card}>
        <Text style={s.subtitle}>{displayDay(monday)} – {displayDay(sunday)} / {sunday.slice(0, 4)}</Text>
        <View style={s.row}>
          <Action onPress={() => setDate(addDays(date, -7))}>Tuần trước</Action>
          <Action onPress={() => setDate(businessDate())}>Tuần này</Action>
          <Action onPress={() => setDate(addDays(date, 7))}>Tuần sau</Action>
          <input type="date" aria-label="Chọn ngày trong tuần" style={matrixWeb.dateInput} value={date}
            onChange={event => { if (isWorkDate(event.currentTarget.value)) setDate(event.currentTarget.value); }} />
          <Action disabled={loading || mutation.pending} onPress={reload}>Làm mới</Action>
        </View>

      </View>
      <View style={s.row}>
        <Action kind="primary" disabled={!branch.is_active || loading || !current} onPress={() => open({ kind: 'single' })}>Phân lịch</Action>
        <Action disabled={!branch.is_active || loading || !current} onPress={() => open({ kind: 'bulk' })}>Phân lịch hàng loạt</Action>
      </View>
      <View style={s.row}>
        <Action kind={mode === 'shift' ? 'primary' : 'secondary'} onPress={() => setMode('shift')}>Theo ca</Action>
        <Action kind={mode === 'employee' ? 'primary' : 'secondary'} onPress={() => setMode('employee')}>Theo nhân viên</Action>
      </View>
      <View style={w.toolbar}>
        <View style={w.filter}><Field label="Tìm theo tên hoặc mã nhân viên" value={search} onChange={setSearch} /></View>
        <Choices anchored label="Trạng thái lịch" selected={[status]} onSelect={setStatus} options={statusOptions} />
        {employeeFilters}
      </View>
      {current && <>
        {!supplemental.length && !rows.some(row => employeeIds.has(row.employee_id)) && <Text style={s.muted}>Chưa có lịch phù hợp trong tuần.</Text>}
        {mode === 'shift' ? <WeeklyShiftMatrix days={days} today={businessDate(new Date(now))}
          shifts={current.templates} schedules={rows.filter(row => employeeIds.has(row.employee_id))}
          employeeLabel={employeeLabel} canCreate={canCreate} now={now} inspect={id => open({ kind: 'detail', id })}
          assign={(shiftId, day) => setAssignment({ shiftId, date: day })} />
          : !!employees.length && <WeeklyCalendar desktop days={days} selectedDate={date} employees={employees} warnings={warnings}
          inspect={(id) => open({ kind: 'detail', id })} />}
      </>}
      {assignment && <AssignmentPanel role={isAdmin ? 'ADMIN' : 'MANAGER'} branchId={branchId} shiftId={assignment.shiftId}
        date={assignment.date} onClose={() => setAssignment(undefined)}
        onSaved={() => { setAssignment(undefined); setStatus('all'); void refresh(); showResult(branchId, assignment.date, 'Đã cập nhật phân lịch.'); }} />}
    </>}
    {!panel && !!supplemental.length && <View style={s.row}>
      {supplemental.map(row => <SupplementalShiftCard key={row.schedule.id} row={row} employee={employeeLabel(row.schedule.employee_id)} />)}
    </View>}
  </>;
}

function ScheduleWeekPage({ initialDate, initialBranch }: { initialDate: string; initialBranch?: string }) {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 980;
  const [date, setDate] = useState(initialDate);
  const [result, setResult] = useState<{ message: string; branch: string; warning?: string }>();
  return <SchedulingWorkspace title="Lịch làm việc" compact={!desktop} initialBranch={initialBranch}>
    {(scope) => <>
      {result?.branch === scope.branch.id && <>
        <Feedback success={result.message} />
        {!!result.warning && <Text accessibilityRole="alert" style={s.warning}>{result.warning}</Text>}
      </>}
      <WeekWorkspace key={scope.branch.id} {...scope} desktop={desktop} date={date} setDate={(day) => { setResult(undefined); setDate(day); }}
        showResult={(branch, day, message, warning) => {
          setResult({ message, branch, warning });
          setDate(day);
          if (scope.isAdmin && scope.branches.some((item) => item.id === branch)) scope.selectBranch(branch);
        }} />
    </>}
  </SchedulingWorkspace>;
}

export function ScheduleScreen() {
  const params = useLocalSearchParams<{ date?: string; branch?: string }>();
  const date = typeof params.date === 'string' && isWorkDate(params.date) ? params.date : undefined;
  const branch = typeof params.branch === 'string' ? params.branch : undefined;
  return <ScheduleWeekPage key={JSON.stringify([date, branch])} initialDate={date ?? businessDate()} initialBranch={branch} />;
}
