import { useCallback, useState, type ReactNode } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import type { AppRole } from '@/src/auth/rbac';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { ProtectedScreen } from '@/src/phase2/access';
import { addDays, businessDate, formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock, useSchedulingMutation } from '@/src/phase3/hooks';
import { managementBranches } from '@/src/phase3/service';
import { currentAttendanceMonth, formatAttendanceMonth, formatAttendanceTime, shiftMonth } from '@/src/phase4/history';
import { phase5Styles as s } from '@/src/styles/phase5.styles';
import { exportWorkbook } from './export';
import { decideRequest, listRequests, loadLabels, loadTimesheet, respondToRequest } from './service';
import { RequestImagePreview } from './RequestImagePreview';
import { requestKinds, requestLabels, requestStatusLabel } from './requestPolicy';
import { effectiveAttendanceTiming } from './timesheet';
import { buildAttendanceWorkbook } from './attendanceWorkbook';
import { listAttendanceCorrections } from './attendanceCorrections';

import { Icon } from '@/src/hrm/UI';
import { notificationRows, requestNotificationTime, sortNotificationsByNewest } from '@/src/hrm/notificationRules';
import { hrm } from '@/src/styles/hrm.styles';
import { RequestPicker } from './RequestPicker';
import { RequestSelect } from './RequestFields';
import { supplementalLabels, supplementalTitle } from './supplementalAttendance';
import { listShiftNotifications, markShiftNotificationsRead } from '@/src/notifications/service';
import { onShiftInboxChange } from '@/src/notifications/signals';
import { announcementRoute } from '@/src/newsfeed/service';
import { readClosingEvents } from './timesheetClosing';
import { TimesheetClosingToolbar } from './TimesheetClosingToolbar';

function Page({ title, children, root, embedded }: { title: string; children: ReactNode; root?: boolean; embedded?: boolean }) {
  return <SafeAreaView style={s.safe} edges={root ? ['top'] : ['top', 'bottom']}>
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      {!embedded && (root ? <Text accessibilityRole="header" style={hrm.title}>{title}</Text> : <ScheduleHeader title={title} />)}{children}
    </ScrollView>
  </SafeAreaView>;
}

