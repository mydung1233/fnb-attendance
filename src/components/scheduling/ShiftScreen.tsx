import { sortShiftTimes } from '@/src/phase3/grouping';
import { useCallback, useState } from 'react';
import { Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { departmentOptions, listDepartments } from '@/src/phase2/departments';
import type { Branch, Department } from '@/src/phase2/types';
import { shiftDuration } from '@/src/phase3/dates';
import { useSchedulingData, useSchedulingMutation } from '@/src/phase3/hooks';
import { createShift, listShifts, setShiftActive, updateShift } from '@/src/phase3/service';
import type { Shift, ShiftCreateInput } from '@/src/phase3/types';
import { validateShift } from '@/src/phase3/validation';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { Action, branchOption, Choices, Field, SchedulingWorkspace } from './Workspace';
import { Catalog, CatalogDialog } from '@/src/hrm/Catalog';
import { FilterSelect } from './FilterSelect';

import { RequestPicker } from '@/src/phase5/RequestPicker';
import { breakWindow, clockAfter, durationLabel } from '@/src/phase3/shiftBreak';
import { Icon } from '@/src/hrm/UI';
import { theme } from '@/src/styles/theme';

function Toggle({ label, checked, change }: { label: string; checked: boolean; change: (value: boolean) => void }) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }}
    style={[s.row, { minHeight: 40 }]} onPress={() => change(!checked)}>
    <Icon name={checked ? 'checkbox' : 'square-outline'} size={21} color={theme.colors.action} />
    <Text style={s.body}>{label}</Text>
  </Pressable>;
}

function ShiftEditor({ branch, original, pending, blocked, failure, departments, onSave, onClose }: {
  branch: Branch; original: Shift | null; pending: boolean; blocked: boolean; failure: string;
  departments: Department[];
  onSave: (draft: ShiftCreateInput) => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState(original?.code ?? '');
  const [name, setName] = useState(original?.name ?? '');
  const [start, setStart] = useState(original?.start_time.slice(0, 5) ?? '08:00');
  const [end, setEnd] = useState(original?.end_time.slice(0, 5) ?? '16:00');
  const wide = useWindowDimensions().width >= 640 && Platform.OS === 'web';
  const pair = wide ? s.row : { gap: 10 };
  const cell = wide ? s.grow : undefined;
  const [enabled, setEnabled] = useState(!!original?.break_minutes);
  const [legacy, setLegacy] = useState(!!original?.break_minutes && original.break_offset == null);
  const offset = original?.break_offset;
  const [from, setFrom] = useState(offset == null ? '' : clockAfter(start, offset));
  const [to, setTo] = useState(offset == null ? '' : clockAfter(start, offset + (original?.break_minutes ?? 0)));
  const [paid, setPaid] = useState(!!original?.break_paid);
  const [departmentIds, setDepartmentIds] = useState(original?.department_ids ?? []);
  const [error, setError] = useState('');
  const minutes = shiftDuration(start, end);
  const pause = enabled && !legacy ? breakWindow(start, from, to, paid)
    : { break_offset: null, break_minutes: enabled ? original?.break_minutes ?? 0 : 0, break_paid: false };
  const valid = !!minutes && pause.break_minutes >= 0 && pause.break_minutes < minutes &&
    (pause.break_offset == null || (pause.break_minutes > 0 && pause.break_offset + pause.break_minutes <= minutes));
  const save = () => {
    const input = { branch_id: branch.id, code, name, start_time: start, end_time: end, ...pause, department_ids: departmentIds };
    const problem = validateShift(input);
    if (problem) return setError(problem);
    setError('');
    onSave(input);
  };
  return <CatalogDialog title={original ? 'Chỉnh sửa mẫu ca' : 'Thêm mẫu ca'} width={620} close={onClose}
    pending={pending} error={error || failure}
    footer={<Action kind="primary" disabled={pending || blocked} onPress={save}>Lưu</Action>}>
    <Text style={s.body}>Chi nhánh · {branch.name}</Text>
    <View style={pair}>
      <View style={cell}><Field label="Mã ca" value={code} onChange={setCode} /></View>
      <View style={cell}><Field label="Tên ca" value={name} onChange={setName} /></View>
    </View>
    <View style={pair}>
      <View style={cell}><RequestPicker mode="time" label="Giờ bắt đầu" value={start} fallback="08:00" onChange={setStart} /></View>
      <View style={cell}><RequestPicker mode="time" label="Giờ kết thúc" value={end} fallback="16:00" onChange={setEnd} /></View>
    </View>
    <Toggle label="Có nghỉ giữa ca" checked={enabled} change={setEnabled} />
    {enabled && (legacy ? <View style={s.row}>
      <Text style={s.muted}>Giữ mức nghỉ cũ {pause.break_minutes} phút</Text>
      <Action onPress={() => setLegacy(false)}>Chọn khung giờ</Action>
    </View> : <>
      <View style={pair}>
        <View style={cell}><RequestPicker mode="time" label="Giờ bắt đầu nghỉ" value={from} fallback={start || '08:00'} onChange={setFrom} /></View>
        <View style={cell}><RequestPicker mode="time" label="Giờ kết thúc nghỉ" value={to} fallback={from || end || '16:00'} onChange={setTo} /></View>
      </View>
      <Toggle label="Nghỉ có tính công" checked={paid} change={setPaid} />
    </>)}
    {valid && <Text style={[s.strong, { backgroundColor: theme.colors.lightBlue, color: theme.colors.navy, padding: 12, borderRadius: 10 }]}>
      {end < start ? 'Qua đêm · ' : ''}Tổng ca {durationLabel(minutes)}
      {enabled ? ' · Nghỉ ' + durationLabel(pause.break_minutes) : ''}
      {' · Công ' + durationLabel(minutes - (pause.break_paid ? 0 : pause.break_minutes))}
    </Text>}
    <Choices label="Bộ phận đủ điều kiện" multiple selected={departmentIds}
      options={departmentOptions(departments.filter(item => item.is_active || departmentIds.includes(item.id)))}
      onSelect={id => setDepartmentIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])} />
    <Text style={s.muted}>Để trống để mọi bộ phận đủ điều kiện theo quy tắc chi nhánh.</Text>
  </CatalogDialog>;
}

