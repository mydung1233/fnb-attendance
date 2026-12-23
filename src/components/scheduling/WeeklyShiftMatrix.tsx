import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { EmployeeAvatar } from '@/src/hrm/EmployeeAvatar';
import { displayDay, formatClock } from '@/src/phase3/dates';
import { availabilityKey, canToggleAvailability } from '@/src/phase3/availability';
import { canAssignFromShift, sortShiftTimes, scheduleGroupKey, templateGroupKey } from '@/src/phase3/grouping';
import type { Shift, WorkSchedule } from '@/src/phase3/types';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { matrixWeb, weekly as w } from '@/src/styles/weeklySchedule.styles';

const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
type AvailabilityCell = { employee_id: string; shift_id: string; work_date: string };

export function WeeklyShiftMatrix({ days, today, shifts, schedules, employeeLabel, canCreate, now, assign, inspect,
  availabilityMode = false, availability = [], selectedAvailability, lockedDates = new Set<string>(), toggleAvailability,
  selectedDate, employeeDetails }: {
  days: string[]; today: string; shifts: Shift[]; schedules: WorkSchedule[]; employeeLabel: (id: string) => string;
  canCreate: boolean; now: number; assign: (shift: string, date: string) => void; inspect: (id: string) => void;
  availabilityMode?: boolean; availability?: AvailabilityCell[]; selectedAvailability?: ReadonlySet<string>;
  lockedDates?: ReadonlySet<string>; toggleAvailability?: (shiftId: string, date: string) => void;
  selectedDate?: string; employeeDetails?: (id: string) => { name: string; code?: string; department?: string } | undefined;
}) {
  const definitions = new Map(shifts.map(shift => [shift.id, shift]));
  const availableShiftIds = new Set(availability.map(item => item.shift_id));
  const rows = new Map(shifts.filter(shift => shift.is_active || (availabilityMode && availableShiftIds.has(shift.id))).map(shift => [
    shift.id, { id: shift.id, name: shift.name, start_time: shift.start_time, end_time: shift.end_time },
  ]));
  const cells = new Map<string, WorkSchedule[]>();
  const availabilityCells = new Map<string, AvailabilityCell[]>();
  for (const row of schedules) {
    if (!rows.has(row.shift_id)) rows.set(row.shift_id, { id: row.shift_id, name: row.shift_name_snapshot,
      start_time: formatClock(row.scheduled_start_at), end_time: formatClock(row.scheduled_end_at) });
    const key = row.shift_id + ':' + row.work_date;
    const assigned = cells.get(key) ?? [];
    assigned.push(row);
    cells.set(key, assigned);
  }
  for (const item of availability) {
    const key = item.shift_id + ':' + item.work_date;
    const registered = availabilityCells.get(key) ?? [];
    registered.push(item);
    availabilityCells.set(key, registered);
  }
  const matrixRows = sortShiftTimes([...rows.values()]);

  if (availabilityMode && toggleAvailability) {
    const renderToggle = (rowId: string, day: string) => {
      const template = definitions.get(rowId);
      if (!template) return null;
      const selected = selectedAvailability?.has(availabilityKey(rowId, day)) ?? false;
      const locked = lockedDates.has(day);
      const disabled = !canToggleAvailability(template, day, now, locked, selected);
      return <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`Đăng ký ${template.name} · ${displayDay(day)}`}
        accessibilityState={{ checked: selected, disabled }}
        disabled={disabled}
        style={({ hovered, pressed }) => [
          w.availabilityToggle,
          selected && w.availabilityToggleSelected,
          disabled && !selected && s.disabled,
          (hovered || pressed) && !disabled && s.hover,
        ]}
        onPress={() => toggleAvailability(rowId, day)}
      >
        <Text style={selected ? w.availabilityTick : undefined}>{selected ? '✓' : ''}</Text>
      </Pressable>;
    };
    const shiftLabel = (row: (typeof matrixRows)[number]) => <>
      <Text numberOfLines={2} style={[s.strong, Platform.OS !== 'web' && { fontSize: 12 }]}>{row.name}</Text>
      <Text numberOfLines={1} style={[s.muted, Platform.OS !== 'web' && { fontSize: 10 }]}>
        {row.start_time.slice(0, 5)}–{row.end_time.slice(0, 5)}{row.end_time < row.start_time ? ' (+1)' : ''}
      </Text>
    </>;

    if (Platform.OS !== 'web') return <View style={{ flexDirection: 'row', maxWidth: '100%' }}>
      <View>
        <View style={w.availabilityNameHeader}><Text style={s.strong}>Ca / giờ</Text></View>
        {matrixRows.map(row => <View key={row.id} style={w.availabilityShiftLabel}>{shiftLabel(row)}</View>)}
      </View>
      <ScrollView horizontal style={{ flex: 1 }} showsHorizontalScrollIndicator>
        <View>
          <View style={w.availabilityDayRow}>
            {days.map((day, index) => <View key={day} style={[w.availabilityDayHeader, day === today && w.today]}>
              <Text style={[w.dayName, { fontSize: 10 }, day === today && w.currentText]}>{weekdays[index]}</Text>
              <Text style={[w.date, { fontSize: 10 }, day === today && w.currentText]}>{displayDay(day)}</Text>
            </View>)}
          </View>
          {matrixRows.map(row => <View key={row.id} style={w.availabilityDayRow}>
            {days.map(day => <View key={day} style={w.availabilityCell}>{renderToggle(row.id, day)}</View>)}
          </View>)}
        </View>
      </ScrollView>
    </View>;

    const gridStyle = { ...matrixWeb.availabilityTable };
    const labelStyle = { ...matrixWeb.availabilityLabel };
    return <div role="grid" aria-label="Đăng ký lịch rảnh theo tuần" style={matrixWeb.availabilityViewport}>
      <div style={gridStyle}>
        <div role="columnheader" style={{ ...matrixWeb.availabilityHeaderCell, ...matrixWeb.availabilityLabel, zIndex: 4 }}>
          <Text style={s.strong}>Ca / giờ</Text>
        </div>
        {days.map((day, index) => <div key={day} role="columnheader" style={matrixWeb.availabilityHeaderCell}>
          <Text style={w.dayName}>{weekdays[index]}</Text>
          <Text style={w.date}>{displayDay(day)}</Text>
        </div>)}
        {matrixRows.flatMap(row => [
          <div key={row.id + ':label'} role="rowheader" style={labelStyle}>{shiftLabel(row)}</div>,
          ...days.map(day => <div key={row.id + ':' + day} role="gridcell" style={matrixWeb.availabilityDayCell}>
            {renderToggle(row.id, day)}
          </div>),
        ])}
      </div>
    </div>;
  }

  if (availabilityMode && !toggleAvailability && selectedDate && Platform.OS !== 'web') {
    return <View style={{ gap: 8, width: '100%' }}>
      {matrixRows.map(row => {
        const employees = availabilityCells.get(row.id + ':' + selectedDate) ?? [];
        return <View key={row.id} style={s.shiftCard}>
          <View style={s.shiftHeading}>
            <Text style={s.shiftName}>{row.name}</Text>
            <Text style={s.shiftTime}>
              {row.start_time.slice(0, 5)}–{row.end_time.slice(0, 5)}
              {row.end_time < row.start_time ? ' (+1)' : ''}
            </Text>
          </View>
          <Text style={s.muted}>{employees.length} nhân viên đăng ký rảnh</Text>
          {employees.length
            ? <View style={s.divider}>{employees.map(item => {
              const details = employeeDetails?.(item.employee_id);
              const name = details?.name ?? employeeLabel(item.employee_id);
              return <View key={item.employee_id} style={s.person}>
                <EmployeeAvatar name={name} userId={item.employee_id} size={34} />
                <View style={s.grow}>
                  <Text style={s.strong}>{name}</Text>
                  {!!details?.code && <Text style={s.muted}>{details.code}</Text>}
                </View>
              </View>;
            })}</View>
            : <Text style={s.muted}>Chưa có đăng ký</Text>}
        </View>;
      })}
      {!matrixRows.length && <Text style={s.muted}>Chưa có mẫu ca.</Text>}
    </View>;
  }

  if (Platform.OS !== 'web') return <View style={{ gap: 8, width: '100%' }}>
    {days.map((day, index) => {
      const hasAvailability = availabilityMode && matrixRows.some(row => (availabilityCells.get(row.id + ':' + day)?.length ?? 0) > 0);
      const hasSchedule = !availabilityMode && matrixRows.some(row => (cells.get(row.id + ':' + day)?.length ?? 0) > 0);
      return <View key={day} style={[s.mobileCard, day === today && s.currentDayCard]}>
        <Text style={s.strong}>{weekdays[index]} · {displayDay(day)}{day === today ? ' · Hôm nay' : ''}</Text>
        {availabilityMode && toggleAvailability && matrixRows.map(row => {
          const template = definitions.get(row.id);
          if (!template) return null;
          const selected = selectedAvailability?.has(availabilityKey(row.id, day)) ?? false;
          const locked = lockedDates.has(day);
          const disabled = !canToggleAvailability(template, day, now, locked, selected);
          return <Pressable key={row.id} accessibilityRole="checkbox"
            accessibilityLabel={`Đăng ký ${template.name} · ${displayDay(day)}`}
            accessibilityState={{ checked: selected, disabled }} disabled={disabled}
            style={[s.schedule, selected && w.availabilitySelected, disabled && locked && w.chipCancelled]}
            onPress={() => toggleAvailability(row.id, day)}>
            <Text style={[s.accent, selected && w.availabilityTick]}>
              {template.name} · {template.start_time.slice(0, 5)}–{template.end_time.slice(0, 5)}
              {template.end_time < template.start_time ? ' (+1)' : ''}
            </Text>
            <Text style={[s.muted, selected && w.availabilityTick]}>{selected ? '✓ Có thể làm' : 'Chọn ca'}{locked ? ' · Ngày đã khóa' : ''}</Text>
          </Pressable>;
        })}
        {availabilityMode && !toggleAvailability && matrixRows.flatMap(row =>
          (availabilityCells.get(row.id + ':' + day) ?? []).map(item => (
            <View key={row.id + item.employee_id} style={[s.schedule, w.availabilityChip]}>
              <Text style={s.accent}>
                {row.name} · {row.start_time.slice(0, 5)}–{row.end_time.slice(0, 5)}
                {row.end_time < row.start_time ? ' (+1)' : ''}
              </Text>
              <Text style={s.muted}>{employeeLabel(item.employee_id)}</Text>
            </View>
          )))}
        {!availabilityMode && matrixRows.flatMap(row => (cells.get(row.id + ':' + day) ?? []).map(item => (
          <Pressable key={item.id} accessibilityRole="button"
            accessibilityLabel={'Xem lịch của ' + employeeLabel(item.employee_id) + ' · ' + displayDay(day)}
            style={[s.schedule, item.status === 'CANCELLED' && s.cancelled]} onPress={() => inspect(item.id)}>
            <Text style={s.accent}>{row.name}</Text>
            <Text style={s.muted}>{employeeLabel(item.employee_id)} · {formatClock(item.scheduled_start_at)}–{formatClock(item.scheduled_end_at)}</Text>
          </Pressable>
        )))}
        {!hasAvailability && !hasSchedule && !availabilityMode && <Text style={s.muted}>Không có ca đã phân.</Text>}
        {availabilityMode && !toggleAvailability && !hasAvailability && <Text style={s.muted}>Chưa có đăng ký trong ngày.</Text>}
      </View>;
    })}
  </View>;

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
                  {availabilityMode && toggleAvailability && template ? (() => {
                    const selected = selectedAvailability?.has(availabilityKey(row.id, day)) ?? false;
                    const locked = lockedDates.has(day);
                    const disabled = !canToggleAvailability(template, day, now, locked, selected);
                    return <Pressable accessibilityRole="checkbox"
                      accessibilityLabel={`Đăng ký ${template.name} · ${displayDay(day)}`}
                      accessibilityState={{ checked: selected, disabled }}
                      disabled={disabled}
                      style={({ hovered, pressed }) => [
                        w.chip, selected && w.availabilitySelected,
                        (hovered || pressed) && !disabled && w.addHover,
                        disabled && locked && w.chipCancelled,
                      ]}
                      onPress={() => toggleAvailability(row.id, day)}>
                      <Text style={[w.chipText, selected && s.selectedText]}>{selected ? '✓ Có thể làm' : 'Chọn ca'}</Text>
                      {locked && <Text style={w.legend}>Ngày đã khóa</Text>}
                      {!template.is_active && selected && <Text style={w.legend}>Mẫu ca đã ngừng</Text>}
                    </Pressable>;
                  })() : null}
                  {availabilityMode && !toggleAvailability && availabilityCells.get(row.id + ':' + day)?.map(item => (
                    <View key={item.employee_id} style={[w.chip, w.availabilityChip]}>
                      <Text style={w.chipText}>{employeeLabel(item.employee_id)}</Text>
                    </View>
                  ))}
                  {!availabilityMode && cells.get(row.id + ':' + day)?.map(item => (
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
