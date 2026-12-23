import { breakLabel } from '@/src/phase3/shiftBreak';
import { useCallback, useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useWindowDimensions, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action, Feedback, Field } from '@/src/components/scheduling/Workspace';
import { isDesktopWeb, sidebarWidth } from '@/src/styles/workspace.styles';
import { formatCalendarDate, businessDate, formatClock } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock, useSchedulingMutation } from '@/src/phase3/hooks';
import { scheduleStatus } from '@/src/phase3/personal';
import type { WorkSchedule } from '@/src/phase3/types';
import { stateLabels } from '@/src/phase4/history';
import { theme } from '@/src/styles/theme';
import { shiftDetailsStyles as s } from '@/src/styles/shiftDetails.styles';
import { canRequest, requestKinds, requestLabels, requestStatusLabel, type RequestKind } from './requestPolicy';
import { checkInWindow } from '@/src/phase4/checkIn';
import { decideRequest, loadTimesheetRange, readCorrectionShift, readShiftDetails, readSupplementalShift, saveShiftTask, type ShiftTask } from './service';
import { RequestImagePreview } from './RequestImagePreview';
import { Icon, type IconName } from '@/src/hrm/UI';
import { historyCredit, type TimesheetRow } from './timesheet';
import { CatalogDialog } from '@/src/hrm/Catalog';
import { AbsenceButton, AbsenceInfo } from './AbsenceControls';
import { AttendanceCorrectionForm, AttendanceCorrectionHistory, correctionAuditHeading } from './AttendanceCorrectionPanel';
import { supplementalLabels } from './supplementalAttendance';

const icons: Record<RequestKind, IconName> = {
  LEAVE: 'calendar-clear-outline', EXCHANGE: 'swap-horizontal-outline',
  REPLACEMENT: 'people-outline', RESCHEDULE: 'repeat-outline', LATE: 'log-in-outline', EARLY: 'log-out-outline',
  TEMPORARY_LEAVE: 'walk-outline', ADJUSTMENT: 'create-outline',
};
const formatTime = (value?: string | null) => value ? instant(value) : 'Chưa ghi nhận';
const sourceLabels: Partial<Record<RequestKind, string>> = {
  EXCHANGE: 'Đổi ca đã duyệt', REPLACEMENT: 'Làm thay theo yêu cầu đã duyệt', LEAVE: 'Làm thay theo yêu cầu nghỉ ca đã duyệt', RESCHEDULE: 'Xoay ca đã duyệt',
};

function ShiftHeading() {
  const { width } = useWindowDimensions();
  if (!isDesktopWeb(width)) return <ScheduleHeader title="Chi tiết ca làm" />;
  return <View style={s.pageIntro}>
    <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => router.canGoBack() ? router.back() : router.navigate('/dashboard')}
      style={[s.inline, s.compact, { minHeight: 32 }]}>
      <Icon name="arrow-back" size={18} /><Text style={s.emphasis}>Quay lại</Text>
    </Pressable>
    <Text accessibilityRole="header" style={s.heading}>Chi tiết ca làm</Text>
    <Text style={s.label}>Theo dõi thông tin ca làm, chấm công và các yêu cầu liên quan.</Text>
  </View>;
}

const duration = (minutes?: number) => minutes == null ? '—' : Math.floor(minutes / 60) + ' giờ ' + minutes % 60 + ' phút';
const instant = (time: string) => formatClock(time) + ' · ' + formatCalendarDate(businessDate(new Date(time)));

function BannerItem({ icon, value }: { icon: IconName; value: string }) {
  return <View style={s.heroPair}><Icon name={icon} color="#fff" size={18} />
    <Text style={[s.heroText, { flexShrink: 1 }]}>{value}</Text>
  </View>;
}

function CreditSummary({ row }: { row?: TimesheetRow }) {
  if (!row) return null;
  const regular = row.regularMinutes ?? Math.max(0, row.minutes - row.supplementalMinutes - row.overtimeMinutes);
  const supplemental = row.supplementalMinutes + row.overtimeMinutes;
  return <View style={s.creditSummary}>
    <View style={[s.creditMetric, s.creditPrimary]}>
      <Text style={s.creditLabel}>Tổng giờ công</Text>
      <Text style={s.creditTotal}>{duration(row.minutes)}</Text>
    </View>
    {regular > 0 && <View style={s.creditMetric}>
      <Text style={s.creditLabel}>Công trong ca</Text>
      <Text style={s.creditValue}>{duration(regular)}</Text>
    </View>}
    {supplemental > 0 && <View style={s.creditMetric}>
      <Text style={s.creditLabel}>Công bổ sung</Text>
      <Text style={s.creditValue}>{duration(supplemental)}</Text>
    </View>}
  </View>;
}

