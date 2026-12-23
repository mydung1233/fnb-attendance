import { phone } from './PersonalMobile';
import { ToolIcon } from '../components/scheduling/ToolIcon';
import { Exceptions, MonthButton, MonthSheet, stamp, u } from './MonthlyUI';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Action } from '../components/scheduling/Workspace';
import { FilterSelect } from '../components/scheduling/FilterSelect';
import { ConfirmationDialog, ReasonField, Warning } from '../components/ConfirmationDialog';
import { useFocusedScheduleData } from '../phase3/hooks';
import { businessDate, formatCalendarDate, formatClock, formatInstant } from '../phase3/dates';
import { ui } from '../hrm/DashboardUI';
import { RequestPicker } from './RequestPicker';
import { RequestImageField } from './RequestImageField';
import { uploadRequestImage, type RequestImage } from './requestAttachments';
import { hours, t } from './TimesheetDashboard';
import { m } from './MonthlyAttendanceTable';
import { summarizeTimesheet, type TimesheetRow } from './timesheet';
import { kinds, progress, readReviews, reviewRoute, sheetRpc, states, type Review, type State } from './reconciliation';

export function useReviewAction(refresh: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  async function run(task: () => Promise<unknown>, done: () => void) {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError('');
    try { await task(); done(); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không thể cập nhật đối chiếu.'); }
    finally { running.current = false; setBusy(false); }
  }
  return { busy, error, run, clear: () => setError('') };
}

export function ReviewBanner() {
  const load = useCallback(() => readReviews(), []);
  const { data } = useFocusedScheduleData(load);
  return <>{data?.reviews.filter(r => !r.closed && !r.members[0]?.confirmed && !r.members[0]?.pending
    && Date.parse(r.deadline) > Date.now() + data.offset).map(r =>
    <Pressable key={r.id} accessibilityRole="button" style={[m.panel, m.active]}
      onPress={() => router.push(reviewRoute(r.month, r.branch))}>
      <Text style={t.link}>Bạn có bảng công cần xác nhận</Text>
      <Text style={m.meta}>{r.name} · {formatCalendarDate(r.month.slice(0, 7))} · Hạn {formatInstant(r.deadline)}</Text>
    </Pressable>)}</>;
}

export function ReviewBadge({ state }: { state: State }) {
  const [title, backgroundColor, color] = states[state];
  return <Text style={[m.badge, { backgroundColor, color }]}>{title}</Text>;
}

export type ReviewFilter = 'confirmed' | 'pending' | 'waiting' | '';
export function ReviewActions({ review, now, branch, month, name, count, admin, canSend, filter, select, refresh, mobile, history }: {
  mobile: boolean; history: () => void;
  review?: Review; now: number; branch: string; month: string; name: string; count: number; admin: boolean;
  canSend: boolean; filter: ReviewFilter; select: (value: ReviewFilter) => void; refresh: () => Promise<unknown>;
}) {
  const [action, setAction] = useState<'SEND' | 'EXTEND' | 'REMIND'>();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const [quick, setQuick] = useState<string>();
  const [custom, setCustom] = useState(false);
  const [sent, setSent] = useState('');
  const { run, error, busy, clear } = useReviewAction(refresh);
  const p = review && progress(review, now);
  const [menu, setMenu] = useState(false);
  const percent = p?.total ? Math.round(p.confirmed * 100 / p.total) : 0;
  const adjusting = action === 'EXTEND';
  // The parent samples server time every 15 seconds. Count elapsed time between samples.
  const serverTime = useMemo(() => {
    const offset = now - Date.now();
    return () => Date.now() + offset;
  }, [now]);
  const deadline = custom && action !== 'REMIND' ? quick ?? (date + 'T' + time + ':00+07:00') : null;
  const invalid = deadline !== null && !(Date.parse(deadline) > serverTime());
  const canAdjust = admin && review && !review.closed;
  function choose(end: Date, exact = false) {
    setQuick(exact ? end.toISOString() : undefined);
    setDate(businessDate(end)); setTime(formatClock(end.toISOString()));
    clear();
  }
  function open(next: NonNullable<typeof action>) {
    const current = review && Date.parse(review.deadline);
    choose(new Date(current && current > now ? current : now + 48 * 3600000), next === 'EXTEND');
    setCustom(next !== 'SEND'); setNote(''); setSent(''); clear(); setAction(next);
  }
  const title = action === 'REMIND' ? 'Gửi nhắc nhở' : adjusting ? 'Điều chỉnh thời hạn đối chiếu' : 'Gửi đối chiếu';
  return <>
    {!review && admin && canSend && <View style={[t.tools, { justifyContent: 'flex-end' }]}>
      <Action kind="primary" onPress={() => open('SEND')}>Gửi đối chiếu</Action>
    </View>}
    {review && p && <>
      <View style={[u.wrap, { paddingVertical: 8 }]}>
        <View style={[{ gap: 10 }, mobile ? { width: '100%' } : { flex: 1, minWidth: 280 }]}>
          <View style={u.line}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: filter === 'confirmed' }}
              onPress={() => select(filter === 'confirmed' ? '' : 'confirmed')}>
              <Text style={filter === 'confirmed' ? t.link : ui.strong}>{p.confirmed}/{p.total} đã xác nhận</Text>
            </Pressable>
            <Text style={t.link}>{percent}%</Text>
          </View>
          <View accessibilityRole="progressbar" accessibilityLabel="Tiến độ đối chiếu"
            accessibilityValue={{ min: 0, max: 100, now: percent }} style={u.track}>
            <View style={{ width: `${percent}%`, height: '100%', backgroundColor: '#008576' }} />
          </View>
          <View style={u.wrap}>
            {!!p.automatic && <Text style={m.meta}>Nhân viên xác nhận {p.confirmed - p.automatic} · Hệ thống tự xác nhận {p.automatic}</Text>}
            {p.waiting > 0 && <Pressable accessibilityRole="button" accessibilityState={{ selected: filter === 'waiting' }}
              onPress={() => select(filter === 'waiting' ? '' : 'waiting')}>
              <Text style={filter === 'waiting' ? t.link : m.meta}>{p.expired ? `${p.waiting} nhân viên chưa xác nhận` : `Chờ ${p.waiting} nhân viên xác nhận`}</Text>
            </Pressable>}
            <Text style={m.meta}>Hạn phản hồi {stamp(review.deadline)}</Text>
            {!!p.pending && <Pressable accessibilityRole="button" onPress={() => select(filter === 'pending' ? '' : 'pending')}>
              <Text style={[m.badge, m.danger]}>{p.pending} phản hồi chưa xử lý</Text>
            </Pressable>}
            {!!filter && <Pressable accessibilityRole="button" onPress={() => select('')}><Text style={t.link}>Bỏ lọc</Text></Pressable>}
          </View>
        </View>
        <View style={[u.wrap, { marginLeft: 'auto', justifyContent: 'flex-end' }]}>
          {canAdjust && !mobile && <MonthButton label="Chỉnh thời hạn" onPress={() => open('EXTEND')} />}
          {!!p.pending && <MonthButton label="Xem phản hồi" primary={canSend} onPress={() => router.push('/requests')} />}
          {admin && !p.expired && p.waiting > 0 && (!mobile || !p.pending) &&
            <MonthButton primary={canSend && !p.pending} icon="notifications-outline" label="Nhắc nhở" onPress={() => open('REMIND')} />}
          {mobile && <ToolIcon label="Thao tác khác" icon="ellipsis-horizontal" onPress={() => setMenu(true)} />}
        </View>
      </View>
      {menu && <MonthSheet title="Thao tác bảng công" close={() => setMenu(false)}>
        {canAdjust && <MonthButton label="Chỉnh thời hạn" onPress={() => { setMenu(false); open('EXTEND'); }} />}
        {admin && !!p.pending && !p.expired && p.waiting > 0 && <MonthButton label="Nhắc nhở" icon="notifications-outline"
          onPress={() => { setMenu(false); open('REMIND'); }} />}
        <MonthButton label="Lịch sử chốt công" icon="time-outline" onPress={() => { setMenu(false); history(); }} />
      </MonthSheet>}
      {p.extend && <Warning>Công thay đổi sau hạn. Hãy chỉnh thời hạn trước khi chốt.</Warning>}
      {!!sent && <Text style={t.link}>{sent}</Text>}
    </>}
    {action && (!adjusting || canAdjust) && <ConfirmationDialog title={title} subtitle={formatCalendarDate(month) + ' · ' + name}
      label={adjusting ? 'Lưu thay đổi' : title} busy={busy} disabled={invalid}
      error={invalid ? 'Thời hạn mới phải sau thời gian hiện tại của máy chủ.' : error} close={() => setAction(undefined)}
      confirm={() => void run(async () => {
        if (deadline && !(Date.parse(deadline) > serverTime())) throw new Error('Thời hạn mới phải sau thời gian hiện tại của máy chủ.');
        await sheetRpc('sheet_dispatch', { p_branch: branch, p_month: month + '-01', p_action: action,
          p_deadline: deadline, p_note: note || null });
      },
      () => { setAction(undefined); setSent(action === 'REMIND' ? 'Đã gửi nhắc nhở.' : 'Đã cập nhật đối chiếu.'); })}>
      <Text style={ui.strong}>{action === 'REMIND' ? p?.waiting : p?.total ?? count} nhân viên</Text>
      {action !== 'REMIND' && <>
        {adjusting && review && <>
          <Text style={ui.body}>Thời hạn hiện tại (Việt Nam) · {stamp(review.deadline)}</Text>
          <View style={u.wrap}>
            {[1, 2].map(minutes => <MonthButton key={minutes} label={`Sau ${minutes} phút`}
              onPress={() => choose(new Date(serverTime() + minutes * 60000), true)} />)}
          </View>
        </>}
        <RequestPicker mode="date" label="Ngày hết hạn" min={businessDate(new Date(now))} value={date} fallback={date}
          onChange={v => { setQuick(undefined); setDate(v); setCustom(true); clear(); }} />
        <RequestPicker mode="time" label="Giờ hết hạn (Việt Nam)" value={time} fallback={time}
          onChange={v => { setQuick(undefined); setTime(v); setCustom(true); clear(); }} />
        {adjusting && !invalid && deadline && <Text style={m.meta}>Hạn mới · {formatCalendarDate(date)} {time} (giờ Việt Nam)</Text>}
        {!custom && <Text style={m.meta}>Mặc định 48 giờ kể từ lúc gửi.</Text>}
        {action === 'SEND' && <ReasonField label="Ghi chú (không bắt buộc)" placeholder="Nhập ghi chú"
          value={note} onChange={setNote} busy={busy} />}
      </>}
    </ConfirmationDialog>}
  </>;
}