function Requests({ uid, role, notifications, detailId, initialType }: { uid: string; role: AppRole; notifications: boolean; detailId?: string; initialType?: string }) {
  const { sent } = useLocalSearchParams<{ sent?: string }>();
  const [tab, setTab] = useState(role === 'EMPLOYEE' ? 'mine' : 'approval');
  const [type, setType] = useState(initialType ?? '');
  const [branch, setBranch] = useState('');
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const [filters, setFilters] = useState(!!initialType);
  const [limit, setLimit] = useState(30);
  const [notes, setNotes] = useState<Record<string,string>>({});
  const [scheduleChoices, setScheduleChoices] = useState<Record<string,string>>({});
  const load = useCallback(async () => {
    const [requests, labels, branches, reminders] = await Promise.all([
      listRequests(notifications && role === 'EMPLOYEE' ? uid : undefined, detailId), loadLabels(),
      role === 'MANAGER' ? managementBranches(role) : [],
      notifications ? listShiftNotifications(uid).catch(() => []) : [],
    ]);
    return { requests, labels, reminders, managed: new Set(branches.map(item => item.id)) };
  }, [uid, role, notifications, detailId]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  useFocusEffect(useCallback(() => {
    if (notifications) return onShiftInboxChange(() => void refresh());
  }, [notifications, refresh]));
  const mutation = useSchedulingMutation(refresh);
  const canDecide = (id: string) => role === 'ADMIN' || data?.managed.has(id) === true;
  const canReview = role === 'ADMIN' || !!data?.managed.size;
  const all = data?.requests ?? [];
  const approval = all.filter(row => canDecide(row.branch_id) && row.employee_id !== uid && row.counterpart_id !== uid);
  const pending = approval.filter(row => row.status === 'PENDING' && (!row.counterpart_id || row.counterpart_accepted === true)).length;
  const mine = all.filter(row => row.employee_id === uid || row.counterpart_id === uid);
  const base = detailId ? all.filter(row => row.id === detailId) : notifications ? notificationRows(all, uid, canDecide, true)
    : tab === 'approval' && canReview ? approval : mine;
  const requests = base.filter(row => (!type || type === row.kind) && (!branch || branch === row.branch_id)
    && (!status || status === row.status) && (!date || businessDate(new Date(row.created_at)) === date));
  const branches = [...new Set(base.map(row => row.branch_id))].map(id => ({ id, label: data?.labels.branches.get(id) ?? 'Chi nhánh ' + id.slice(0, 8) }));
  const notificationFeed = notifications
    ? sortNotificationsByNewest([
        ...(data?.reminders ?? []).map(item => ({ kind: 'reminder' as const, id: 'rem:' + item.id, at: item.at, item })),
        ...requests.map(row => ({ kind: 'request' as const, id: 'req:' + row.id, at: requestNotificationTime(row), row })),
      ])
    : [];
  const emptyList = notifications ? !notificationFeed.length : !requests.length;

  const renderReminder = (item: NonNullable<typeof data>['reminders'][number]) => <Pressable key={item.id} accessibilityRole="button" style={s.card}
    onPress={() => {
      void markShiftNotificationsRead(uid, [item.id]).catch(() => {});
      if (item.type === 'INTERNAL_ANNOUNCEMENT') {
        router.push(announcementRoute(item.announcementId));
      } else if (item.type === 'CHECKOUT_MISSING') {
        router.push({ pathname: '/supplemental-attendance', params: { scheduleId: item.scheduleId, checkout: '1' } });
      } else if (item.type === 'ATTENDANCE_CORRECTION' && item.correctionId) {
        router.push({ pathname: '/shift-details/[id]', params: { id: item.correctionId, correction: '1' } });
      } else router.push({ pathname: '/shift-details/[id]', params: { id: item.scheduleId } });
    }}>
    <View style={hrm.row}><View style={hrm.iconTile}><Icon name={item.type === 'INTERNAL_ANNOUNCEMENT' ? 'megaphone-outline'
      : item.type === 'SHIFT_CHANGE' ? 'calendar-outline' : 'notifications-outline'} /></View>
      <View style={hrm.grow}><Text style={s.title}>{item.title}</Text>
        <Text>{item.body}</Text>
        <Text style={s.muted}>{formatInstant(new Date(item.at).toISOString())} · {item.read ? 'Đã đọc' : 'Chưa đọc'}</Text>
      </View>
    </View>
  </Pressable>;

  const renderRequest = (row: (typeof requests)[number]) => {
    const candidates = row.schedule_candidates ?? [];
    const selectedSchedule = candidates.find(item => item.id === scheduleChoices[row.id]);
    const decide = (approve: boolean) => approve && selectedSchedule
      ? decideRequest(row.id, true, notes[row.id] ?? '', selectedSchedule.id)
      : row.supplemental_type ? decideRequest(row.id, approve, notes[row.id] ?? '') : decideRequest(row.id, approve);
    const heading = <View style={hrm.row}><View style={hrm.iconTile}>
      <Icon name={row.kind === 'EXCHANGE' || row.kind === 'RESCHEDULE' ? 'swap-horizontal-outline' : row.kind === 'ADJUSTMENT' ? 'create-outline' : 'document-text-outline'} />
    </View><View style={hrm.grow}><Text style={s.title}>{row.supplemental_type ? supplementalLabels[row.supplemental_type] : requestLabels[row.kind]}</Text>
      <Text style={s.muted}>{row.employee_id === uid ? 'Yêu cầu của tôi' : row.requester_name ?? data?.labels.employees.get(row.employee_id) ?? 'Nhân viên'}</Text>
      <Text style={s.muted}>{data?.labels.branches.get(row.branch_id) ?? 'Chi nhánh'} · {formatInstant(row.created_at)}</Text>
    </View></View>;
    return !detailId && !notifications ? <Pressable accessibilityRole="button" key={row.id} style={s.card}
      onPress={() => router.push({ pathname: '/request-details/[id]', params: { id: row.id } })}>
      {heading}<Text style={hrm.pill}>{requestStatusLabel(row)}</Text><Text style={s.muted}>{row.schedule_label ?? row.schedule?.shift_name_snapshot ?? 'Ca làm'}</Text>
    </Pressable> : <View key={row.id} style={s.card}>
      {heading}<Text style={hrm.pill}>{requestStatusLabel(row)}</Text><Text style={s.muted}>
        {row.schedule_label ?? row.schedule?.shift_name_snapshot ?? (candidates.length ? 'Chờ xác nhận ca' : 'Ca làm')}
      </Text>
      {!!row.counterpart_label && <Text style={s.muted}>Ca đổi · {row.counterpart_label}</Text>}
      {!!row.proposed_shift_label && <Text style={s.muted}>Ca đề xuất · {row.proposed_shift_label}</Text>}
      {!!row.counterpart_id && <Text style={s.muted}>Nhân viên liên quan · {row.counterpart_id === uid
        ? 'Tôi' : row.counterpart_name ?? data?.labels?.employees.get(row.counterpart_id) ?? row.counterpart_id.slice(0, 8)}</Text>}
      <Text>{row.reason}</Text>
      {!!row.attachment_path && <RequestImagePreview path={row.attachment_path} />}
      {!!row.supplemental_type && <>
        <Text style={s.muted}>Ngày làm việc · {row.work_date} · {data?.labels.branches.get(row.branch_id) ?? 'Chi nhánh'}</Text>
        <Text style={s.muted}>Giờ gốc · {formatAttendanceTime((selectedSchedule ? selectedSchedule.originalIn : row.original_in) ?? null)}
          {' → '}{formatAttendanceTime((selectedSchedule ? selectedSchedule.originalOut : row.original_out) ?? null)}</Text>
      </>}
      {!!(row.proposed_in || row.proposed_out) && <Text>{row.supplemental_type ? 'Giờ đề xuất · ' : ''}
        {[row.proposed_in, row.proposed_out].filter((item): item is string => !!item).map(formatInstant).join(' → ')}</Text>}
      {!!row.decided_at && <Text style={s.muted}>Cập nhật {formatInstant(row.decided_at)}</Text>}
      {!!row.decision_note && <Text style={s.muted}>Ghi chú xử lý · {row.decision_note}</Text>}
      {row.status === 'PENDING' && !!row.counterpart_id && row.counterpart_accepted !== true &&
        <Text style={s.muted}>Chờ nhân viên liên quan đồng ý trước khi phê duyệt.</Text>}
      <View style={s.actions}>
        {!!row.schedule_id && (row.employee_id === uid || canDecide(row.branch_id)) && (
          <Action onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: row.schedule_id! } })}>Chi tiết ca</Action>
        )}
        {row.counterpart_id === uid && row.status === 'PENDING' && row.counterpart_accepted === null && <>
          <Action disabled={mutation.pending} onPress={() => void mutation.submit(() => respondToRequest(row.id, true), 'Đã đồng ý. Yêu cầu được chuyển cho quản lý.')}>Đồng ý</Action>
          <Action disabled={mutation.pending} onPress={() => void mutation.submit(() => respondToRequest(row.id, false), 'Đã từ chối yêu cầu.')}>Từ chối</Action>
        </>}
        {canDecide(row.branch_id) && row.employee_id !== uid && row.counterpart_id !== uid && row.status === 'PENDING'
          && (!row.supplemental_type || row.requester_role !== 'MANAGER' || role === 'ADMIN') && <>
          {!!candidates.length && <RequestSelect label="Ca xác nhận khi duyệt" required value={selectedSchedule?.id ?? ''}
            options={candidates.map(item => ({
              id: item.id, label: `${item.label} · ${formatInstant(item.start)} – ${formatInstant(item.end)}`,
            }))} disabled={mutation.pending} onChange={id => setScheduleChoices(previous => ({ ...previous, [row.id]: id }))} />}
          {!!row.supplemental_type && <TextInput accessibilityLabel="Ghi chú xử lý" placeholder="Ghi chú xử lý (không bắt buộc)"
            style={s.input} multiline maxLength={500} editable={!mutation.pending} value={notes[row.id] ?? ''}
            onChangeText={note => setNotes(previous => ({ ...previous, [row.id]: note }))} />}
          <Action kind="primary" disabled={mutation.pending || (!!row.counterpart_id && row.counterpart_accepted !== true)
            || (!!candidates.length && !selectedSchedule)}
            onPress={() => void mutation.submit(() => decide(true), 'Đã duyệt yêu cầu.')}>Duyệt</Action>
          <Action disabled={mutation.pending} onPress={() => void mutation.submit(() => decide(false), 'Đã từ chối yêu cầu.')}>Từ chối</Action>
        </>}
      </View>
    </View>;
  };

  return <Page title={detailId ? 'Chi tiết yêu cầu' : notifications ? 'Thông báo' : 'Trung tâm yêu cầu'} root={notifications}>
    {!notifications && !detailId && <View style={s.card}>
      <View style={s.actions}>
        {canReview && <Action kind={tab === 'approval' ? 'primary' : 'secondary'} onPress={() => { setTab('approval'); setBranch(''); setLimit(30); }}>{'Phê duyệt (' + pending + ')'}</Action>}
        {role !== 'ADMIN' && <Action kind={tab === 'mine' || !canReview ? 'primary' : 'secondary'} onPress={() => { setTab('mine'); setBranch(''); setLimit(30); }}>Của tôi</Action>}
      </View>
      <View style={s.actions}>
        <Action onPress={() => setFilters(!filters)}>Bộ lọc</Action>
        {role !== 'ADMIN' && <Action onPress={() => router.push('/my-schedule')}>Tạo yêu cầu từ ca làm</Action>}
        {role !== 'ADMIN' && <Action onPress={() => router.push('/supplemental-attendance')}>{supplementalTitle}</Action>}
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
    <Feedback error={error || mutation.error} loading={loading} success={mutation.success || (sent === '1' ? 'Đã gửi yêu cầu.' : undefined)} />
    {data && !loading && emptyList && <View style={s.card}><Text style={s.muted}>{detailId ? 'Yêu cầu không khả dụng.'
      : notifications ? 'Chưa có thông báo.' : 'Chưa có yêu cầu phù hợp.'}</Text></View>}
    {!!data?.reminders.some(item => !item.read) && <Action onPress={() => void mutation.submit(
      () => markShiftNotificationsRead(uid, data.reminders.map(item => item.id)), 'Đã đánh dấu thông báo là đã đọc.')}>
      Đánh dấu thông báo là đã đọc
    </Action>}
    {notifications
      ? notificationFeed.slice(0, limit).map(entry => entry.kind === 'reminder' ? renderReminder(entry.item) : renderRequest(entry.row))
      : requests.slice(0, limit).map(renderRequest)}
    {limit < (notifications ? notificationFeed.length : requests.length) && <Action onPress={() => setLimit(limit + 30)}>Xem thêm</Action>}
  </Page>;
}

