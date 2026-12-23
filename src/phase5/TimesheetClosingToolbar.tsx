import { ToolIcon } from '../components/scheduling/ToolIcon';
import { MonthButton, MonthSheet } from './MonthlyUI';
import { progress, type Review } from './reconciliation';
import { ReviewActions, type ReviewFilter } from './ReviewControls';
import { readPayroll } from '../payroll/service';
import { currentAttendanceMonth } from '../phase4/history';
import { useCallback, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { ConfirmationDialog, ReasonField, Warning } from '@/src/components/ConfirmationDialog';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { Icon } from '@/src/hrm/UI';
import { formatCalendarDate, formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { timesheetClosingStyles as s } from '@/src/styles/timesheetClosing.styles';
import { confirmZeroCredit, readClosingReview, setTimesheetClosed, type ClosingEvent, type ClosingIssue } from './timesheetClosing';
import { hours as hourLabel } from './TimesheetDashboard';
import { summarizeTimesheet, type TimesheetRow } from './timesheet';

const labels = {
  OPEN: 'Ca đang làm việc',
  UNFINISHED: 'Ca chưa kết thúc',
  MISSING: 'Ca thiếu chấm công chưa xử lý',
  PENDING: 'Yêu cầu đang chờ duyệt',
  OVERLAP: 'Khoảng giờ công bị trùng',
};

function openIssue(issue: ClosingIssue) {
  if (issue.kind === 'PENDING' || issue.target === 'REQUEST') {
    router.push({ pathname: '/request-details/[id]', params: { id: issue.record_id } });
  } else {
    router.push({ pathname: '/shift-details/[id]', params: { id: issue.record_id, ...(issue.target === 'CORRECTION' ? { correction: '1' } : {}) } });
  }
}

export function TimesheetClosingToolbar({ month, branch, branchName, admin, rows, employeesById, events, ready, canCloseMonth, refresh, handleIssues, reconciliation, serverNow, filter, select, mobile = false }: {
  mobile?: boolean;
  month: string; branch: string; branchName: string; admin: boolean; rows: TimesheetRow[]; employeesById?: ReadonlyMap<string, string>; events: ClosingEvent[];
  handleIssues: () => void;
  reconciliation?: Review; serverNow: number; filter: ReviewFilter; select: (value: ReviewFilter) => void;
  ready: boolean; canCloseMonth: boolean; refresh: () => Promise<unknown>;
}) {
  const load = useCallback(async () => {
    if (!ready) return null;
    const review = await readClosingReview(branch, month + '-01');
    if (!review) return null;
    const payroll = admin && review.period?.closed
      ? await readPayroll(branch, month).then(report => report.status).catch(() => undefined) : undefined;
    return { ...review, locked: payroll === 'CLOSED' || payroll === 'PAID' };
  }, [branch, month, admin, ready]);
  const review = useFocusedScheduleData(load);
  const [dialog, setDialog] = useState<'close' | 'early' | 'unlock' | 'history' | ClosingIssue>();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [menu, setMenu] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const [issueLimit, setIssueLimit] = useState(10);
  const period = review.data?.period;
  const issues = review.data?.issues ?? [];
  const closed = !!period?.closed;
  const now = useScheduleClock();
  const check = reconciliation && progress(reconciliation, serverNow);
  const { assigned, credited, supplemental, overtime } = summarizeTimesheet(rows, now);
  const totals = { scheduled: assigned, credited, supplemental, overtime };
  const shiftNames = new Map(rows.map(({ schedule }) => [schedule.id,
    [employeesById?.get(schedule.employee_id), schedule.shift_name_snapshot].filter(Boolean).join(' · ')]));
  const employees = new Set(rows.map(row => row.schedule.employee_id)).size;
  function show(next: typeof dialog) { setNote(''); setError(''); setDialog(next); }
  async function confirm() {
    if (running.current || !dialog || dialog === 'history') return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      if (typeof dialog === 'object') await confirmZeroCredit(dialog.record_id, note);
      else await setTimesheetClosed(branch, month + '-01', dialog !== 'unlock', period?.version ?? 0, note,
        dialog !== 'unlock' ? { ...totals, employees } : null, dialog === 'early');
      await Promise.all([review.refresh(), refresh()]);
      setDialog(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể cập nhật bảng công.');
      await Promise.all([review.refresh(), refresh()]);
    } finally { running.current = false; setBusy(false); }
  }
  const title = dialog === 'early' ? 'Chốt công sớm' : dialog === 'history' ? 'Lịch sử chốt công' : dialog === 'close' ? 'Chốt bảng công'
    : dialog === 'unlock' ? 'Mở khóa bảng công' : 'Xác nhận không tính công';
  return <View style={[s.panel, mobile ? { padding: 14, borderRadius: 14 } : { paddingBottom: 16 }]}>
    <View style={s.summary}>
      <View style={s.info}>
        <View style={s.row}>
          <Text style={s.heading}>Bảng công tháng {Number(month.slice(5))}</Text>
          <Text style={[s.badge, closed && s.closed]}>{review.loading || !ready ? 'Đang tải' :
            review.error || !review.data ? 'Chưa có trạng thái chốt' : closed ? 'Đã chốt' : reconciliation ? 'Đang đối chiếu' : 'Chưa chốt'}</Text>
        </View>
      </View>
      <View style={s.row}>
        {mobile ? (closed || !reconciliation) && <ToolIcon label="Thao tác khác" icon="ellipsis-horizontal" onPress={() => setMenu(true)} />
          : <Pressable accessibilityRole="button" onPress={() => show('history')} style={s.row}>
          <Icon name="time-outline" size={18} /><Text style={s.link}>Lịch sử chốt công</Text>
        </Pressable>}
        {menu && <MonthSheet title="Thao tác bảng công" close={() => setMenu(false)}>
          <MonthButton label="Lịch sử chốt công" icon="time-outline" onPress={() => { setMenu(false); show('history'); }} />
        </MonthSheet>}
        {review.data?.locked ? <Text style={s.warning}>Đã khóa do bảng lương</Text>
          : issues.length ? <Action kind="primary" disabled={busy || review.loading || !ready}
            onPress={() => { if (!showIssues) handleIssues(); setShowIssues(!showIssues); }}>
            {showIssues ? 'Ẩn vướng mắc' : 'Xử lý công'}
          </Action> : admin && !!review.data && (closed || (check?.allowed && (canCloseMonth || month === currentAttendanceMonth()))) &&
            <Action kind="primary" disabled={!ready || review.loading || busy}
              onPress={() => show(closed ? 'unlock' : canCloseMonth ? 'close' : 'early')}>
              {closed ? 'Mở khóa' : canCloseMonth ? 'Chốt bảng công' : 'Chốt công sớm'}
            </Action>}
      </View>
    </View>
    {!closed && ready && !!review.data && <ReviewActions mobile={mobile} history={() => show('history')} review={reconciliation} branch={branch} month={month}
      name={branchName} admin={admin} now={serverNow} count={employees} refresh={refresh} filter={filter} select={select}
      canSend={!issues.length && !review.loading && !busy} />}
    <Feedback loading={review.loading} error={review.error} />
    {!ready && <Text style={s.warning}>Chưa tải đủ dữ liệu kỳ công.</Text>}
    {showIssues && !!issues.length && <View style={s.row}>
      {Object.entries(labels).map(([kind, label]) => {
        const count = issues.filter(issue => issue.kind === kind).length;
        return count ? <Text key={kind} style={s.warning}>{'Còn ' + count + ' ' + label.toLocaleLowerCase('vi')}</Text> : null;
      })}
    </View>}
    {showIssues && issues.slice(0, issueLimit).map(issue => <View key={issue.kind + issue.record_id} style={s.issue}>
      <Text style={s.text}>{[formatCalendarDate(issue.work_date), shiftNames.get(issue.record_id), labels[issue.kind]].filter(Boolean).join(' · ')}</Text>
      <View style={s.row}>
        <Action onPress={() => openIssue(issue)}>Xem chi tiết</Action>
        {admin && issue.kind === 'MISSING' && rows.some(r => r.schedule.id === issue.record_id && (r.start || r.end)) && <Action onPress={() => show(issue)}>Xác nhận không tính công</Action>}
      </View>
    </View>)}
    {showIssues && issues.length > issueLimit && <Action onPress={() => setIssueLimit(issueLimit + 10)}>Xem thêm vướng mắc</Action>}
    {dialog && <ConfirmationDialog title={title} subtitle={`Tháng ${month.slice(5)}/${month.slice(0, 4)} · ${branchName}`}
      busy={busy} error={error} close={() => show(undefined)}
      confirm={dialog === 'history' ? undefined : () => void confirm()}
      disabled={dialog !== 'close' && !note.trim()}
      label={dialog === 'early' || dialog === 'close' ? 'Chốt công' : dialog === 'unlock' ? 'Mở khóa' : 'Xác nhận'}>
      {dialog === 'history' ? <>
        {events.length === 0 && <Text style={s.text}>Chưa có lịch sử chốt công.</Text>}
        {events.map(event => <View key={event.version + event.action} style={s.issue}>
          <Text style={s.heading}>{event.early ? 'Chốt công sớm' : event.action === 'CLOSE' ? 'Chốt công' : 'Mở khóa'} · Phiên bản {event.version}</Text>
          <Text style={s.text}>{event.actor_name ?? event.actor_id} · {formatInstant(event.occurred_at)}</Text>
          <Text style={s.text}>Giờ công khi chốt · {hourLabel(event.credited_minutes)}</Text>
          {!!event.note && <Text style={s.text}>{event.note}</Text>}
        </View>)}
      </> : <>
        {dialog === 'close' || dialog === 'early' ? <>
          <Text style={s.text}><Text style={s.bold}>{employees}</Text> nhân viên · Tổng giờ công <Text style={s.bold}>{hourLabel(totals.credited)}</Text></Text>
          {!!check?.automatic && <Warning>Hệ thống đã tự xác nhận cho {check.automatic} nhân viên. Việc này không có nghĩa là họ đã đồng ý với bảng công.</Warning>}
          <Warning>{dialog === 'early'
            ? 'Tháng chưa kết thúc. Sau khi chốt, bạn cần mở lại bảng công để chỉnh sửa hoặc phân thêm ca.'
            : 'Sau khi chốt, mọi thay đổi ảnh hưởng tới giờ công kỳ này sẽ bị khóa.'}</Warning>
        </> : typeof dialog === 'object' ? <Warning>
          Xác nhận ca ngày {formatCalendarDate(dialog.work_date)} không được tính công thường. Giờ làm thêm đã duyệt vẫn được giữ.
        </Warning> : <Warning>Mở khóa để cập nhật giờ công. Phiên bản {period?.version} vẫn được lưu trong lịch sử.</Warning>}
        <ReasonField busy={busy} value={note} onChange={setNote}
          label={dialog === 'close' ? 'Ghi chú (không bắt buộc)' : dialog === 'early' ? 'Lý do chốt sớm *' : dialog === 'unlock' ? 'Lý do mở khóa *' : 'Lý do *'}
          placeholder={dialog === 'close' ? 'Nhập ghi chú' : dialog === 'early' ? 'Nhập lý do chốt sớm' : 'Nhập lý do'} />
      </>}
    </ConfirmationDialog>}
  </View>;
}
