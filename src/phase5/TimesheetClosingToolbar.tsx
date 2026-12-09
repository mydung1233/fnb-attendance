import { useCallback, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { Icon } from '@/src/hrm/UI';
import { formatInstant } from '@/src/phase3/dates';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { timesheetClosingStyles as s } from '@/src/styles/timesheetClosing.styles';
import { confirmZeroCredit, readClosingReview, setTimesheetClosed, type ClosingEvent, type ClosingIssue } from './timesheetClosing';
import type { TimesheetRow } from './timesheet';

const labels = {
  OPEN: 'Ca chấm công đang mở',
  UNFINISHED: 'Ca chưa kết thúc',
  MISSING: 'Ca thiếu giờ vào hoặc giờ ra',
  PENDING: 'Yêu cầu đang chờ xử lý',
  OVERLAP: 'Khoảng giờ công bị trùng',
};
const hourLabel = (minutes: number) => `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;

function openIssue(issue: ClosingIssue) {
  if (issue.kind === 'PENDING' || issue.target === 'REQUEST') {
    router.push({ pathname: '/request-details/[id]', params: { id: issue.record_id } });
  } else {
    router.push({ pathname: '/shift-details/[id]', params: { id: issue.record_id, ...(issue.target === 'CORRECTION' ? { correction: '1' } : {}) } });
  }
}

export function TimesheetClosingToolbar({ month, branch, branchName, admin, rows, events, ready, canCloseMonth, refresh }: {
  month: string; branch: string; branchName: string; admin: boolean; rows: TimesheetRow[]; events: ClosingEvent[];
  ready: boolean; canCloseMonth: boolean; refresh: () => Promise<unknown>;
}) {
  const load = useCallback(() => readClosingReview(branch, month + '-01'), [branch, month]);
  const review = useFocusedScheduleData(load);
  const [dialog, setDialog] = useState<'close' | 'unlock' | 'history' | ClosingIssue>();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [showIssues, setShowIssues] = useState(false);
  const [issueLimit, setIssueLimit] = useState(10);
  const period = review.data?.period;
  const issues = review.data?.issues ?? [];
  const closed = !!period?.closed;
  const totals = rows.reduce((sum, row) => ({
    scheduled: sum.scheduled + row.scheduledMinutes, credited: sum.credited + row.minutes,
    supplemental: sum.supplemental + row.supplementalMinutes, overtime: sum.overtime + row.overtimeMinutes,
  }), { scheduled: 0, credited: 0, supplemental: 0, overtime: 0 });
  const employees = new Set(rows.map(row => row.schedule.employee_id)).size;
  function show(next: typeof dialog) { setNote(''); setError(''); setDialog(next); }
  async function confirm() {
    if (running.current || !dialog || dialog === 'history') return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      if (typeof dialog === 'object') await confirmZeroCredit(dialog.record_id, note);
      else await setTimesheetClosed(branch, month + '-01', dialog === 'close', period?.version ?? 0, note,
        dialog === 'close' ? { ...totals, employees } : null);
      await Promise.all([review.refresh(), refresh()]);
      setDialog(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể cập nhật bảng công.');
      await Promise.all([review.refresh(), refresh()]);
    } finally { running.current = false; setBusy(false); }
  }
  const title = dialog === 'history' ? 'Lịch sử chốt công' : dialog === 'close' ? 'Chốt bảng công'
    : dialog === 'unlock' ? 'Mở khóa bảng công' : 'Xác nhận không tính công';
  return <View style={s.panel}>
    <View style={s.row}>
      <Icon name={closed ? 'lock-closed-outline' : 'lock-open-outline'} size={18} />
      <Text style={s.heading}>{branchName}</Text>
      <Text style={[s.badge, closed && s.closed]}>{review.loading ? 'Đang tải' :
        review.error || !review.data ? 'Chưa có trạng thái chốt' : closed ? `Đã chốt công · Phiên bản ${period?.version}` : 'Chưa chốt công'}</Text>
    </View>
    <View style={s.row}>
      <Text style={s.text}>{employees} nhân viên</Text>
      <Text style={s.text}>Theo lịch {hourLabel(totals.scheduled)}</Text>
      <Text style={s.text}>Tính công {hourLabel(totals.credited)}</Text>
      <Text style={s.text}>Bổ sung {hourLabel(totals.supplemental)}</Text>
      <Text style={s.text}>Làm thêm {hourLabel(totals.overtime)}</Text>
    </View>
    <Feedback loading={review.loading} error={review.error} />
    {!!review.data && !closed && <View style={s.row}>
      {Object.entries(labels).map(([kind, label]) => <Text key={kind} style={s.text}>
        {label} · {issues.filter(issue => issue.kind === kind).length}
      </Text>)}
    </View>}
    <View style={s.row}>
      {admin && !!review.data && <Action kind="primary"
        disabled={!ready || review.loading || busy || (!closed && (!canCloseMonth || issues.length > 0))}
        onPress={() => show(closed ? 'unlock' : 'close')}>{closed ? 'Mở khóa bảng công' : 'Chốt bảng công'}</Action>}
      <Action onPress={() => show('history')}>Lịch sử chốt công</Action>
      {!!issues.length && <Action onPress={() => setShowIssues(!showIssues)}>{showIssues ? 'Ẩn vướng mắc' : 'Xem vướng mắc'}</Action>}
    </View>
    {showIssues && issues.slice(0, issueLimit).map(issue => <View key={issue.kind + issue.record_id} style={s.issue}>
      <Text style={s.text}>{issue.work_date} · {labels[issue.kind]}</Text>
      <View style={s.row}>
        <Action onPress={() => openIssue(issue)}>Xem chi tiết</Action>
        {admin && issue.kind === 'MISSING' && <Action onPress={() => show(issue)}>Xác nhận không tính công</Action>}
      </View>
    </View>)}
    {showIssues && issues.length > issueLimit && <Action onPress={() => setIssueLimit(issueLimit + 10)}>Xem thêm vướng mắc</Action>}
    {dialog && <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) show(undefined); }}>
      <SafeAreaView style={s.overlay}>
        <ScrollView style={s.dialog} contentContainerStyle={s.dialogContent} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={s.heading}>{title}</Text>
          <Text style={s.text}>{month} · {branchName}</Text>
          {dialog === 'history' ? <>
            {events.length === 0 && <Text style={s.text}>Chưa có lịch sử chốt công.</Text>}
            {events.map(event => <View key={event.version + event.action} style={s.issue}>
              <Text style={s.heading}>{event.action === 'CLOSE' ? 'Chốt công' : 'Mở khóa'} · Phiên bản {event.version}</Text>
              <Text style={s.text}>{event.actor_name ?? event.actor_id} · {formatInstant(event.occurred_at)}</Text>
              <Text style={s.text}>Giờ công khi chốt · {hourLabel(event.credited_minutes)}</Text>
              {!!event.note && <Text style={s.text}>{event.note}</Text>}
            </View>)}
          </> : <>
            {dialog === 'close' ? <>
              <Text style={s.text}>{employees} nhân viên · {hourLabel(totals.credited)} tính công</Text>
              <Text style={s.text}>Bổ sung {hourLabel(totals.supplemental)} · Làm thêm {hourLabel(totals.overtime)}</Text>
              <Text style={s.text}>Sau khi chốt, mọi thay đổi ảnh hưởng tới giờ công kỳ này sẽ bị khóa.</Text>
            </> : typeof dialog === 'object' ? <Text style={s.text}>
              Xác nhận ca ngày {dialog.work_date} không được tính công thường. Giờ làm thêm đã duyệt vẫn được giữ.
            </Text> : <Text style={s.text}>Mở khóa để cập nhật giờ công. Phiên bản {period?.version} vẫn được lưu trong lịch sử.</Text>}
            <Text style={s.text}>{dialog === 'close' ? 'Ghi chú chốt (không bắt buộc)' : 'Lý do (bắt buộc)'}</Text>
            <TextInput accessibilityLabel={dialog === 'close' ? 'Ghi chú chốt' : 'Lý do'} editable={!busy}
              style={s.field} multiline maxLength={500} value={note} onChangeText={setNote} />
            <Feedback loading={busy} error={error} />
          </>}
          <View style={s.row}>
            <Action disabled={busy} onPress={() => show(undefined)}>{dialog === 'history' ? 'Đóng' : 'Hủy'}</Action>
            {dialog !== 'history' && <Action kind="primary" disabled={busy || (dialog !== 'close' && !note.trim())}
              onPress={() => void confirm()}>{`Xác nhận ${title.toLocaleLowerCase('vi')}`}</Action>}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </View>;
}
