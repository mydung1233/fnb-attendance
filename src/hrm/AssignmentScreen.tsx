import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { departmentAllows, departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import { ProtectedScreen } from '@/src/phase2/access';
import type { AppRole } from '@/src/auth/rbac';
import { Action, Choices, Feedback, Field } from '@/src/components/scheduling/Workspace';
import { addDays, formatClock, isWorkDate, shiftInterval } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock, useSchedulingMutation } from '@/src/phase3/hooks';
import { listSchedules, listShifts, managementBranches, protectedScheduleIds, saveScheduleCell, schedulingEmployees } from '@/src/phase3/service';
import { canEditSchedule } from '@/src/phase3/validation';
import { hrm as s } from '@/src/styles/hrm.styles';
import { weekly } from '@/src/styles/weeklySchedule.styles';
import { Avatar, HrmPage, Icon } from './UI';

type AssignmentProps = {
  role: AppRole; branchId: string; shiftId: string; date: string;
  onSaved?: () => void; onClose?: () => void;
};

function Assignment({ role, branchId, shiftId, date, onSaved, onClose }: AssignmentProps) {
  const [edits, setEdits] = useState<{ version: string; ids: Set<string> }>();
  const [filter, setFilter] = useState('');
  const [department, setDepartment] = useState('');
  const [employment, setEmployment] = useState('');
  const [confirmation, setConfirmation] = useState(false);
  const now = useScheduleClock();
  const load = useCallback(async () => {
    const branch = (await managementBranches(role)).find(item => item.id === branchId && item.is_active);
    if (!branch) return null;
    const [shifts, directory, existing, departments] = await Promise.all([
      listShifts(branchId, true), schedulingEmployees(branchId, date),
      listSchedules({ start: addDays(date, -1), end: addDays(date, 1), status: 'SCHEDULED' }), listDepartments(),
    ]);
    const shift = shifts.find(item => item.id === shiftId);
    if (!shift) return null;
    const window = shiftInterval(date, shift.start_time, shift.end_time);
    const cell = existing.filter(row => row.branch_id === branchId && row.shift_id === shiftId && row.work_date === date);
    const protectedIds = await protectedScheduleIds(cell.map(row => row.id));
    const assigned = new Map(cell.map(row => [row.employee_id, row]));
    const busy = new Set(existing.filter(row => Date.parse(row.scheduled_start_at) < window.endAt
      && Date.parse(row.scheduled_end_at) > window.startAt).map(row => row.employee_id));
    const candidates = directory.eligible.filter(item => item.role !== 'ADMIN' && item.start_date <= date);
    const candidateIds = new Set(candidates.map(item => item.user_id));
    const eligible = new Set(candidates.filter(item => departmentAllows(shift.department_ids, item.department_id, departments)).map(item => item.user_id));
    const employees = directory.employees.filter(item => candidateIds.has(item.user_id) || assigned.has(item.user_id));
    const missing = [...assigned.keys()].filter(id => !employees.some(employee => employee.user_id === id));
    const version = JSON.stringify([shift.updated_at, cell.map(row => [row.id, row.updated_at]).sort()]);
    return { branch, shift, assigned, busy, window, employees, eligible, protectedIds, cell, missing, version, departments };
  }, [role, branchId, shiftId, date]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const mutation = useSchedulingMutation(refresh);
  const version = data?.version ?? '';
  const stale = !!edits && !!data && edits.version !== version;
  const selected = !stale && edits ? edits.ids : new Set(data?.assigned.keys());
  const closed = !data || now >= data.window.startAt;
  const protectedRow = (id: string) => {
    const row = data?.assigned.get(id);
    return !!row && (!canEditSchedule(row, now) || !!row.assignment_request_id || data?.protectedIds.has(row.id));
  };
  const canToggle = (id: string) => !closed && (data?.assigned.has(id) ? !protectedRow(id) : !!data?.eligible.has(id) && !data.busy.has(id));
  const visible = data?.employees.filter(item => matchesDepartment(department, item.department_id) && (!employment || item.employment_type === employment)
    && [item.full_name, item.employee_code].join(' ').toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())) ?? [];
  const selectable = visible.filter(item => !data?.assigned.has(item.user_id) && canToggle(item.user_id))
    .map(item => item.user_id);
  const allChecked = !!selectable.length && selectable.every(id => selected.has(id));
  const add = [...selected].filter(id => !data?.assigned.has(id));
  const remove = data?.cell.filter(row => !selected.has(row.employee_id)) ?? [];
  const changeCount = add.length + remove.length;
  const ready = !closed && !loading && !stale && changeCount > 0 && changeCount <= 200
    && add.every(canToggle) && remove.every(row => canToggle(row.employee_id));

  function toggle(ids: string[], check: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (check) next.add(id); else next.delete(id);
    }
    setEdits({ version, ids: next });
    setConfirmation(false);
  }

  async function update() {
    if (!ready || !data || mutation.pending) return;
    if (remove.length && !confirmation) { setConfirmation(true); return; }
    if (await mutation.submit(() => saveScheduleCell(branchId, data.shift, date, data.cell, add, remove.map(row => row.id)),
      'Đã cập nhật phân lịch.', id => data.employees.find(item => item.user_id === id)?.full_name || 'Nhân viên')) {
      setEdits(undefined);
      setConfirmation(false);
      onSaved?.();
    }
  }

  const content = <>
    <Feedback loading={loading || mutation.pending} error={error || mutation.error} success={mutation.success} />
    {!!error && <Action onPress={() => void refresh()}>Thử tải lại</Action>}
    {!loading && !error && !data && <Text style={s.muted}>Ca hoặc chi nhánh không khả dụng.</Text>}
    {data && <>
      <View style={s.card}><Text style={s.title}>{data.shift.name}</Text>
        <Text style={s.text}>{date.split('-').reverse().join('/')} · {data.shift.start_time.slice(0, 5)}–{data.shift.end_time.slice(0, 5)}
          {data.shift.end_time < data.shift.start_time ? ' (+1)' : ''} · {data.branch.name}</Text>
        <Text style={s.muted}>{data.cell.length} lịch hiện tại</Text>
        {closed && <Text style={s.warning}>Ca đã bắt đầu.</Text>}
        {stale && <Action onPress={() => { setEdits(undefined); setConfirmation(false); }}>Dùng danh sách mới nhất</Action>}
      </View>
      <View style={s.card}>
        <Field label="Tìm theo tên hoặc mã" onChange={setFilter} value={filter} />
        <Choices label="Bộ phận" options={departmentFilters(data.departments)} selected={[department]} onSelect={setDepartment} />
        <Choices label="Loại hình làm việc" options={[{ id: '', label: 'Tất cả' }, { id: 'FULL_TIME', label: 'Toàn thời gian' }, { id: 'PART_TIME', label: 'Bán thời gian' }]}
          selected={[employment]} onSelect={setEmployment} />
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: allChecked, disabled: !selectable.length || mutation.pending }}
          disabled={!selectable.length || mutation.pending} style={s.clickable} onPress={() => toggle(selectable, !allChecked)}>
          <Icon name={allChecked ? 'checkbox' : 'square-outline'} /><Text style={s.text}>Chọn tất cả nhân viên đủ điều kiện chưa có ca này</Text>
        </Pressable>
      </View>
      {!visible.length && (data.employees.length === 0 ? <View style={s.card}>
        <Text style={s.subtitle}>Chưa có nhân viên được phân công tại {data.branch.name}</Text>
        <Text style={s.muted}>Chỉ những nhân viên đang hoạt động, không phải Quản trị viên, đã được phân công vào chi nhánh này (ngày phân công và ngày bắt đầu làm ≤ {date.split('-').reverse().join('/')}) mới xuất hiện tại đây.</Text>
        {role === 'ADMIN' && <Action onPress={() => { onClose?.(); router.push('/employees'); }}>Quản lý &amp; phân công nhân viên</Action>}
      </View> : <Text style={s.muted}>Không có nhân viên phù hợp.</Text>)}
      {visible.map(employee => {
        const id = employee.user_id;
        const name = employee.full_name || employee.employee_code;
        const assigned = data.assigned.get(id);
        const checked = selected.has(id);
        const disabled = !canToggle(id) || mutation.pending;
        return <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} disabled={disabled}
          style={[s.card, s.clickable]} onPress={() => toggle([id], !checked)}>
          <Avatar name={name} /><View style={s.grow}><Text style={s.subtitle}>{name}</Text>
            <Text style={s.muted}>{employee.employee_code} · {employee.department_name ?? 'Chưa phân bộ phận'} · {employee.branch_name ?? data.branch.name} · {employee.employment_type === 'FULL_TIME' ? 'Toàn thời gian' : 'Bán thời gian'}</Text>
            {assigned ? <Text style={s.success}>{protectedRow(id) ? 'Đã phân ca · Được bảo vệ' : 'Đã phân ca'} · {formatClock(assigned.scheduled_start_at)}–{formatClock(assigned.scheduled_end_at)}</Text>
              : !data.eligible.has(id) ? <Text style={s.warning}>Bộ phận không phù hợp với ca</Text> : data.busy.has(id) && <Text style={s.warning}>Trùng giờ làm việc</Text>}
          </View><Icon name={checked ? 'checkbox' : 'square-outline'} />
        </Pressable>;
      })}
      {!!data.missing.length && <Text style={s.muted}>{data.missing.length} nhân viên ngoài danh bạ hiện tại được giữ nguyên.</Text>}
    </>}
  </>;
  return <KeyboardAvoidingView style={s.shell} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    {onClose ? <>
      <View style={[weekly.panelHeader, s.row]}><Text accessibilityRole="header" style={[s.subtitle, s.grow]}>Phân nhân viên vào ca</Text>
        <Action disabled={mutation.pending} onPress={onClose}>Đóng</Action></View>
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">{content}</ScrollView>
    </> : <HrmPage title="Phân nhân viên vào ca">{content}</HrmPage>}
    <SafeAreaView edges={['bottom']} style={s.footer}>
      <Text style={s.muted}>{selected.size} nhân viên được chọn · Thêm {add.length} · Bỏ {remove.length}</Text>
      {changeCount > 200 && <Text style={s.warning}>Cập nhật tối đa 200 thay đổi mỗi lần.</Text>}
      {confirmation && <Text style={s.warning}>Xác nhận bỏ phân ca cho {remove.length} nhân viên đã bỏ chọn.</Text>}
      <Action kind="primary" disabled={!ready || mutation.pending} onPress={() => void update()}>{confirmation ? 'Xác nhận cập nhật' : 'Cập nhật'}</Action>
      {!onClose && !!mutation.success && <Action onPress={() => router.dismissTo('/schedules')}>Về lịch làm việc</Action>}
    </SafeAreaView>
  </KeyboardAvoidingView>;
}

export function AssignmentPanel(props: AssignmentProps & { onClose: () => void }) {
  return <Modal visible transparent animationType="fade" onRequestClose={props.onClose}>
    <View style={weekly.backdrop}><View accessibilityViewIsModal style={weekly.panel}><Assignment {...props} /></View></View>
  </Modal>;
}

export default function AssignmentScreen() {
  const { profile } = useSession();
  const { branch, shift, date } = useLocalSearchParams<{ branch: string; shift: string; date: string }>();
  return <ProtectedScreen roles={['ADMIN', 'MANAGER']}>{profile && typeof branch === 'string' && typeof shift === 'string'
    && typeof date === 'string' && isWorkDate(date) ? <Assignment key={[branch, shift, date].join(':')} role={profile.role}
      branchId={branch} shiftId={shift} date={date} /> : <HrmPage title="Phân nhân viên"><Feedback error="Thiếu thông tin ca làm." /></HrmPage>}</ProtectedScreen>;
}
