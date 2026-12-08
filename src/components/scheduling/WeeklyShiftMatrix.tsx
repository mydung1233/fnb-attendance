import { Pressable, Text, View } from 'react-native';
import { displayDay, formatClock } from '@/src/phase3/dates';
import { canAssignFromShift, scheduleGroupKey, templateGroupKey } from '@/src/phase3/grouping';
import type { Shift, WorkSchedule } from '@/src/phase3/types';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { matrixWeb, weekly as w } from '@/src/styles/weeklySchedule.styles';

const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

export function WeeklyShiftMatrix({ days, today, shifts, schedules, employeeLabel, canCreate, now, assign, inspect }: {
  days: string[]; today: string; shifts: Shift[]; schedules: WorkSchedule[]; employeeLabel: (id: string) => string;
  canCreate: boolean; now: number; assign: (shift: string, date: string) => void; inspect: (id: string) => void;
}) {
  const definitions = new Map(shifts.map(shift => [shift.id, shift]));
  const rows = new Map(shifts.filter(shift => shift.is_active).map(shift => [
    shift.id, { id: shift.id, name: shift.name, start: shift.start_time.slice(0, 5), end: shift.end_time.slice(0, 5) },
  ]));
  const cells = new Map<string, WorkSchedule[]>();
  for (const row of schedules) {
    if (!rows.has(row.shift_id)) rows.set(row.shift_id, { id: row.shift_id, name: row.shift_name_snapshot,
      start: formatClock(row.scheduled_start_at), end: formatClock(row.scheduled_end_at) });
    const key = row.shift_id + ':' + row.work_date;
    const assigned = cells.get(key) ?? [];
    assigned.push(row);
    cells.set(key, assigned);
  }
  const matrixRows = [...rows.values()].sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, 'vi'));

  return <div role="region" aria-label="Lịch làm việc theo tuần" tabIndex={0} style={matrixWeb.viewport}>
    <div style={matrixWeb.table}>
      <div style={matrixWeb.header}><View style={w.matrixRow}>
        <div style={matrixWeb.stickyLabel}><View style={w.labelCell}><Text style={s.strong}>Ca làm việc</Text></View></div>
        {days.map((day, index) => <View key={day} style={[w.cell, w.dayHeader, day === today && w.today]}>
          <Text style={s.strong}>{weekdays[index]}</Text><Text style={s.muted}>{displayDay(day)}{day === today ? ' · Hôm nay' : ''}</Text>
        </View>)}
      </View></div>
      {matrixRows.map(row => <View key={row.id} style={w.matrixRow}>
        <div style={matrixWeb.stickyLabel}><View style={[w.labelCell, w.matrixTable]}>
          <Text style={s.strong}>{row.name}</Text>
          <Text style={s.muted}>{row.start}–{row.end}{row.end < row.start ? ' (+1)' : ''}</Text>
          {!definitions.get(row.id)?.is_active && <Text style={w.legend}>Mẫu ca đã ngừng</Text>}
        </View></div>
        {days.map(day => {
          const template = definitions.get(row.id);
          return <View key={day} style={[w.cell, day === today && w.today]}>
            {cells.get(row.id + ':' + day)?.map(item => <Pressable key={item.id} accessibilityRole="button"
              accessibilityLabel={'Xem lịch của ' + employeeLabel(item.employee_id) + ' · ' + displayDay(day)}
              style={[w.chip, item.status === 'CANCELLED' && w.chipCancelled]} onPress={() => inspect(item.id)}>
              <Text style={item.status === 'CANCELLED' ? s.muted : w.chipText}>{employeeLabel(item.employee_id)}</Text>
              {item.status === 'CANCELLED' ? <Text style={w.legend}>Đã hủy</Text>
                : template && templateGroupKey(template, day) !== scheduleGroupKey(item) && <Text style={w.legend}>
                  {formatClock(item.scheduled_start_at)}–{formatClock(item.scheduled_end_at)}
                  {formatClock(item.scheduled_end_at) < formatClock(item.scheduled_start_at) ? ' (+1)' : ''}
                </Text>}
            </Pressable>)}
            {canCreate && canAssignFromShift(template, day, now) && <Pressable accessibilityRole="button"
              accessibilityLabel={'Phân nhân viên · ' + row.name + ' · ' + displayDay(day)}
              style={w.add} onPress={() => assign(row.id, day)}><Text style={s.accent}>+</Text></Pressable>}
          </View>;
        })}
      </View>)}
      {!matrixRows.length && <View style={w.labelCell}><Text style={s.muted}>Chưa có mẫu ca.</Text></View>}
    </div>
  </div>;
}
