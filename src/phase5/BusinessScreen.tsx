import { useCallback, useState, type ReactNode } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { ProtectedScreen } from '@/src/phase2/access';
import { businessDate, formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock, useSchedulingMutation } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import { currentAttendanceMonth, formatAttendanceMonth, shiftMonth } from '@/src/phase4/history';
import { phase5Styles as s } from '@/src/styles/phase5.styles';
import { exportWorkbook } from './export';
import { decideRequest, listRequests, loadLabels, loadTimesheet, respondToRequest } from './service';
import { RequestImagePreview } from './RequestImagePreview';
import { requestKinds, requestLabels, requestStatusLabel } from './requestPolicy';
import { excelTimesheet } from './timesheet';

import { Icon } from '@/src/hrm/UI';
import { notificationRows } from '@/src/hrm/notificationRules';
import { hrm } from '@/src/styles/hrm.styles';
import { RequestPicker } from './RequestPicker';

function Page({ title, children, root }: { title: string; children: ReactNode; root?: boolean }) {
  return <SafeAreaView style={s.safe} edges={root ? ['top'] : ['top', 'bottom']}>
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      {root ? <Text accessibilityRole="header" style={hrm.title}>{title}</Text> : <ScheduleHeader title={title} />}{children}
    </ScrollView>
  </SafeAreaView>;
}