function ShiftList({ branch, reloadScope, scope }: { branch: Branch; reloadScope: () => Promise<boolean>; scope: React.ReactNode }) {
  const [editor, setEditor] = useState<Shift | null | undefined>();
  const [confirmation, setConfirmation] = useState<Shift>();
  const load = useCallback(async () => sortShiftTimes(await listShifts(branch.id)), [branch.id]);
  const { data, error, refresh, loading } = useSchedulingData(load);
  const departments = useSchedulingData(listDepartments);
  const mutation = useSchedulingMutation(refresh);
  const open = (shift: Shift | null) => { setEditor(shift); mutation.clear(); };
  async function changeActive(shift: Shift) {
    if (await mutation.submit(() => setShiftActive(shift.id, !shift.is_active), shift.is_active ? 'Đã ngừng hoạt động ca làm.' : 'Đã kích hoạt ca làm.'))
      setConfirmation(undefined);
  }
  return <Catalog title="Mẫu ca" scope={scope} columns={['Tên ca', 'Giờ bắt đầu', 'Giờ kết thúc', 'Giờ công']}
    weights={[2.1, 1.24, 1.4, 1.2]} loading={loading} pending={mutation.pending}
    error={error || departments.error || (!confirmation && editor === undefined ? mutation.error : '')}
    success={mutation.success} add={() => open(null)} addDisabled={!branch.is_active || loading || !data}
    refresh={() => { void refresh(); void reloadScope(); void departments.refresh(); }}
    rows={(data ?? []).map(shift => {
      const start = shift.start_time.slice(0, 5), end = shift.end_time.slice(0, 5);
      const finish = end + (end < start ? ' +1 ngày' : '');
      const duration = durationLabel(shiftDuration(start, end) - (shift.break_paid ? 0 : shift.break_minutes));
      return {
        id: shift.id, name: shift.name, active: shift.is_active, searchText: shift.code + ' ' + shift.name,
        detail: shift.code + ' · ' + start + '–' + finish + ' · ' + duration,
        cells: [shift.name, start, finish, duration], edit: () => open(shift),
        toggle: () => {
          mutation.clear();
          if (shift.is_active) setConfirmation(shift);
          else void changeActive(shift);
        },
      };
    })}>
    {editor !== undefined && <ShiftEditor failure={mutation.error || departments.error} branch={branch} original={editor} pending={mutation.pending} blocked={loading || !data || !departments.data} departments={departments.data ?? []}
      onClose={() => { setEditor(undefined); mutation.clear(); }}
      onSave={async (input) => {
        if (await mutation.submit(() => editor ? updateShift({ ...input, id: editor.id }) : createShift(input), 'Đã lưu ca làm.')) setEditor(undefined);
      }} />}
    {confirmation && <CatalogDialog title={'Ngừng hoạt động ca ' + confirmation.code + '?'}
      close={() => { setConfirmation(undefined); mutation.clear(); }} pending={mutation.pending} error={mutation.error}
      footer={<Action kind="danger" disabled={mutation.pending || loading || !data} onPress={() => void changeActive(confirmation)}>Xác nhận ngừng</Action>}>
      <Text style={s.body}>Các lịch đã phân giữ nguyên thông tin ca.</Text>
    </CatalogDialog>}
  </Catalog>;
}

export function ShiftScreen() {
  return <SchedulingWorkspace title="Mẫu ca" catalog>
    {({ branch, branches, isAdmin, selectBranch, reloadScope }) => <ShiftList key={branch.id} branch={branch} reloadScope={reloadScope}
      scope={isAdmin ? <FilterSelect label="Chi nhánh" options={branches.map(branchOption)} value={branch.id} onChange={selectBranch} />
        : <Text style={s.body}>{branch.name}</Text>} />}
  </SchedulingWorkspace>;
}
