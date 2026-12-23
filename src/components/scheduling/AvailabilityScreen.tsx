import { useCallback, useEffect, useState } from 'react';
import { Platform, SafeAreaView, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import type { Branch } from '@/src/phase2/types';
import { availabilityKey, availabilityPeriodOpen, availabilityRegistrationWeek, listBranchAvailabilityWeek, listPersonalAvailabilityWeek, savePersonalAvailabilityWeek } from '@/src/phase3/availability';
import { addDays, businessDate, formatCalendarDate, formatInstant, weekStart } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock, useSchedulingMutation } from '@/src/phase3/hooks';
import { listShifts, schedulingEmployees } from '@/src/phase3/service';
import type { ShiftAvailabilitySelection } from '@/src/phase3/types';
import { schedulingStyles as s } from '@/src/styles/scheduling.styles';
import { WeeklyShiftMatrix } from './WeeklyShiftMatrix';
import { CompactDays } from './MobileSchedule';
import { Action, branchOption, Choices, Feedback, SchedulingWorkspace } from './Workspace';
import { IconAction, ScheduleHeader } from './ScheduleHeader';
import { WeekPicker } from './WeekPicker';

function EmployeeAvailability({ uid }: { uid: string }) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const currentWeek = weekStart(today);
  const load = useCallback(() => listPersonalAvailabilityWeek(uid), [uid]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const mutation = useSchedulingMutation(refresh);
  const [edits, setEdits] = useState<{ week: string; values: Set<string> }>();
  const result = data;
  const monday = result?.monday ?? addDays(currentWeek, 7);
  const period = result?.period;
  const periodWeek = period ? availabilityRegistrationWeek(period, now) : '';
  const registrationOpen = !!period && availabilityPeriodOpen(period, now);
  useEffect(() => {
    if (period && periodWeek && period.registration_week !== periodWeek) void refresh();
  }, [period?.registration_week, periodWeek, refresh]);
  const baseline = new Set((result?.selections ?? []).map(item => availabilityKey(item.shift_id, item.work_date)));
  const selected = registrationOpen && edits?.week === monday ? edits.values : baseline;
  const changed = registrationOpen && (selected.size !== baseline.size || [...selected].some(key => !baseline.has(key)));
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const lockedDates = new Set(registrationOpen ? [] : days);
  const selectedRows = [...selected].map(key => {
    const separator = key.lastIndexOf(':');
    return { employee_id: uid, shift_id: key.slice(0, separator), work_date: key.slice(separator + 1) };
  });

  async function save() {
    if (!changed || !result || !registrationOpen || loading || mutation.pending) return;
    const selections: ShiftAvailabilitySelection[] = [...selected].map(key => {
      const separator = key.lastIndexOf(':');
      return { shift_id: key.slice(0, separator), work_date: key.slice(separator + 1) };
    });
    const saved = await mutation.submit(() => savePersonalAvailabilityWeek(monday, selections), 'Đã lưu lịch rảnh.');
    if (saved) setEdits(undefined);
  }

  const toggle = (shiftId: string, date: string) => {
    if (!registrationOpen) return;
    const key = availabilityKey(shiftId, date);
    const next = new Set(selected);
    if (next.has(key)) next.delete(key); else next.add(key);
    setEdits({ week: monday, values: next });
    mutation.clear();
  };
  const grid = result?.shifts.length ? <WeeklyShiftMatrix
    days={days}
    today={today}
    shifts={result.shifts}
    schedules={[]}
    employeeLabel={() => 'Bạn'}
    canCreate={false}
    now={now}
    assign={() => undefined}
    inspect={() => undefined}
    availabilityMode
    availability={selectedRows}
    selectedAvailability={selected}
    lockedDates={lockedDates}
    toggleAvailability={toggle}
  /> : null;

  return <SafeAreaView style={s.safe}>
    <View style={s.availabilityPage}>
      {result && <View style={s.availabilityHeader}>
        <Text style={s.availabilityHeaderDate}>
          {formatCalendarDate(monday)} – {formatCalendarDate(addDays(monday, 6))}
        </Text>
        <View style={s.availabilityHeaderMeta}>
          <Text style={registrationOpen ? s.availabilityOpen : s.availabilityClosed}>
            {registrationOpen ? 'Đang mở' : 'Đã đóng'}
          </Text>
          {period && <Text style={s.availabilityDeadline}>
            Hạn chót: {formatInstant(period.cutoff_at)} · Asia/Ho_Chi_Minh
          </Text>}
        </View>
      </View>}
      <ScrollView style={s.availabilityScroll} contentContainerStyle={s.availabilityContent}>
        <Feedback loading={loading || mutation.pending || (!result && !error)} error={error || mutation.error} success={mutation.success} />
        {!!(error || mutation.error) && <Action disabled={loading || mutation.pending} onPress={() => {
          mutation.clear();
          void refresh();
        }}>Tải lại lịch rảnh</Action>}
        {result && (result.shifts.length ? grid : <Text style={s.muted}>Chi nhánh chưa có mẫu ca để đăng ký.</Text>)}
      </ScrollView>
      <View style={s.availabilityFooter}>
        <Text style={s.availabilityCount}>Đã chọn {selected.size} ca</Text>
        <Action kind="primary" disabled={!changed || !registrationOpen || loading || mutation.pending || !!error} onPress={() => void save()}>
          Lưu đăng ký
        </Action>
      </View>
    </View>
  </SafeAreaView>;
}

