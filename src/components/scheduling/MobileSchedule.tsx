import { EmployeeAvatar } from '@/src/hrm/EmployeeAvatar';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { EmployeeDirectoryRow } from '@/src/phase2/types';
import { addDays, businessDate, displayDay, formatClock } from '@/src/phase3/dates';
import { activeEmployeeCount, canAssignFromShift, type ShiftGroup } from '@/src/phase3/grouping';
import type { ScheduleValidityWarning } from '@/src/phase3/types';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { IconAction } from './ScheduleHeader';
import { Action } from './Workspace';
import { warnings } from './Snapshot';

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function CompactDays({ days, date, today, onDate }: {
  days: string[]; date: string; today: string; onDate: (date: string) => void;
}) {
  return <>
    <View style={s.header}>
      <IconAction label="Tuần trước" glyph="‹" onPress={() => onDate(addDays(date, -7))} />
      <Pressable style={[s.icon, s.grow]} accessibilityRole="button" accessibilityLabel="Về tuần này" onPress={() => onDate(today)}>
        <Text style={s.accent}>{displayDay(days[0])}–{displayDay(days[6])} · {days.includes(today) ? 'Tuần này' : 'Về tuần này'}</Text>
      </Pressable>
      <IconAction label="Tuần sau" glyph="›" onPress={() => onDate(addDays(date, 7))} />
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.dayStrip}>
      {days.map((day, index) => <Pressable key={day} accessibilityRole="button" accessibilityState={{ selected: day === date }}
        accessibilityLabel={`${weekdays[index]} ${day}${day === today ? ', hôm nay' : ''}`}
        style={[s.dayButton, day === date && s.selected]} onPress={() => onDate(day)}>
        <Text style={[s.accent, day === today && s.today, day === date && s.selectedText]}>{weekdays[index]}</Text>
        <Text style={[s.muted, day === today && s.today, day === date && s.selectedText]}>{displayDay(day)}</Text>
      </Pressable>)}
    </ScrollView>
  </>;
}

export function DailyShiftCards({ groups, date, now, status, searching, allowedEmployees, directory, warningById, inspect, assign, canAssign }: {
  groups: ShiftGroup[]; date: string; now: number; status: string; searching: boolean; allowedEmployees: Set<string>;
  directory: Map<string, EmployeeDirectoryRow>; warningById: Map<string, ScheduleValidityWarning>;
  inspect: (id: string) => void; assign: (shiftId: string) => void; canAssign: boolean;
}) {
  const visible = groups.flatMap((group) => {
    const rows = group.rows.filter((row) => allowedEmployees.has(row.employee_id) && (status === 'all' || row.status === status));
    return rows.length > 0 || (!searching && status !== 'CANCELLED' && group.template && !group.changed) ? [{ group, rows }] : [];
  });
  if (!visible.length) return <Text style={s.muted}>Chưa có ca phù hợp trong ngày này.</Text>;
  return visible.map(({ group, rows }) => {
    const { template, start, end } = group;
    const available = canAssign && canAssignFromShift(template, date, now);
    const overnight = businessDate(new Date(start)) !== businessDate(new Date(end));
    const period = (timestamp: number) => formatClock(new Date(timestamp).toISOString());
    return <View key={group.key} style={s.mobileCard}>
      <View style={s.header}>
        <View style={s.grow}>
          <Text style={s.subtitle}>{group.name}</Text>
          <Text style={s.body}>{group.code} · {period(start)} – {period(end)}{overnight ? ' · Ca qua đêm' : ''}</Text>
          <Text style={s.muted}>{activeEmployeeCount(group.rows)} nhân viên · Nghỉ {group.breakMinutes} phút</Text>
        </View>
        {template && <Action disabled={!available} onPress={() => assign(template.id)}>Phân nhân viên</Action>}
      </View>
      {group.changed && template && <Text style={s.warning}>Lịch mới dùng mẫu hiện hành · {template.name} · {template.start_time.slice(0, 5)}–{template.end_time.slice(0, 5)}</Text>}
      {rows.length > 0 && <View style={s.divider}>
        {rows.map((row) => {
          const employee = directory.get(row.employee_id);
          const label = employee?.full_name || employee?.employee_code || row.employee_id;
          const warning = warningById.get(row.id);
          return <Pressable accessibilityRole="button" accessibilityLabel={`Xem chi tiết lịch của ${label}`}
            key={row.id} style={s.person} onPress={() => inspect(row.id)}>
            <EmployeeAvatar name={employee ? label : "•"} userId={row.employee_id} size={34} />
            <View style={s.grow}>
              <Text style={s.strong}>{label}</Text>
              {employee && <Text style={s.muted}>{employee.employee_code} · {employee.employment_type === 'FULL_TIME' ? 'Toàn thời gian' : 'Bán thời gian'}</Text>}
              {row.status === 'CANCELLED' && <Text style={s.muted}>Đã hủy</Text>}
              {!!warning && <Text style={s.warning}>{warnings[warning]}</Text>}
            </View>
            <Text style={s.accent}>ⓘ</Text>
          </Pressable>;
        })}
      </View>}
      {!!rows.find(row => row.status === 'SCHEDULED') && <View style={s.row}>{rows.filter(row => row.status === 'SCHEDULED').map(row => <Action key={row.id}
        onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: row.id, panel: 'TASKS' } })}>
        {'Công việc · ' + (directory.get(row.employee_id)?.full_name ?? directory.get(row.employee_id)?.employee_code ?? 'Nhân viên')}
      </Action>)}</View>}
    </View>;
  });
}