function Requests({ uid, role, notifications, detailId, initialType }: { uid: string; role: AppRole; notifications: boolean; detailId?: string; initialType?: string }) {
  const [tab, setTab] = useState(role === 'EMPLOYEE' ? 'mine' : 'approval');
  const [type, setType] = useState(initialType ?? '');
  const [branch, setBranch] = useState('');
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const [filters, setFilters] = useState(!!initialType);
  const [limit, setLimit] = useState(30);
  const load = useCallback(async () => {
    const [requests, labels, branches] = await Promise.all([
      listRequests(notifications ? uid : undefined, detailId), loadLabels(),
      role === 'MANAGER' ? managementBranches(role) : [],
    ]);
    return { requests, labels, managed: new Set(branches.map(item => item.id)) };
  }, [uid, role, notifications, detailId]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const mutation = useSchedulingMutation(refresh);
  const canDecide = (id: string) => role === 'ADMIN' || data?.managed.has(id) === true;
  const canReview = role === 'ADMIN' || !!data?.managed.size;
  const all = data?.requests ?? [];
  const approval = all.filter(row => canDecide(row.branch_id) && row.employee_id !== uid && row.counterpart_id !== uid);
  const pending = approval.filter(row => row.status === 'PENDING' && (!row.counterpart_id || row.counterpart_accepted === true)).length;
  const mine = all.filter(row => row.employee_id === uid || row.counterpart_id === uid);
  const base = detailId ? all.filter(row => row.id === detailId) : notifications ? notificationRows(all, uid, canDecide)
    : tab === 'approval' && canReview ? approval : mine;
  const requests = base.filter(row => (!type || type === row.kind) && (!branch || branch === row.branch_id)
    && (!status || status === row.status) && (!date || businessDate(new Date(row.created_at)) === date));
  const branches = [...new Set(base.map(row => row.branch_id))].map(id => ({ id, label: data?.labels.branches.get(id) ?? 'Chi nhánh ' + id.slice(0, 8) }));

  return <Page title={detailId ? 'Chi tiết yêu cầu' : notifications ? 'Thông báo' : 'Trung tâm yêu cầu'} root={notifications}>
    {!notifications && !detailId && <View style={s.card}>
      <View style={s.actions}>
        {canReview && <Action kind={tab === 'approval' ? 'primary' : 'secondary'} onPress={() => { setTab('approval'); setBranch(''); setLimit(30); }}>{'Phê duyệt (' + pending + ')'}</Action>}
        {role !== 'ADMIN' && <Action kind={tab === 'mine' || !canReview ? 'primary' : 'secondary'} onPress={() => { setTab('mine'); setBranch(''); setLimit(30); }}>Của tôi</Action>}
      </View>
      <View style={s.actions}>
        <Action onPress={() => setFilters(!filters)}>Bộ lọc</Action>
        {role !== 'ADMIN' && <Action onPress={() => router.push('/my-schedule')}>Tạo yêu cầu từ ca làm</Action>}
      </View>
      {filters && <>
        <Choices label="Chi nhánh" options={[{ id: '', label: 'Tất cả' }, ...branches]} selected={[branch]} onSelect={setBranch} />
        <Choices label="Loại yêu cầu" options={[{ id: '', label: 'Tất cả' }, ...requestKinds.map(id => ({ id, label: requestLabels[id] }))]} selected={[type]} onSelect={setType} />
        <Choices label="Trạng thái" options={[{ id: '', label: 'Tất cả' }, { id: 'PENDING', label: 'Chờ xử lý' }, { id: 'APPROVED', label: 'Đã duyệt' }, { id: 'REJECTED', label: 'Đã từ chối' }]} selected={[status]} onSelect={setStatus} />
        <RequestPicker label="Ngày gửi" mode="date" value={date} fallback={businessDate()} required={false} onChange={setDate} />
        <Action onPress={() => { setType(''); setBranch(''); setStatus(''); setDate(''); }}>Xóa bộ lọc</Action>
      </>}
    </View>}
    <Action disabled={loading || mutation.pending} onPress={() => void refresh()}>Làm mới</Action>
    <Feedback error={error || mutation.error} loading={loading} success={mutation.success} />
    {data && !loading && !requests.length && <View style={s.card}><Text style={s.muted}>{detailId ? 'Yêu cầu không khả dụng.'
      : notifications ? 'Chưa có thông báo.' : 'Chưa có yêu cầu phù hợp.'}</Text></View>}
    {requests.slice(0, limit).map(row => {
      const heading = <View style={hrm.row}><View style={hrm.iconTile}>
        <Icon name={row.kind === 'EXCHANGE' || row.kind === 'RESCHEDULE' ? 'swap-horizontal-outline' : row.kind === 'ADJUSTMENT' ? 'create-outline' : 'document-text-outline'} />
      </View><View style={hrm.grow}><Text style={s.title}>{requestLabels[row.kind]}</Text>
        <Text style={s.muted}>{row.employee_id === uid ? 'Yêu cầu của tôi' : row.requester_name ?? data?.labels.employees.get(row.employee_id) ?? 'Nhân viên'}</Text>
        <Text style={s.muted}>{data?.labels.branches.get(row.branch_id) ?? 'Chi nhánh'} · {formatInstant(row.created_at)}</Text>
      </View></View>;
      return !detailId && !notifications ? <Pressable accessibilityRole="button" key={row.id} style={s.card}
        onPress={() => router.push({ pathname: '/request-details/[id]', params: { id: row.id } })}>
        {heading}<Text style={hrm.pill}>{requestStatusLabel(row)}</Text><Text style={s.muted}>{row.schedule_label ?? row.schedule?.shift_name_snapshot ?? 'Ca làm'}</Text>
      </Pressable> : <View key={row.id} style={s.card}>
      {heading}<Text style={hrm.pill}>{requestStatusLabel(row)}</Text><Text style={s.muted}>{row.schedule_label ?? row.schedule?.shift_name_snapshot ?? 'Ca làm'}</Text>
      {!!row.counterpart_label && <Text style={s.muted}>Ca đổi · {row.counterpart_label}</Text>}
      {!!row.proposed_shift_label && <Text style={s.muted}>Ca đề xuất · {row.proposed_shift_label}</Text>}
      {!!row.counterpart_id && <Text style={s.muted}>Nhân viên liên quan · {row.counterpart_id === uid
        ? 'Tôi' : row.counterpart_name ?? data?.labels?.employees.get(row.counterpart_id) ?? row.counterpart_id.slice(0, 8)}</Text>}
      <Text>{row.reason}</Text>
      {!!row.attachment_path && <RequestImagePreview path={row.attachment_path} />}
      {!!(row.proposed_in || row.proposed_out) && <Text>{[row.proposed_in, row.proposed_out].filter((item): item is string => !!item).map(formatInstant).join(' → ')}</Text>}
      {!!row.decided_at && <Text style={s.muted}>Cập nhật {formatInstant(row.decided_at)}</Text>}
      {row.status === 'PENDING' && !!row.counterpart_id && row.counterpart_accepted !== true &&
        <Text style={s.muted}>Chờ nhân viên liên quan đồng ý trước khi phê duyệt.</Text>}
      <View style={s.actions}>
        {(row.employee_id === uid || canDecide(row.branch_id)) && (
          <Action onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: row.schedule_id } })}>Chi tiết ca</Action>
        )}
        {row.counterpart_id === uid && row.status === 'PENDING' && row.counterpart_accepted === null && <>
          <Action disabled={mutation.pending} onPress={() => void mutation.submit(() => respondToRequest(row.id, true), 'Đã đồng ý. Yêu cầu được chuyển cho quản lý.')}>Đồng ý</Action>
          <Action disabled={mutation.pending} onPress={() => void mutation.submit(() => respondToRequest(row.id, false), 'Đã từ chối yêu cầu.')}>Từ chối</Action>
        </>}
        {canDecide(row.branch_id) && row.employee_id !== uid && row.counterpart_id !== uid && row.status === 'PENDING' && <>
          <Action kind="primary" disabled={mutation.pending || (!!row.counterpart_id && row.counterpart_accepted !== true)}
            onPress={() => void mutation.submit(() => decideRequest(row.id, true), 'Đã duyệt yêu cầu.')}>Duyệt</Action>
          <Action disabled={mutation.pending} onPress={() => void mutation.submit(() => decideRequest(row.id, false), 'Đã từ chối yêu cầu.')}>Từ chối</Action>
        </>}
      </View>
    </View>;
    })}
    {limit < requests.length && <Action onPress={() => setLimit(limit + 30)}>Xem thêm</Action>}
  </Page>;
}

