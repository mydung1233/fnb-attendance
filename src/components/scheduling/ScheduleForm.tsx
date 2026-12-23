import { breakLabel } from '@/src/phase3/shiftBreak';
import { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { departmentAllows, departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import type { Branch } from '@/src/phase2/types';
import { formatClock, formatInstant, isWorkDate, shiftInterval } from '@/src/phase3/dates';
import { weekly as w } from '@/src/styles/weeklySchedule.styles';
import { sortShiftTimes, templateGroupKey } from '@/src/phase3/grouping';
import { useSchedulingData } from '@/src/phase3/hooks';
import { listShifts, schedulingEmployees } from '@/src/phase3/service';
import type { BulkScheduleEntry, WorkSchedule, WorkScheduleCreateInput } from '@/src/phase3/types';
import { buildBulkEntries, refreshesSnapshot, validateSchedule } from '@/src/phase3/validation';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { Snapshot } from './Snapshot';
import { Action, branchOption, Choices, Feedback, Field } from './Workspace';

export type ScheduleSubmission =
  | { kind: 'single'; input: WorkScheduleCreateInput; confirmedTemplate?: string; expectedShiftVersion?: string }
  | { kind: 'bulk'; branchId: string; shiftId: string; entries: BulkScheduleEntry[]; expectedShiftVersion?: string }
  | { kind: 'edit'; id: string; input: WorkScheduleCreateInput };

export function ScheduleForm({ original, initialShiftId, initialEmployeeId, initialDate, weekDays, branch, branches, isAdmin, bulk, pending, blocked, employeeLabel, onSubmit, onClose }: {
  original?: WorkSchedule; initialShiftId?: string; initialEmployeeId?: string; initialDate: string; weekDays: string[]; branch: Branch; branches: Branch[]; isAdmin: boolean;
  bulk: boolean; pending: boolean; blocked: boolean; employeeLabel: (id: string) => string;
  onSubmit: (submission: ScheduleSubmission, employeeLabel: (id: string) => string) => void; onClose: () => void;
}) {
  const [branchId, setBranchId] = useState(original?.branch_id ?? branch.id);
  const [selected, setSelected] = useState<string[]>(original ? [original.employee_id] : initialEmployeeId ? [initialEmployeeId] : []);
  const [department, setDepartment] = useState('');
  const [shiftId, setShiftId] = useState(original?.shift_id ?? initialShiftId ?? '');
  const [date, setDate] = useState(original?.work_date ?? initialDate);
  const [dates, setDates] = useState([initialDate]);
  const [extraDate, setExtraDate] = useState('');
  const [note, setNote] = useState(original?.note ?? '');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const targetBranch = branches.find(({ id }) => id === branchId);

  const load = useCallback(async () => {
    const [shifts, directory, departments] = await Promise.all([listShifts(branchId, true), schedulingEmployees(branchId), listDepartments()]);
    return { branchId, shifts, eligible: directory.eligible, departments };
  }, [branchId]);
  const lookup = useSchedulingData(load);
  const options = targetBranch?.is_active && lookup.data?.branchId === branchId ? lookup.data : undefined;
  const shift = options?.shifts.find(({ id }) => id === shiftId);
  const departmentEligible = options?.eligible.filter(row => departmentAllows(shift?.department_ids, row.department_id, options.departments));
  const employeeOptions = departmentEligible?.filter(row => matchesDepartment(department, row.department_id)
    || selected.includes(row.user_id)).map((row) => ({
    id: row.user_id, label: [row.full_name ?? row.employee_code, row.employee_code, row.department_name].filter(Boolean).join(' · '),
  })) ?? [];
  const label = (id: string) => employeeOptions.find((item) => item.id === id)?.label ?? employeeLabel(id);
  if (original && branchId === original.branch_id && !employeeOptions.some(({ id }) => id === original.employee_id))
    employeeOptions.push({ id: original.employee_id, label: employeeLabel(original.employee_id) });
  const choices = options?.shifts.map((row) => ({
    id: row.id, start_time: row.start_time, end_time: row.end_time, label: `${row.code} · ${row.name} · ${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)}`,
  })) ?? [];
  if (original && branchId === original.branch_id && !choices.some(({ id }) => id === original.shift_id))
    choices.push({ id: original.shift_id, start_time: formatClock(original.scheduled_start_at), end_time: formatClock(original.scheduled_end_at), label: `${original.shift_code_snapshot} · Ca hiện tại (ảnh chụp)` });

  const shiftOptions = sortShiftTimes(choices);
  const input = { branch_id: branchId, shift_id: shiftId, employee_id: selected[0] ?? '', work_date: date, note };
  const changesSnapshot = !original || refreshesSnapshot(input, original);
  const changesAssignment = changesSnapshot || input.employee_id !== original?.employee_id;
  const toggle = (values: string[], value: string) => values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
  const previewDate = bulk ? [...dates].sort()[0] : date;
  const preview = shift && previewDate && isWorkDate(previewDate) ? shiftInterval(previewDate, shift.start_time, shift.end_time) : undefined;
  let entries: BulkScheduleEntry[] = [];
  let bulkError = '';
  if (bulk) {
    try { entries = buildBulkEntries(selected, dates, note); }
    catch (failure) { bulkError = failure instanceof Error ? failure.message : 'Dữ liệu không hợp lệ.'; }
  }

  function save() {
    if (blocked || pending) return;
    if (changesAssignment && (!options || selected.some((id) => !options.eligible.some((row) => row.user_id === id)))) {
      setError('Chọn nhân viên đang được phân công tại chi nhánh hoạt động.');
      return;
    }
    if (changesAssignment && selected.some(id => !departmentEligible?.some(row => row.user_id === id))) {
      setError('Bộ phận của nhân viên không đủ điều kiện cho ca đã chọn.');
      return;
    }
    if (bulk && bulkError) { setError(bulkError); return; }
    const problem = bulk ? entries.map((entry) => validateSchedule({ ...input, ...entry }, shift)).find(Boolean) :
      validateSchedule(input, shift, original);
    if (problem) { setError(problem); return; }
    setError('');
    if ((bulk || initialShiftId || (original && changesSnapshot)) && !confirming) { setConfirming(true); return; }
    const submission: ScheduleSubmission = bulk ? { kind: 'bulk', branchId, shiftId, entries, expectedShiftVersion: shift?.updated_at } :
      original ? { kind: 'edit', id: original.id, input } :
        { kind: 'single', input, confirmedTemplate: initialShiftId && shift ? templateGroupKey(shift, date) : undefined, expectedShiftVersion: shift?.updated_at };
    onSubmit(submission, label);
  }

  const title = bulk ? 'Phân lịch hàng loạt' : original ? 'Chỉnh sửa lịch' : 'Phân lịch';
  if (confirming) return <View style={s.card}>
    <Text style={s.subtitle}>{bulk ? `Xác nhận phân ${entries.length} lịch` : initialShiftId ? 'Xác nhận khung giờ phân lịch' : 'Xác nhận tính lại thông tin ca'}</Text>
    {bulk && shift && <Text style={w.groupTitle}>{targetBranch?.name} · {shift.name} · {shift.start_time.slice(0, 5)} – {shift.end_time.slice(0, 5)}</Text>}
    {bulk ? <ScrollView style={s.list} nestedScrollEnabled>
      {entries.map((entry) => <Text key={entry.employee_id + entry.work_date} style={s.body}>{label(entry.employee_id)} · {entry.work_date}</Text>)}
    </ScrollView> : initialShiftId ? shift && preview && <View style={s.schedule}>
      <Text style={s.strong}>{shift.code} · {shift.name} · {targetBranch?.name}</Text>
      <Text style={s.body}>{formatInstant(new Date(preview.startAt).toISOString())} – {formatInstant(new Date(preview.endAt).toISOString())}</Text>
      <Text style={s.body}>{shift.break_minutes ? breakLabel(shift) + ' · ' : ''}{label(input.employee_id)}</Text>
      <Text style={s.muted}>Lịch mới dùng mẫu ca hiện hành.</Text>
    </View> : <Text style={s.body}>Thay đổi ca, chi nhánh hoặc ngày sẽ cập nhật giờ làm và ảnh chụp theo mẫu ca hiện tại.</Text>}
    <Feedback error={error} />
    <View style={[s.row, bulk && w.formActions]}>
      <Action kind="primary" disabled={pending || blocked || (changesAssignment && lookup.loading)} onPress={save}>Xác nhận</Action>
      <Action disabled={pending} onPress={() => setConfirming(false)}>Quay lại biểu mẫu</Action>
    </View>
  </View>;

  return (
    <View style={bulk ? w.bulk : s.card}>
      <Text style={s.subtitle}>{title}</Text>
      <View style={bulk ? w.formGrid : w.stack}>
        <View style={bulk ? [s.card, w.formColumn] : w.stack}>
          {bulk && <Text style={w.groupTitle}>Chi nhánh và nhân viên</Text>}
          {isAdmin ? (
            <Choices
              label="Chi nhánh phân lịch"
              options={branches.filter(item => item.is_active || item.id === original?.branch_id).map(branchOption)}
              selected={[branchId]}
              onSelect={id => {
                if (id !== branchId) {
                  setBranchId(id);
                  setShiftId('');
                  setSelected([]);
                }
              }}
            />
          ) : (
            <Text style={s.body}>Chi nhánh · {branch.name}</Text>
          )}
          <Feedback error={lookup.error || error} loading={lookup.loading} />
          {(!!lookup.error || !!initialShiftId) && (
            <Action disabled={lookup.loading || pending} onPress={() => void lookup.refresh()}>
              Tải lại lựa chọn
            </Action>
          )}
          <Choices
            label="Bộ phận"
            options={departmentFilters(options?.departments ?? [])}
            selected={[department]}
            onSelect={setDepartment}
          />
          <Choices
            label={bulk ? 'Nhân viên được phân lịch' : 'Nhân viên'}
            options={employeeOptions}
            selected={selected}
            onSelect={id => setSelected(value => (bulk ? toggle(value, id) : [id]))}
            searchable
            multiple={bulk}
          />
        </View>
        <View style={bulk ? [s.card, w.formColumn] : w.stack}>
          {bulk && <Text style={w.groupTitle}>Mẫu ca và ngày làm việc</Text>}
          <Choices label="Ca làm" options={shiftOptions} selected={[shiftId]} onSelect={setShiftId} />
          {bulk ? (
            <>
              <Text style={s.strong}>Ngày làm việc</Text>
              <View style={s.row}>
                {[...new Set([...weekDays, ...dates])].sort().map(day => (
                  <Action
                    key={day}
                    kind={dates.includes(day) ? 'primary' : 'secondary'}
                    onPress={() => setDates(value => toggle(value, day))}
                  >
                    {day}
                  </Action>
                ))}
              </View>
              <View style={w.extraDate}>
                <View style={{ flex: 1 }}>
                  <Field label="Ngày khác" value={extraDate} onChange={setExtraDate} placeholder="YYYY-MM-DD" />
                </View>
                <Action
                  onPress={() => {
                    if (!isWorkDate(extraDate)) return setError('Nhập ngày theo định dạng YYYY-MM-DD.');
                    setDates([...new Set([...dates, extraDate])]);
                    setExtraDate('');
                    setError('');
                  }}
                >
                  Thêm ngày
                </Action>
              </View>
              <Text style={s.body}>
                {selected.length} nhân viên × {dates.length} ngày · {selected.length * dates.length}/200 lịch
              </Text>
            </>
          ) : (
            <Field label="Ngày làm việc" value={date} onChange={setDate} placeholder="YYYY-MM-DD" />
          )}
          {original && !changesSnapshot ? (
            <Snapshot row={original} />
          ) : (
            shift && (
              <Text style={s.body}>
                {initialShiftId ? 'Mẫu ca hiện hành · ' : ''}
                {shift.name} · {shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}{shift.break_minutes ? ' · ' + breakLabel(shift) : ''}
                {preview && preview.endDate !== previewDate ? ` · Ca qua đêm, kết thúc ngày ${preview.endDate}` : ''}
              </Text>
            )
          )}
        </View>
      </View>
      <Field label="Ghi chú (tối đa 500 ký tự)" value={note} onChange={setNote} multiline />
      <View style={[s.row, bulk && w.formActions]}>
        <Action kind="primary" disabled={pending || blocked || (changesAssignment && lookup.loading)} onPress={save}>
          {bulk ? 'Xem trước' : 'Lưu lịch'}
        </Action>
        <Action disabled={pending} onPress={onClose}>
          Quay lại
        </Action>
      </View>
    </View>
  );
}
