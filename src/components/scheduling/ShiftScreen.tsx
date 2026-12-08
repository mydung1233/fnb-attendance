import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { departmentOptions, listDepartments } from '@/src/phase2/departments';
import type { Branch, Department } from '@/src/phase2/types';
import { shiftDuration } from '@/src/phase3/dates';
import { useSchedulingData, useSchedulingMutation } from '@/src/phase3/hooks';
import { createShift, listShifts, setShiftActive, updateShift } from '@/src/phase3/service';
import type { Shift, ShiftCreateInput } from '@/src/phase3/types';
import { validateShift } from '@/src/phase3/validation';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { Action, Choices, Feedback, Field, SchedulingWorkspace } from './Workspace';

function ShiftEditor({ branch, original, pending, blocked, departments, onSave, onClose }: {
  branch: Branch; original: Shift | null; pending: boolean; blocked: boolean;
  departments: Department[];
  onSave: (draft: ShiftCreateInput) => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState(original?.code ?? '');
  const [name, setName] = useState(original?.name ?? '');
  const [start, setStart] = useState(original?.start_time.slice(0, 5) ?? '08:00');
  const [end, setEnd] = useState(original?.end_time.slice(0, 5) ?? '16:00');
  const [pause, setPause] = useState(String(original?.break_minutes ?? 0));
  const [departmentIds, setDepartmentIds] = useState(original?.department_ids ?? []);
  const [error, setError] = useState('');
  const minutes = shiftDuration(start, end);
  const pauseMinutes = /^\d+$/.test(pause.trim()) ? Number(pause) : NaN;
  const save = () => {
    const input = { branch_id: branch.id, code, name, start_time: start, end_time: end, break_minutes: pauseMinutes, department_ids: departmentIds };
    const problem = validateShift(input);
    if (problem) return setError(problem);
    setError('');
    onSave(input);
  };
  return <View style={s.card}>
    <Text style={s.subtitle}>{original ? 'Chỉnh sửa ca làm' : 'Thêm ca làm'}</Text>
    <Text style={s.body}>Chi nhánh · {branch.name}</Text>
    <Field label="Mã ca" value={code} onChange={setCode} />
    <Field label="Tên ca" value={name} onChange={setName} />
    <Field label="Giờ bắt đầu" value={start} onChange={setStart} placeholder="HH:mm" />
    <Field label="Giờ kết thúc" value={end} onChange={setEnd} placeholder="HH:mm" />
    <Field label="Thời gian nghỉ (phút)" value={pause} onChange={setPause} />
    {!!minutes && <Text style={s.body}>
      {end < start ? 'Ca qua đêm · ' : ''}Tổng {minutes} phút
      {pauseMinutes >= 0 && pauseMinutes < minutes ? ` · Thời lượng làm việc ${minutes - pauseMinutes} phút` : ''}
    </Text>}
    <Choices label="Bộ phận đủ điều kiện" multiple selected={departmentIds}
      options={departmentOptions(departments.filter(item => item.is_active || departmentIds.includes(item.id)))}
      onSelect={id => setDepartmentIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])} />
    <Text style={s.muted}>Để trống để mọi bộ phận đủ điều kiện theo quy tắc chi nhánh.</Text>
    <Feedback error={error} />
    <View style={s.row}>
      <Action kind="primary" disabled={pending || blocked} onPress={save}>Lưu ca làm</Action>
      <Action disabled={pending} onPress={onClose}>Quay lại</Action>
    </View>
  </View>;
}

