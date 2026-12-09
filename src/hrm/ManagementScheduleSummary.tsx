import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import type { AppRole } from '@/src/auth/rbac';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import { Action, Choices, Feedback } from '@/src/components/scheduling/Workspace';
import { supabase } from '@/src/lib/supabase';
import { addDays, businessDate, formatClock, weekStart } from '@/src/phase3/dates';
import { groupDailyShifts } from '@/src/phase3/grouping';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { managementBranches, schedulingEmployees } from '@/src/phase3/service';
import { CompactDays } from '@/src/components/scheduling/MobileSchedule';
import { loadTimesheetRange, type ShiftTask } from '@/src/phase5/service';
import { effectiveAttendanceTiming, type TimesheetRow } from '@/src/phase5/timesheet';
import { hrm as s } from '@/src/styles/hrm.styles';
import { Icon } from './UI';

function attendance(row: TimesheetRow, now: number) {
  if (row.leave) return { text: 'Nghỉ đã duyệt', style: s.muted };
  if (row.session?.state === 'MISSING_CHECKOUT') return { text: 'Thiếu giờ ra', style: s.warning };
  if (row.session?.checked_out_at) {
    const timing = [row.session.check_in_timing === 'LATE_IN' && 'Đi muộn', row.session.check_out_timing === 'EARLY_OUT' && 'Về sớm'].filter(Boolean);
    return { text: timing.join(' · ') || 'Hoàn tất', style: timing.length ? s.warning : s.success };
  }
  if (row.session) return { text: row.session.check_in_timing === 'LATE_IN' ? 'Đã vào · Đi muộn' : 'Đã vào ca', style: s.success };
  if (row.start && row.end) return { text: 'Điều chỉnh đã duyệt', style: s.success };
  return now >= Date.parse(row.schedule.scheduled_end_at) ? { text: 'Vắng mặt', style: s.danger } : { text: 'Chưa chấm công', style: s.muted };
}

