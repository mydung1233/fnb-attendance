import { useCallback, useState } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { Feedback } from '@/src/components/scheduling/Workspace';
import { ProtectedScreen } from '@/src/phase2/access';
import { addDays, businessDate, formatClock, formatInstant, isWorkDate } from '@/src/phase3/dates';
import { useScheduleClock, useSchedulingData, useSchedulingMutation } from '@/src/phase3/hooks';
import { shiftRequestStyles as s } from '@/src/styles/shiftRequest.styles';
import { displayRequestDate, ReadOnlyField, RequestField, RequestSelect } from './RequestFields';
import { RequestImageField } from './RequestImageField';
import { RequestPicker } from './RequestPicker';
import { uploadRequestImage, type RequestImage } from './requestAttachments';
import { canRequest, inputInstant, requestKinds, requestLabels, shiftRequestDepartmentRequired, validateRequestTimes, type RequestKind } from './requestPolicy';
import { readShiftDetails, shiftRequestOptions, submitRequest } from './service';

const imageKinds: RequestKind[] = ['LEAVE', 'LATE', 'EARLY', 'TEMPORARY_LEAVE', 'ADJUSTMENT'];
const optionKinds: RequestKind[] = ['LEAVE', 'EXCHANGE', 'REPLACEMENT', 'RESCHEDULE'];
const detailsPath = (id: string, sent?: string) => ({ pathname: '/shift-details/[id]' as const, params: { id, sent } });
const showTimestamp = (value?: string | null) => value ? formatInstant(value) : 'Chưa ghi nhận';

function TimestampFields({ label, date, time, setDate, setTime, min, max, fallback }: {
  label: string; date: string; time: string; setDate: (value: string) => void; setTime: (value: string) => void;
  min: string; max: string; fallback: string;
}) {
  return <View style={s.fieldRow}>
    <View style={s.grow}><RequestPicker label={'Ngày ' + label} mode="date" value={date} fallback={min}
      min={min} max={max} onChange={setDate} /></View>
    <View style={s.grow}><RequestPicker label={'Giờ ' + label} mode="time" value={time}
      fallback={fallback} onChange={setTime} /></View>
  </View>;
}

type Details = NonNullable<Awaited<ReturnType<typeof readShiftDetails>>>;

