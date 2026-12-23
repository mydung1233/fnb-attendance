import { useCallback, useState, type ReactNode } from 'react';
import { Icon } from '@/src/hrm/UI';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Feedback } from '@/src/components/scheduling/Workspace';
import { businessDate, formatClock, formatInstant } from '@/src/phase3/dates';
import { useScheduleClock, useSchedulingData } from '@/src/phase3/hooks';
import { attendanceWeekStyles as week } from '@/src/styles/attendanceWeek.styles';
import { shiftRequestStyles as form } from '@/src/styles/shiftRequest.styles';
import { shiftDetailsStyles as detail } from '@/src/styles/shiftDetails.styles';
import { correctionStyles as s } from '@/src/styles/attendanceCorrection.styles';
import { applyAttendanceCorrection, correctionRevision, listAttendanceCorrections, newCorrectionId,
  revokeAttendanceCorrection, type AttendanceCorrection } from './attendanceCorrections';
import { ReadOnlyField, RequestField, RequestSelect, displayRequestDate } from './RequestFields';
import { RequestImageField } from './RequestImageField';
import { RequestImagePreview } from './RequestImagePreview';
import { uploadRequestImage, type RequestImage } from './requestAttachments';
import { inputInstant } from './requestPolicy';
import { supplementalLabels, supplementalTypes, type SupplementalType } from './supplementalAttendance';
import { PeriodField } from './SupplementalAttendanceScreen';
import { correctionSource, previewCorrection, type TimesheetRow } from './timesheet';

const instant = (value?: string | null) => value ? formatInstant(value) : 'Chưa ghi nhận';
const period = (start?: string | null, end?: string | null) => `${instant(start)} → ${instant(end)}`;
const hours = (value: number) => `${value < 0 ? '−' : ''}${Math.floor(Math.abs(value) / 60)} giờ ${Math.abs(value) % 60} phút`;
const statuses = { EFFECTIVE: 'Có hiệu lực', REVOKED: 'Đã thu hồi', SUPERSEDED: 'Đã được thay thế' };

function Action({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[s.action, disabled && week.pressed]}><Text style={s.actionText}>{label}</Text></Pressable>;
}

export type CorrectionContext = {
  feedbackId?: string;
  employee: string; name: string; code: string; department: string; branch: string; branchName: string; date: string;
  row?: TimesheetRow; status?: string; revision?: string | null;
};