function Timesheet({ uid, role }: { uid: string; role: AppRole }) {
  const [month, setMonth] = useState(currentAttendanceMonth);
  const [department, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const [personal, setPersonal] = useState(role !== 'ADMIN');
  const now = useScheduleClock();
  const [limit, setLimit] = useState(30);
  const load = useCallback(async () => {
    const [rows, labels] = await Promise.all([loadTimesheet(month, uid, personal),
      loadLabels()]);
    return { month, rows, labels, personal };
  }, [month, uid, personal]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const result = data?.month === month && data.personal === personal ? data : null;
  const selected = result?.rows.filter(row => matchesDepartment(department, row.schedule.department_id_snapshot));
  const names = new Map(departments.data?.map(item => [item.id, item.name]));
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  async function download() {
    if (!result || !selected?.length || exporting) return;
    setExporting(true); setExportError('');
    try { await exportWorkbook(excelTimesheet(selected, { ...result.labels, departments: names }), month); }
    catch { setExportError('Không thể xuất bảng công trên thiết bị này.'); }
    finally { setExporting(false); }
  }
  function move(offset: number) { setMonth(shiftMonth(month, offset)); setLimit(30); setExportError(''); }
  const totals = selected?.reduce((sum, row) => {
    const { schedule, session } = row;
    const start = Date.parse(schedule.scheduled_start_at);
    const end = Date.parse(schedule.scheduled_end_at);
    sum.assigned += Math.max(0, Math.floor((end - start) / 60_000) - schedule.break_minutes_snapshot);
    sum.credited += row.minutes;
    if (row.start && row.end) sum.complete++;
    if (session?.check_in_timing === 'LATE_IN') {
      sum.late++;
      sum.lateMinutes += Math.max(0, Math.floor((Date.parse(session.checked_in_at) - start) / 60_000));
    }
    if (session?.check_out_timing === 'EARLY_OUT' && session.checked_out_at) {
      sum.early++;
      sum.earlyMinutes += Math.max(0, Math.floor((end - Date.parse(session.checked_out_at)) / 60_000));
    }
    if (row.leave) sum.leave++;
    if (session?.state === 'MISSING_CHECKOUT') sum.missing++;
    if (!row.leave && !session && !row.start && now >= end) sum.absent++;
    return sum;
  }, { assigned: 0, credited: 0, complete: 0, late: 0, lateMinutes: 0, early: 0, earlyMinutes: 0, leave: 0, missing: 0, absent: 0 });
  const hours = (value: number) => Math.floor(value / 60) + ' giờ ' + (value % 60) + ' phút';
  const metrics = result && totals && [
    { label: 'Phân lịch', value: hours(totals.assigned), note: (selected?.length ?? 0) + ' ca' },
    { label: 'Công ghi nhận', value: hours(totals.credited), note: totals.complete + ' ca hoàn tất' },
    { label: 'Đi muộn', value: totals.late + ' ca', note: totals.lateMinutes + ' phút' },
    { label: 'Về sớm', value: totals.early + ' ca', note: totals.earlyMinutes + ' phút' },
    { label: 'Nghỉ đã duyệt', value: totals.leave + ' ca' },
    { label: 'Thiếu giờ ra', value: totals.missing + ' ca' },
    { label: 'Vắng mặt', value: totals.absent + ' ca' },
  ];
  return <Page title="Hiệu quả làm việc">
    {role === 'MANAGER' && <View style={s.actions}>
      <Action kind={personal ? 'primary' : 'secondary'} onPress={() => { setLimit(30); setPersonal(true); }}>Cá nhân</Action>
      <Action kind={!personal ? 'primary' : 'secondary'} onPress={() => { setLimit(30); setPersonal(false); }}>Chi nhánh</Action>
    </View>}
    <View style={s.actions}>
      <Action onPress={() => move(-1)}>Tháng trước</Action><Text style={s.title}>{formatAttendanceMonth(month)}</Text>
      <Action onPress={() => move(1)} disabled={month >= currentAttendanceMonth()}>Tháng sau</Action>
    </View>
    <Choices label="Bộ phận lúc phân ca" selected={[department]} options={departmentFilters(departments.data ?? [])}
      onSelect={id => { setDepartment(id); setLimit(30); }} />
    <View style={s.actions}>
      <Action disabled={loading} onPress={() => { void refresh(); void departments.refresh(); }}>Làm mới</Action>
      <Action onPress={() => router.push('/attendance-history')}>Lịch sử chấm công</Action>
      <Action disabled={loading || exporting || !selected?.length} onPress={() => void download()}>Xuất Excel</Action>
    </View>
    <Feedback loading={loading} error={error || exportError || departments.error} />
    {selected?.length === 0 && <Text style={s.muted}>Không có ca phù hợp.</Text>}
    {metrics && <View style={hrm.grid}>{metrics.map(metric => <View style={[hrm.card, hrm.smallTile]} key={metric.label}>
      <Text style={hrm.muted}>{metric.label}</Text><Text style={hrm.subtitle}>{metric.value}</Text>
      {!!metric.note && <Text style={hrm.muted}>{metric.note}</Text>}
    </View>)}</View>}
    {result && selected?.slice(0, limit).map(row => <View key={row.schedule.id} style={s.card}>
      <Text style={s.title}>{row.schedule.work_date} · {row.schedule.shift_name_snapshot}</Text>
      {!personal && <Text>{result.labels.employees.get(row.schedule.employee_id) ?? row.schedule.employee_id.slice(0, 8)}</Text>}
      <Text style={s.muted}>{names.get(row.schedule.department_id_snapshot ?? '') ?? 'Chưa ghi nhận bộ phận'}</Text>
      <Text>{row.status} · {row.minutes} phút</Text>
      {!!row.start && <Text style={s.muted}>{formatInstant(row.start)} → {row.end ? formatInstant(row.end) : 'Chưa có giờ ra'}</Text>}
    </View>)}
    {selected && limit < selected.length && <Action onPress={() => setLimit(limit + 30)}>Xem thêm</Action>}
  </Page>;
}

export function BusinessScreen({ screen, detailId }: { screen: 'requests' | 'timesheet' | 'notifications'; detailId?: string }) {
  const { profile, session } = useSession();
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const initialType = !detailId && screen === 'requests' ? requestKinds.find(item => item === kind) : undefined;
  return <ProtectedScreen>{session && profile && session.user.id === profile.id && (screen === 'timesheet'
    ? <Timesheet key={profile.id + profile.role} uid={profile.id} role={profile.role} />
    : <Requests key={profile.id + profile.role + screen + (initialType ?? '') + (detailId ?? '')} uid={profile.id} role={profile.role} notifications={screen === 'notifications'} detailId={detailId} initialType={initialType} />)}
  </ProtectedScreen>;
}
