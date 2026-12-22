import { EmployeeAvatar } from '@/src/hrm/EmployeeAvatar';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { formatCalendarDate, businessDate, formatClock } from '@/src/phase3/dates';
import { hrm } from '@/src/styles/hrm.styles';
import { theme } from '@/src/styles/theme';
import { RequestBadge, requestName } from './RequestDashboard';
import { RequestImagePreview } from './RequestImagePreview';
import { requestLabels } from './requestPolicy';
import type { EmployeeRequest, loadLabels, SupplementalCandidate } from './service';
import { supplementalLabels } from './supplementalAttendance';

const c = theme.colors;
export const requestInstant = (value: string) => formatClock(value) + ' · ' + formatCalendarDate(businessDate(new Date(value)));

const durationLabel = (minutes: number) => `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;

// Stored schedule labels already use business time. Only split the complete snapshot format.
function snapshot(label?: string | null) {
  const match = label?.match(/^(.+) · (\d{2}\/\d{2}\/\d{4}) (\d{2}:\d{2}) → (\d{2}\/\d{2}\/\d{4}) (\d{2}:\d{2})$/);
  if (!match) return undefined;
  const [, name, date, start, endDate, end] = match;
  return { name, date, start, endDate, end };
}

function relatedShift(label: string) {
  const shift = snapshot(label);
  return shift ? shift.name + ' · ' + shift.start + ' · ' + shift.date + ' → ' + shift.end + ' · ' + shift.endDate : label;
}

type Props = {
  row: EmployeeRequest;
  labels?: Awaited<ReturnType<typeof loadLabels>>;
  selected?: SupplementalCandidate;
  uid: string;
  hideBadge?: boolean;
};

export function RequestDetailContent({ row, labels, selected, uid, hideBadge = false }: Props) {
  const { profile } = useSession();
  const narrow = useWindowDimensions().width < 600;
  const name = requestName(row, labels);
  const code = labels?.employeeCodes?.get(row.employee_id);
  const branch = labels?.branches.get(row.branch_id) ?? 'Chi nhánh';
  const saved = snapshot(row.schedule_label);
  const workDate = row.work_date || row.schedule?.work_date;
  const day = workDate ? formatCalendarDate(workDate) : saved?.date;

  // Always show full date when check-in and check-out fall on different days or differ from work date.
  const crossDay =
    (row.proposed_in && row.proposed_out &&
      businessDate(new Date(row.proposed_in)) !== businessDate(new Date(row.proposed_out))) ||
    (row.original_in && row.original_out &&
      businessDate(new Date(row.original_in)) !== businessDate(new Date(row.original_out)));

  const time = (value?: string | null, missing = '—') => {
    if (!value) return missing;
    const datePart = formatCalendarDate(businessDate(new Date(value)));
    return crossDay || datePart !== day ? requestInstant(value) : formatClock(value);
  };
  const scheduled = (clock?: string, date?: string) => (clock && date ? clock + (crossDay || date !== day ? ' · ' + date : '') : '—');
  const start = selected ? time(selected.start) : scheduled(saved?.start, saved?.date);
  const end = selected ? time(selected.end) : scheduled(saved?.end, saved?.endDate);
  const waiting = !!row.schedule_candidates?.length && !selected;
  const shift =
    selected?.label || saved?.name || row.schedule_label || row.schedule?.shift_name_snapshot || (waiting ? 'Chờ xác nhận ca' : '');
  const attendance = row.kind === 'ADJUSTMENT' && row.supplemental_type !== 'OVERTIME';
  const originalIn = selected ? selected.originalIn : row.original_in;
  const originalOut = selected ? selected.originalOut : row.original_out;
  const missing = waiting ? 'Chờ xác nhận ca' : 'Chưa ghi nhận';

  const proposedMs = row.proposed_in && row.proposed_out ? Date.parse(row.proposed_out) - Date.parse(row.proposed_in) : NaN;
  const proposedMinutes = Number.isFinite(proposedMs) && proposedMs > 0 && proposedMs <= 86_400_000
    ? Math.floor(proposedMs / 60_000) : null;

  const details = [
    ['Loại yêu cầu', row.supplemental_type ? supplementalLabels[row.supplemental_type] : requestLabels[row.kind]],
    ['Ngày gửi', requestInstant(row.created_at)],
    ['Ngày làm việc', day],
    ['Ca làm việc', !attendance && (saved || selected) ? shift + ' · ' + start + ' → ' + end : shift],
    [
      'Nhân viên liên quan',
      row.counterpart_id &&
        (row.counterpart_id === uid
          ? 'Tôi'
          : row.counterpart_name || labels?.employees.get(row.counterpart_id) || row.counterpart_id.slice(0, 8)),
    ],
    ['Ca đổi', row.counterpart_label && relatedShift(row.counterpart_label)],
    ['Ca đề xuất', row.proposed_shift_label],
    ['Giờ chấm công gốc', row.supplemental_type === 'OVERTIME' && [time(originalIn, missing), time(originalOut, missing)].join(' → ')],
    [
      'Thời gian đề xuất',
      !attendance &&
        [row.proposed_in, row.proposed_out]
          .filter((v): v is string => !!v)
          .map(requestInstant)
          .join(' → '),
    ],
  ] as const;

  const processor =
    row.decided_by &&
    ((row.decided_by === profile?.id && profile.full_name) ||
      (row.decided_by === row.counterpart_id && row.counterpart_name) ||
      (row.decided_by === row.employee_id && row.requester_name) ||
      labels?.employees.get(row.decided_by) ||
      labels?.employeeCodes?.get(row.decided_by) ||
      'Mã người xử lý · ' + row.decided_by.slice(0, 8));

  return (
    <View style={styles.container}>
      <View style={styles.person}>
        <EmployeeAvatar name={name} userId={row.employee_id} size={40} />
        <View style={hrm.grow}>
          <Text style={styles.personName}>{name}</Text>
          <Text style={styles.label}>{[code && code !== name ? code : '', branch].filter(Boolean).join(' · ')}</Text>
        </View>
        {!hideBadge && <RequestBadge row={row} />}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Thông tin yêu cầu</Text>
        <View style={styles.grid}>
          {details.map(
            ([key, value]) =>
              !!value && (
                <View key={key} style={[styles.field, narrow && styles.full]}>
                  <Text style={styles.label}>{key}</Text>
                  <Text style={styles.value}>{value}</Text>
                </View>
              ),
          )}
        </View>
      </View>

      {attendance && (
        <View style={styles.card}>
          <Text style={styles.title}>Đối chiếu giờ chấm công</Text>
          <View style={styles.table}>
            {[
              ['Nội dung', 'Giờ vào', 'Giờ ra'],
              ['Giờ theo lịch', start, end],
              ['Giờ gốc', time(originalIn, missing), time(originalOut, missing)],
              ['Giờ đề xuất', time(row.proposed_in), time(row.proposed_out)],
            ].map(([label, from, to], index) => (
              <View key={label} style={[styles.line, index === 0 ? styles.head : styles.rule, index === 3 && styles.highlight]}>
                {[label, from, to].map((value, col) => (
                  <Text
                    key={col}
                    style={[styles.cell, col === 0 && styles.first, index === 0 && styles.headText, index === 3 && styles.teal]}
                  >
                    {value}
                  </Text>
                ))}
              </View>
            ))}
          </View>
          {proposedMinutes !== null && (
            <View style={styles.durationNote}>
              <View style={styles.durationRow}>
                <Text style={styles.label}>Thời lượng đề xuất</Text>
                <Text style={styles.durationValue}>{durationLabel(proposedMinutes)}</Text>
              </View>
              <Text style={styles.hint}>
                {row.status === 'APPROVED'
                  ? 'Khoảng đề xuất khác với giờ công chính thức sau khi áp dụng quy tắc nghỉ và tính công.'
                  : 'Tạm tính theo mốc đề xuất, chưa phải giờ công được duyệt.'}
              </Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.title}>Lý do yêu cầu</Text>
        <Text style={styles.reason}>{row.reason || 'Không có lý do.'}</Text>
        {!!row.attachment_path && <RequestImagePreview path={row.attachment_path} />}
      </View>

      {!!(row.decided_by || row.decided_at || row.decision_note) && (
        <View style={styles.card}>
          <Text style={styles.title}>Kết quả xử lý</Text>
          <View style={styles.grid}>
            {!!row.decided_by && (
              <View style={[styles.field, narrow && styles.full]}>
                <Text style={styles.label}>Người xử lý</Text>
                <Text style={styles.value}>{processor}</Text>
              </View>
            )}
            {!!row.decided_at && (
              <View style={[styles.field, narrow && styles.full]}>
                <Text style={styles.label}>Thời gian xử lý</Text>
                <Text style={styles.value}>{requestInstant(row.decided_at)}</Text>
              </View>
            )}
          </View>
          {!!row.decision_note && (
            <View style={{ gap: 4 }}>
              <Text style={styles.label}>{row.status === 'REJECTED' ? 'Lý do từ chối' : 'Ghi chú xử lý'}</Text>
              <Text style={styles.reason}>{row.decision_note}</Text>
            </View>
          )}
        </View>
      )}

      {row.status === 'PENDING' && !!row.counterpart_id && row.counterpart_accepted !== true && (
        <Text style={styles.waitingNote}>Chờ nhân viên liên quan đồng ý trước khi phê duyệt.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: c.lightBlue,
    borderWidth: 1,
    borderColor: c.primaryBorder,
    borderRadius: 12,
  },
  personName: { fontSize: 16, fontWeight: '700', color: c.navy },
  card: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  title: { fontSize: 15, fontWeight: '700', color: c.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { width: '48%', gap: 2 },
  full: { width: '100%' },
  label: { fontSize: 12, lineHeight: 17, color: c.muted, fontWeight: '600' },
  value: { fontSize: 14, lineHeight: 20, color: c.ink, fontWeight: '600' },
  table: { borderWidth: 1, borderColor: c.border, borderRadius: 10, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 10, gap: 6 },
  rule: { borderTopWidth: 1, borderColor: c.border },
  head: { backgroundColor: c.surfaceSubtle },
  headText: { fontSize: 12, fontWeight: '700', color: c.muted },
  highlight: { backgroundColor: c.lightBlue },
  cell: { flex: 1, fontSize: 13, lineHeight: 18, color: c.ink, textAlign: 'center', fontVariant: ['tabular-nums'] },
  first: { flex: 1.15, textAlign: 'left', fontWeight: '600' },
  teal: { fontWeight: '700', color: c.action },
  durationNote: {
    backgroundColor: c.surfaceSubtle,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  durationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  durationValue: { fontSize: 14, fontWeight: '700', color: c.navy, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 12, lineHeight: 16, color: c.muted },
  reason: { backgroundColor: c.surfaceSubtle, borderRadius: 8, padding: 12, color: c.ink, fontSize: 14, lineHeight: 20 },
  waitingNote: {
    backgroundColor: c.warningSoft,
    color: c.warningText,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    padding: 10,
    borderRadius: 8,
  },
});