export function ManagementScheduleSummary({ role }: { role: AppRole }) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const [chosenDate, setDate] = useState<string>();
  const [chosenBranch, setBranch] = useState('');
  const [department, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const [limit, setLimit] = useState(12);
  const date = chosenDate ?? today;
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart(date), index));
  const scope = useFocusedScheduleData(useCallback(() => managementBranches(role), [role]));
  const branches = scope.data ?? [];
  const branch = branches.find(item => item.id === chosenBranch) ?? branches[0];
  const branchId = branch?.id;
  const result = useFocusedScheduleData(useCallback(async () => {
    if (!branchId) return null;
    const [rows, directory] = await Promise.all([loadTimesheetRange(date, date, { branchId }), schedulingEmployees(branchId, date)]);
    const ids = rows.flatMap(row => row.assignment ? [row.assignment.id] : []);
    const tasks = new Map<string, ShiftTask[]>();
    for (let offset = 0; offset < ids.length; offset += 50) {
      const batch = ids.slice(offset, offset + 50);
      for (let start = 0; ; start += 200) {
        const { data, error } = await supabase.from('shift_tasks').select('schedule_id,id,title,completed_at,reviewed_at,review_note')
          .in('schedule_id', batch).order('id').range(start, start + 199).returns<(ShiftTask & { schedule_id: string })[]>();
        if (error) throw error;
        for (const task of data) {
          const group = tasks.get(task.schedule_id) ?? [];
          group.push(task);
          tasks.set(task.schedule_id, group);
        }
        if (data.length < 200) break;
      }
    }
    return { rows, directory: new Map(directory.employees.map(item => [item.user_id, item.full_name || item.employee_code])), tasks, date, branchId };
  }, [branchId, date]));
  const data = result.data?.date === date && result.data.branchId === branchId ? result.data : null;
  const rows = data?.rows ?? [];
  const scheduled = rows.filter(row => (row.assignment?.status === 'SCHEDULED' || row.leave)
    && matchesDepartment(department, row.schedule.department_id_snapshot));
  const counts = new Map<string, { scheduled: number; checkedIn: number }>();
  for (const row of scheduled) {
    const id = row.schedule.department_id_snapshot ?? '';
    const count = counts.get(id) ?? { scheduled: 0, checkedIn: 0 };
    count.scheduled++;
    if (row.session) count.checkedIn++;
    counts.set(id, count);
  }
  const names = new Map(departments.data?.map(item => [item.id, item.name]));
  const ended = scheduled.filter(row => now >= Date.parse(row.schedule.scheduled_end_at));
  const uniqueEmployees = (items: TimesheetRow[]) => new Set(items.map(row => row.schedule.employee_id)).size;
  const groups = groupDailyShifts(scheduled.flatMap(row => row.assignment ? [row.assignment] : []), [], branchId ?? '', date);
  const statusById = new Map(scheduled.map(row => [row.schedule.id, row]));
  const metrics = [
    ['Lịch ca', scheduled.length], ['Nhân viên có lịch', uniqueEmployees(scheduled)], ['Nhân viên đã vào', uniqueEmployees(scheduled.filter(row => !!row.session))],
    ['Đi muộn', scheduled.filter(row => effectiveAttendanceTiming(row).late).length],
    ['Về sớm', scheduled.filter(row => effectiveAttendanceTiming(row).early).length],
    ['Đang chấm công', scheduled.filter(row => row.session?.state === 'OPEN' && !row.end).length],
    ['Thiếu giờ ra', scheduled.filter(row => effectiveAttendanceTiming(row).missingOut).length],
    ['Nghỉ đã duyệt', scheduled.filter(row => row.leave).length],
    ['Vắng mặt', ended.filter(row => !row.leave && !row.session && !row.start).length],
    ['Công việc đã giao', scheduled.reduce((total, row) => total + (data?.tasks.get(row.schedule.id)?.length ?? 0), 0)],
  ] as const;
  return <View style={s.section}>
    <Text style={s.subtitle}>Tổng quan ca làm theo chi nhánh</Text>
    <View style={s.card}>
      <Choices label="Chi nhánh" options={branches.map(item => ({ id: item.id, label: item.name }))}
        selected={branchId ? [branchId] : []} onSelect={id => { setBranch(id); setLimit(12); }} />
      <Choices label="Bộ phận lúc phân ca" selected={[department]} options={departmentFilters(departments.data ?? [])}
        onSelect={id => { setDepartment(id); setLimit(12); }} />
      <CompactDays days={days} today={today} date={date} onDate={day => { setDate(day); setLimit(12); }} />
      <Action disabled={!branchId} onPress={() => router.push({ pathname: '/schedules', params: { date, branch: branchId } })}>Mở lịch làm việc</Action>
      <Action disabled={scope.loading || result.loading} onPress={() => {
        void scope.refresh();
        void result.refresh();
        void departments.refresh();
      }}>Làm mới</Action>
    </View>
    <Feedback loading={scope.loading || result.loading} error={scope.error || result.error || departments.error} />
    {!scope.loading && !branchId && <Text style={s.muted}>Chưa có chi nhánh được quản lý.</Text>}
    {data && <View style={s.wrap}>{metrics.map(([label, value]) => <View style={s.metric} key={label}>
      <Text style={s.title}>{value}</Text><Text style={s.muted}>{label}</Text>
    </View>)}</View>}
    {!!counts.size && <View style={s.card}>
      <Text style={s.subtitle}>Theo bộ phận lúc phân ca</Text>
      {[...counts].map(([id, count]) => <View style={s.row} key={id}>
        <Text style={[s.text, s.grow]}>{names.get(id) ?? 'Chưa ghi nhận bộ phận'}</Text>
        <Text style={s.muted}>{count.scheduled} lịch · {count.checkedIn} đã vào</Text>
      </View>)}
    </View>}
    {data && !groups.length && <View style={s.card}><Text style={s.muted}>Không có lịch trong ngày đã chọn.</Text></View>}
    {groups.slice(0, limit).map(group => <View key={group.key} style={s.card}>
      <View style={s.row}><Icon name="time-outline" /><Text style={s.subtitle}>{group.name}</Text></View>
      <Text style={s.muted}>{formatClock(new Date(group.start).toISOString())} – {formatClock(new Date(group.end).toISOString())}
        {businessDate(new Date(group.start)) !== businessDate(new Date(group.end)) ? ' (+1)' : ''}</Text>
      {group.rows.map(schedule => {
        const record = statusById.get(schedule.id);
        if (!record) return null;
        const state = attendance(record, now);
        const tasks = data?.tasks.get(schedule.id) ?? [];
        return <View key={schedule.id} style={s.section}>
          <Pressable accessibilityRole="button" style={s.clickable}
            onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: schedule.id } })}>
            <View style={s.grow}><Text style={s.text}>{data?.directory.get(schedule.employee_id) ?? 'Nhân viên'}</Text>
              <Text style={state.style}>{state.text}</Text></View>
            <Text style={s.muted}>{record.session?.checked_in_at ? formatClock(record.session.checked_in_at) : '—'} → {record.session?.checked_out_at ? formatClock(record.session.checked_out_at) : '—'}</Text>
          </Pressable>
          {!!tasks.length && <Pressable accessibilityRole="button"
            onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: schedule.id, panel: 'TASKS' } })}>
            <Text style={s.pill}>{tasks.filter(task => !!task.completed_at).length}/{tasks.length} việc đã làm</Text>
            <Text style={s.muted} numberOfLines={2}>{tasks.map(task => task.title).join(' · ')}</Text>
          </Pressable>}
        </View>;
      })}
    </View>)}
    {groups.length > limit && <Action onPress={() => setLimit(limit + 12)}>Xem thêm ca</Action>}
  </View>;
}