function ShiftList({ branch, reloadScope }: { branch: Branch; reloadScope: () => Promise<boolean> }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [editor, setEditor] = useState<Shift | null | undefined>();
  const [confirmation, setConfirmation] = useState<Shift>();
  const load = useCallback(() => listShifts(branch.id), [branch.id]);
  const { data, error, refresh, loading } = useSchedulingData(load);
  const departments = useSchedulingData(listDepartments);
  const mutation = useSchedulingMutation(refresh);
  const matches = data?.filter((shift) =>
    (status === 'all' || shift.is_active === (status === 'active')) &&
    (shift.code + ' ' + shift.name).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const open = (shift: Shift | null) => { setEditor(shift); mutation.clear(); };
  async function changeActive(shift: Shift) {
    if (await mutation.submit(() => setShiftActive(shift.id, !shift.is_active), shift.is_active ? 'Đã ngừng hoạt động ca làm.' : 'Đã kích hoạt ca làm.'))
      setConfirmation(undefined);
  }
  return <>
    <Feedback error={mutation.error || error || departments.error} success={mutation.success} loading={loading || mutation.pending} />
    {!!error && <Action disabled={loading || mutation.pending} onPress={() => { void refresh(); void reloadScope(); }}>Th? t?i l?i</Action>}
    {editor !== undefined ? <ShiftEditor branch={branch} original={editor} pending={mutation.pending} blocked={loading || !data || !departments.data} departments={departments.data ?? []}
      onClose={() => { setEditor(undefined); mutation.clear(); }}
      onSave={async (input) => {
        if (await mutation.submit(() => editor ? updateShift({ ...input, id: editor.id }) : createShift(input), 'Đã lưu ca làm.')) setEditor(undefined);
      }} /> : <>
      <View style={s.row}>
        <Action kind="primary" disabled={!branch.is_active || loading || !data} onPress={() => open(null)}>Thêm ca làm</Action>
        <Action disabled={loading || mutation.pending} onPress={() => { void refresh(); void reloadScope(); }}>Làm mới</Action>
      </View>
      <Field label="Tìm theo mã hoặc tên ca" value={search} onChange={setSearch} />
      <Choices label="Trạng thái ca" selected={[status]} onSelect={setStatus} options={[
        { id: 'all', label: 'Tất cả' }, { id: 'active', label: 'Đang hoạt động' }, { id: 'inactive', label: 'Ngừng hoạt động' },
      ]} />
      {!loading && matches?.length === 0 && <Text style={s.muted}>Không tìm thấy ca làm.</Text>}
      {confirmation && <View style={s.card}>
        <Text style={s.subtitle}>Ngừng hoạt động ca {confirmation.code}?</Text>
        <Text style={s.body}>Các lịch đã phân giữ nguyên thông tin ca.</Text>
        <View style={s.row}><Action kind="danger" disabled={mutation.pending || loading || !data} onPress={() => void changeActive(confirmation)}>Xác nhận ngừng hoạt động</Action>
          <Action disabled={mutation.pending} onPress={() => setConfirmation(undefined)}>Quay lại</Action></View>
      </View>}
      {matches?.map((shift) => {
        const start = shift.start_time.slice(0, 5), end = shift.end_time.slice(0, 5);
        const duration = shiftDuration(start, end);
        return <View key={shift.id} style={s.card}>
          <Text style={s.subtitle}>{shift.code} · {shift.name}</Text>
          <Text style={s.body}>{start}–{end}{end < start ? ' · Ca qua đêm' : ''} · Nghỉ {shift.break_minutes} phút</Text>
          {!!shift.department_ids?.length && <Text style={s.muted}>Bộ phận · {shift.department_ids.map(id =>
            departments.data?.find(item => item.id === id)?.name ?? 'Không xác định').join(', ')}</Text>}
          <Text style={s.muted}>Thời lượng làm việc {duration - shift.break_minutes} phút · {shift.is_active ? 'Đang hoạt động' : 'Ngừng hoạt động'}</Text>
          <View style={s.row}>
            <Action disabled={mutation.pending || loading || !!confirmation} onPress={() => open(shift)}>Chỉnh sửa ca làm</Action>
            <Action disabled={mutation.pending || loading || !!confirmation} onPress={() => {
              mutation.clear();
              if (shift.is_active) setConfirmation(shift);
              else void changeActive(shift);
            }}>{shift.is_active ? 'Ngừng hoạt động' : 'Kích hoạt'}</Action>
          </View>
        </View>;
      })}
    </>}
  </>;
}

export function ShiftScreen() {
  return <SchedulingWorkspace title="Quản lý ca làm">
    {({ branch, reloadScope }) => <ShiftList key={branch.id} branch={branch} reloadScope={reloadScope} />}
  </SchedulingWorkspace>;
}