function RequestPage({ kind, details, uid, now, refresh }: {
  kind: RequestKind; details: Details; uid: string; now: number; refresh: () => Promise<boolean>;
}) {
  const { row: shift, session } = details;
  const needsOptions = optionKinds.includes(kind);
  const options = useSchedulingData(useCallback(() => needsOptions ? shiftRequestOptions(shift.id) : Promise.resolve(null),
    [needsOptions, shift.id]));
  const mutation = useSchedulingMutation(refresh);
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState('');
  const [employee, setEmployee] = useState('');
  const [date, setDate] = useState('');
  const [targetShift, setTargetShift] = useState('');
  const [exchange, setExchange] = useState('');
  const [image, setImage] = useState<RequestImage>();

  const adjustment = kind === 'ADJUSTMENT';
  const timestamps = adjustment || kind === 'TEMPORARY_LEAVE';
  const minuteRequest = kind === 'LATE' || kind === 'EARLY';
  const scheduledStart = Date.parse(shift.scheduled_start_at);
  const scheduledEnd = Date.parse(shift.scheduled_end_at);
  const dateMin = businessDate(new Date(scheduledStart - (adjustment ? 2 * 3_600_000 : 0)));
  const dateMax = businessDate(new Date(scheduledEnd + (adjustment ? 2 * 3_600_000 : 0)));
  const [fromDate, setFromDate] = useState(shift.work_date);
  const [toDate, setToDate] = useState(() => businessDate(new Date(scheduledEnd)));
  const [fromTime, setFromTime] = useState('');
  const [toTime, setToTime] = useState('');

  const needsDepartment = kind === 'EXCHANGE' || kind === 'REPLACEMENT';
  const departmentAssigned = options.data?.departmentAssigned;
  const departmentError = needsDepartment && options.data && departmentAssigned !== true
    ? departmentAssigned === false ? shiftRequestDepartmentRequired : 'Tùy chọn đổi ca và nhờ làm thay hiện chưa khả dụng.'
    : undefined;
  const dateOptions = departmentAssigned === true ? options.data?.exchanges.filter(item => item.date === date) ?? [] : [];
  const shiftKey = (item: (typeof dateOptions)[number]) => item.shiftId + '|' + item.shiftLabel;
  const shiftOptions = [...new Map(dateOptions.map(item => [shiftKey(item), item.shiftLabel])).entries()]
    .map(([id, label]) => ({ id, label }));
  const counterpartOptions = dateOptions.filter(item => shiftKey(item) === targetShift)
    .map(item => ({ id: item.id, label: item.employeeLabel }));
  const employees = (kind === 'LEAVE' ? options.data?.leaveEmployees ?? options.data?.employees
    : departmentAssigned === true ? options.data?.employees : undefined) ?? [];
  const replacementShifts = options.data?.shifts ?? [];

  const count = /^\d+$/.test(minutes) ? Number(minutes) : 0;
  const validMinutes = Number.isSafeInteger(count) && count > 0 && count * 60_000 < scheduledEnd - scheduledStart;
  const from = timestamps ? inputInstant(fromDate + ' ' + fromTime)
    : kind === 'LATE' && validMinutes ? new Date(scheduledStart + count * 60_000).toISOString() : null;
  const to = timestamps ? inputInstant(toDate + ' ' + toTime)
    : kind === 'EARLY' && validMinutes ? new Date(scheduledEnd - count * 60_000).toISOString() : null;
  const timeError = validateRequestTimes(kind, shift, from, to, now);
  const timeFeedback = timestamps && from && to ? timeError
    : minuteRequest && minutes ? (validMinutes ? timeError : 'Nhập số phút nguyên, lớn hơn 0 và ngắn hơn thời lượng ca.') : null;

  const needsReason = kind !== 'EXCHANGE' && kind !== 'REPLACEMENT';
  const submittedReason = needsReason ? reason.trim()
    : kind === 'EXCHANGE' ? 'Đề nghị đổi ca.' : 'Đề nghị nhân viên làm thay ca.';
  const validEmployee = employees.some(item => item.id === employee);
  const validTarget = kind === 'EXCHANGE' ? counterpartOptions.some(item => item.id === exchange)
    : kind === 'REPLACEMENT' ? validEmployee
      : kind === 'RESCHEDULE' ? replacementShifts.some(item => item.id === targetShift)
        : kind !== 'LEAVE' || !employee || validEmployee;
  const available = canRequest(kind, shift, now)
    && !details.requests.some(item => (item.kind === kind && item.status !== 'REJECTED')
      || (item.kind === 'LEAVE' && item.status === 'APPROVED'));
  const requiresTarget = needsOptions && (kind !== 'LEAVE' || !!employee);
  const disabled = !available || mutation.pending || (requiresTarget && (options.loading || !!options.error))
    || !validTarget || !submittedReason || !!timeError;

  async function send() {
    if (disabled) return;
    const target = kind === 'EXCHANGE' ? { schedule: exchange }
      : kind === 'RESCHEDULE' ? { shift: targetShift }
        : employee ? { employee } : undefined;
    if (await mutation.submit(async () => {
      const path = image ? await uploadRequestImage(uid, image) : undefined;
      await submitRequest(shift.id, kind, submittedReason, from, to, target, path);
    }, 'Đã gửi yêu cầu.')) router.dismissTo(detailsPath(shift.id, '1'));
  }

  return <>
    <ScrollView style={s.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={[s.column, s.form]}>
      <View style={s.section}>
        {kind === 'EXCHANGE' && <Text accessibilityRole="header" style={s.sectionTitle}>Từ ca</Text>}
        <ReadOnlyField label="Ngày làm việc" value={displayRequestDate(shift.work_date)} />
        <ReadOnlyField label={kind === 'EXCHANGE' ? 'Ca gốc' : 'Ca hiện tại'}
          value={shift.shift_name_snapshot + ' · ' + formatClock(shift.scheduled_start_at) + '–' + formatClock(shift.scheduled_end_at)
            + (businessDate(new Date(scheduledEnd)) !== shift.work_date ? ' (hôm sau)' : '')} />
      </View>

      {kind === 'EXCHANGE' && <View style={s.section}>
        <Text accessibilityRole="header" style={s.sectionTitle}>Đổi sang ca</Text>
        <RequestPicker label="Ngày muốn đổi" mode="date" value={date} fallback={shift.work_date}
          min={addDays(shift.work_date, -7)} max={addDays(shift.work_date, 7)} onChange={value => {
            setDate(isWorkDate(value) ? value : ''); setTargetShift(''); setExchange('');
          }} />
        <RequestSelect label="Ca muốn đổi" value={targetShift} options={shiftOptions} required disabled={!date || mutation.pending}
          empty={date ? 'Không có ca phù hợp trong ngày' : 'Chọn ngày trước'} onChange={value => { setTargetShift(value); setExchange(''); }} />
        <RequestSelect label="Nhân viên đổi ca" value={exchange} options={counterpartOptions} required
          empty="Chọn ca trước" disabled={!targetShift || mutation.pending} onChange={setExchange} />
      </View>}

      {kind === 'RESCHEDULE' && <RequestSelect label="Ca khác trong ngày" value={targetShift} options={replacementShifts}
        required disabled={mutation.pending} onChange={setTargetShift} />}

      {minuteRequest && <>
        <RequestField label={kind === 'LATE' ? 'Số phút đi muộn' : 'Số phút về sớm'} required>
          <TextInput accessibilityLabel={kind === 'LATE' ? 'Số phút đi muộn' : 'Số phút về sớm'} style={[s.field, s.fieldText]}
            value={minutes} onChangeText={setMinutes} inputMode="numeric" maxLength={4} placeholder="Nhập số phút"
            editable={!mutation.pending} />
        </RequestField>
        <Text style={s.note}>Số phút khai báo dùng để thông báo và không ghi đè thời gian chấm công thực tế.</Text>
      </>}

      {adjustment && <>
        <Text accessibilityRole="header" style={s.sectionTitle}>Chấm công gốc</Text>
        <ReadOnlyField label="Giờ vào thực tế" value={showTimestamp(session?.checked_in_at)} />
        <ReadOnlyField label="Giờ ra thực tế" value={showTimestamp(session?.checked_out_at)} />
        <Text accessibilityRole="header" style={s.sectionTitle}>Thời gian đề xuất</Text>
      </>}
      {timestamps && <>
        <TimestampFields label={adjustment ? 'vào đề xuất' : 'ra ngoài'} date={fromDate} time={fromTime}
          setDate={setFromDate} setTime={setFromTime} min={dateMin} max={dateMax} fallback={formatClock(shift.scheduled_start_at)} />
        <TimestampFields label={adjustment ? 'ra đề xuất' : 'dự kiến quay lại'} date={toDate} time={toTime}
          setDate={setToDate} setTime={setToTime} min={dateMin} max={dateMax} fallback={formatClock(shift.scheduled_end_at)} />
      </>}

      {needsReason && <RequestField label="Lý do" required>
        <TextInput accessibilityLabel="Lý do" style={[s.field, s.fieldText, s.textarea]} value={reason}
          onChangeText={setReason} multiline maxLength={500} placeholder="Nhập lý do" editable={!mutation.pending} />
      </RequestField>}
      {(kind === 'LEAVE' || kind === 'REPLACEMENT') && <RequestSelect
        label={kind === 'LEAVE' ? 'Nhân viên làm thay (không bắt buộc)' : 'Nhân viên làm thay'}
        required={kind === 'REPLACEMENT'} value={employee} options={employees} disabled={mutation.pending}
        onChange={setEmployee} empty="Không có nhân viên đủ điều kiện" />}
      {(kind === 'EXCHANGE' || kind === 'REPLACEMENT' || (kind === 'LEAVE' && employee)) &&
        <Text style={s.note}>Nhân viên liên quan cần đồng ý trước khi quản lý duyệt.</Text>}
      {imageKinds.includes(kind) && <RequestImageField value={image} onChange={setImage} disabled={mutation.pending} />}
      <Feedback loading={needsOptions && options.loading} error={options.error || departmentError} />
      {!!options.error && <Pressable accessibilityRole="button" onPress={() => void options.refresh()}>
        <Text style={s.label}>Tải lại lựa chọn</Text>
      </Pressable>}
    </ScrollView>
    <View style={s.footer}><View style={[s.column, s.fieldGroup]}>
      <Feedback loading={mutation.pending} error={mutation.error || (!available ? 'Yêu cầu này hiện không khả dụng cho ca đã chọn.' : timeFeedback ?? undefined)} />
      <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy: mutation.pending }} disabled={disabled}
        style={[s.submit, disabled && s.disabled]} onPress={() => void send()}>
        <Text style={s.submitText}>Gửi yêu cầu</Text>
      </Pressable>
    </View></View>
  </>;
}

