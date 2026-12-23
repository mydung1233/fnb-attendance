import { ToolIcon } from '@/src/components/scheduling/ToolIcon';
import { PlainIcon, phone } from './PersonalMobile';
import { MonthSheet } from './MonthlyUI';
import { useState } from 'react';
import { Modal, ScrollView, Pressable, StyleSheet, Text, View } from 'react-native';
import { FilterPopover } from '@/src/components/scheduling/FilterPopover';
import { DataRow, ui } from '@/src/hrm/DashboardUI';
import { Icon } from '@/src/hrm/UI';
import { formatCalendarDate, businessDate, formatClock } from '@/src/phase3/dates';
import { theme } from '@/src/styles/theme';
import { attendanceState, type TimesheetRow } from './timesheet';

const c = theme.colors;
export function hours(value: number) {
  const h = Math.floor(value / 60);
  const m = value % 60;
  if (!m) return h + 'h';
  return h ? h + 'h ' + m + 'p' : m + ' phút';
}

function MonthGrid({ month, years, latest, select }: {
  month: string; years: string[]; latest: string; select: (value: string) => void;
}) {
  const [year, setYear] = useState(month.slice(0, 4));
  const index = years.indexOf(year);
  return <View style={t.grid}>
    <View style={t.between}>
      <ToolIcon label="Năm trước" icon="chevron-back" disabled={index === years.length - 1} onPress={() => setYear(years[index + 1])} />
      <Text style={ui.heading}>{year}</Text>
      <ToolIcon label="Năm sau" icon="chevron-forward" disabled={!index} onPress={() => setYear(years[index - 1])} />
    </View>
    <View style={t.tools}>
      {Array.from({ length: 12 }, (_, i) => {
        const number = String(i + 1).padStart(2, '0');
        const value = year + '-' + number;
        const disabled = value > latest;
        return <Pressable key={value} accessibilityRole="button" accessibilityLabel={number + '/' + year}
          accessibilityState={{ selected: value === month, disabled }} disabled={disabled} onPress={() => select(value)}
          style={({ hovered, pressed }) => [t.month, !disabled && (hovered || pressed) && t.tint, value === month && ui.total]}>
          <Text style={[ui.strong, disabled && t.disabled, value === month && ui.inverse]}>{number}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

export function MonthPicker({ month, latest, years, move, select, compact = false }: {
  compact?: boolean;
  month: string; latest: string; years: string[]; move: (offset: number) => void; select: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (compact) return <View style={phone.period}>
    <PlainIcon label="Tháng trước" icon="chevron-back" onPress={() => move(-1)} />
    <Pressable accessibilityRole="button" accessibilityLabel="Tháng tính công" hitSlop={8}
      onPress={() => setOpen(true)} style={t.period}>
      <Text style={phone.month}>{formatCalendarDate(month)}</Text>
      <Icon name="chevron-down" size={15} />
    </Pressable>
    <PlainIcon label="Tháng sau" icon="chevron-forward" disabled={month >= latest} onPress={() => move(1)} />
    {open && <MonthSheet title="Tháng tính công" close={() => setOpen(false)}>
      <MonthGrid month={month} years={years} latest={latest} select={value => { select(value); setOpen(false); }} />
    </MonthSheet>}
  </View>;
  return <View style={t.period}>
    <ToolIcon label="Tháng trước" icon="chevron-back" onPress={() => move(-1)} />
    <View style={t.picker}>
      <FilterPopover label="Tháng tính công" caption={formatCalendarDate(month)} minWidth={272}>
        {close => <MonthGrid month={month} years={years} latest={latest} select={value => { select(value); close(); }} />}
      </FilterPopover>
    </View>
    <ToolIcon label="Tháng sau" icon="chevron-forward" disabled={month >= latest} onPress={() => move(1)} />
  </View>;
}

type Parts = { original: number; supplemental: number; adjusted: number; overtime: number };
type Totals = Parts & {
  credited: number; assigned: number; complete: number; sessions: number; creditedShifts: number; late: number; excusedLate: number; early: number;
  lateMinutes: number; earlyMinutes: number; absent: number; leave: number; missing: number;
};

function Pair({ label, value }: { label: string; value: string }) {
  return <View style={t.between}>
    <Text style={[ui.body, t.flex]}>{label}</Text>
    <Text style={t.value}>{value}</Text>
  </View>;
}

function Components({ parts }: { parts: Parts }) {
  return <>
    <Pair label="Chấm công gốc" value={hours(parts.original)} />
    <Pair label="Bổ sung được duyệt" value={hours(parts.supplemental)} />
    <Pair label="Điều chỉnh" value={hours(parts.adjusted)} />
    <Pair label="Làm thêm được duyệt" value={hours(parts.overtime)} />
  </>;
}

function CreditMetric({ label, value, prominent = false }: { label: string; value: number; prominent?: boolean }) {
  return <View style={[t.creditMetric, prominent && t.creditMetricPrimary]}>
    <Text style={t.muted}>{label}</Text>
    <Text style={[t.creditAmount, prominent && t.amount]}>{hours(value)}</Text>
  </View>;
}

export function TimesheetSummary({ totals, wide }: { totals: Totals; wide: boolean }) {
  const [open, setOpen] = useState(false);
  const attendance = [['Đi muộn', totals.late], ['Về sớm', totals.early], ['Vắng không phép', totals.absent]] as const;
  return <View style={t.surface}>
    <View style={[t.summary, wide && t.horizontal]}>
      <View style={[t.work, wide && t.flex]}>
        <View style={t.between}>
          <Text style={[t.muted, t.flex]}>Tổng giờ công ghi nhận</Text>
          {!wide && <More open={open} toggle={() => setOpen(!open)} />}
        </View>
        <Text style={t.amount}>{hours(totals.credited)}</Text>
        <View style={t.tools}>
          <Text style={ui.body}>Theo lịch {hours(totals.assigned)}</Text>
          <Text style={t.muted}>·  {totals.complete} ca hoàn tất</Text>
        </View>
      </View>
      <View style={[t.attendance, wide ? t.side : t.under]}>
        {attendance.map(([label, count]) => <View key={label} style={[t.flex, t.stat]}>
          <Text style={t.muted}>{label}</Text>
          <Text style={t.count}>{count}</Text>
        </View>)}
      </View>
      {wide && <More open={open} toggle={() => setOpen(!open)} />}
    </View>
    {open && <View style={[t.details, wide && t.split]}>
      <View style={[t.stack, wide && t.flex]}>
        <Components parts={totals} />
      </View>
      <View style={[t.stack, wide && t.flex]}>
        <Pair label="Đi muộn" value={totals.lateMinutes + ' phút'} />
        <Pair label="Muộn có phép / không phép" value={totals.excusedLate + ' / ' + (totals.late - totals.excusedLate)} />
        <Pair label="Về sớm" value={totals.earlyMinutes + ' phút'} />
        <Pair label="Nghỉ có phép" value={totals.leave + ' ca'} />
        <Pair label="Phiên chấm công" value={String(totals.sessions)} />
        <Pair label="Ca có công" value={String(totals.creditedShifts)} />
        <Pair label="Thiếu giờ ra" value={totals.missing + ' ca'} />
      </View>
    </View>}
  </View>;
}

function More({ open, toggle }: { open: boolean; toggle: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8} onPress={toggle}>
    <Text style={t.link}>{open ? 'Thu gọn' : 'Xem thêm'}</Text>
  </Pressable>;
}

const weights = [1.6, 1.9, 0.85, 0.85, 1.25, 1.7, 0.65];
export function TimesheetHead() {
  return <DataRow header weights={weights} cells={['Ngày và ca làm', 'Nhân viên', 'Giờ vào', 'Giờ ra', 'Tổng giờ công', 'Trạng thái', 'Chi tiết']} />;
}

function Status({ status }: { status: string }) {
  const tone = status.startsWith('Thiếu') || status.startsWith('Vắng') ? t.danger
    : status.startsWith('Hoàn tất') || status.startsWith('Đã bổ sung') || status.startsWith('Bổ sung được duyệt') || status.startsWith('Điều chỉnh đã duyệt') ? t.success
    : status.startsWith('Đang làm việc') || status.toLowerCase().includes('chờ') ? t.waiting : t.neutral;
  return <Text style={[t.badge, tone]}>{status}</Text>;
}

export function TimesheetEntry({ row, now, employee, department, table, personal, trigger }: {
  trigger?: (show: () => void) => React.ReactNode;
  row: TimesheetRow; now: number; employee: string; department?: string; table: boolean; personal: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const day = row.schedule.work_date;
  const shift = row.schedule.shift_name_snapshot;
  const start = row.session?.checked_in_at;
  const end = row.session?.checked_out_at;
  const clock = (value?: string | null) => value ? formatClock(value) : '—';
  const state = attendanceState(row, now);
  const status = row.closing ? row.status
    : state === 'MISSING_OUT' && !row.pendingCheckout ? 'Thiếu giờ ra'
    : state === 'MISSING_BOTH' ? 'Chờ xác nhận' : row.status;
  const badge = <Status key="status" status={status} />;
  const total = <Text key="hours" style={t.value}>{hours(row.minutes)}</Text>;
  const approved = row.adjustment || (row.closing &&
    (row.start !== row.session?.checked_in_at || row.end !== row.session?.checked_out_at));
  const stamp = (value?: string | null) => {
    if (!value) return 'Chưa ghi nhận';
    const local = businessDate(new Date(value));
    return formatClock(value) + (local === day ? '' : ' · ' + formatCalendarDate(local));
  };
  const show = () => { setDetailsOpen(false); setOpen(true); };
  const close = () => { setDetailsOpen(false); setOpen(false); };
  return <>
    {trigger ? trigger(show) : table ? <DataRow weights={weights} onPress={show} cells={[
      <View key="shift" style={t.work}><Text style={ui.body}>{formatCalendarDate(day)}</Text><Text style={t.muted}>{shift}</Text></View>,
      employee, clock(start), clock(end), total, badge,
      <Icon key="detail" name="eye-outline" size={19} />,
    ]} /> : <Pressable accessibilityRole="button" accessibilityHint="Xem chi tiết công" onPress={show}
      style={({ pressed }) => [t.entry, pressed && t.tint]}>
      <View style={[t.flex, t.work]}>
        <Text style={t.value}>{formatCalendarDate(day).slice(0, 5)} · {shift}</Text>
        {!personal && <Text style={t.muted}>{employee}</Text>}
        <Text style={t.muted}>{clock(start)}{start && end ? ' – ' : ' / '}{clock(end)}</Text>
      </View>
      <View style={t.result}>{total}{badge}</View>
      <Icon name="chevron-forward" size={16} color={c.muted} />
    </Pressable>}
    {open && <Modal visible transparent animationType="none" onRequestClose={close}>
      <View style={t.overlay}>
        <Pressable accessibilityLabel="Đóng hộp thoại" accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={close} />
        <View accessibilityViewIsModal style={t.dialog}>
          <View style={t.between}>
            <Text accessibilityRole="header" style={ui.heading}>Chi tiết công</Text>
            <ToolIcon label="Đóng" icon="close" onPress={close} />
          </View>
          <ScrollView contentContainerStyle={t.stack}>
            <Text style={ui.strong}>{formatCalendarDate(day)} · {shift}</Text>
            {!personal && <Text style={ui.body}>{employee}</Text>}
            {badge}
            <View style={t.creditSummary}>
              <CreditMetric prominent label="Tổng giờ công" value={row.minutes} />
              {row.regularMinutes != null && <CreditMetric label="Công trong ca" value={row.regularMinutes} />}
              {(row.supplementalMinutes + row.overtimeMinutes) > 0 &&
                <CreditMetric label="Công bổ sung" value={row.supplementalMinutes + row.overtimeMinutes} />}
            </View>
            <View style={t.timeline}>
              <Pair label="Theo lịch" value={`${stamp(row.schedule.scheduled_start_at)} → ${stamp(row.schedule.scheduled_end_at)}`} />
              <Pair label="Thực tế" value={`${stamp(start)} → ${stamp(end)}`} />
              <Pair label="Đã duyệt" value={row.leave ? 'Nghỉ ca đã duyệt' : approved
                ? `${stamp(row.start)} → ${stamp(row.end)}` : 'Chưa có điều chỉnh được duyệt'} />
            </View>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }}
              style={t.detailsToggle} onPress={() => setDetailsOpen(!detailsOpen)}>
              <Text style={t.link}>{detailsOpen ? 'Ẩn chi tiết' : 'Xem chi tiết'}</Text>
              <Icon name={detailsOpen ? 'chevron-up' : 'chevron-down'} size={16} color={c.action} />
            </Pressable>
            {detailsOpen && <View style={t.details}>
              {department && <Pair label="Bộ phận" value={department} />}
              <Components parts={{ original: row.originalMinutes, supplemental: row.supplementalMinutes,
                adjusted: row.adjustedMinutes, overtime: row.overtimeMinutes }} />
              {row.assignment && row.regularMinutes != null && <>
                <Pair label="Có mặt trước ca" value={hours(Math.floor(row.beforeMs / 60000))} />
                <Pair label="Có mặt sau ca" value={hours(Math.floor(row.afterMs / 60000))} />
              </>}
              {!!row.source && <Pair label="Nguồn ghi nhận" value={row.source} />}
              <Pair label="Trạng thái chốt" value={row.closing ? 'Đã chốt · Phiên bản ' + row.closing.version : 'Tạm tính'} />
            </View>}
          </ScrollView>
        </View>
      </View>
    </Modal>}
  </>;
}

export const t = StyleSheet.create({
  page: { width: '100%', maxWidth: 1360, alignSelf: 'center', padding: 12, paddingBottom: 48, gap: 12 },
  desktop: { padding: 24, paddingBottom: 40, gap: 18 },
  title: { color: c.ink, fontSize: 26, fontWeight: '800', flexShrink: 1 },
  surface: { backgroundColor: c.white, borderRadius: 12, overflow: 'hidden' },
  summary: { padding: 16, gap: 14 },
  horizontal: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22 },
  work: { gap: 4 },
  muted: { fontSize: 13, color: c.muted },
  amount: { fontSize: 30, fontWeight: '700', color: c.action },
  attendance: { flexDirection: 'row', gap: 6 },
  side: { flex: 1.3, borderLeftWidth: 1, borderColor: c.border },
  under: { borderTopWidth: 1, borderColor: c.border, paddingTop: 12 },
  stat: { alignItems: 'center', gap: 4 },
  count: { color: c.ink, fontWeight: '600', fontSize: 19 },
  link: { fontSize: 13, color: c.action, fontWeight: '600', paddingVertical: 5 },
  entry: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: 1, borderColor: c.border },
  result: { alignItems: 'flex-end', maxWidth: '46%', gap: 4 },
  badge: { alignSelf: 'flex-start', fontSize: 12, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, maxWidth: '100%' },
  success: { color: c.successText, backgroundColor: c.successSoft },
  danger: { color: c.dangerText, backgroundColor: c.dangerSoft },
  waiting: { color: c.warningText, backgroundColor: c.warningSoft },
  neutral: { color: c.muted, backgroundColor: c.surfaceSubtle },
  overlay: { flex: 1, backgroundColor: c.overlay, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 480, maxHeight: '90%', padding: 18, backgroundColor: c.white, borderRadius: 12, gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  tools: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  filter: { width: 206, maxWidth: '100%' },
  period: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  picker: { width: 100 },
  tint: { backgroundColor: c.lightBlue },
  disabled: { color: c.borderStrong },
  grid: { padding: 6, gap: 10 },
  month: { flexBasis: '29%', flexGrow: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  stack: { gap: 7 },
  value: { fontWeight: '600', fontSize: 14, color: c.ink, fontVariant: ['tabular-nums'] },
  creditSummary: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4 },
  creditMetric: { flexGrow: 1, flexBasis: 112, minWidth: 0, padding: 10, gap: 2, borderRadius: 8, backgroundColor: c.surfaceSubtle },
  creditMetricPrimary: { flexBasis: '100%', backgroundColor: c.lightBlue },
  creditAmount: { color: c.navy, fontWeight: '700', fontSize: 18, fontVariant: ['tabular-nums'] },
  timeline: { gap: 7, paddingVertical: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border },
  detailsToggle: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  details: { borderTopWidth: 1, borderColor: c.border, paddingTop: 10, gap: 8 },
  split: { flexDirection: 'row', gap: 44 },
});
