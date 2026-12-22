import { Pressable, Text, View } from 'react-native';
import { displayDay, formatClock } from '@/src/phase3/dates';
import { canAssignFromShift, sortShiftTimes, scheduleGroupKey, templateGroupKey } from '@/src/phase3/grouping';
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
    shift.id, { id: shift.id, name: shift.name, start_time: shift.start_time, end_time: shift.end_time },
  ]));
  const cells = new Map<string, WorkSchedule[]>();
  for (const row of schedules) {
    if (!rows.has(row.shift_id)) rows.set(row.shift_id, { id: row.shift_id, name: row.shift_name_snapshot,
      start_time: formatClock(row.scheduled_start_at), end_time: formatClock(row.scheduled_end_at) });
    const key = row.shift_id + ':' + row.work_date;
    const assigned = cells.get(key) ?? [];
    assigned.push(row);
    cells.set(key, assigned);
  }
  const matrixRows = sortShiftTimes([...rows.values()]);

  return (
    <div role="region" aria-label="Lịch làm việc theo tuần" tabIndex={0} style={matrixWeb.viewport}>
      <div style={matrixWeb.table}>
        <div style={matrixWeb.header}>
          <View style={w.headerRow}>
            <div style={matrixWeb.stickyLabel}>
              <View style={[w.labelCell, w.dayHeader]}>
                <Text style={w.groupTitle}>Ca làm việc</Text>
              </View>
            </div>
            {days.map((day, index) => (
              <View key={day} style={[w.cell, w.dayHeader, day === today && w.today]}>
                <Text style={[w.dayName, day === today && w.currentText]}>{weekdays[index]}</Text>
                <Text style={[w.date, day === today && w.currentText]}>{displayDay(day)}</Text>
                {day === today && <Text style={[w.legend, w.currentText]}>Hôm nay</Text>}
              </View>
            ))}
          </View>
        </div>
        {matrixRows.map(row => (
          <View key={row.id} style={w.matrixRow}>
            <div style={matrixWeb.stickyLabel}>
              <View style={[w.labelCell, w.matrixTable]}>
                <Text style={w.groupTitle}>{row.name}</Text>
                <Text style={s.muted}>
                  {row.start_time.slice(0, 5)} – {row.end_time.slice(0, 5)}
                  {row.end_time < row.start_time ? ' (+1)' : ''}
                </Text>
                {!definitions.get(row.id)?.is_active && <Text style={w.legend}>Mẫu ca đã ngừng</Text>}
              </View>
            </div>
            {days.map((day, index) => {
              const template = definitions.get(row.id);
              return (
                <View key={day} style={[w.cell, index >= 5 && w.weekend, day === today && w.today]}>
                  {cells.get(row.id + ':' + day)?.map(item => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={'Xem lịch của ' + employeeLabel(item.employee_id) + ' · ' + displayDay(day)}
                      style={({ hovered, pressed }) => [
                        w.chip,
                        (hovered || pressed) && w.selected,
                        item.status === 'CANCELLED' && w.chipCancelled,
                      ]}
                      onPress={() => inspect(item.id)}
                    >
                      <Text style={item.status === 'CANCELLED' ? s.muted : w.chipText}>{employeeLabel(item.employee_id)}</Text>
                      {item.status === 'CANCELLED' ? (
                        <Text style={w.legend}>Đã hủy</Text>
                      ) : (
                        template &&
                        templateGroupKey(template, day) !== scheduleGroupKey(item) && (
                          <Text style={w.legend}>
                            {formatClock(item.scheduled_start_at)}–{formatClock(item.scheduled_end_at)}
                            {formatClock(item.scheduled_end_at) < formatClock(item.scheduled_start_at) ? ' (+1)' : ''}
                          </Text>
                        )
                      )}
                    </Pressable>
                  ))}
                  {canCreate && canAssignFromShift(template, day, now) && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={'Phân nhân viên · ' + row.name + ' · ' + displayDay(day)}
                      accessibilityHint="Phân nhân viên"
                      style={({ hovered, pressed }) => [w.add, day === today && w.addToday, (hovered || pressed) && w.addHover]}
                      onPress={() => assign(row.id, day)}
                    >
                      <Text style={w.plus}>+</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        ))}
        {!matrixRows.length && (
          <View style={w.labelCell}>
            <Text style={s.muted}>Chưa có mẫu ca.</Text>
          </View>
        )}
      </div>
    </div>
  );
}
