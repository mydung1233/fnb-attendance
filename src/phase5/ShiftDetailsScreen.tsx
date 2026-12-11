import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Feedback, Field } from '@/src/components/scheduling/Workspace';
import { displayDay, formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock, useSchedulingMutation } from '@/src/phase3/hooks';
import { scheduleStatus } from '@/src/phase3/personal';
import type { WorkSchedule } from '@/src/phase3/types';
import { stateLabels } from '@/src/phase4/history';
import { shiftDetailsStyles as s } from '@/src/styles/shiftDetails.styles';
import { canRequest, requestKinds, requestLabels, requestStatusLabel, type RequestKind } from './requestPolicy';
import { decideRequest, loadTimesheetRange, readCorrectionShift, readShiftDetails, readSupplementalShift, saveShiftTask, type ShiftTask } from './service';
import { RequestImagePreview } from './RequestImagePreview';
import { Icon, type IconName } from '@/src/hrm/UI';
import { periodCreditMinutes } from './timesheet';
import { AttendanceCorrectionHistory, correctionAuditHeading } from './AttendanceCorrectionPanel';
import { supplementalLabels } from './supplementalAttendance';

type Panel = RequestKind | 'TASKS';
const menu: Panel[] = ['TASKS', ...requestKinds];
const icons: Record<Panel, IconName> = {
  TASKS: 'checkbox-outline', LEAVE: 'calendar-clear-outline', EXCHANGE: 'swap-horizontal-outline',
  REPLACEMENT: 'people-outline', RESCHEDULE: 'repeat-outline', LATE: 'log-in-outline', EARLY: 'log-out-outline',
  TEMPORARY_LEAVE: 'walk-outline', ADJUSTMENT: 'create-outline',
};
const labels = { TASKS: 'Công việc của ca', ...requestLabels };
const formatTime = (value?: string | null) => value ? formatInstant(value) : 'Chưa ghi nhận';
const sourceLabels: Partial<Record<RequestKind, string>> = {
  EXCHANGE: 'Đổi ca đã duyệt', REPLACEMENT: 'Làm thay theo yêu cầu đã duyệt', LEAVE: 'Làm thay theo yêu cầu nghỉ ca đã duyệt', RESCHEDULE: 'Xoay ca đã duyệt',
};

function Metric({ title, value }: { title: string; value: string }) {
  return <View style={s.metric}><Text style={s.label}>{title}</Text><Text style={s.value}>{value}</Text></View>;
}