function ShiftRequest({ id, kind, uid, name }: { id: string; kind: RequestKind; uid: string; name: string | null }) {
  const now = useScheduleClock();
  const load = useCallback(() => readShiftDetails(id, uid, name), [id, uid, name]);
  const { data, loading, error, refresh } = useSchedulingData(load);
  return <SafeAreaView style={s.safe}>
    <View style={s.header}><View style={[s.column, s.headerRow]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" style={s.back}
        onPress={() => router.canGoBack() ? router.back() : router.replace(detailsPath(id))}>
        <Text style={s.backText}>‹</Text>
      </Pressable>
      <Text accessibilityRole="header" style={s.title}>{requestLabels[kind]}</Text>
    </View></View>
    <KeyboardAvoidingView style={s.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {data?.row.employee_id === uid ? <RequestPage kind={kind} details={data} uid={uid} now={now} refresh={refresh} />
        : <View style={[s.column, s.form]}><Feedback loading={loading}
          error={error || (!loading ? 'Ca làm không khả dụng.' : undefined)} />
          {!!error && <Pressable accessibilityRole="button" onPress={() => void refresh()}>
            <Text style={s.label}>Tải lại ca làm</Text>
          </Pressable>}
        </View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function ShiftRequestScreen() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind: string }>();
  const { session, profile } = useSession();
  const requestKind = requestKinds.find(item => item === kind);
  if (requestKind === 'ADJUSTMENT' && typeof id === 'string') {
    return <Redirect href={{ pathname: '/supplemental-attendance', params: { scheduleId: id } }} />;
  }
  return <ProtectedScreen roles={['EMPLOYEE', 'MANAGER', 'ADMIN']}>
    {typeof id === 'string' && requestKind && session && profile?.id === session.user.id
      ? <ShiftRequest key={id + requestKind + profile.id} id={id} kind={requestKind} uid={profile.id} name={profile.full_name} />
      : <SafeAreaView style={[s.safe, s.column]}><Feedback error="Yêu cầu không khả dụng." /></SafeAreaView>}
  </ProtectedScreen>;
}