export function AttendanceCorrectionForm({ context, uid, close, saved }: {
  context: CorrectionContext; uid: string; close: () => void; saved: () => Promise<unknown>;
}) {
  const { row, date } = context;
  const now = useScheduleClock();
  const schedule = row?.assignment;
  const types = schedule ? supplementalTypes.filter(type => type === 'CORRECTION' || type === 'OVERTIME' ||
    (type === 'MISSING_IN' && !row?.start) || (type === 'MISSING_OUT' && !!row?.start && !row?.end) ||
    (type === 'MISSING_BOTH' && !row?.start && !row?.end)) : ['UNASSIGNED', 'OVERTIME'] as const;
  const initialStart = row?.start ?? schedule?.scheduled_start_at;
  const initialEnd = row?.end ?? schedule?.scheduled_end_at;
  const [type, setType] = useState<SupplementalType>(types.find(id => id === 'MISSING_OUT' || id === 'MISSING_BOTH') ?? types[0]);
  const [fromDate, setFromDate] = useState(initialStart ? businessDate(new Date(initialStart)) : date);
  const [toDate, setToDate] = useState(initialEnd ? businessDate(new Date(initialEnd)) : date);
  const [fromTime, setFromTime] = useState(initialStart ? formatClock(initialStart) : '');
  const [toTime, setToTime] = useState(initialEnd ? formatClock(initialEnd) : '');
  const [reason, setReason] = useState('');
  const [image, setImage] = useState<RequestImage>();
  const [operation, setOperation] = useState(newCorrectionId);
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const overtime = type === 'OVERTIME';
  const start = type === 'MISSING_OUT' ? row?.start ?? null : inputInstant(`${fromDate} ${fromTime}`);
  const retainEnd = type === 'MISSING_IN' && !!row?.end;
  const end = retainEnd ? row.end : inputInstant(`${toDate} ${toTime}`);
  const duration = start && end ? Date.parse(end) - Date.parse(start) : NaN;
  const elapsed = Math.floor(duration / 60_000);
  const valid = !!start && !!end && duration > 0 && duration <= 86_400_000 &&
    Date.parse(end) <= now && (!!schedule || fromDate === date);
  const current = row?.minutes ?? 0;
  const currentOvertime = row?.overtimeMinutes ?? 0;
  const credited = valid && start && end ? previewCorrection(row, start, end, overtime) : 0;
  const total = overtime ? current + credited : currentOvertime + credited;
  const change = (update: () => void) => { update(); setConfirm(false); setError(''); setOperation(newCorrectionId()); };

  async function submit() {
    if (pending || !valid || !reason.trim()) return;
    if (!confirm) { setConfirm(true); return; }
    setPending(true);
    setError('');
    try {
      const attachment = image ? await uploadRequestImage(uid, image) : undefined;
      await applyAttendanceCorrection({ ...context, id: operation, schedule: schedule?.id, type,
        start: type === 'MISSING_OUT' ? null : start, end: retainEnd ? null : end,
        reason, attachment, revision: context.revision ?? null });
      await saved();
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể bổ sung công. Vui lòng thử lại.');
    } finally {
      setPending(false);
    }
  }

  return <>
    <ScrollView style={s.scroll} contentContainerStyle={week.dialogBody} keyboardShouldPersistTaps="handled">
      <ReadOnlyField label="Nhân viên" value={context.name} />
      <ReadOnlyField label="Mã nhân viên" value={context.code} />
      <ReadOnlyField label="Bộ phận" value={context.department} />
      <ReadOnlyField label="Chi nhánh" value={context.branchName} />
      <ReadOnlyField label="Ngày tính công" value={displayRequestDate(date)} />
      {schedule && <ReadOnlyField label="Ca làm việc" value={schedule.shift_name_snapshot} />}
      <ReadOnlyField label="Giờ làm việc theo lịch" value={schedule ? period(schedule.scheduled_start_at, schedule.scheduled_end_at) : 'Không có'} />
      <ReadOnlyField label="Giờ Check-in gốc" value={instant(row?.session?.checked_in_at)} />
      <ReadOnlyField label="Giờ Check-out gốc" value={instant(row?.session?.checked_out_at)} />
      <ReadOnlyField label="Trạng thái chấm công hiện tại" value={context.status ?? 'Không có lịch làm việc'} />
      {row?.pendingSupplement && <>
        <Text style={s.danger}>Ca có yêu cầu đang chờ xử lý. Hãy kiểm tra Trung tâm yêu cầu trước khi bổ sung công.</Text>
        <Action label="Mở Trung tâm yêu cầu" disabled={pending} onPress={() => { close(); router.push('/requests'); }} />
      </>}
      <View pointerEvents={pending ? 'none' : 'auto'} style={s.section}>
        <RequestSelect label="Loại bổ sung" required value={type} disabled={pending}
          options={types.map(id => ({ id, label: supplementalLabels[id] }))}
          onChange={value => change(() => {
            setType(value as SupplementalType);
            if (value === 'MISSING_IN' && !row?.end) setToTime('');
          })} />
        {type !== 'MISSING_OUT' ? <PeriodField dateLabel={overtime ? 'Ngày bắt đầu làm thêm' : 'Ngày vào'}
          timeLabel={overtime ? 'Giờ bắt đầu làm thêm' : 'Giờ vào thực tế đề nghị'}
          date={fromDate} time={fromTime} onDate={value => change(() => setFromDate(value))}
          onTime={value => change(() => setFromTime(value))} />
          : <ReadOnlyField label="Giờ vào giữ lại" value={instant(start)} />}
        {type === 'MISSING_IN' && !retainEnd &&
          <Text style={s.text}>Chưa có giờ ra. Nhập giờ kết thúc làm việc thực tế để tính công.</Text>}
        {!retainEnd ? <PeriodField dateLabel={overtime ? 'Ngày kết thúc làm thêm' : 'Ngày ra'}
          timeLabel={overtime ? 'Giờ kết thúc làm thêm' : 'Giờ ra thực tế đề nghị'}
          date={toDate} time={toTime} onDate={value => change(() => setToDate(value))}
          onTime={value => change(() => setToTime(value))} />
          : <ReadOnlyField label="Giờ ra giữ lại" value={instant(end)} />}
        {start && end && !valid && <Text style={s.danger}>Chọn khoảng thời gian đã kết thúc, tối đa 24 giờ và phù hợp ngày tính công.</Text>}
        <View style={s.card}>
          <Text style={s.text}>Tổng thời gian đề nghị · {valid ? hours(elapsed) : '—'}</Text>
          <Text style={s.text}>Giờ công hiện tại · {hours(current)}</Text>
          <Text style={s.text}>Giờ công sau điều chỉnh · {valid ? hours(total) : '—'}</Text>
          <Text style={s.text}>Chênh lệch giờ công · {valid ? hours(total - current) : '—'}</Text>
          <Text style={s.text}>Giờ làm thêm được ghi nhận · {valid ? hours(currentOvertime + (overtime ? credited : 0)) : '—'}</Text>
        </View>
        <RequestField label="Lý do bổ sung" required>
          <TextInput accessibilityLabel="Lý do bổ sung" multiline maxLength={500} editable={!pending}
            style={[form.field, form.fieldText, form.textarea]} value={reason} onChangeText={value => change(() => setReason(value))} />
        </RequestField>
        <RequestImageField value={image} onChange={value => change(() => setImage(value))} disabled={pending} />
      </View>
      {confirm && <Text accessibilityRole="alert" style={s.danger}>
        Xác nhận ghi nhận {valid ? hours(total) : '—'} cho {context.name} ngày {displayRequestDate(date)}?
      </Text>}
      <Feedback loading={pending} error={error} />
    </ScrollView>
    <View style={week.footer}>
      <Pressable accessibilityRole="button" disabled={pending} style={week.control} onPress={confirm ? () => setConfirm(false) : close}>
        <Text style={week.controlText}>Hủy</Text>
      </Pressable>
      <Action label={confirm ? 'Áp dụng điều chỉnh' : 'Xác nhận bổ sung công'} disabled={pending || !valid || !reason.trim()}
        onPress={() => void submit()} />
    </View>
  </>;
}