function TimesheetFilter({ label, value, options, onChange, disabled }: {
  label: string; value: string; options: { id: string; label: string }[]; onChange: (value: string) => void; disabled?: boolean;
}) {
  return Platform.OS === 'web'
    ? <FilterSelect label={label} value={value} options={options} disabled={disabled} prefix onChange={onChange} />
    : <RequestSelect label={label} value={value} options={options} disabled={disabled} required onChange={onChange} />;
}

export function Timesheet({ uid, role, embedded }: { uid: string; role: AppRole; embedded?: boolean }) {
  const [month, setMonth] = useState(currentAttendanceMonth);
  const [department, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const [personal, setPersonal] = useState(role !== 'ADMIN');
  const [pickedBranch, setBranch] = useState<string>();
  const loadBranches = useCallback(() => managementBranches(role), [role]);
  const branches = useFocusedScheduleData(loadBranches);
  const branch = personal ? undefined : branches.data?.find(item => item.id === pickedBranch) ?? branches.data?.[0];
  const now = useScheduleClock();
  const [limit, setLimit] = useState(30);
  const load = useCallback(async () => {
    if (!personal && !branch) return null;
    const [rows, labels, events] = await Promise.all([loadTimesheet(month, uid, personal, branch?.id),
      loadLabels(), role === 'EMPLOYEE' ? [] : readClosingEvents(month + '-01', branch?.id)]);
    return { month, rows, labels, personal, branchId: branch?.id, events };
  }, [month, uid, role, personal, branch]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const result = data?.month === month && data.personal === personal && data.branchId === branch?.id ? data : null;
  const selected = result?.rows.filter(row => matchesDepartment(department, row.schedule.department_id_snapshot));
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
          && (!personal || item.employee_id === uid) && matchesDepartment(department, item.department_id_snapshot) });
      await exportWorkbook(report.bytes, report.filename);
    }
    catch { setExportError('Không thể xuất bảng công trên thiết bị này.'); }
    finally { setExporting(false); }
  }
  function selectMonth(value: string) { setMonth(value); setLimit(30); setExportError(''); }
  function move(offset: number) { selectMonth(shiftMonth(month, offset)); }
  const currentMonth = currentAttendanceMonth();
  const [yearValue, monthValue] = month.split('-');
  const [latestYear, latestMonth] = currentMonth.split('-');
  const years = Array.from({ length: 6 }, (_, index) => String(Number(latestYear) - index));
  if (!years.includes(yearValue)) years.push(yearValue);
  const totals = selected?.reduce((sum, row) => {
    const { schedule } = row;
    const timing = effectiveAttendanceTiming(row);
    const timingIn = row.adjustment?.correction ? row.start : row.session?.checked_in_at;
    const timingOut = row.adjustment?.correction ? row.end : row.session?.checked_out_at;
    const start = Date.parse(schedule.scheduled_start_at);
    const end = Date.parse(schedule.scheduled_end_at);
    sum.assigned += row.scheduledMinutes;
    sum.original += row.originalMinutes;
    sum.credited += row.minutes;
    sum.supplemental += row.supplementalMinutes;
    sum.adjusted += row.adjustedMinutes;
    sum.overtime += row.overtimeMinutes;
    if (row.start && row.end) sum.complete++;
    if (timing.late && timingIn) {
      sum.late++;
      sum.lateMinutes += Math.max(0, Math.floor((Date.parse(timingIn) - start) / 60_000));
    }
    if (timing.early && timingOut) {
      sum.early++;
      sum.earlyMinutes += Math.max(0, Math.floor((end - Date.parse(timingOut)) / 60_000));
    }
    if (row.leave) sum.leave++;
    if (timing.missingOut) sum.missing++;
    if (!row.leave && !row.session && !row.start && now >= end) sum.absent++;
    return sum;
  }, { assigned: 0, original: 0, credited: 0, supplemental: 0, adjusted: 0, overtime: 0, complete: 0, late: 0, lateMinutes: 0, early: 0, earlyMinutes: 0, leave: 0, missing: 0, absent: 0 });
  const hours = (value: number) => Math.floor(value / 60) + ' giờ ' + (value % 60) + ' phút';
  const metrics = result && totals && [
    { label: 'Giờ công theo lịch', value: hours(totals.assigned) },
    { label: 'Giờ chấm công gốc', value: hours(totals.original) },
    { label: 'Giờ công bổ sung được duyệt', value: hours(totals.supplemental) },
    { label: 'Giờ công điều chỉnh', value: hours(totals.adjusted) },
    { label: 'Giờ làm thêm được duyệt', value: hours(totals.overtime) },
    { label: 'Tổng giờ công được ghi nhận', value: hours(totals.credited), note: totals.complete + ' ca hoàn tất' },
    { label: 'Đi muộn', value: totals.late + ' ca', note: totals.lateMinutes + ' phút' },
    { label: 'Về sớm', value: totals.early + ' ca', note: totals.earlyMinutes + ' phút' },
    { label: 'Nghỉ đã duyệt', value: totals.leave + ' ca' },
    { label: 'Thiếu giờ ra', value: totals.missing + ' ca' },
    { label: 'Vắng mặt', value: totals.absent + ' ca' },
  ];
  return <Page title="Tổng hợp công theo tháng" embedded={embedded}>
    {role === 'MANAGER' && <View style={s.actions}>
      <Action kind={personal ? 'primary' : 'secondary'} onPress={() => { setLimit(30); setPersonal(true); }}>Cá nhân</Action>
      <Action kind={!personal ? 'primary' : 'secondary'} onPress={() => { setLimit(30); setPersonal(false); }}>Chi nhánh</Action>
    </View>}
    <View style={s.actions}>
      <Action onPress={() => move(-1)}>Tháng trước</Action><Text style={s.title}>{formatAttendanceMonth(month)}</Text>
      <Action onPress={() => move(1)} disabled={month >= currentAttendanceMonth()}>Tháng sau</Action>
    </View>
    <View style={s.actions}>
      <TimesheetFilter label="Tháng tính công" value={monthValue}
        options={Array.from({ length: yearValue === latestYear ? Number(latestMonth) : 12 }, (_, index) => {
          const id = String(index + 1).padStart(2, '0');
          return { id, label: id };
        })} onChange={value => selectMonth(yearValue + '-' + value)} />
      <TimesheetFilter label="Năm tính công" value={yearValue}
        options={years.map(id => ({ id, label: id }))}
        onChange={value => selectMonth(value + '-' + (value === latestYear && monthValue > latestMonth ? latestMonth : monthValue))} />
    </View>
    {!personal && <TimesheetFilter label="Chi nhánh" value={branch?.id ?? ''} disabled={branches.loading}
      options={(branches.data ?? []).map(item => ({ id: item.id, label: item.name }))}
      onChange={id => { setBranch(id); setLimit(30); setExportError(''); }} />}
    {branch && <TimesheetClosingToolbar key={branch.id + month} month={month} branch={branch.id} branchName={branch.name}
      admin={role === 'ADMIN'} rows={result?.rows ?? []} events={result?.events ?? []}
      ready={!!result && !loading} canCloseMonth={month < currentAttendanceMonth()} refresh={refresh} />}
    <Choices anchored label="Bộ phận lúc phân ca" selected={[department]} options={departmentFilters(departments.data ?? [])}
      onSelect={id => { setDepartment(id); setLimit(30); }} />
    <View style={s.actions}>
      <Action disabled={loading} onPress={() => { void refresh(); void departments.refresh(); }}>Làm mới</Action>
      <Action onPress={() => router.push('/attendance-history')}>Lịch sử chấm công</Action>
      {role !== 'EMPLOYEE' && <Action disabled={loading || exporting || (!selected?.length && !emptyClosing)} onPress={() => void download()}>Xuất Excel</Action>}
    </View>
    <Feedback loading={loading || branches.loading} error={error || exportError || branches.error || departments.error} />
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
      <Text style={s.muted}>{row.closing ? `Đã chốt công · Phiên bản ${row.closing.version}` : 'Tạm tính'}</Text>
      <Text style={s.muted}>Giờ chấm công thực tế · {formatAttendanceTime(row.session?.checked_in_at ?? null)} → {formatAttendanceTime(row.session?.checked_out_at ?? null)}</Text>
      <Text style={s.muted}>Theo lịch {hours(row.scheduledMinutes)} · Chấm công gốc {hours(row.originalMinutes)} · Bổ sung {hours(row.supplementalMinutes)} · Điều chỉnh {hours(row.adjustedMinutes)} · Làm thêm {hours(row.overtimeMinutes)}</Text>
      {!!row.source && <Text style={s.muted}>{row.source}</Text>}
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
