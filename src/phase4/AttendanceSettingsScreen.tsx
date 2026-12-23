import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { HrmPage, Icon } from '@/src/hrm/UI';
import { ProtectedScreen } from '@/src/phase2/access';
import { addDays, formatCalendarDate, formatInstant, weekStart } from '@/src/phase3/dates';
import { useFocusedScheduleData, useSchedulingMutation } from '@/src/phase3/hooks';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { theme } from '@/src/styles/theme';
import { minuteCaps, validateSettings, type Limits } from './attendanceSettings';
import { readSettings, saveSettings } from './attendanceSettingsService';

const { colors } = theme;
const labels = ['Cho phép vào ca sớm', 'Số phút trễ được bỏ qua', 'Giới hạn vào ca muộn',
  'Giới hạn ra ca sau giờ kết thúc', 'Số phút về sớm được bỏ qua', 'Ngày bắt đầu áp dụng'];
const fields = (r: Limits) => [r.early_in_minutes, r.late_in_minutes, r.last_in_minutes, r.checkout_minutes, r.early_out_minutes].map(String);

function Summary({ row }: { row: Limits }) {
  const [early, late, last, after, leave] = fields(row);
  return <View style={{ gap: 4 }}>
    <Text style={s.body}>Vào ca: sớm tối đa {early} phút, muộn tối đa {last} phút · Bỏ qua trễ {late} phút</Text>
    <Text style={s.body}>Ra ca: sau giờ kết thúc tối đa {after} phút · Bỏ qua về sớm {leave} phút</Text>
  </View>;
}

function example(index: number, minutes: number) {
  const time = (offset: number) => new Date(offset * 60000).toISOString().slice(11, 16);
  const end = 13 * 60 + minutes;
  return 'Ca 08:00–13:00. ' + [
    `Được chấm công từ ${time(480 - minutes)}.`,
    `Đến ${time(480 + minutes)} vẫn được xem là đúng giờ.`,
    `Sau ${time(480 + minutes)} không thể chấm công vào.`,
    `Được chấm công ra đến ${time(end)}${end >= 1440 ? ' ngày hôm sau' : ''}.`,
    `Từ ${time(780 - minutes)} được xem là về đúng giờ.`,
  ][index];
}

function Label({ index, hint }: { index: number; hint: string }) {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || pinned;
  return <View>
    <View style={ui.row}>
      <Text style={s.strong}>{labels[index]}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={'Giải thích ' + labels[index]}
        accessibilityState={{ expanded: open }} hitSlop={6} style={ui.info}
        onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
        onPress={() => { setHover(false); setPinned(!pinned); }}>
        <Icon name="information-circle-outline" size={19} />
      </Pressable>
    </View>
    {open && <Text accessibilityLiveRegion="polite" style={ui.tip}>{hint}</Text>}
  </View>;
}

function EffectiveDate({ date, min, select }: { date: string; min: string; select: (day: string) => void }) {
  const [month, setMonth] = useState('');
  const first = month && weekStart(month);
  return <View style={{ gap: 6 }}>
    <Label index={5} hint="Áp dụng từ 00:00 giờ Việt Nam, sớm nhất là ngày mai. Ca đã bắt đầu hoặc đã vào ca giữ cấu hình cũ." />
    <Pressable accessibilityRole="button" accessibilityLabel={labels[5]} accessibilityState={{ expanded: !!month }}
      accessibilityValue={{ text: formatCalendarDate(date) }} style={[s.input, ui.row]}
      onPress={() => setMonth(month ? '' : (date || min).slice(0, 7) + '-01')}>
      <Text style={[s.body, ui.grow]}>{formatCalendarDate(date || min)}</Text>
      <Icon name="calendar-outline" size={18} />
    </Pressable>
    {!!month && <View style={ui.calendar}>
      <View style={ui.row}>
        {[-1, 1].map(step => {
          const disabled = step < 0 && month <= min;
          return <Pressable key={step} accessibilityRole="button" accessibilityLabel={step < 0 ? 'Tháng trước' : 'Tháng sau'}
            disabled={disabled} style={[ui.day, disabled && s.disabled]}
            onPress={() => setMonth(addDays(month, step < 0 ? -1 : 31).slice(0, 7) + '-01')}>
            <Icon name={step < 0 ? 'chevron-back' : 'chevron-forward'} size={18} />
          </Pressable>;
        })}
        <Text style={[s.strong, { marginLeft: 'auto' }]}>Tháng {month.slice(5, 7)}/{month.slice(0, 4)}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {['T2','T3','T4','T5','T6','T7','CN'].map(d => <Text key={d} style={[s.muted, ui.weekday]}>{d}</Text>)}
        {Array.from({ length: 42 }, (_, i) => {
          const day = addDays(first, i);
          if (day.slice(0, 7) !== month.slice(0, 7)) return day < month ? <View key={day} style={ui.day} /> : null;
          return <Pressable key={day} accessibilityRole="button" accessibilityLabel={formatCalendarDate(day)}
            accessibilityState={{ selected: date === day }} disabled={day < min}
            onPress={() => { select(day); setMonth(''); }}
            style={({ pressed }) => [ui.day, day < min && s.disabled, (pressed || day === date) && ui.selected]}>
            <Text style={day === date ? s.buttonText : s.body}>{Number(day.slice(-2))}</Text>
          </Pressable>;
        })}
      </View>
    </View>}
  </View>;
}

