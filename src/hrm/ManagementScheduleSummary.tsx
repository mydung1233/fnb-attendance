import { useCallback, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Platform, Pressable, Text, View } from 'react-native';
import { departmentFilters, listDepartments, matchesDepartment } from '@/src/phase2/departments';
import { Action, Feedback } from '@/src/components/scheduling/Workspace';
import { FilterSelect } from '@/src/components/scheduling/FilterSelect';
import { loadTasksBySchedule } from './dashboardTasks';
import { formatCalendarDate, addDays, businessDate, displayDay, formatClock, isWorkDate, weekStart } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { managementBranches, schedulingEmployees } from '@/src/phase3/service';
import { listRequests, loadTimesheetRange, type ShiftTask } from '@/src/phase5/service';
import { attendanceState, effectiveAttendanceTiming, summarizeTimesheet, type TimesheetRow } from '@/src/phase5/timesheet';
import { RequestPicker } from '@/src/phase5/RequestPicker';
import { ToolIcon } from '@/src/components/scheduling/ToolIcon';
import { dashboardAttendanceStyles as s } from '@/src/styles/dashboardAttendance.styles';
import { theme } from '@/src/styles/theme';
import { groupDailyShifts } from '@/src/phase3/grouping';
import { requestLabels } from '@/src/phase5/requestPolicy';
import { supplementalLabels } from '@/src/phase5/supplementalAttendance';
import { useContentWidth } from './DashboardUI';
import { EmployeeAvatar, refreshEmployeeAvatars } from './EmployeeAvatar';
import { Icon, type IconName } from './UI';

const c = theme.colors;
const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const unique = (rows: TimesheetRow[]) => new Set(rows.map(item => item.schedule.employee_id)).size;

function lacksCheckout(row: TimesheetRow, now: number) {
  return attendanceState(row, now) === 'MISSING_OUT';
}

function attendance(row: TimesheetRow, now: number) {
  const timing = effectiveAttendanceTiming(row);
  if (row.leave) return { label: 'Nghỉ có phép', color: c.muted };
  if (row.zero?.resolved) return { label: row.status, color: c.muted };
  if (lacksCheckout(row, now)) return { label: 'Thiếu giờ ra', color: c.danger };
  if (row.start && row.end) {
    const alerts = [timing.late && timing.lateLabel, timing.early && 'Về sớm'].filter(Boolean);
    return { label: alerts.join(' · ') || (row.adjustment ? 'Đã điều chỉnh' : 'Hoàn tất'), color: alerts.length ? c.accent : c.success };
  }
  if (attendanceState(row, now) === 'MISSING_IN') return { label: 'Thiếu Check-in', color: c.danger };
  if (row.session) return { label: timing.late ? 'Đang làm · ' + timing.lateLabel : 'Đang làm việc', color: timing.late ? c.accent : c.action };
  if (row.pendingSupplement) return { label: 'Chờ bổ sung', color: c.warning };
  return now >= Date.parse(row.schedule.scheduled_end_at) ? { label: 'Chờ xác nhận', color: c.danger }
    : { label: 'Chưa chấm công', color: c.muted };
}

function SummaryLine({ label, count, href }: { label: string; count: number | undefined; href: '/attendance-overview' | '/requests' }) {
  return <Pressable accessibilityRole="button" style={({ hovered, pressed }) => [s.item, (hovered || pressed) && s.hover]}
    onPress={() => router.push(href)}>
    <Text style={[s.text, s.grow]}>{label}</Text>
    <Text style={s.strong}>{count ?? '—'}</Text>
    <Icon name="chevron-forward" size={15} color={c.muted} />
  </Pressable>;
}