export function PersonalSummary({ rows, now, wide, review, children, mobile }: {
  mobile?: boolean;
  rows: TimesheetRow[]; now: number; wide: boolean; review?: Review; children?: React.ReactNode;
}) {
  const v = summarizeTimesheet(rows, now);
  const member = review?.members[0];
  const closed = review?.closed || (!!rows.length && rows.every(row => row.closing));
  const [info, setInfo] = useState(false);
  const badge = closed ? <Text style={[m.badge, m.added]}>Đã chốt</Text>
    : !review || !member ? <Text style={m.badge}>Tạm tính</Text>
    : member.pending ? <Pressable accessibilityRole="button" onPress={() => setInfo(true)}>
      <Text style={[m.badge, m.danger]}>Đang xử lý phản hồi</Text>
    </Pressable> : <ReviewBadge state={progress(review, now).byId.get(member.employee)!} />;
  return <View style={[m.panel, { gap: 16, padding: wide ? 20 : 16 }, mobile && phone.card]}>
    <View style={wide ? u.line : { gap: mobile ? 12 : 16 }}>
      <View style={[{ gap: 5 }, wide && u.grow]}>
        <View style={[u.line, { flexWrap: 'wrap' }]}>
          <Text style={mobile ? phone.caption : m.meta}>Tổng giờ công</Text>
          {!wide && badge}
        </View>
        <Text style={u.amount}>{hours(v.credited)}</Text>
      </View>
      <View style={[m.row, wide && { flex: 2 }]}>
        {['Tổng số ca', 'Hoàn tất', 'Tăng ca'].map((label, i) => <View key={label} style={[u.metric, !!i && m.divider]}>
          <Text style={[m.meta, { textAlign: 'center', fontSize: 13 }]}>{label}</Text>
          <Text style={u.number}>{[rows.length, v.complete, hours(v.overtime)][i]}</Text>
        </View>)}
      </View>
      {wide && badge}
    </View>
    <Exceptions {...v} />
    {!!review?.note && <Text style={ui.body}>{review.note}</Text>}
    {member?.confirmed ? <Text style={mobile ? phone.stamp : m.meta}>
      {member.source === 'SYSTEM'
        ? `Hệ thống tự xác nhận lúc ${stamp(member.confirmed)}. Việc này không có nghĩa là bạn đã đồng ý với bảng công.`
        : `Nhân viên xác nhận lúc ${stamp(member.confirmed)}`}
    </Text>
      : review && !closed && <Text style={mobile ? phone.stamp : m.meta}>Hạn phản hồi {stamp(review.deadline)}</Text>}
    {children}
    {info && review && <ConfirmationDialog title="Đang xử lý phản hồi" error="" busy={false} close={() => setInfo(false)}>
      <Text style={ui.body}>Quản lý đang xem xét phản hồi của bạn. Bạn có thể xác nhận công sau khi xử lý xong.</Text>
      <Text style={m.meta}>Phiên bản {member?.revision} · Hạn phản hồi {stamp(review.deadline)}</Text>
    </ConfirmationDialog>}
  </View>;
}