function Settings() {
  const [wide, setWide] = useState(false);
  const [history, setHistory] = useState(false);
  const load = useCallback(() => readSettings(true), []);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const mutation = useSchedulingMutation(refresh);
  const [values, setValues] = useState<string[]>([]);
  const [date, setDate] = useState('');
  const [validation, setValidation] = useState('');
  const current = data?.rows.find(r => r.effective_date <= data.today);
  useEffect(() => {
    if (data && current) {
      const tomorrow = addDays(data.today, 1);
      setDate(tomorrow);
      setValues(fields(data.rows.find(r => r.effective_date === tomorrow) ?? current));
    }
  }, [data, current]);
  function reset() {
    mutation.clear();
    setValidation('');
  }
  function save() {
    if (!data || mutation.pending) return;
    const issue = validateSettings(date, data.today, values);
    setValidation(issue);
    if (!issue) void mutation.submit(() => saveSettings(date, values), 'Đã lên lịch áp dụng từ ' + formatCalendarDate(date) + '.');
  }
  const issues = minuteCaps.map((cap, i) => values[i] !== undefined && (!/^\d+$/.test(values[i]) || Number(values[i]) > cap)
    ? `Nhập số nguyên từ 0 đến ${cap} phút.` : '');
  if (!issues[1] && !issues[2] && Number(values[1]) > Number(values[2])) {
    issues[1] = 'Số phút trễ được bỏ qua không được vượt quá giới hạn vào ca muộn.';
  }
  function minuteField(i: number) {
    const value = values[i] ?? '';
    return <View key={i} style={{ gap: 6 }}>
      <Label index={i} hint={issues[i] || example(i, Number(value))} />
      <View style={[s.input, ui.row, { paddingVertical: 0 }, !!issues[i] && { borderColor: colors.danger }]}>
        <TextInput accessibilityLabel={labels[i]} inputMode="numeric" value={value} style={ui.number}
          onChangeText={v => {
            reset();
            setValues(old => old.map((x,j) => i === j ? v : x));
          }} />
        <Text style={s.muted}>phút</Text>
      </View>
      {!!issues[i] && <Text accessibilityRole="alert" style={s.error}>{issues[i]}</Text>}
    </View>;
  }
  return <HrmPage title="Cấu hình chấm công">
    <Feedback loading={loading || mutation.pending} error={error || mutation.error || (!issues.some(Boolean) ? validation : '')} success={mutation.success} />
    {data && current && <>
      <View style={s.card}>
        <Text style={ui.heading}>Đang áp dụng toàn hệ thống</Text>
        <Summary row={current} />
        <View onLayout={e => setWide(Platform.OS === 'web' && e.nativeEvent.layout.width >= 680)}
          style={[ui.groups, wide && { flexDirection: 'row' }]}>
          <View style={[ui.group, wide && ui.grow]}>
            <Text style={ui.heading}>Quy định vào ca</Text>
            {[0, 1, 2].map(minuteField)}
          </View>
          <View style={[ui.group, wide && ui.grow]}>
            <Text style={ui.heading}>Quy định ra ca</Text>
            {[3, 4].map(minuteField)}
            <EffectiveDate date={date} min={addDays(data.today, 1)} select={v => { reset(); setDate(v); }} />
            {data.rows.some(r => r.effective_date === date) && <Text style={s.muted}>Bản lưu mới sẽ thay thế lịch cùng ngày.</Text>}
          </View>
        </View>
        <View style={wide ? ui.row : ui.group}>
          <Text style={[s.muted, wide && ui.grow]}>Trong thời gian dung sai, nhân viên được ghi nhận đúng giờ và tính đủ công. Vượt dung sai sẽ tính theo thời gian thực tế.</Text>
          <Action compact={wide} kind="primary" disabled={loading || mutation.pending} onPress={save}>Lưu cấu hình</Action>
        </View>
      </View>
      <View style={s.card}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: history }} style={ui.row}
          onPress={() => setHistory(!history)}>
          <Text style={[s.strong, ui.grow]}>Lịch áp dụng và lịch sử thay đổi</Text>
          <Icon name={history ? 'chevron-up' : 'chevron-down'} size={19} />
        </Pressable>
        {history && data.rows.map((row,i) => <View key={row.revision} style={ui.revision}>
          <Text style={s.strong}>{row.revision === 1 ? 'Mặc định' : formatCalendarDate(row.effective_date)} · {
            data.rows[i-1]?.effective_date === row.effective_date ? 'Đã thay thế' :
            row === current ? 'Đang áp dụng' : row.effective_date > data.today ? 'Đã lên lịch' : 'Hết hiệu lực'} · #{row.revision}</Text>
          {row !== current && <Summary row={row} />}
          {row.changed_at && <Text style={s.muted}>{row.actor || row.changed_by || 'Hệ thống'} · {formatInstant(row.changed_at)}</Text>}
        </View>)}
      </View>
    </>}
    {!!error && <Action onPress={() => void refresh()}>Tải lại</Action>}
  </HrmPage>;
}

const ui = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grow: { flex: 1 },
  heading: { color: colors.action, fontSize: 16, fontWeight: '700' },
  groups: { gap: 24, borderTopWidth: 1, borderColor: colors.border, paddingVertical: 16 },
  group: { gap: 14 },
  info: { minHeight: 24, minWidth: 24, alignItems: 'center', justifyContent: 'center' },
  tip: { backgroundColor: colors.lightBlue, color: colors.navy, padding: 10, fontSize: 13, lineHeight: 19, borderRadius: 8 },
  number: { flex: 1, minWidth: 0, minHeight: 44, color: colors.ink, fontSize: 16 },
  revision: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 12, gap: 6 },
  calendar: { width: '100%', maxWidth: 360, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 6 },
  weekday: { width: '14.28%', textAlign: 'center', paddingVertical: 6 },
  day: { width: '14.28%', height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  selected: { backgroundColor: colors.action },
});

export function AttendanceSettingsScreen() {
  return <ProtectedScreen roles={['ADMIN']}><Settings /></ProtectedScreen>;
}