function ScheduleRow({ row, name, code, tasks, now }: {
  row: TimesheetRow; name: string; code?: string; tasks: ShiftTask[]; now: number;
}) {
  const { schedule, session } = row;
  const state = attendance(row, now);
  const open = () => router.push({ pathname: '/shift-details/[id]', params: { id: schedule.id } });
  const period = formatClock(schedule.scheduled_start_at) + ' – ' + formatClock(schedule.scheduled_end_at) +
    (businessDate(new Date(schedule.scheduled_end_at)) !== schedule.work_date ? ' (+1)' : '');
  const employee = <Pressable key="employee" accessibilityRole="button" style={s.line} onPress={open}>
    <EmployeeAvatar userId={schedule.employee_id} size={34} name={name} />
    <View style={s.grow}><Text style={s.strong}>{name}</Text>{!!code && <Text style={s.muted}>{code}</Text>}</View>
  </Pressable>;
  const taskLink = !!tasks.length && <Pressable accessibilityRole="button" hitSlop={4}
    onPress={() => router.push({ pathname: '/shift-details/[id]', params: { id: schedule.id, panel: 'TASKS' } })}>
    <Text style={[s.muted, { color: c.action }]}>{tasks.filter(task => task.completed_at).length}/{tasks.length} việc đã làm</Text>
  </Pressable>;
  const status = <Text key="status" style={[s.strong, { color: state.color, fontSize: 13 }]}>{state.label}</Text>;
  const start = session?.checked_in_at ? formatClock(session.checked_in_at) : '—';
  const end = session?.checked_out_at ? formatClock(session.checked_out_at) : '—';
  return <View style={s.mobileRow}>
    <View style={s.between}><View style={s.grow}>{employee}</View>{status}</View>
    <Text style={s.text}>{schedule.shift_name_snapshot} · {period}</Text>
    <Text style={s.muted}>Check-in {start} · Check-out {end}</Text>
    {taskLink}
  </View>;
}