export function PersonalReview({ review, uid, rows, now, refresh, wide, mobile }: {
  mobile?: boolean;
  wide: boolean;
  review: Review; uid: string; rows: TimesheetRow[]; now: number; refresh: () => Promise<unknown>;
}) {
  const [mode, setMode] = useState<'confirm' | 'feedback'>();
  const [kind, setKind] = useState('HOURS');
  const [shift, setShift] = useState('');
  const [date, setDate] = useState(rows[0]?.schedule.work_date ?? review.month);
  const [body, setBody] = useState('');
  const [image, setImage] = useState<RequestImage>();
  const { run, error, busy, clear } = useReviewAction(refresh);
  const member = review.members[0];
  const p = progress(review, now);
  const totals = summarizeTimesheet(rows, now);
  const options = rows.filter(row => row.schedule.work_date === date).map(({ schedule: s }) =>
    ({ id: s.id, label: s.shift_name_snapshot + ' · ' + formatClock(s.scheduled_start_at) }));
  const feedback = mode === 'feedback';
  const missing = kind === 'MISSING';
  const title = feedback ? 'Phản hồi sai sót' : 'Xác nhận chính xác';
  const canReply = !review.closed && !member.confirmed && !p.expired && !member.extend;
  return <PersonalSummary mobile={mobile} rows={rows} now={now} review={review} wide={wide}>
    {canReply && !member.pending && <Text style={m.meta}>Nếu bạn không phản hồi trước thời hạn, hệ thống sẽ tự động xác nhận bảng công.</Text>}
    {canReply && <View style={[u.line, { justifyContent: 'flex-end' }]}>
      <MonthButton grow={!wide} label="Phản hồi sai sót" onPress={() => { clear(); setMode('feedback'); }} />
      <MonthButton grow={!wide} disabled={member.pending} primary label="Xác nhận công" onPress={() => { clear(); setMode('confirm'); }} />
    </View>}
    {mode && <ConfirmationDialog title={title} subtitle={review.name + ' · ' + formatCalendarDate(review.month.slice(0, 7))}
      busy={busy} error={error} close={() => setMode(undefined)} label={feedback ? 'Gửi phản hồi' : 'Xác nhận'}
      disabled={!canReply || (feedback ? !body.trim() || (!missing && !shift) : member.pending)}
      confirm={() => void run(async () => {
        const attachment = feedback && image ? await uploadRequestImage(uid, image) : undefined;
        await sheetRpc('sheet_reply', { p_review: review.id, p_revision: member.revision,
          p_feedback: feedback ? { date, kind, shift: missing ? null : shift, body, attachment } : null });
      }, () => { setMode(undefined); setBody(''); setImage(undefined); })}>
      {feedback ? <>
        <RequestPicker mode="date" label="Ngày làm việc" min={review.month}
          max={new Date(Date.UTC(Number(review.month.slice(0, 4)), Number(review.month.slice(5, 7)), 0)).toISOString().slice(0, 10)}
          value={date} fallback={review.month} onChange={v => { setDate(v); setShift(''); }} />
        <Text style={ui.strong}>Loại sai sót</Text>
        <FilterSelect label="Loại sai sót" options={Object.entries(kinds).map(([id, label]) => ({ id, label }))} value={kind} onChange={setKind} />
        {!missing && <>
          <Text style={ui.strong}>Ca làm liên quan</Text>
          <FilterSelect label="Ca làm liên quan" value={shift} options={options} onChange={setShift} emptyText="Chọn loại Thiếu ca làm nếu chưa có lịch." />
        </>}
        <ReasonField label="Nội dung phản hồi *" placeholder="Mô tả sai sót" busy={busy} value={body} onChange={setBody} />
        <RequestImageField value={image} onChange={setImage} disabled={busy} />
      </> : <Text style={ui.body}>Bạn xác nhận đã kiểm tra và đồng ý với {hours(totals.credited)} công trong kỳ này?</Text>}
    </ConfirmationDialog>}
  </PersonalSummary>;
}