function Tasks({ shift, tasks, own, manage, now, refresh }: {
  shift: WorkSchedule; tasks: ShiftTask[]; own: boolean; manage: boolean; now: number; refresh: () => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [review, setReview] = useState<{ id: string; note: string }>();
  const mutation = useSchedulingMutation(refresh);
  const scheduled = shift.status === 'SCHEDULED';
  return <View style={s.card}>
    <Text style={s.title}>Công việc của ca</Text>
    <Feedback error={mutation.error} success={mutation.success} />
    {!tasks.length && <Text style={s.label}>Ca này chưa có công việc.</Text>}
    {tasks.map(task => <View key={task.id} style={s.subcard}>
      <Text style={s.value}>{task.title}</Text>
      <Text style={s.label}>{task.reviewed_at ? 'Quản lý đã xác nhận' : task.completed_at ? 'Đã làm · Chờ xác nhận' : 'Chưa hoàn thành'}</Text>
      {!!task.review_note && <Text style={s.note}>Nhận xét · {task.review_note}</Text>}
      {scheduled && own && !task.completed_at && now >= Date.parse(shift.scheduled_start_at) &&
        <Action disabled={mutation.pending} onPress={() => void mutation.submit(
          () => saveShiftTask(shift.id, 'COMPLETE', task.id), 'Đã ghi nhận hoàn thành.')}>Hoàn thành</Action>}
      {scheduled && manage && !!task.completed_at && !task.reviewed_at && (review?.id === task.id ? <>
        <Field label="Nhận xét của quản lý" value={review.note} onChange={note => setReview({ id: task.id, note })} />
        <View style={s.row}>
          <Action kind="primary" disabled={mutation.pending || review.note.length > 500} onPress={() => void mutation.submit(
            () => saveShiftTask(shift.id, 'REVIEW', task.id, review.note), 'Đã xác nhận công việc.').then(ok => { if (ok) setReview(undefined); })}>
            Xác nhận hoàn thành
          </Action>
          <Action onPress={() => setReview(undefined)}>Hủy</Action>
        </View>
      </> : <Action disabled={mutation.pending} onPress={() => setReview({ id: task.id, note: '' })}>Xem xét</Action>)}
    </View>)}
    {scheduled && manage && now < Date.parse(shift.scheduled_end_at) && <>
      <Field label="Công việc cần giao" value={title} onChange={setTitle} />
      <Action kind="primary" disabled={mutation.pending || !title.trim() || title.trim().length > 200} onPress={() => void mutation.submit(
        () => saveShiftTask(shift.id, 'ASSIGN', null, title), 'Đã giao công việc.').then(ok => { if (ok) setTitle(''); })}>Giao công việc</Action>
    </>}
  </View>;
}

function ShiftDetails({ id, uid, name, sent, initialTasks, canRevoke }: {
  id: string; uid: string; name: string | null; sent: boolean; initialTasks: boolean; canRevoke: boolean;
}) {
  const [panel, setPanel] = useState<'TASKS' | null | undefined>(initialTasks ? 'TASKS' : undefined);
  const now = useScheduleClock();
  const load = useCallback(async () => {
    const details = await readShiftDetails(id, uid, name);
    if (!details) return null;
    const rows = await loadTimesheetRange(details.row.work_date, details.row.work_date, { employeeId: details.row.employee_id });
    return { ...details, credit: rows.find(row => row.schedule.id === id) };
  }, [id, uid, name]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const decision = useSchedulingMutation(refresh);
  const shift = data?.row;
  const own = shift?.employee_id === uid;
  const session = data?.session;
  const approved = data?.requests.filter(row => row.status === 'APPROVED') ?? [];
  const leave = approved.some(row => row.kind === 'LEAVE');
  const away = approved.find(row => row.kind === 'TEMPORARY_LEAVE');
  const adjustment = data?.credit?.adjustment;
  const late = approved.find(row => row.kind === 'LATE');
  const early = approved.find(row => row.kind === 'EARLY');
  const minutes = data?.credit?.minutes ?? 0;
  const scheduled = shift?.status === 'SCHEDULED' && !leave;
  const checkOut = session?.state === 'OPEN' && now > Date.parse(session.checked_in_at) && now <= Date.parse(session.checkout_deadline_at);
  const start = shift ? Date.parse(shift.scheduled_start_at) : 0;
  const end = shift ? Date.parse(shift.scheduled_end_at) : 0;
  const checkIn = !session && now >= start - 15 * 60_000 && now <= start + 60 * 60_000 && now < end;
  const activeRequest = (item: RequestKind) => item !== 'ADJUSTMENT' && data?.requests.find(row => row.kind === item && row.status !== 'REJECTED');
  const available = (item: Panel) => item === 'TASKS' || (!!shift && own && !leave && !data?.credit?.closing && canRequest(item, shift, now)
    && !activeRequest(item));
  const activePanel = panel === null ? undefined : panel ?? (!own && data?.canManage ? 'TASKS' : undefined);
  const attendanceLabel = leave ? 'Nghỉ ca đã duyệt'
    : shift?.status === 'CANCELLED' ? 'Ca đã hủy'
      : checkOut ? 'Chấm công ra'
        : session?.state === 'COMPLETED' ? 'Đã chấm công'
          : session?.state === 'MISSING_CHECKOUT' ? 'Quá hạn chấm công ra'
            : checkIn ? 'Chấm công vào' : 'Ngoài khung giờ chấm công';

  return <SafeAreaView style={s.safe}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <ScheduleHeader title="Chi tiết ca làm" />
      <Feedback loading={loading} error={error || decision.error} success={decision.success ?? (sent ? 'Đã gửi yêu cầu.' : undefined)} />
      {!loading && !error && !data && <Text style={s.label}>Ca làm không khả dụng.</Text>}
      {!!error && <Action onPress={() => void refresh()}>Tải lại</Action>}
      {data && shift && <>
        <View style={s.hero}>
          <Text style={s.heroText}>{data.branch ?? 'Chi nhánh không khả dụng'}</Text>
          <Text style={s.heroTitle}>{shift.shift_name_snapshot}</Text>
          <Text style={s.heroText}>{formatInstant(shift.scheduled_start_at)} → {formatInstant(shift.scheduled_end_at)}</Text>
          <View style={s.badge}><Text style={s.badgeText}>{leave ? 'Nghỉ ca đã duyệt'
            : shift.status === 'CANCELLED' ? 'Đã hủy' : session ? stateLabels[session.state] : scheduleStatus(shift, now)}</Text></View>
        </View>
        <View style={s.card}>
          <View style={s.row}>
            <Metric title="Ngày chấm công" value={displayDay(shift.work_date) + '/' + shift.work_date.slice(0, 4)} />
            <Metric title="Nhân viên" value={data.employee ?? 'Không xem được hồ sơ'} />
          </View>
          <View style={s.row}>
            <Metric title="Giờ vào thực tế" value={formatTime(session?.checked_in_at)} />
            <Metric title="Giờ ra thực tế" value={formatTime(session?.checked_out_at)} />
            <Metric title="Giờ công ghi nhận" value={`${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`} />
            {!!data.credit?.closing && <Metric title="Bảng công" value={`Đã chốt công · Phiên bản ${data.credit.closing.version}`} />}
            {!!data.credit?.source && <Metric title="Nguồn ghi nhận" value={data.credit.source} />}
            {!!data.credit?.overtimeMinutes && <Metric title="Giờ làm thêm đã duyệt" value={`${data.credit.overtimeMinutes} phút`} />}
          </View>
          {adjustment && <View style={s.row}>
            <Metric title="Giờ điều chỉnh đã duyệt" value={`${formatTime(adjustment.proposed_in)} → ${formatTime(adjustment.proposed_out)}`} />
          </View>}
          <View style={s.row}>
            <Metric title="Được phép ra ngoài trong ca" value={away ? `${formatTime(away.proposed_in)} → ${formatTime(away.proposed_out)}` : 'Chưa có phép được duyệt'} />
            <Metric title="Nguồn phân ca" value={data.source ? sourceLabels[data.source] ?? 'Theo yêu cầu đã duyệt'
              : shift.created_by ? 'Phân lịch thủ công' : 'Chưa có thông tin nguồn'} />
          </View>
          {(late || early) && <View style={s.row}>
            {late && <Metric title="Xin đi muộn đã duyệt" value={formatTime(late.proposed_in)} />}
            {early && <Metric title="Xin về sớm đã duyệt" value={formatTime(early.proposed_out)} />}
          </View>}
          {!!shift.note && <Text style={s.note}>Ghi chú · {shift.note}</Text>}
          {!!shift.cancel_reason && <Text style={s.note}>Lý do hủy · {shift.cancel_reason}</Text>}
          {own && <Action kind="primary" disabled={!scheduled || (!checkIn && !checkOut)} onPress={() => router.push({
            pathname: '/attendance', params: { scheduleId: id },
          })}>{attendanceLabel}</Action>}
        </View>
        <View style={s.card}>
          <AttendanceCorrectionHistory scheduleId={id} canRevoke={canRevoke && !data.credit?.closing} refresh={refresh} prior={[
            ...(session ? [{ id: 'original', title: 'Chấm công gốc', source: 'Chấm công trực tiếp',
              start: session.checked_in_at, end: session.checked_out_at, at: session.checked_out_at ?? session.checked_in_at,
              replaced: !!adjustment,
              minutes: session.checked_out_at ? periodCreditMinutes(session.checked_in_at, session.checked_out_at, shift.break_minutes_snapshot) : 0 }] : []),
            ...approved.filter(item => item.kind === 'ADJUSTMENT').map(item => ({
              id: item.id, title: item.supplemental_type ? supplementalLabels[item.supplemental_type] : 'Điều chỉnh giờ chấm công',
              source: 'Yêu cầu bổ sung được duyệt', start: item.proposed_in, end: item.proposed_out,
              previousStart: item.original_in, previousEnd: item.original_out, reason: item.reason, at: item.decided_at,
              attachment: item.attachment_path, actor: item.decided_by, replaced: !!adjustment?.correction && item.supplemental_type !== 'OVERTIME',
              minutes: item.proposed_in && item.proposed_out ? periodCreditMinutes(item.proposed_in, item.proposed_out,
                item.supplemental_type === 'OVERTIME' ? 0 : shift.break_minutes_snapshot, data.credit?.temporary) : 0,
            })),
          ]} />
        </View>
        <View style={s.card}>
          <Text style={s.title}>{own ? 'Thao tác cho ca này' : 'Công việc của ca'}</Text>
          {(own ? menu : ['TASKS'] as Panel[]).map(item => {
            const existing = item === 'TASKS' ? undefined : activeRequest(item);
            const isAvailable = available(item);
            const isSelected = activePanel === item;
            return <Pressable key={item} accessibilityRole="button"
              accessibilityState={{ disabled: !isAvailable, selected: isSelected }}
              style={[s.menu, !isAvailable && s.menuDisabled]} disabled={!isAvailable}
              onPress={() => {
                if (item === 'TASKS') setPanel(isSelected ? null : item);
                else if (item === 'ADJUSTMENT') router.push({ pathname: '/supplemental-attendance', params: { scheduleId: id, date: shift.work_date } });
                else router.push({ pathname: '/shift-request/[id]/[kind]', params: { id, kind: item } });
              }}>
              <View style={s.menuIcon}><Icon name={icons[item]} size={20} /></View>
              <Text style={s.menuLabel}>{labels[item]}</Text>
              <Text style={existing ? s.menuMeta : s.value}>
                {existing ? requestStatusLabel(existing) : isSelected ? '⌃' : '›'}
              </Text>
            </Pressable>;
          })}
        </View>
        {activePanel === 'TASKS' ? <Tasks shift={shift} tasks={data.tasks} own={own} manage={data.canManage} now={now} refresh={refresh} />
          : null}
        {!!data.requests.length && <View style={s.card}>
          <Text style={s.title}>Yêu cầu của ca</Text>
          {data.requests.map(item => <View key={item.id} style={s.subcard}>
            <Text style={s.value}>{item.supplemental_type ? supplementalLabels[item.supplemental_type] : requestLabels[item.kind]} · {requestStatusLabel(item)}</Text>
            {!!item.counterpart_name && <Text style={s.label}>Nhân viên liên quan · {item.counterpart_name}</Text>}
            {!!item.counterpart_label && <Text style={s.label}>Ca đổi · {item.counterpart_label}</Text>}
            {!!item.proposed_shift_label && <Text style={s.label}>Ca đề xuất · {item.proposed_shift_label}</Text>}
            {!!(item.proposed_in || item.proposed_out) && <Text style={s.label}>
              {[item.proposed_in, item.proposed_out].filter((t): t is string => !!t).map(formatInstant).join(' → ')}
            </Text>}
            {!!item.reason && <Text style={s.note}>{item.reason}</Text>}
            {!!item.attachment_path && <RequestImagePreview path={item.attachment_path} />}
            {!!item.decided_at && <Text style={s.note}>Cập nhật {formatInstant(item.decided_at)}</Text>}
            {!!item.decision_note && <Text style={s.note}>{item.decision_note}</Text>}
            {!!item.supplemental_type && <Action onPress={() => router.push({ pathname: '/request-details/[id]', params: { id: item.id } })}>
              Chi tiết yêu cầu
            </Action>}
            {!item.supplemental_type && data.canManage && !own && item.counterpart_id !== uid && item.status === 'PENDING' && <View style={s.row}>
              <Action kind="primary" disabled={decision.pending || (!!item.counterpart_id && item.counterpart_accepted !== true)}
                onPress={() => void decision.submit(() => decideRequest(item.id, true), 'Đã duyệt yêu cầu.')}>Duyệt</Action>
              <Action kind="danger" disabled={decision.pending}
                onPress={() => void decision.submit(() => decideRequest(item.id, false), 'Đã từ chối yêu cầu.')}>Từ chối</Action>
            </View>}
          </View>)}
        </View>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

function SupplementalDetails({ id }: { id: string }) {
  const load = useCallback(() => readSupplementalShift(id), [id]);
  const { data, loading, error } = useFocusedScheduleData(load);
  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.content}>
      <ScheduleHeader title="Chi tiết ca làm việc" />
      <Feedback loading={loading} error={error || (data === null ? 'Không tìm thấy ca làm việc.' : undefined)} />
      {data && <View style={s.card}>
        <Text style={s.title}>{data.schedule.shift_name_snapshot}</Text>
        <Metric title="Trạng thái" value={data.status} />
        <Metric title="Ngày làm việc" value={data.schedule.work_date} />
        <Metric title="Giờ bắt đầu" value={formatTime(data.start)} />
        <Metric title="Giờ kết thúc" value={formatTime(data.end)} />
        <Metric title="Thời gian được ghi nhận" value={`${data.minutes} phút`} />
        <Action onPress={() => router.push({ pathname: '/request-details/[id]', params: { id } })}>Chi tiết yêu cầu</Action>
      </View>}
    </ScrollView>
  </SafeAreaView>;
}

function CorrectionDetails({ id, canRevoke }: { id: string; canRevoke: boolean }) {
  const load = useCallback(() => readCorrectionShift(id), [id]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.content}>
      <ScheduleHeader title="Chi tiết điều chỉnh công" />
      <Feedback loading={loading} error={error || (data === null ? 'Không tìm thấy điều chỉnh công.' : undefined)} />
      {data && <View style={s.card}>
        <Text style={s.title}>{correctionAuditHeading(data.correction)}</Text>
        <Metric title="Giờ công hiện tại" value={`${data.row?.minutes ?? 0} phút`} />
        <Metric title="Giờ Check-in gốc" value={formatTime(data.correction.original_in)} />
        <Metric title="Giờ Check-out gốc" value={formatTime(data.correction.original_out)} />
        {!!data.row?.source && <Metric title="Nguồn ghi nhận" value={data.row.source} />}
        <AttendanceCorrectionHistory scheduleId={data.correction.schedule_id ?? undefined} correctionId={id}
          canRevoke={canRevoke && !data.row?.closing} refresh={refresh} />
      </View>}
    </ScrollView>
  </SafeAreaView>;
}

export function ShiftDetailsScreen() {
  const { id, sent, panel, supplemental, correction } = useLocalSearchParams<{
    id: string; sent?: string; panel?: string; supplemental?: string; correction?: string;
  }>();
  const { session, profile } = useSession();
  return <ProtectedScreen roles={['EMPLOYEE', 'MANAGER', 'ADMIN']}>
    {typeof id === 'string' && session && profile?.id === session.user.id &&
      (correction === '1' ? <CorrectionDetails key={id + profile.id} id={id} canRevoke={profile.role === 'ADMIN'} /> :
        supplemental === '1' ? <SupplementalDetails key={id + profile.id} id={id} /> :
          <ShiftDetails key={id + profile.id} id={id} uid={profile.id} name={profile.full_name}
            sent={sent === '1'} initialTasks={panel === 'TASKS'} canRevoke={profile.role === 'ADMIN'} />)}
  </ProtectedScreen>;
}
