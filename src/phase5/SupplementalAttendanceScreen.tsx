import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { Feedback } from '@/src/components/scheduling/Workspace';
import { ProtectedScreen } from '@/src/phase2/access';
import { checkoutSupplementLabels, checkoutSupplementStatus, missedCheckout } from '@/src/phase4/checkout';
import { formatAttendanceTime } from '@/src/phase4/history';
import { businessDate, isWorkDate } from '@/src/phase3/dates';
import { useScheduleClock, useSchedulingData, useSchedulingMutation } from '@/src/phase3/hooks';
import { shiftRequestStyles as s } from '@/src/styles/shiftRequest.styles';
import { ReadOnlyField, RequestField, RequestSelect } from './RequestFields';
import { RequestImageField } from './RequestImageField';
import { RequestPicker } from './RequestPicker';
import { uploadRequestImage, type RequestImage } from './requestAttachments';
import { inputInstant } from './requestPolicy';
import { readShiftDetails, submitSupplementalRequest, supplementalBranches, supplementalCheckoutOptions } from './service';
import { supplementalLabels, supplementalTitle, supplementalTypes, type SupplementalType } from './supplementalAttendance';

type ShiftDetails = NonNullable<Awaited<ReturnType<typeof readShiftDetails>>>;
const durationLabel = (minutes: number) => `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;

export function PeriodField({ dateLabel, timeLabel, date, time, onDate, onTime }: {
  dateLabel: string; timeLabel: string; date: string; time: string; onDate: (value: string) => void; onTime: (value: string) => void;
}) {
  return <View style={s.fieldRow}>
    <View style={s.grow}><RequestPicker label={dateLabel} mode="date" value={date} fallback={businessDate()}
      max={businessDate()} onChange={onDate} /></View>
    <View style={s.grow}><RequestPicker label={timeLabel} mode="time" value={time} fallback="08:00" onChange={onTime} /></View>
  </View>;
}

type MissingStart = 'MISSING_IN' | 'MISSING_BOTH';

function Form({ uid, initialDate, shift, checkoutOnly, missing }: {
  uid: string; initialDate: string; shift?: ShiftDetails; checkoutOnly: boolean; missing?: MissingStart;
}) {
  const now = useScheduleClock();
  const [type, setType] = useState<SupplementalType>(checkoutOnly ? 'MISSING_OUT' : missing ?? 'CORRECTION');
  const [date, setDate] = useState(initialDate);
  const [selectedBranch, setBranch] = useState('');
  const [fromDate, setFromDate] = useState(initialDate);
  const [toDate, setToDate] = useState('');
  const [fromTime, setFromTime] = useState('');
  const [toTime, setToTime] = useState('');
  const [reason, setReason] = useState('');
  const [image, setImage] = useState<RequestImage>();
  const unassigned = type === 'UNASSIGNED';
  const overtime = type === 'OVERTIME';
  const branch = shift?.row.branch_id ?? selectedBranch;
  const load = useCallback(async () => ({ date, branches: !shift && isWorkDate(date) ? await supplementalBranches(uid, date) : [] }),
    [uid, date, shift]);
  const choices = useSchedulingData(load);
  const data = choices.data?.date === date ? choices.data : undefined;
  const mutation = useSchedulingMutation(choices.refresh);
  const needsStart = type !== 'MISSING_OUT';
  const needsEnd = type !== 'MISSING_IN' || !shift?.session?.checked_out_at;
  const endDate = toDate || (shift && !unassigned ? businessDate(new Date(shift.row.scheduled_end_at)) : date);
  const start = needsStart ? inputInstant(fromDate + ' ' + fromTime) : null;
  const end = needsEnd ? inputInstant(endDate + ' ' + toTime) : null;
  const effectiveEnd = end ?? (!needsEnd ? shift?.session?.checked_out_at : null);
  const lookup = !shift && !needsStart && branch && isWorkDate(date) && end && Date.parse(end) <= now ? end : null;
  const checkout = useSchedulingData(useCallback(async () => lookup
    ? { date, branch, end: lookup, options: await supplementalCheckoutOptions(date, branch, lookup) } : null, [date, branch, lookup]));
  const matches = checkout.data?.date === date && checkout.data.branch === branch && checkout.data.end === lookup
    ? checkout.data.options : undefined;
  const starts = start ? [start] : needsStart ? [] : shift
    ? [shift.session?.checked_in_at] : (matches ?? []).map(item => item.originalIn);
  const minutes = starts.flatMap(value => {
    if (!value || !effectiveEnd) return [];
    const elapsed = Date.parse(effectiveEnd) - Date.parse(value);
    return elapsed > 0 && elapsed <= 86_400_000 ? [Math.floor(elapsed / 60_000)] : [];
  }).sort((a,b) => a-b);
  const duration = minutes.length ? durationLabel(minutes[0]) + (minutes[0] === minutes.at(-1)
    ? '' : ' – ' + durationLabel(minutes[minutes.length - 1])) : 'Chưa xác định';
  const invalidOriginal = !!shift && (type === 'MISSING_IN' && !!shift.session?.checked_in_at
    || type === 'MISSING_OUT' && (!shift.session?.checked_in_at || !!shift.session.checked_out_at)
    || type === 'MISSING_BOTH' && !!shift.session);
  const invalidRange = !!effectiveEnd && (Date.parse(effectiveEnd) > now || (!!starts.length && !minutes.length)
    || (unassigned && fromDate !== date));
  const disabled = mutation.pending || choices.loading || !!(lookup && checkout.loading) || !reason.trim()
    || invalidRange || invalidOriginal || !branch || (!shift && !data?.branches.some(item => item.id === branch))
    || !minutes.length;
  const error = choices.error || (lookup ? checkout.error : '') || mutation.error
    || (invalidRange ? 'Thời gian đề xuất phải theo thứ tự, đã kết thúc và không dài hơn 24 giờ.' : '')
    || (invalidOriginal || matches?.length === 0 ? 'Không có bản ghi chấm công gốc phù hợp với yêu cầu này.' : '');

  async function send() {
    if (disabled) return;
    let id = '';
    if (await mutation.submit(async () => {
      const attachment = image ? await uploadRequestImage(uid, image) : undefined;
      id = await submitSupplementalRequest({
        type, date, schedule: unassigned ? null : shift?.row.id ?? null, branch,
        start, end, reason: reason.trim(), attachment,
      });
    }, 'Đã gửi yêu cầu.')) router.replace({ pathname: '/request-details/[id]', params: { id, sent: '1' } });
  }

  return <>
    <ScrollView style={s.body} contentContainerStyle={[s.column, s.form]} keyboardShouldPersistTaps="handled">
      {checkoutOnly ? <ReadOnlyField label="Loại yêu cầu" value={supplementalLabels.MISSING_OUT} /> :
      <RequestSelect label="Loại yêu cầu" required value={type} disabled={mutation.pending}
        options={supplementalTypes.map(id => ({ id, label: supplementalLabels[id] }))}
        onChange={value => setType(value as SupplementalType)} />}
      {shift ? <ReadOnlyField label="Ngày làm việc" value={date} />
        : <RequestPicker label="Ngày làm việc" mode="date" value={date} fallback={initialDate} max={businessDate()}
          onChange={value => { setDate(value); setBranch(''); setFromDate(value); setToDate(''); }} />}
      {shift ? <ReadOnlyField label="Chi nhánh" value={shift.branch ?? 'Không khả dụng'} />
        : <RequestSelect label="Chi nhánh" required value={branch} options={data?.branches ?? []}
          onChange={setBranch} disabled={mutation.pending} empty="Không có chi nhánh được phân công" />}
      {type === 'MISSING_OUT' && shift?.session && <ReadOnlyField label="Giờ vào đã ghi nhận"
        value={formatAttendanceTime(shift.session.checked_in_at)} />}
      {needsStart && <PeriodField dateLabel={overtime ? 'Ngày bắt đầu làm thêm' : 'Ngày vào'}
        timeLabel={overtime ? 'Giờ bắt đầu làm thêm' : 'Giờ vào thực tế'} date={fromDate} time={fromTime}
        onDate={setFromDate} onTime={setFromTime} />}
      {needsEnd && <PeriodField dateLabel={overtime ? 'Ngày kết thúc làm thêm' : 'Ngày ra'}
        timeLabel={overtime ? 'Giờ kết thúc làm thêm' : 'Giờ ra thực tế'} date={endDate} time={toTime}
        onDate={setToDate} onTime={setToTime} />}
      <ReadOnlyField label="Tổng thời gian đề nghị" value={duration} />
      {!!matches && matches.length > 1 && <Text style={s.note}>Có nhiều ca phù hợp. Người duyệt sẽ xác nhận ca trước khi ghi nhận.</Text>}
      <RequestField label="Lý do bổ sung chấm công" required><TextInput accessibilityLabel="Lý do bổ sung chấm công" style={[s.field, s.fieldText, s.textarea]}
        placeholder="Ví dụ: quên chấm công, hết pin hoặc mất mạng" multiline maxLength={500}
        value={reason} onChangeText={setReason} editable={!mutation.pending} /></RequestField>
      <RequestImageField value={image} onChange={setImage} disabled={mutation.pending} />
      <Feedback error={error} loading={choices.loading || !!(lookup && checkout.loading)} />
      {!!(choices.error || (lookup && checkout.error)) && <Pressable accessibilityRole="button" onPress={() => { void choices.refresh(); void checkout.refresh(); }}>
        <Text style={s.label}>Tải lại thông tin</Text>
      </Pressable>}
    </ScrollView>
    <View style={s.footer}><View style={s.column}>
      <Pressable accessibilityRole="button" disabled={disabled} style={[s.submit, disabled && s.disabled]} onPress={() => void send()}>
        <Text style={s.submitText}>{mutation.pending ? 'Đang gửi…' : 'Gửi yêu cầu'}</Text>
      </Pressable>
    </View></View>
  </>;
}

function Page({ uid, scheduleId, date, checkoutOnly, missing }: {
  uid: string; scheduleId?: string; date?: string; checkoutOnly: boolean; missing?: MissingStart;
}) {
  const now = useScheduleClock();
  const initial = useSchedulingData(useCallback(() => scheduleId ? readShiftDetails(scheduleId, uid, null)
    : Promise.resolve(null), [scheduleId, uid]));
  const shift = initial.data?.row.employee_id === uid ? initial.data : undefined;
  const status = checkoutOnly && shift ? checkoutSupplementStatus(shift.requests) : undefined;
  const checkoutMessage = status ? checkoutSupplementLabels[status]
    : checkoutOnly && shift && (!shift.session || !missedCheckout(shift.session, now)) ? 'Ca này hiện không thiếu Check-out.' : '';
  return <SafeAreaView style={s.safe}>
    <View style={s.header}><View style={[s.column, s.headerRow]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" style={s.back}
        onPress={() => router.canGoBack() ? router.back() : router.replace('/task-center')}><Text style={s.backText}>‹</Text></Pressable>
      <Text accessibilityRole="header" style={s.title}>{supplementalTitle}</Text>
    </View></View>
    <KeyboardAvoidingView style={s.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {scheduleId && !shift ? <View style={[s.column,s.form]}>
        <Feedback loading={initial.loading} error={initial.error || (!initial.loading ? 'Ca làm không khả dụng.' : '')} />
        {!initial.loading && <Pressable accessibilityRole="button" onPress={() => void initial.refresh()}><Text style={s.label}>Tải lại</Text></Pressable>}
      </View> : checkoutMessage ? <View style={[s.column, s.form]}><Text style={s.note}>{checkoutMessage}</Text></View>
        : <Form uid={uid} initialDate={shift?.row.work_date ?? date ?? businessDate()} shift={shift} checkoutOnly={checkoutOnly} missing={missing} />}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function SupplementalAttendanceScreen() {
  const { scheduleId, date, checkout, missing } = useLocalSearchParams<{ scheduleId?: string; date?: string; checkout?: string; missing?: string }>();
  const { session, profile } = useSession();
  return <ProtectedScreen roles={['EMPLOYEE', 'MANAGER']}>{profile && session?.user.id === profile.id &&
    <Page key={profile.id + (scheduleId ?? '') + checkout + missing} uid={profile.id} scheduleId={typeof scheduleId === 'string' ? scheduleId : undefined}
      checkoutOnly={checkout === '1' && typeof scheduleId === 'string'}
      missing={typeof scheduleId === 'string' && (missing === 'MISSING_IN' || missing === 'MISSING_BOTH') ? missing : undefined}
      date={typeof date === 'string' && isWorkDate(date) ? date : undefined} />}
  </ProtectedScreen>;
}
