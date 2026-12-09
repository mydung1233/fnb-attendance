import { Link } from 'expo-router';
import { Text, View } from 'react-native';
import { formatInstant } from '@/src/phase3/dates';
import type { TimesheetRow } from '@/src/phase5/timesheet';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';

export function SupplementalShiftCard({ row, employee }: { row: TimesheetRow; employee?: string }) {
  if (!row.requestId) return null;
  return <View style={s.personalShift}>
    <Link style={s.accent} href={{ pathname: '/shift-details/[id]', params: { id: row.requestId, supplemental: '1' } }}>
      {row.schedule.shift_name_snapshot}
    </Link>
    {employee && <Text style={s.strong}>{employee}</Text>}
    <Text style={s.body}>{formatInstant(row.schedule.scheduled_start_at)} – {formatInstant(row.schedule.scheduled_end_at)}</Text>
    <Text style={s.muted}>{row.status} · {row.minutes} phút công</Text>
  </View>;
}