export type PriorAttendance = { id: string; title: string; source: string; start?: string | null; end?: string | null;
  previousStart?: string | null; previousEnd?: string | null; previousMinutes?: number; minutes?: number;
  at?: string | null; reason?: string; actor?: string | null; attachment?: string | null; replaced?: boolean };

function HistoryHeading({ title, status }: { title: string; status: keyof typeof statuses }) {
  return <View style={detail.inline}>
    <Text style={[detail.value, { flexGrow: 1, flexBasis: 150 }]}>{title}</Text>
    <Text style={[detail.pill, status === 'EFFECTIVE' && detail.active, status === 'REVOKED' && detail.rejected]}>{statuses[status]}</Text>
  </View>;
}

function Reference({ id, label }: { id: string; label: string }) {
  const [expanded, setExpanded] = useState(false);
  return <View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={detail.compact}>
      <Text style={[detail.emphasis, { paddingVertical: 6 }]}>{expanded ? 'Ẩn mã tham chiếu' : 'Xem mã tham chiếu'}</Text>
    </Pressable>
    {expanded && <Text selectable style={s.muted}>{label} · {id}</Text>}
  </View>;
}

export type CorrectionHistoryView = {
  content: ReactNode;
  revision: string | null;
  blockedReason: string;
};

export function AttendanceCorrectionHistory({ timeline = false, scheduleId, correctionId, canRevoke, refresh, prior = [], children }: {
  timeline?: boolean; scheduleId?: string; correctionId?: string; canRevoke: boolean; refresh: () => Promise<unknown>;
  prior?: PriorAttendance[]; children?: (view: CorrectionHistoryView) => ReactNode;
}) {
  const load = useCallback(() => scheduleId || correctionId ? listAttendanceCorrections({ scheduleId, id: scheduleId ? undefined : correctionId }) : Promise.resolve([]),
    [scheduleId, correctionId]);
  const history = useSchedulingData(load);
  const [target, setTarget] = useState<string>();
  const [reason, setReason] = useState('');
  const [stage, setStage] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const rows = history.data ?? [];
  async function revoke(id: string) {
    if (!reason.trim() || pending) return;
    if (!stage) { setStage(true); return; }
    setPending(true); setError('');
    try {
      await revokeAttendanceCorrection(id, reason);
      setTarget(undefined);
      await Promise.all([history.refresh(), refresh()]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể thu hồi bổ sung công.');
    } finally { setPending(false); }
  }
  const timestamp = (value?: string | null) => timeline && value
    ? formatClock(value) + ' · ' + displayRequestDate(businessDate(new Date(value))) : instant(value);
  const interval = (from?: string | null, to?: string | null) => timestamp(from) + ' → ' + timestamp(to);
  const entries = [
    ...rows.map(row => ({ at: row.created_at, id: row.id, row, item: undefined })),
    ...prior.map(item => ({ at: item.at ?? '', id: item.id, item, row: undefined })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const content = <View style={s.section}>
    {timeline ? <View style={detail.heroPair}>
      <Icon name="time-outline" size={20} />
      <Text accessibilityRole="header" style={[detail.title, detail.grow]}>Lịch sử điều chỉnh công</Text>
    </View> : <Text accessibilityRole="header" style={s.title}>Lịch sử điều chỉnh công</Text>}
    <Feedback error={history.error || error} loading={history.loading || pending} />
    {!!history.error && <Action label="Tải lại lịch sử" onPress={() => void history.refresh()} />}
    {!history.loading && !history.error && !entries.length && <Text style={s.muted}>Chưa có điều chỉnh công.</Text>}
    {entries.map(({ row, item, id }) => row ? <View key={id} style={timeline ? detail.history : s.card}>
      {timeline ? <HistoryHeading title={supplementalLabels[row.correction_type]} status={row.status} /> :
        <Text style={s.title}>{supplementalLabels[row.correction_type]} · {statuses[row.status]}</Text>}
      <Text style={s.text}>{correctionSource(row.actor_role)} · {row.actor_name ?? (timeline ? 'Chưa có tên' : row.actor_id)} ({row.actor_role})</Text>
      <Text style={s.muted}>{timestamp(row.created_at)}</Text>
      <Text style={s.text}>Trước · {interval(row.previous_in, row.previous_out)} · {hours(row.previous_minutes)}</Text>
      <Text style={timeline ? detail.value : s.text}>{row.correction_type === 'OVERTIME' ? 'Khoảng làm thêm' : 'Sau'} · {interval(row.proposed_in, row.proposed_out)} · {hours(row.approved_minutes)} tổng giờ công</Text>
      <Text style={s.text}>Lý do · {row.reason}</Text>
      {!!row.attachment_path && <RequestImagePreview path={row.attachment_path} />}
      {row.revoked_at && <Text style={s.text}>
        Thu hồi bởi {row.revoked_by_name ?? (timeline ? 'Chưa có tên' : row.revoked_by)} · {timestamp(row.revoked_at)} · {row.revocation_reason} · {hours(row.revoked_previous_minutes ?? 0)} → {hours(row.revoked_result_minutes ?? 0)}
      </Text>}
      {timeline && !row.actor_name && <Reference label="Người thực hiện" id={row.actor_id} />}
      {timeline && row.revoked_by && !row.revoked_by_name && <Reference label="Người thu hồi" id={row.revoked_by} />}
      {canRevoke && row.status === 'EFFECTIVE' && (target === id ? <>
        <TextInput accessibilityLabel="Lý do thu hồi" style={[form.field, form.fieldText]} placeholder="Lý do thu hồi"
          value={reason} multiline maxLength={500} editable={!pending} onChangeText={value => { setReason(value); setStage(false); }} />
        {stage && <Text accessibilityRole="alert" style={s.danger}>Xác nhận thu hồi nội dung bổ sung và tính lại giờ công?</Text>}
        <Action label={stage ? 'Xác nhận thu hồi' : 'Tiếp tục thu hồi'} disabled={pending || !reason.trim()} onPress={() => void revoke(id)} />
        <Action label="Hủy thu hồi" disabled={pending} onPress={() => setTarget(undefined)} />
      </> : <Action label="Thu hồi bổ sung công" disabled={pending} onPress={() => { setTarget(id); setReason(''); setStage(false); }} />)}
    </View> : item && <View key={id} style={timeline ? detail.history : s.card}>
      {timeline ? <HistoryHeading title={item.title} status={item.replaced ? 'SUPERSEDED' : 'EFFECTIVE'} /> :
        <Text style={s.title}>{item.title} · {item.replaced ? statuses.SUPERSEDED : statuses.EFFECTIVE}</Text>}
      <Text style={s.text}>{item.source}{!timeline && item.actor ? ` · ${item.actor}` : ''}</Text>
      {!!item.at && <Text style={s.muted}>{timestamp(item.at)}</Text>}
      {(item.previousStart || item.previousEnd) && <Text style={s.text}>
        Trước · {interval(item.previousStart, item.previousEnd)}{item.previousMinutes === undefined ? '' : ` · ${hours(item.previousMinutes)}`}
      </Text>}
      <Text style={timeline ? detail.value : s.text}>{interval(item.start, item.end)}{item.minutes === undefined ? '' : ` · ${hours(item.minutes)}`}</Text>
      {!!item.reason && <Text style={s.text}>Lý do · {item.reason}</Text>}
      {timeline && !!item.actor && <Reference label="Người duyệt" id={item.actor} />}
      {!!item.attachment && <RequestImagePreview path={item.attachment} />}
    </View>)}
  </View>;
  if (!children) return content;
  const blockedReason = history.loading ? 'Đang tải lịch sử điều chỉnh công.'
    : history.error ? 'Hãy tải lại lịch sử điều chỉnh công trước khi bổ sung.'
      : pending ? 'Đang thu hồi điều chỉnh công.' : '';
  return children({ content, revision: correctionRevision(rows), blockedReason });
}

export function correctionAuditHeading(row: AttendanceCorrection) {
  return `${supplementalLabels[row.correction_type]} · ${displayRequestDate(row.work_date)}`;
}