export function ManagementScheduleSummary({ role, uid, banner, shortcuts, news, personalShift }: {
  role: 'ADMIN' | 'MANAGER'; uid: string; banner: (branch?: string) => ReactNode; shortcuts: ReactNode; news: ReactNode; personalShift: ReactNode;
}) {
  const width = useContentWidth();
  const wide = width >= 720;
  const [openGroup, setOpenGroup] = useState<string>();
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const [chosenDate, setDate] = useState<string>();
  const [chosenBranch, setBranch] = useState('');
  const [department, setDepartment] = useState('');
  const departments = useFocusedScheduleData(listDepartments);
  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(4);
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
    const tasks = await loadTasksBySchedule(ids);
    return { rows, directory: new Map(directory.employees.map(item => [item.user_id, item])), tasks, date, branchId };
  }, [branchId, date]));
  const data = result.data?.date === date && result.data.branchId === branchId ? result.data : null;
  const rows = data?.rows ?? [];
  const scheduled = rows.filter(row => (row.assignment?.status === 'SCHEDULED' || row.leave)
    && matchesDepartment(department, row.schedule.department_id_snapshot));
  const approvals = useFocusedScheduleData(useCallback(async () => {
    if (!branchId) return null;
    const requests = await listRequests();
    const pending = requests.filter(item => item.branch_id === branchId && item.employee_id !== uid && item.counterpart_id !== uid
      && item.status === 'PENDING' && (!item.counterpart_id || item.counterpart_accepted === true));
    const counts = new Map<string, number>();
    for (const item of pending) {
      const label = item.supplemental_type ? supplementalLabels[item.supplemental_type] : requestLabels[item.kind];
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return { branchId, counts };
  }, [branchId, uid]));
  const counts = approvals.data?.branchId === branchId ? approvals.data?.counts : undefined;
  const byId = new Map(scheduled.map(row => [row.schedule.id, row]));
  const groups = groupDailyShifts(scheduled.flatMap(row => row.assignment ? [row.assignment] : []), [], branchId ?? '', date);
  const totals = summarizeTimesheet(scheduled, now);
  const metrics: [string, number, IconName, string][] = [
    [wide ? 'Nhân viên có lịch làm' : 'Có lịch làm', unique(scheduled), 'calendar-outline', c.muted],
    [wide ? 'Nhân viên đã Check-in' : 'Đã Check-in', unique(scheduled.filter(row => !!row.session)), 'people-outline', c.success],
    ['Đi muộn', totals.late, 'time-outline', c.accent],
    ['Thiếu chấm công', totals.missingBoth + totals.missing + totals.missingIn, 'alert-circle-outline', c.danger],
  ];
  const select = (day: string) => {
    if (!isWorkDate(day)) return;
    setDate(day === today ? undefined : day);
    setLimit(4);
  };
  const busy = scope.loading || result.loading || departments.loading || approvals.loading;
  const refresh = () => {
    void scope.refresh();
    void result.refresh();
    void departments.refresh();
    void approvals.refresh();
    refreshEmployeeAvatars();
  };
  const breakdown = new Map<string, { assigned: number; started: number }>();
  for (const row of scheduled) {
    const id = row.schedule.department_id_snapshot ?? '';
    const count = breakdown.get(id) ?? { assigned: 0, started: 0 };
    count.assigned++;
    if (row.session) count.started++;
    breakdown.set(id, count);
  }
  const calendar = <View style={[s.line, { alignItems: 'flex-end' }]}>
    <View style={wide ? { width: 164 } : s.grow}>
      {Platform.OS === 'web' ? <label className="dashboard-date">
        <Icon name="calendar-outline" size={17} color={c.muted} />
        {formatCalendarDate(date)}
        <input type="date" aria-label="Ngày làm việc" value={date} onClick={event => event.currentTarget.showPicker?.()}
          onChange={event => select(event.currentTarget.value)} />
      </label> : <RequestPicker label="Ngày làm việc" mode="date" required={false} value={date} fallback={today} onChange={select} />}
    </View>
    <ToolIcon label="Làm mới" icon="refresh" disabled={busy} onPress={refresh} />
  </View>;
  return <View style={s.group}>
    {banner(branch?.name)}
    {!wide && personalShift}
    {Platform.OS === 'web' && <style>{`
      .dashboard-date { box-sizing:border-box; position:relative; display:flex; align-items:center; gap:10px;
        background:white; border:1px solid ${c.borderStrong}; border-radius:8px; padding:0 12px;
        color:${c.ink}; height:42px; font:14px system-ui,sans-serif }
      .dashboard-date:focus-within { outline:2px solid ${c.action} }
      .dashboard-date input { position:absolute; inset:0; margin:0; padding:0; border:0; box-sizing:border-box; width:100%; min-width:0; height:100%; opacity:0; cursor:pointer }
      #dashboard-filters .fnb-filter-trigger { height:42px; min-height:42px; border-radius:8px; font-weight:500 }
    `}</style>}
    <View nativeID="dashboard-filters" style={wide ? [s.line, { alignItems: 'flex-end' }] : s.group}>
      <View style={wide ? s.filter : undefined}>
        <FilterSelect label="Chi nhánh" options={branches.map(item => ({ id: item.id, label: item.name }))}
          value={branchId} onChange={id => { setBranch(id); setLimit(4); }} />
      </View>
      <View style={wide ? s.filter : undefined}>
        <FilterSelect label="Bộ phận lúc phân ca" value={department} options={departmentFilters(departments.data ?? [])}
          onChange={id => { setDepartment(id); setLimit(4); }} />
      </View>
      {calendar}
    </View>
    <Feedback loading={busy} error={scope.error || result.error || departments.error} />
    {!scope.loading && !scope.error && !branchId && <Text style={s.muted}>Chưa có chi nhánh được quản lý.</Text>}
    {data && <View style={s.metrics}>
      {metrics.map(([label, value, icon, color]) => <View key={label} style={[s.card, wide ? s.grow : s.half, { padding: 12, gap: 6 }]}>
        <View style={[s.line, { gap: 6, flexGrow: 1, alignItems: 'flex-start' }]}><Icon name={icon} color={value ? color : c.muted} size={17} /><Text style={s.muted}>{label}</Text></View>
        <Text style={[s.metric, { color: value ? color : c.ink }]}>{value}</Text>
      </View>)}
    </View>}
    {shortcuts}
    <View style={wide ? s.split : s.group}>
      <View style={[s.group, wide && s.grow]}>
        {wide && personalShift}
        {!!branchId && <View style={s.card}>
          <View style={s.between}>
            <Text style={s.heading}>Yêu cầu chờ duyệt</Text>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/requests')}>
              <Text style={s.link}>Xem tất cả</Text>
            </Pressable>
          </View>
          {approvals.error ? <Action onPress={() => void approvals.refresh()}>Tải lại yêu cầu</Action> :
            counts && (counts.size ? [...counts].map(([label, count]) =>
              <SummaryLine key={label} label={label} count={count} href="/requests" />) :
              <Text style={s.muted}>Không có yêu cầu chờ duyệt.</Text>)}
        </View>}
        {data && <View style={[s.card, { gap: 4 }]}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={s.between}
            hitSlop={6} onPress={() => setExpanded(!expanded)}>
            <Text style={s.strong}>Chi tiết chấm công</Text>
            <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={17} />
          </Pressable>
          {expanded && <>
            {[...breakdown].map(([id, count]) => <View key={id} style={s.item}>
              <Text style={[s.muted, s.grow]}>{departments.data?.find(item => item.id === id)?.name ?? 'Chưa ghi nhận bộ phận'}</Text>
              <Text style={s.muted}>{count.assigned} lịch · {count.started} đã vào</Text>
            </View>)}
            <SummaryLine label="Đang làm việc" count={scheduled.filter(row => attendanceState(row, now) === 'WORKING').length} href="/attendance-overview" />
            <SummaryLine label="Về sớm" count={totals.early} href="/attendance-overview" />
            <SummaryLine label="Thiếu giờ ra" count={totals.missing} href="/attendance-overview" />
            <SummaryLine label="Nghỉ có phép" count={scheduled.filter(row => row.leave).length} href="/attendance-overview" />
            <SummaryLine label="Vắng không phép" count={totals.absent} href="/attendance-overview" />
            <SummaryLine label="Ca chờ duyệt bổ sung" count={scheduled.filter(row => row.pendingSupplement).length} href="/requests" />
            <View style={s.item}>
              <Text style={[s.text, s.grow]}>Công việc đã giao</Text>
              <Text style={s.strong}>{scheduled.reduce((sum, row) => sum + (data.tasks.get(row.schedule.id)?.length ?? 0), 0)}</Text>
            </View>
          </>}
        </View>}
        {wide && news}
      </View>
      {!!branchId && <View style={[s.table, wide && s.grow]}>
        <View style={s.inset}>
          <View style={[s.between, { flexWrap: 'wrap' }]}>
            <Text style={s.heading}>{date === today ? 'Ca làm hôm nay' : 'Ca làm ngày ' + displayDay(date)}</Text>
            <Pressable accessibilityRole="button" hitSlop={6} onPress={() => router.push({ pathname: '/schedules', params: { date, branch: branchId } })}>
              <Text style={s.link}>Xem lịch làm việc</Text>
            </Pressable>
          </View>
          <View style={s.between}>
            <ToolIcon label="Tuần trước" icon="chevron-back" onPress={() => select(addDays(date, -7))} />
            <Pressable accessibilityRole="button" accessibilityLabel="Về hôm nay" hitSlop={8} onPress={() => select(today)}>
              <Text style={s.link}>{displayDay(days[0])} – {displayDay(days[6])} · {days.includes(today) ? 'Tuần này' : 'Về hôm nay'}</Text>
            </Pressable>
            <ToolIcon label="Tuần sau" icon="chevron-forward" onPress={() => select(addDays(date, 7))} />
          </View>
          <View style={[s.line, { gap: 3 }]}>
            {days.map((day, index) => <Pressable key={day} accessibilityRole="button" accessibilityLabel={day}
              accessibilityState={{ selected: day === date }} onPress={() => select(day)}
              style={({ hovered, pressed }) => [s.day, (hovered || pressed) && s.hover, day === date && s.selected]}>
              <Text style={[s.muted, day === date && s.inverse]}>{weekdays[index]}</Text>
              <Text style={[s.strong, day === today && s.link, day === date && s.inverse]}>{day.slice(8)}</Text>
            </Pressable>)}
          </View>
        </View>
        {data && !groups.length && <View style={s.inset}><Text style={s.muted}>Không có ca làm trong ngày đã chọn.</Text></View>}
        {groups.slice(0, limit).map(group => {
          const members = group.rows.map(item => byId.get(item.id)!);
          const first = group.rows[0];
          const open = openGroup === group.key;
          const overnight = businessDate(new Date(group.end)) !== date;
          return <View key={group.key}>
            <Pressable accessibilityRole="button" accessibilityLabel={'Phân ca ' + group.name} accessibilityState={{ expanded: open }}
              style={({ hovered, pressed }) => [s.mobileRow, (hovered || pressed) && s.hover]}
              onPress={() => setOpenGroup(open ? undefined : group.key)}>
              <View style={s.between}>
                <Text style={s.strong}>{group.name}</Text>
                <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} />
              </View>
              <Text style={s.text}>{formatClock(first.scheduled_start_at)} – {formatClock(first.scheduled_end_at)}{overnight && ' (+1)'}</Text>
              <Text style={s.muted}>{unique(members)} nhân viên · {unique(members.filter(row => row.session))} đã Check-in</Text>
            </Pressable>
            {open && members.map(row => {
              const person = data?.directory.get(row.schedule.employee_id);
              return <ScheduleRow key={row.schedule.id} row={row} now={now}
                name={person?.full_name || person?.employee_code || 'Nhân viên'} code={person?.full_name ? person.employee_code : undefined}
                tasks={data?.tasks.get(row.schedule.id) ?? []} />;
            })}
          </View>;
        })}
        {groups.length > limit && <Action onPress={() => setLimit(limit + 4)}>Xem thêm ca</Action>}
      </View>}
      {!wide && news}
    </View>
  </View>;
}
