import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatCalendarDate, addDays, displayDay, isoWeek, weekStart } from '@/src/phase3/dates';
import { shiftMonth } from '@/src/phase4/history';
import { filterPopoverStyles as s } from '@/src/styles/filterPopover.styles';
import { FilterPopover } from './FilterPopover';

function WeekCalendar({ monday, today, select }: { monday: string; today: string; select: (date: string) => void }) {
  const [month, setMonth] = useState(monday.slice(0, 7));
  const first = weekStart(month + '-01');
  return <View style={s.calendar}>
    <View style={s.calendarRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Tháng trước" style={s.option}
        onPress={() => setMonth(shiftMonth(month, -1))}><Text style={s.caption}>‹</Text></Pressable>
      <Text style={s.calendarTitle}>Tháng {month.slice(5)}/{month.slice(0, 4)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Tháng sau" style={s.option}
        onPress={() => setMonth(shiftMonth(month, 1))}><Text style={s.caption}>›</Text></Pressable>
    </View>
    <View style={s.calendarRow}>{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(label =>
      <Text key={label} style={s.calendarTitle}>{label}</Text>)}</View>
    {Array.from({ length: 6 }, (_, row) => addDays(first, row * 7)).map(start =>
      <View key={start} style={s.calendarRow}>
        {Array.from({ length: 7 }, (_, col) => addDays(start, col)).map(day =>
          <Pressable key={day} accessibilityRole="button" accessibilityLabel={formatCalendarDate(day)}
            accessibilityState={{ selected: start === monday }} onPress={() => select(start)}
            style={({ hovered, pressed }) => [s.day, start === monday && s.active,
              (hovered || pressed) && s.focus, !day.startsWith(month) && s.outsideMonth]}>
            <Text style={day === today ? s.check : s.label}>{day.slice(8)}</Text>
          </Pressable>)}
      </View>)}
  </View>;
}

export function WeekPicker({ monday, today, onChange }: { monday: string; today: string; onChange: (date: string) => void }) {
  const { year, number } = isoWeek(monday);
  return <FilterPopover label="Chọn tuần" caption={`Tuần ${number}/${year} · ${displayDay(monday)} – ${displayDay(addDays(monday, 6))}`} minWidth={280}>
    {close => <WeekCalendar monday={monday} today={today} select={start => { onChange(start); close(); }} />}
  </FilterPopover>;
}