function ManagerAvailabilityWeek({ branch, branches, isAdmin, selectBranch, compact }: {
  branch: Branch;
  branches: Branch[];
  isAdmin: boolean;
  selectBranch: (id: string) => void;
  compact: boolean;
}) {
  const now = useScheduleClock();
  const today = businessDate(new Date(now));
  const [selectedDate, setSelectedDate] = useState(today);
  const monday = weekStart(selectedDate);
  const load = useCallback(async () => {
    const [availability, shifts, directory] = await Promise.all([
      listBranchAvailabilityWeek(branch.id, monday),
      listShifts(branch.id),
      schedulingEmployees(branch.id, addDays(monday, 6)),
    ]);
    const people = new Map(directory.employees.map(item => [item.user_id, item]));
    return { monday, availability, shifts, people };
  }, [branch.id, monday]);
  const { data, loading, error, refresh } = useFocusedScheduleData(load);
  const result = data?.monday === monday ? data : undefined;
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const { width } = useWindowDimensions();
  const horizontalScroll = Platform.OS === 'web' && width < 972 && !compact;
  const labels = (id: string) => {
    const employee = result?.people.get(id);
    return employee ? [employee.full_name, employee.employee_code].filter(Boolean).join(' · ') : 'Nhân viên không còn trong danh bạ';
  };
  const employeeDetails = (id: string) => {
    const employee = result?.people.get(id);
    return employee ? { name: employee.full_name || employee.employee_code, code: employee.employee_code } : undefined;
  };
  const grid = result?.shifts.length ? <WeeklyShiftMatrix
    days={days}
    today={today}
    shifts={result.shifts}
    schedules={[]}
    employeeLabel={labels}
    canCreate={false}
    now={now}
    assign={() => undefined}
    inspect={() => undefined}
    availabilityMode
    availability={result.availability}
    selectedDate={selectedDate}
    employeeDetails={employeeDetails}
  /> : null;

  return <>
    {compact && <ScheduleHeader flat title="Lịch rảnh nhân viên">
      <IconAction label="Làm mới lịch rảnh" glyph="↻" disabled={loading} onPress={() => void refresh()} />
    </ScheduleHeader>}
    {compact && <View style={s.row}>
      {isAdmin ? <Choices anchored dense label="Chi nhánh" selected={[branch.id]} options={branches.map(branchOption)} onSelect={selectBranch} />
        : <Text style={s.subtitle}>{branch.name}</Text>}
    </View>}
    {compact
      ? <CompactDays days={days} date={selectedDate} today={today} onDate={setSelectedDate} />
      : <View style={s.row}>
        <IconAction label="Tuần trước" glyph="‹" onPress={() => setSelectedDate(addDays(monday, -7))} />
        <WeekPicker monday={monday} today={today} onChange={date => setSelectedDate(weekStart(date))} />
        <IconAction label="Tuần sau" glyph="›" onPress={() => setSelectedDate(addDays(monday, 7))} />
        {monday !== weekStart(today) && <Action onPress={() => setSelectedDate(today)}>Tuần này</Action>}
        <IconAction label="Làm mới lịch rảnh" glyph="↻" disabled={loading} onPress={() => void refresh()} />
      </View>}
    <Text style={s.muted}>Thông tin tham khảo, không tự động phân ca.</Text>
    <Feedback loading={loading || (!result && !error)} error={error} />
    {!!error && <Action disabled={loading} onPress={() => void refresh()}>Thử tải lại</Action>}
    {result && (result.shifts.length
      ? (horizontalScroll ? <ScrollView horizontal showsHorizontalScrollIndicator>{grid}</ScrollView> : grid)
      : <Text style={s.muted}>Chi nhánh chưa có mẫu ca.</Text>)}
  </>;
}

export function AvailabilityScreen() {
  const { session, profile } = useSession();
  if (profile?.role === 'EMPLOYEE') {
    return <ProtectedScreen roles={['EMPLOYEE']}>
      {session && profile.id === session.user.id && <EmployeeAvailability key={session.user.id} uid={session.user.id} />}
    </ProtectedScreen>;
  }
  const compact = Platform.OS !== 'web';
  return <SchedulingWorkspace title="Lịch rảnh nhân viên" compact={compact}>
    {scope => <ManagerAvailabilityWeek key={scope.branch.id} {...scope} compact={compact} />}
  </SchedulingWorkspace>;
}
