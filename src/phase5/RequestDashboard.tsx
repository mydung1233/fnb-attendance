import { EmployeeAvatar } from '@/src/hrm/EmployeeAvatar';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/src/hrm/UI';
import { hrm } from '@/src/styles/hrm.styles';
import { theme } from '@/src/styles/theme';
import { weekly } from '@/src/styles/weeklySchedule.styles';
import { Action } from '@/src/components/scheduling/Workspace';
import { formatCalendarDate, businessDate, formatClock } from '@/src/phase3/dates';
import type { EmployeeRequest, loadLabels } from './service';
import { requestLabels, requestStatusLabel } from './requestPolicy';
import { supplementalLabels } from './supplementalAttendance';

const c = theme.colors;
type Labels = Awaited<ReturnType<typeof loadLabels>>;
const statuses: { id: '' | EmployeeRequest['status']; label: string; tabLabel: string; icon: IconName; tone: TextStyle }[] = [
  { id: '', label: 'Tổng yêu cầu', tabLabel: 'Tất cả', icon: 'documents-outline', tone: { color: c.action, backgroundColor: c.lightBlue } },
  { id: 'PENDING', label: 'Chờ duyệt', tabLabel: 'Chờ duyệt', icon: 'time-outline', tone: { color: c.warningText, backgroundColor: c.warningSoft } },
  { id: 'APPROVED', label: 'Đã duyệt', tabLabel: 'Đã duyệt', icon: 'checkmark-circle-outline', tone: { color: c.successText, backgroundColor: c.successSoft } },
  { id: 'REJECTED', label: 'Từ chối', tabLabel: 'Từ chối', icon: 'close-circle-outline', tone: { color: c.dangerText, backgroundColor: c.dangerSoft } },
];

export const compactRequestTime = (value: string) =>
  `${formatClock(value)} · ${formatCalendarDate(businessDate(new Date(value)))}`;

export function RequestBadge({ row }: { row: EmployeeRequest }) {
  return <Text numberOfLines={1} style={[d.badge, statuses.find((item) => item.id === row.status)?.tone]}>{requestStatusLabel(row)}</Text>;
}

