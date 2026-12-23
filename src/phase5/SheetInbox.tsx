import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, Feedback } from '../components/scheduling/Workspace';
import { ConfirmationDialog, ReasonField } from '../components/ConfirmationDialog';
import { ui } from '../hrm/DashboardUI';
import { formatCalendarDate, formatClock, formatInstant } from '../phase3/dates';
import { useFocusedScheduleData } from '../phase3/hooks';
import { attendanceWeekStyles as week } from '../styles/attendanceWeek.styles';
import { AttendanceCorrectionForm } from './AttendanceCorrectionPanel';
import { correctionRevision, listAttendanceCorrections } from './attendanceCorrections';
import { AbsenceButton } from './AbsenceControls';
import { hours, t } from './TimesheetDashboard';
import { m } from './MonthlyAttendanceTable';
import { useReviewAction } from './ReviewControls';
import { kinds, sheetRpc, type Report } from './reconciliation';
import { RequestImagePreview } from './RequestImagePreview';
import { loadTimesheetRange } from './service';

function ReportDetail({ report: f, uid, admin, refresh, close }: {
  report: Report; uid: string; admin: boolean; refresh: () => Promise<unknown>; close: () => void;
}) {
  const [mode, setMode] = useState<'reject' | 'apply'>();
  const [reason, setReason] = useState('');
  const { busy, error, run, clear } = useReviewAction(refresh);
  const current = useFocusedScheduleData(useCallback(async () => {
    const scope = { branchId: f.branch, employeeId: f.employee_id };
    const [rows, history] = await Promise.all([
      loadTimesheetRange(f.work_date, f.work_date, scope),
      f.shift_id ? listAttendanceCorrections({ scheduleId: f.shift_id }) : [],
    ]);
    return { rows, revision: correctionRevision(history) };
  }, [f]));
  const row = current.data?.rows.find(r => r.schedule.id === f.shift_id);
  const needsAdmin = f.adminOnly || (!!row && !row.assignment);
  const unavailable = !!f.shift_id && !row?.assignment && !row?.correction;
  function decide(action: 'REJECTED' | 'ESCALATE') {
    void run(() => sheetRpc('sheet_decide', { p_id: f.id, p_action: action, p_reason: reason }), close);
  }
  if (mode === 'apply' && current.data) return <Modal transparent animationType="fade" onRequestClose={() => setMode(undefined)}>
    <SafeAreaView style={week.overlay}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS !== 'web'}
        style={{ width: '96%', maxWidth: 620, maxHeight: '95%' }}>
        <View style={[week.dialog, { width: '100%', maxHeight: '100%' }]}>
          <Text style={[ui.heading, { padding: 16 }]}>Điều chỉnh công theo phản hồi</Text>
          <AttendanceCorrectionForm uid={uid} context={{
            feedbackId: f.id, employee: f.employee_id, name: f.name, code: f.code, department: 'Theo hồ sơ nhân viên',
            branch: f.branch, branchName: f.branchName, date: f.work_date, revision: current.data.revision,
            row, status: row?.status,
          }} close={() => setMode(undefined)} saved={async () => { close(); await refresh(); }} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
  return <ConfirmationDialog title={mode ? 'Từ chối phản hồi' : 'Phản hồi bảng công'} busy={busy}
    subtitle={f.name + ' · ' + f.branchName + ' · ' + formatCalendarDate(f.work_date)}
    close={() => { clear(); if (mode) setMode(undefined); else close(); }} error={error}
    confirm={mode ? () => decide('REJECTED') : undefined} label="Từ chối" disabled={!reason.trim()}>
    <Text style={ui.strong}>{kinds[f.kind]} · {formatInstant(f.sent_at)}</Text>
    <Text style={ui.body}>{f.body}</Text>
    {!!f.attachment && <RequestImagePreview path={f.attachment} />}
    {mode ? <ReasonField label="Lý do từ chối *" placeholder="Nhập lý do" value={reason} onChange={setReason} busy={busy} /> : <>
      <Feedback loading={current.loading} error={current.error} />
      <Text style={ui.strong}>Chấm công hiện tại</Text>
      {current.data?.rows.filter(r => !f.shift_id || r.schedule.id === f.shift_id).map(r =>
        <Text key={r.schedule.id} style={ui.body}>{r.schedule.shift_name_snapshot} · {r.start ? formatClock(r.start) : '—'} – {r.end ? formatClock(r.end) : '—'} · {hours(r.minutes)} · OT {hours(r.overtimeMinutes)} · {r.status}</Text>)}
      {current.data && !row && <Text style={m.meta}>{f.shift_id ? 'Ca không còn trong bảng công.' : 'Phản hồi thiếu ca, chưa có lịch tương ứng.'}</Text>}
      {f.decision ? <Text style={ui.strong}>{f.decision === 'APPLIED' ? 'Đã điều chỉnh' : 'Đã từ chối · ' + f.reason}</Text>
        : !admin && f.adminOnly ? <Text style={m.meta}>Đã chuyển Admin xử lý.</Text>
        : <View style={t.tools}>
          {row?.zero?.can_cancel && <AbsenceButton choices={[{ row, name: f.name }]} refresh={current.refresh} />}
          <Action disabled={busy} onPress={() => setMode('reject')}>Từ chối</Action>
          {!admin && <Action disabled={busy} onPress={() => decide('ESCALATE')}>Chuyển Admin</Action>}
          {unavailable && <Text style={m.meta}>Ca này không hỗ trợ điều chỉnh trực tiếp.</Text>}
          {row?.correction && !row.assignment && admin && <Text style={m.meta}>Khi áp dụng, bản bổ sung cũ sẽ được thu hồi và thay thế.</Text>}
          <Action kind="primary" disabled={busy || !current.data || current.loading || unavailable || (!admin && needsAdmin) || !!row?.zero?.absent}
            onPress={() => setMode('apply')}>Chấp nhận và điều chỉnh</Action>
        </View>}
    </>}
  </ConfirmationDialog>;
}

export function SheetInbox({ admin, uid, focus }: { admin: boolean; uid: string; focus?: string }) {
  const [open, setOpen] = useState(!!focus);
  const [selected, setSelected] = useState(focus);
  const load = useCallback(() => sheetRpc<Report[]>('sheet_inbox', { p_id: focus ?? null }), [focus]);
  const { data, error, refresh } = useFocusedScheduleData(load);
  const active = data?.find(f => f.id === selected);
  return <View style={m.panel}>
    <View style={t.between}>
      <Action onPress={() => { if (!open) void refresh(); setOpen(!open); }}>
        {'Phản hồi bảng công · ' + (data?.filter(f => !f.decision).length ?? 0)}
      </Action>
      {open && <Action onPress={() => void refresh()}>Làm mới</Action>}
    </View>
    {open && <>
      {!!error && <Text style={m.meta}>{error}</Text>}
      {data?.length === 0 && <Text style={m.meta}>Không có phản hồi cần xử lý.</Text>}
      {data?.map(f => <View key={f.id} style={t.between}>
        <View style={m.flex}>
          <Text style={ui.strong}>{f.name} · {f.branchName} · {formatCalendarDate(f.work_date)}</Text>
          <Text style={m.meta}>{kinds[f.kind]} · {f.decision ? 'Đã xử lý' : f.adminOnly ? 'Chờ Admin' : 'Chờ xử lý'}</Text>
        </View>
        <Action onPress={() => setSelected(f.id)}>Xem phản hồi</Action>
      </View>)}
    </>}
    {active && <ReportDetail key={active.id} report={active} admin={admin} uid={uid} close={() => setSelected(undefined)} refresh={refresh} />}
  </View>;
}