function SectionTitle({ icon, title }: { icon: IconName; title: string }) {
  return <View style={s.heroPair}>
    <Icon name={icon} size={20} />
    <Text accessibilityRole="header" style={[s.title, s.grow]}>{title}</Text>
  </View>;
}

function AttendanceTable({ rows }: { rows: string[][] }) {
  return <View style={s.grid}>
    {[['Nội dung', 'Giờ vào', 'Giờ ra'], ...rows].map((line, index) =>
      <View key={line[0]} style={[s.line, index ? s.rule : s.head, index === 3 && s.teal]}>
        {line.map((value, col) => <Text key={col} style={[s.cell, !col && s.first, !index && s.tableLabel, value === 'Chưa ghi nhận' && s.label, index === 3 && s.emphasis]}>{value}</Text>)}
      </View>)}
  </View>;
}

function Metric({ title, value }: { title: string; value: string }) {
  return <View style={s.metric}><Text style={s.label}>{title}</Text><Text style={s.value}>{value}</Text></View>;
}

function Tasks({ shift, tasks, own, manage, now, refresh }: {
  shift: WorkSchedule; tasks: ShiftTask[]; own: boolean; manage: boolean; now: number; refresh: () => Promise<boolean>;
}) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (tasks.length) setExpanded(true);
  }, [tasks.length]);
  const [title, setTitle] = useState('');
  const [review, setReview] = useState<{ id: string; note: string }>();
  const mutation = useSchedulingMutation(refresh);
  const scheduled = shift.status === 'SCHEDULED';
  return <View style={s.card}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={s.heroPair} onPress={() => setExpanded(!expanded)}>
      <Icon name="checkbox-outline" size={20} />
      <Text style={[s.title, s.grow]}>Công việc của ca</Text>
      {!!tasks.length && <Text style={[s.pill, s.teal, s.emphasis]}>{tasks.filter(task => task.completed_at).length}/{tasks.length}</Text>}
      <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} />
    </Pressable>
    {expanded && <>
    <Feedback error={mutation.error} success={mutation.success} />
    {!tasks.length && <View style={s.empty}><Icon name="list-outline" /><Text style={[s.label, s.grow]}>Ca này chưa có công việc</Text></View>}
    {tasks.map(task => <View key={task.id} style={s.subcard}>
      <Text style={s.value}>{task.title}</Text>
      <Text style={[s.pill, s.compact, task.reviewed_at ? s.active : task.completed_at && s.waiting]}>{task.reviewed_at ? 'Quản lý đã xác nhận' : task.completed_at ? 'Đã làm · Chờ xác nhận' : 'Chưa hoàn thành'}</Text>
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
    </>}
  </View>;
}

function ShiftDetails({ id, uid, name, sent, initialTasks, canRevoke }: {
  id: string; uid: string; name: string | null; sent: boolean; initialTasks: boolean; canRevoke: boolean;
}) {
  const { width } = useWindowDimensions();
  const desktop = isDesktopWeb(width);
  const wide = width - (desktop ? sidebarWidth : 0) >= 880;
  const [detailsOpen, setDetailsOpen] = useState(false);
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
  const [correct, setCorrect] = useState(false);
  const own = shift?.employee_id === uid;
  const session = data?.session;
  const approved = data?.requests.filter(row => row.status === 'APPROVED') ?? [];
  const visibleRequests = data?.requests.filter(row => !(row.kind === 'ADJUSTMENT' && row.status === 'APPROVED')) ?? [];
  const leave = approved.some(row => row.kind === 'LEAVE');
  const away = approved.find(row => row.kind === 'TEMPORARY_LEAVE');
  const adjustment = data?.credit?.adjustment;
  const hasApprovedTimes = !!adjustment || (!!data?.credit?.closing &&
    (data.credit.start !== session?.checked_in_at || data.credit.end !== session?.checked_out_at));
  const late = approved.find(row => row.kind === 'LATE');
  const early = approved.find(row => row.kind === 'EARLY');
  const overnight = shift && businessDate(new Date(shift.scheduled_end_at)) !== shift.work_date;
  const clock = (value?: string | null) => !value ? 'Chưa ghi nhận'
    : !overnight && businessDate(new Date(value)) === shift?.work_date ? formatClock(value) : instant(value);
  const scheduled = shift?.status === 'SCHEDULED' && !leave;
  const checkOut = session?.state === 'OPEN' && now > Date.parse(session.checked_in_at) && now <= Date.parse(session.checkout_deadline_at);
  const window = data?.credit && checkInWindow({
    ...data.credit.schedule, approvedLateUntil: data.credit.approvedLateUntil ?? undefined,
  });
  const checkIn = !session && !!window && now >= window.opens && now <= window.last && now < window.end;
  const activeRequest = (item: RequestKind) => item !== 'ADJUSTMENT' && data?.requests.find(row => row.kind === item && row.status !== 'REJECTED');
  const available = (item: RequestKind) => (!!shift && own && !leave && !data?.credit?.closing && canRequest(item, shift, now)
    && !activeRequest(item));
  const decisionStatus = data?.credit && (data.credit.zero?.resolved || data.credit.status === 'Chờ xác nhận' || data.credit.adjustment)
    ? data.credit.status : undefined;
  const attendanceLabel = leave ? 'Nghỉ có phép' : decisionStatus ? decisionStatus
    : shift?.status === 'CANCELLED' ? 'Ca đã hủy'
      : checkOut ? 'Chấm công ra'
        : session?.state === 'COMPLETED' ? 'Đã chấm công'
          : session?.state === 'MISSING_CHECKOUT' ? 'Quá hạn chấm công ra'
            : checkIn ? 'Chấm công vào' : 'Ngoài khung giờ chấm công';

  return <SafeAreaView style={s.safe}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, desktop && s.desktop]}>
      <ShiftHeading />
      <Feedback loading={loading} error={error || decision.error} success={decision.success ?? (sent ? 'Đã gửi yêu cầu.' : undefined)} />
      {!loading && !error && !data && <Text style={s.label}>Ca làm không khả dụng.</Text>}
      {!!error && <Action onPress={() => void refresh()}>Tải lại</Action>}
      {data && shift && <>
        <View style={s.hero}>
          <View style={s.heroGroup}>
            <Text style={s.branch}>{data.branch ?? 'Chi nhánh không khả dụng'}</Text>
            <Text style={s.heroTitle}>{shift.shift_name_snapshot}</Text>
          </View>
          <View style={s.heroGroup}>
            <BannerItem icon="calendar-outline" value={formatCalendarDate(shift.work_date)} />
            <BannerItem icon="time-outline" value={clock(shift.scheduled_start_at) + ' → ' + clock(shift.scheduled_end_at)} />
          </View>
          <View style={s.heroGroup}>
            <BannerItem icon="person-outline" value={data.employee ?? 'Không xem được hồ sơ'} />
            <View style={s.badge}><Text style={s.badgeText}>{leave ? 'Nghỉ có phép' : decisionStatus ? decisionStatus
              : shift.status === 'CANCELLED' ? 'Đã hủy' : session ? stateLabels[session.state] : scheduleStatus(shift, now)}</Text></View>
          </View>
        </View>
        <CreditSummary row={data.credit} />
        {data.credit && data.canManage && !own && <>
          <AbsenceInfo row={data.credit} />
          <View style={s.row}>
            <AbsenceButton choices={[{ row: data.credit, name: data.employee ?? '' }]} refresh={refresh} />
            {data.credit.zero?.eligible && <Action kind="primary" onPress={() => setCorrect(true)}>Bổ sung công</Action>}
          </View>
          {correct && data.credit.zero?.eligible && <CatalogDialog title="Bổ sung công" close={() => setCorrect(false)}>
            <AttendanceCorrectionHistory scheduleId={id} canRevoke={false} refresh={refresh}>
              {({ revision, blockedReason }) => blockedReason ? <Text>{blockedReason}</Text> :
                <AttendanceCorrectionForm uid={uid} close={() => setCorrect(false)} saved={refresh} context={{
                  employee: shift.employee_id, name: data.employee ?? '', code: '', department: '', branch: shift.branch_id,
                  branchName: data.branch ?? '', date: shift.work_date, row: data.credit, revision, status: data.credit?.status,
                }} />}
            </AttendanceCorrectionHistory>
          </CatalogDialog>}
        </>}
        <View style={wide ? s.columns : s.column}>
        <View style={[s.column, wide && { flex: 3 }]}>
        <View style={s.card}>
          <SectionTitle icon="time-outline" title="Thông tin chấm công" />
          <AttendanceTable rows={[
            ['Theo lịch', clock(shift.scheduled_start_at), clock(shift.scheduled_end_at)],
            ['Thực tế', clock(session?.checked_in_at), clock(session?.checked_out_at)],
            ['Đã duyệt', hasApprovedTimes ? clock(data.credit?.start) : 'Chưa có', hasApprovedTimes ? clock(data.credit?.end) : 'Chưa có'],
          ]} />
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }}
            style={s.detailsToggle} onPress={() => setDetailsOpen(!detailsOpen)}>
            <Text style={s.detailsLink}>{detailsOpen ? 'Ẩn chi tiết' : 'Xem chi tiết'}</Text>
            <Icon name={detailsOpen ? 'chevron-up' : 'chevron-down'} size={16} color={theme.colors.action} />
          </Pressable>
          {detailsOpen && <View style={s.detailList}>
            {shift.break_minutes_snapshot > 0 && <Metric title="Giữa ca" value={breakLabel(shift)} />}
            {!!data.credit?.closing && <Metric title="Bảng công" value={`Đã chốt · Phiên bản ${data.credit.closing.version}`} />}
            {!!data.credit?.source && <Metric title="Nguồn ghi nhận công" value={data.credit.source} />}
            {!!data.credit?.overtimeMinutes && <Metric title="Giờ làm thêm đã duyệt" value={`${data.credit.overtimeMinutes} phút`} />}
            {away && <Metric title="Được phép ra ngoài trong ca" value={`${formatTime(away.proposed_in)} → ${formatTime(away.proposed_out)}`} />}
            <Metric title="Nguồn phân ca" value={data.source ? sourceLabels[data.source] ?? 'Theo yêu cầu đã duyệt'
              : shift.created_by ? 'Phân lịch thủ công' : 'Chưa có thông tin nguồn'} />
            {late && <Metric title="Xin đi muộn đã duyệt" value={formatTime(late.proposed_in)} />}
            {early && <Metric title="Xin về sớm đã duyệt" value={formatTime(early.proposed_out)} />}
          </View>}
          {!!shift.note && <Text style={s.note}>Ghi chú · {shift.note}</Text>}
          {!!shift.cancel_reason && <Text style={s.note}>Lý do hủy · {shift.cancel_reason}</Text>}
          {own && <Action kind="primary" disabled={!scheduled || (!checkIn && !checkOut)} onPress={() => router.push({
            pathname: '/attendance', params: { scheduleId: id },
          })}>{attendanceLabel}</Action>}
        </View>
        </View>
        <View style={[s.column, wide && { flex: 2 }]}>
        <Tasks key={initialTasks ? 'tasks' : 'shift'} shift={shift} tasks={data.tasks} own={own} manage={data.canManage} now={now} refresh={refresh} />
        <View style={s.card}>
          <SectionTitle icon="documents-outline" title="Yêu cầu & lịch sử điều chỉnh" />
          {!visibleRequests.length && <View style={s.empty}><Icon name="document-text-outline" /><Text style={[s.label, s.grow]}>Chưa có yêu cầu đang xử lý hoặc bị từ chối</Text></View>}
          {visibleRequests.map(item => <View key={item.id} style={s.requestItem}>
            <View style={s.inline}>
              <Text style={[s.value, { flexGrow: 1, flexBasis: 140 }]}>{item.supplemental_type ? supplementalLabels[item.supplemental_type] : requestLabels[item.kind]}</Text>
              <Text style={[s.pill, item.status === 'PENDING' ? s.waiting : item.status === 'APPROVED' ? s.active : item.status === 'REJECTED' && s.rejected]}>{requestStatusLabel(item)}</Text>
            </View>
            {!!item.counterpart_name && <Text style={s.label}>Nhân viên liên quan · {item.counterpart_name}</Text>}
            {!!item.counterpart_label && <Text style={s.label}>Ca đổi · {item.counterpart_label}</Text>}
            {!!item.proposed_shift_label && <Text style={s.label}>Ca đề xuất · {item.proposed_shift_label}</Text>}
            {!!(item.proposed_in || item.proposed_out) && <Text style={s.emphasis}>
              {item.proposed_in && !item.proposed_out ? 'Giờ vào · ' : item.proposed_out && !item.proposed_in ? 'Giờ ra · ' : ''}
              {[item.proposed_in, item.proposed_out].filter((t): t is string => !!t).map(instant).join(' → ')}
            </Text>}
            {!!item.reason && <Text style={s.note}>Lý do · {item.reason}</Text>}
            {!!item.attachment_path && <RequestImagePreview path={item.attachment_path} />}
            {!!item.decided_at && <Text style={s.note}>Cập nhật · {instant(item.decided_at)}</Text>}
            {!!item.decision_note && <Text style={s.note}>Phản hồi · {item.decision_note}</Text>}
            {!item.decided_at && !!item.created_at && <Text style={s.note}>Đã gửi · {instant(item.created_at)}</Text>}
            <View style={s.compact}><Action onPress={() => router.push({ pathname: '/request-details/[id]', params: { id: item.id } })}>
              Chi tiết yêu cầu
            </Action></View>
            {!item.supplemental_type && data.canManage && !own && item.counterpart_id !== uid && item.status === 'PENDING' && <View style={s.row}>
              <Action kind="primary" disabled={decision.pending || (!!item.counterpart_id && item.counterpart_accepted !== true)}
                onPress={() => void decision.submit(() => decideRequest(item.id, true), 'Đã duyệt yêu cầu.')}>Duyệt</Action>
              <Action kind="danger" disabled={decision.pending}
                onPress={() => void decision.submit(() => decideRequest(item.id, false), 'Đã từ chối yêu cầu.')}>Từ chối</Action>
            </View>}
          </View>)}
          <AttendanceCorrectionHistory timeline scheduleId={id} canRevoke={canRevoke && !data.credit?.closing} refresh={refresh} prior={[
            ...(session ? [{ id: 'original', title: 'Chấm công gốc', source: 'Chấm công trực tiếp',
              start: session.checked_in_at, end: session.checked_out_at, at: session.checked_out_at ?? session.checked_in_at,
              replaced: !!adjustment,
              minutes: session.checked_out_at ? historyCredit(data.credit, session.checked_in_at, session.checked_out_at) : 0 }] : []),
            ...approved.filter(item => item.kind === 'ADJUSTMENT').map(item => ({
              id: item.id, title: item.supplemental_type ? supplementalLabels[item.supplemental_type] : 'Điều chỉnh giờ chấm công',
              source: 'Yêu cầu bổ sung được duyệt', start: item.proposed_in, end: item.proposed_out,
              previousStart: item.original_in, previousEnd: item.original_out, reason: item.reason, at: item.decided_at,
              attachment: item.attachment_path, actor: item.decided_by, replaced: !!adjustment?.correction && item.supplemental_type !== 'OVERTIME',
              minutes: item.proposed_in && item.proposed_out ? historyCredit(data.credit, item.proposed_in, item.proposed_out, item.supplemental_type === 'OVERTIME') : 0,
            })),
          ]} />
        </View>
        {own && <View style={s.card}>
          <SectionTitle icon="grid-outline" title="Thao tác cho ca này" />
          {requestKinds.map(item => {
            const existing = activeRequest(item);
            const isAvailable = available(item);
            return <Pressable key={item} accessibilityRole="button"
              accessibilityState={{ disabled: !isAvailable }}
              style={[s.menu, !isAvailable && s.menuDisabled]} disabled={!isAvailable}
              onPress={() => {
                if (item === 'ADJUSTMENT') router.push({ pathname: '/supplemental-attendance', params: { scheduleId: id, date: shift.work_date } });
                else router.push({ pathname: '/shift-request/[id]/[kind]', params: { id, kind: item } });
              }}>
              <View style={s.menuIcon}><Icon name={icons[item]} size={20} /></View>
              <Text style={s.menuLabel}>{requestLabels[item]}</Text>
              <Text style={existing ? s.menuMeta : s.value}>
                {existing ? requestStatusLabel(existing) : '›'}
              </Text>
            </Pressable>;
          })}
        </View>}
        </View>
        </View>
      </>}
    </ScrollView>
  </SafeAreaView>;
}

function SupplementalDetails({ id }: { id: string }) {
  const load = useCallback(() => readSupplementalShift(id), [id]);
  const { data, loading, error } = useFocusedScheduleData(load);
  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.content}>
      <ShiftHeading />
      <Feedback loading={loading} error={error || (data === null ? 'Không tìm thấy ca làm việc.' : undefined)} />
      {data && <View style={s.card}>
        <Text style={s.title}>{data.schedule.shift_name_snapshot}</Text>
        <Metric title="Trạng thái" value={data.status} />
        <Metric title="Ngày làm việc" value={formatCalendarDate(data.schedule.work_date)} />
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
        <AttendanceCorrectionHistory timeline scheduleId={data.correction.schedule_id ?? undefined} correctionId={id}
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
