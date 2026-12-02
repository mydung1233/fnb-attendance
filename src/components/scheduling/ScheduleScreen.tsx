import { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import type { Branch } from '@/src/phase2/types';
import { addDays, businessDate, formatInstant, weekStart } from '@/src/phase3/dates';
import { useSchedulingData, useSchedulingMutation } from '@/src/phase3/hooks';
import { bulkCreateSchedules, cancelSchedule, createSchedule, listSchedules, listValidity, schedulingEmployees, updateSchedule } from '@/src/phase3/service';
import type { ScheduleValidityWarning, WorkSchedule, WorkScheduleStatus } from '@/src/phase3/types';
import { canEditSchedule, validateReason } from '@/src/phase3/validation';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { ScheduleForm, type ScheduleSubmission } from './ScheduleForm';
import { Snapshot } from './Snapshot';
import { Action, Choices, Feedback, Field, SchedulingWorkspace } from './Workspace';

const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const displayDay = (day: string) => day.slice(8) + '/' + day.slice(5, 7);

type CalendarEmployee = { id: string; label: string; days: Map<string, WorkSchedule[]> };

function WeeklyCalendar({ days, selectedDate, employees, warnings, inspect }: {
  days: string[]; selectedDate: string; employees: CalendarEmployee[];
  warnings: Map<string, ScheduleValidityWarning>; inspect: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 900;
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
    {daily.map((employee) => <View key={employee.id} style={s.card}>
      <Text style={s.subtitle}>{employee.label}</Text>{cards(employee.days.get(selectedDate))}
    </View>)}
  </>;
}

function ScheduleDetails({ row, branch, employee, actor, warning, pending, allowActions, onEdit, onCancel, onClose }: {
  row: WorkSchedule; branch: Branch; employee: string; actor: string; warning?: ScheduleValidityWarning;
  pending: boolean; allowActions: boolean; onEdit: () => void; onCancel: (reason: string) => void; onClose: () => void;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  return <View style={s.card}>
    <Text style={s.subtitle}>{cancelling ? 'Xác nhận hủy lịch' : 'Chi tiết lịch'}</Text>
    <Text style={s.body}>{employee} · {branch.name} · {row.work_date}</Text>
    <Snapshot row={row} warning={warning} />
    <Text style={s.body}>Ghi chú · {row.note || 'Không có'}</Text>
    {!!row.cancelled_at && <Text style={s.body}>Đã hủy lúc {formatInstant(row.cancelled_at)} · {actor}{'\n'}Lý do · {row.cancel_reason}</Text>}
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

type Panel = { kind: 'single' | 'bulk' } | { kind: 'detail'; id: string } | { kind: 'edit'; original: WorkSchedule };

function useWeekData(branchId: string, monday: string, sunday: string, status: string) {
  const load = useCallback(async () => {
    const [rows, directory, validity] = await Promise.all([
      listSchedules({ start: monday, end: sunday, branchId, status: status === 'all' ? undefined : status as WorkScheduleStatus }),
      schedulingEmployees(branchId), listValidity(),
    ]);
    return { rows, directory, validity, monday, status };
  }, [branchId, monday, sunday, status]);
  return useSchedulingData(load);
}

function WeekWorkspace({ branch, branches, isAdmin, reloadScope, date, setDate, showResult }: {
  branch: Branch; branches: Branch[]; isAdmin: boolean; reloadScope: () => Promise<boolean>;
  date: string; setDate: (date: string) => void; showResult: (branch: string, date: string, message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [panel, setPanel] = useState<Panel>();
  const branchId = branch.id;
  const monday = weekStart(date);
  const sunday = addDays(monday, 6);
  const days = weekdays.map((_, index) => addDays(monday, index));
  const { data, error, loading, refresh } = useWeekData(branchId, monday, sunday, status);
  const current = data?.monday === monday && data.status === status ? data : undefined;
  const mutation = useSchedulingMutation(refresh);
  const warnings = new Map<string, ScheduleValidityWarning>();
  for (const row of current?.validity ?? []) if (row.validity_warning) warnings.set(row.schedule_id, row.validity_warning);
  const directory = new Map(current?.directory.employees.map((employee) => [employee.user_id, employee]));
  const employeeLabel = (id: string) => {
    const employee = directory.get(id);
    return employee ? [employee.full_name, employee.employee_code].filter(Boolean).join(' · ') : id;
  };
  const employeeDays = new Map<string, CalendarEmployee>();
  for (const employee of current?.directory.eligible ?? []) {
    employeeDays.set(employee.user_id, { id: employee.user_id, label: employeeLabel(employee.user_id), days: new Map() });
  }
  for (const row of current?.rows ?? []) {
    const employee = employeeDays.get(row.employee_id) ?? { id: row.employee_id, label: employeeLabel(row.employee_id), days: new Map() };
    const schedules = employee.days.get(row.work_date) ?? [];
    schedules.push(row);
    employee.days.set(row.work_date, schedules);
    employeeDays.set(employee.id, employee);
  }
  const employees = [...employeeDays.values()]
    .filter((item) => item.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  const selected = panel?.kind === 'detail' ? current?.rows.find(({ id }) => id === panel.id) : undefined;
  const original = panel?.kind === 'edit' ? panel.original : undefined;
  const originalChanged = !!original && !current?.rows.some((row) => row.id === original.id && row.updated_at === original.updated_at);

  function open(next?: Panel) { setPanel(next); mutation.clear(); }

  async function submit(submission: ScheduleSubmission, label: (id: string) => string) {
    const message = submission.kind === 'bulk' ? `Đã phân ${submission.entries.length} lịch.` : 'Đã lưu lịch.';
    const success = await mutation.submit(async () => {
      switch (submission.kind) {
        case 'single': await createSchedule(submission.input); break;
        case 'edit': await updateSchedule({ ...submission.input, id: submission.id }); break;
        case 'bulk': await bulkCreateSchedules(submission.branchId, submission.shiftId, submission.entries); break;
      }
    }, message, label);
    if (!success) return;
    setPanel(undefined);
    setStatus('all');
    mutation.clear();
    if (submission.kind === 'bulk') showResult(submission.branchId, submission.entries[0].work_date, message);
    else showResult(submission.input.branch_id, submission.input.work_date, message);
  }

  return <>
    <Feedback error={mutation.error || error} success={mutation.success} loading={loading || mutation.pending} />
    {!!error && <Action disabled={mutation.pending || loading} onPress={() => { void refresh(); void reloadScope(); }}>Thử tải lại</Action>}
    {panel ? panel.kind === 'detail' ? selected ?
      <ScheduleDetails key={selected.id + selected.updated_at} row={selected} branch={branch} employee={employeeLabel(selected.employee_id)}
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
      <ScheduleForm original={original} initialDate={date} weekDays={days} branch={branch} branches={branches} isAdmin={isAdmin}
        employeeLabel={employeeLabel} bulk={panel.kind === 'bulk'} pending={mutation.pending}
        blocked={loading || !current || originalChanged} onSubmit={(submission, label) => void submit(submission, label)} onClose={() => open()} />
    </> : <>
      <View style={s.card}>
        <Text style={s.subtitle}>{monday} – {sunday}</Text>
        <View style={s.row}>
          <Action onPress={() => setDate(addDays(date, -7))}>Tuần trước</Action>
          <Action onPress={() => setDate(businessDate())}>Tuần này</Action>
          <Action onPress={() => setDate(addDays(date, 7))}>Tuần sau</Action>
          <Action disabled={loading || mutation.pending} onPress={() => { void refresh(); void reloadScope(); }}>Làm mới</Action>
        </View>
        <View style={s.row}>{days.map((day, index) =>
          <Action key={day} kind={date === day ? 'primary' : 'secondary'} onPress={() => setDate(day)}>{weekdays[index] + ' ' + displayDay(day)}</Action>)}</View>
      </View>
      <View style={s.row}>
        <Action kind="primary" disabled={!branch.is_active || loading || !current} onPress={() => open({ kind: 'single' })}>Phân lịch</Action>
        <Action disabled={!branch.is_active || loading || !current} onPress={() => open({ kind: 'bulk' })}>Phân lịch hàng loạt</Action>
      </View>
      <Field label="Tìm theo tên hoặc mã nhân viên" value={search} onChange={setSearch} />
      <Choices label="Trạng thái lịch" selected={[status]} onSelect={setStatus} options={[
        { id: 'all', label: 'Tất cả' }, { id: 'SCHEDULED', label: 'Đã phân lịch' }, { id: 'CANCELLED', label: 'Đã hủy' },
      ]} />
      {current && <>
        {!current.rows.some((row) => employees.some(({ id }) => id === row.employee_id)) && <Text style={s.muted}>Chưa có lịch phù hợp trong tuần.</Text>}
        {!!employees.length && <WeeklyCalendar days={days} selectedDate={date} employees={employees} warnings={warnings}
          inspect={(id) => open({ kind: 'detail', id })} />}
      </>}
    </>}
  </>;
}

export function ScheduleScreen() {
  const [date, setDate] = useState(businessDate);
  const [result, setResult] = useState<{ message: string; branch: string }>();
  return <SchedulingWorkspace title="Lịch làm việc">
    {(scope) => <>
      {result?.branch === scope.branch.id && <Feedback success={result.message} />}
      <WeekWorkspace key={scope.branch.id} {...scope} date={date} setDate={(day) => { setResult(undefined); setDate(day); }}
        showResult={(branch, day, message) => {
          setResult({ message, branch });
          setDate(day);
          if (scope.isAdmin && scope.branches.some((item) => item.id === branch)) scope.selectBranch(branch);
        }} />
    </>}
  </SchedulingWorkspace>;
}