export function RequestSummary({
  rows,
  status,
  select,
  wide,
}: {
  rows: EmployeeRequest[];
  status: string;
  select: (value: string) => void;
  wide: boolean;
}) {
  const metrics = statuses.map((item) => ({
    ...item,
    count: item.id ? rows.filter((row) => row.status === item.id).length : rows.length,
  }));
  return (
    <View style={d.summaryWrap}>
      {wide && (
        <View style={d.metricsRow}>
          {metrics.map(({ id, label, count, icon, tone }) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              onPress={() => select(id)}
              style={({ pressed }) => [d.box, d.metric, status === id && d.metricActive, pressed && { opacity: 0.85 }]}
            >
              <View style={[d.tile, { backgroundColor: tone.backgroundColor }]}>
                <Icon name={icon} color={String(tone.color)} size={18} />
              </View>
              <View style={hrm.grow}>
                <Text numberOfLines={1} style={d.metricLabel}>{label}</Text>
                <Text style={d.value}>{count}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={d.tabsContent} style={d.tabsBar}>
        {metrics.map(({ id, tabLabel, count }) => {
          const active = status === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[d.tab, active && d.tabActive]}
              onPress={() => select(id)}
            >
              <Text style={[d.tabText, active && d.tabTextActive]}>
                {tabLabel} ({count})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function requestName(row: EmployeeRequest, labels?: Labels) {
  return row.requester_name || labels?.employees.get(row.employee_id) || labels?.employeeCodes?.get(row.employee_id) || 'Nhân viên';
}

export function shiftDescription(row: EmployeeRequest) {
  const workDate = row.schedule?.work_date ?? row.work_date;
  return (
    row.schedule_label ||
    [row.schedule?.shift_name_snapshot, workDate ? formatCalendarDate(workDate) : ''].filter(Boolean).join(' · ') ||
    (row.schedule_candidates?.length ? 'Chờ xác nhận ca' : '—')
  );
}

const headings = ['Nhân viên', 'Loại yêu cầu', 'Chi nhánh', 'Ca làm việc', 'Thời gian gửi', 'Trạng thái', ''];
const weights = [1.9, 1.4, 1.2, 1.6, 1.25, 1.25, 0.75];
function Cells({ children }: { children: ReactNode[] }) {
  return (
    <>
      {children.map((child, index) => (
        <View key={headings[index] || 'action'} style={{ flex: weights[index], minWidth: 0 }}>
          {child}
        </View>
      ))}
    </>
  );
}

export function RequestTable({ rows, labels, open }: { rows: EmployeeRequest[]; labels: Labels; open: (id: string) => void }) {
  return (
    <View style={[d.box, { overflow: 'hidden' }]}>
      <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ minWidth: 920, flexGrow: 1, flexBasis: 0 }}>
          <View style={[d.line, d.tableHead]}>
            <Cells>
              {headings.map((label, i) => (
                <Text key={label || i} style={d.headText}>
                  {label}
                </Text>
              ))}
            </Cells>
          </View>
          {rows.map((row) => {
            const name = requestName(row, labels);
            const code = labels.employeeCodes?.get(row.employee_id);
            return (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityLabel={'Chi tiết · ' + name + ' · ' + requestLabels[row.kind]}
                onPress={() => open(row.id)}
                style={({ hovered, pressed }) => [d.line, d.record, (hovered || pressed) && { backgroundColor: c.lightBlue }]}
              >
                <Cells>
                  <View style={hrm.row}>
                    <EmployeeAvatar name={name} userId={row.employee_id} size={32} />
                    <View style={hrm.grow}>
                      <Text numberOfLines={1} style={d.strong}>{name}</Text>
                      {!!code && code !== name && <Text numberOfLines={1} style={d.subtext}>{code}</Text>}
                    </View>
                  </View>
                  <Text numberOfLines={1} style={d.text}>{row.supplemental_type ? supplementalLabels[row.supplemental_type] : requestLabels[row.kind]}</Text>
                  <Text numberOfLines={1} style={d.text}>{labels.branches.get(row.branch_id) ?? 'Chi nhánh ' + row.branch_id.slice(0, 8)}</Text>
                  <Text numberOfLines={1} style={d.text}>{shiftDescription(row)}</Text>
                  <Text numberOfLines={1} style={d.text}>{compactRequestTime(row.created_at)}</Text>
                  <RequestBadge row={row} />
                  <Text style={d.detailLink}>Chi tiết</Text>
                </Cells>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

export function RequestDialog({
  children,
  actions,
  badge,
  close,
  pending,
}: {
  children: ReactNode;
  actions: ReactNode;
  badge?: ReactNode;
  close: () => void;
  pending: boolean;
}) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={weekly.backdrop}>
        <View accessibilityViewIsModal style={[weekly.panel, { maxWidth: 940 }]}>
          <View style={[weekly.panelHeader, hrm.row, { paddingVertical: 12, paddingHorizontal: 18 }]}>
            <Text accessibilityRole="header" style={[hrm.subtitle, hrm.grow, { fontSize: 18 }]}>
              Chi tiết yêu cầu
            </Text>
            {badge}
            <Pressable accessibilityRole="button" accessibilityLabel="Đóng chi tiết" disabled={pending} style={weekly.close} onPress={close}>
              <Icon name="close" size={20} color={c.ink} />
            </Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={[weekly.panelContent, { gap: 14, paddingVertical: 16, paddingHorizontal: 18 }]} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          <View style={[hrm.footer, d.wrap, { justifyContent: 'flex-end', paddingVertical: 10, paddingHorizontal: 18 }]}>
            <Action disabled={pending} onPress={close}>
              Đóng
            </Action>
            {actions}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export const d = StyleSheet.create({
  page: { width: '100%', maxWidth: 1240, alignSelf: 'center', padding: 20, gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  summaryWrap: { gap: 10 },
  metricsRow: { flexDirection: 'row', gap: 10 },
  box: { borderWidth: 1, borderColor: c.border, borderRadius: 12, backgroundColor: c.white },
  metric: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 10, minWidth: 0 },
  metricActive: { borderColor: c.action, backgroundColor: c.lightBlue },
  tile: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  metricLabel: { fontSize: 12, color: c.muted, fontWeight: '600' },
  value: { fontSize: 20, lineHeight: 24, color: c.ink, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tabsBar: { borderBottomWidth: 1, borderColor: c.border },
  tabsContent: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tab: { paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 2, borderColor: 'transparent' },
  tabActive: { borderColor: c.action },
  tabText: { fontSize: 13, fontWeight: '600', color: c.muted },
  tabTextActive: { color: c.action, fontWeight: '700' },
  strong: { fontSize: 13, color: c.ink, fontWeight: '700' },
  subtext: { fontSize: 12, color: c.muted },
  text: { fontSize: 13, color: c.ink, lineHeight: 18 },
  tableHead: { backgroundColor: c.surfaceSubtle, minHeight: 40, paddingVertical: 8 },
  headText: { fontSize: 12, color: c.muted, fontWeight: '700' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  record: { borderTopWidth: 1, borderColor: c.border, minHeight: 54 },
  badge: { alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 8, fontSize: 12, fontWeight: '700', borderRadius: 999, overflow: 'hidden' },
  detailLink: { color: c.action, fontSize: 13, fontWeight: '700' },
  control: { flexBasis: 160, flexGrow: 1, minWidth: 0 },
  input: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, paddingHorizontal: 10, minHeight: 38, backgroundColor: c.white },
});
