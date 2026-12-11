import { act, createElement, type ReactNode } from 'react';
import { router } from 'expo-router';
import AssignmentScreen from '@/src/hrm/AssignmentScreen';
import AttendanceOverview from '@/src/hrm/AttendanceOverview';
import { buildTimesheet } from '@/src/phase5/timesheet';
import Dashboard from '@/app/dashboard';
import { DashboardAttendanceCard } from '@/src/hrm/DashboardAttendanceCard';
import { buildShiftChoices } from '@/src/phase4/checkIn';
import { refreshReminders } from '@/src/notifications/signals';
import { PersonalScheduleScreen } from '@/src/components/scheduling/PersonalScheduleScreen';
import { ScheduleScreen } from '@/src/components/scheduling/ScheduleScreen';
import { FilterPopover as WebFilterPopover } from '@/src/components/scheduling/FilterPopover.web';
import { isoWeek } from '@/src/phase3/dates';
import type { AppRole } from '@/src/auth/rbac';
import type { Branch, EmployeeDirectoryRow } from '@/src/phase2/types';
import type { PersonalSchedule, Shift, WorkSchedule } from '@/src/phase3/types';

jest.mock('@/src/hrm/ManagementScheduleSummary', () => ({ ManagementScheduleSummary: () => null }));
jest.mock('@/src/phase5/RequestImageField', () => ({ RequestImageField: () => null }));
jest.mock('@/src/phase5/requestAttachments', () => ({ uploadRequestImage: async () => undefined }));
jest.mock('@/src/phase5/attendanceCorrections', () => ({
  listAttendanceCorrections: async () => [], listCorrectionBranchAssignments: (...args: unknown[]) => mockCorrectionAssignments(...args),
  correctionRevision: () => null,
  newCorrectionId: () => 'test-correction', applyAttendanceCorrection: (...args: unknown[]) => mockApplyCorrection(...args),
}));

const mockPersonalWeek = jest.fn();
const mockPersonalSummary = jest.fn();
const mockBranches = jest.fn();
const mockDirectory = jest.fn();
const mockListSchedules = jest.fn();
const mockListShifts = jest.fn();
const mockSaveScheduleCell = jest.fn();
const mockCreateSchedule = jest.fn();
const mockReadCreatedSchedule = jest.fn();
const mockWeeklyAttendance = jest.fn();
const mockApplyCorrection = jest.fn();
const mockCorrectionAssignments = jest.fn();
const mockFocus = { current: true };
const mockDashboardAttendance = jest.fn();
const mockWidth = { current: 390 };
const mockAuth = { current: {} as ReturnType<typeof auth> };

jest.mock('@/src/phase2/departments', () => ({
  ...jest.requireActual('@/src/phase2/departments'), listDepartments: async () => [],
}));
jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/src/phase4/checkInService', () => ({
  readDashboardAttendance: (...args: unknown[]) => mockDashboardAttendance(...args),
}));
jest.mock('@/src/phase4/checkoutService', () => ({ readUnresolvedCheckouts: async () => [] }));
jest.mock('@/src/phase2/service', () => ({ listEmployees: async () => ({ data: [] }) }));
jest.mock('@/src/phase5/BusinessScreen', () => ({ Timesheet: () => null }));
jest.mock('@/src/phase5/export', () => ({ exportWorkbook: async () => {} }));
jest.mock('@/src/phase5/service', () => ({
  loadTimesheetRange: (...args: unknown[]) => mockWeeklyAttendance(...args),
  loadLabels: async () => ({ employees: new Map(), branches: new Map() }),
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/src/auth/SessionProvider', () => ({ useSession: () => mockAuth.current }));
jest.mock('@/src/phase3/service', () => ({
  listPersonalWeek: (...args: unknown[]) => mockPersonalWeek(...args),
  listPersonalSummary: (...args: unknown[]) => mockPersonalSummary(...args),
  managementBranches: (...args: unknown[]) => mockBranches(...args),
  schedulingEmployees: (...args: unknown[]) => mockDirectory(...args),
  listSchedules: (...args: unknown[]) => mockListSchedules(...args),
  listShifts: (...args: unknown[]) => mockListShifts(...args),
  saveScheduleCell: (...args: unknown[]) => mockSaveScheduleCell(...args),
  protectedScheduleIds: async () => new Set(),
  createSchedule: (...args: unknown[]) => mockCreateSchedule(...args),
  readCreatedSchedule: (...args: unknown[]) => mockReadCreatedSchedule(...args),
  resolveBranchActorLabels: async () => new Map(),
  listValidity: async () => [],
  SchedulingError: class SchedulingError extends Error {
    concurrent = true;
    constructor() { super('Dữ liệu vừa thay đổi.'); }
  },
}));
jest.mock('expo-router', () => {
  const { createElement, useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    Link: ({ children, href }: { children: ReactNode; href: string }) => createElement('a', { href }, children),
    Redirect: () => createElement('span', null, 'Đăng nhập'),
    router: { navigate: jest.fn(), push: jest.fn(), canGoBack: () => false },
    useLocalSearchParams: () => ({ branch: 'branch', shift: 'night', date: '2026-12-03' }),
    useFocusEffect: (callback: () => void | (() => void)) => {
      const focused = mockFocus.current;
      useEffect(() => focused ? callback() : undefined, [callback, focused]);
    },
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: ReactNode }) =>
    jest.requireActual<typeof import('react')>('react').createElement('div', null, children),
}));
jest.mock('react-native', () => {
  // The native Jest preset owns global.window. Mount a DOM after that preset has initialized.
  const { JSDOM } = jest.requireActual<{ JSDOM: new (html: string, options: { pretendToBeVisual: boolean }) => { window: Window & typeof globalThis } }>('jsdom');
  const { window } = new JSDOM('', { pretendToBeVisual: true });
  Object.assign(globalThis, { window, document: window.document, ShadowRoot: window.ShadowRoot });
  const web = jest.requireActual('react-native-web');
  const { Children, createElement } = jest.requireActual<typeof import('react')>('react');
  return {
    ...web,
    useWindowDimensions: () => ({ width: mockWidth.current, height: 800, scale: 1, fontScale: 1 }),
    View: ({ children, ...props }: { children?: ReactNode }) => {
      for (const child of Children.toArray(children)) {
        if (typeof child === 'string' || typeof child === 'number') throw new Error('Raw text in View');
      }
      return createElement(web.View, props, children);
    },
  };
});

const { createRoot } = jest.requireActual<{ createRoot: (node: HTMLElement) => {
  render: (node: ReactNode) => void; unmount: () => void;
} }>('react-dom/client');

const date = '2026-12-03';
const branch: Branch = {
  id: 'branch', branch_code: 'B', name: 'Chi nhánh A', address: '', latitude: 0, longitude: 0,
  attendance_radius_m: 100, is_active: true, wifi_public_ipv4: null, wifi_verification_enabled: false,
};
const employee: EmployeeDirectoryRow = {
  user_id: 'employee', full_name: 'Nhân viên thử nghiệm', employee_code: 'NV01', role: 'EMPLOYEE', is_active: true,
  email: '', phone: null, employment_type: 'FULL_TIME', start_date: date, branch_id: branch.id, branch_code: 'B', branch_name: branch.name,
};
const audit = { created_at: '', updated_at: '', created_by: null, updated_by: null };
const shift: Shift = {
  ...audit, id: 'night', branch_id: branch.id, is_active: true, code: 'N', name: 'Mẫu mới',
  start_time: '22:00:00', end_time: '06:00:00', break_minutes: 30,
};
const row: WorkSchedule = {
  ...audit, id: 'row', branch_id: branch.id, employee_id: employee.user_id, shift_id: shift.id, work_date: date,
  scheduled_start_at: '2026-12-03T14:00:00Z', scheduled_end_at: '2026-12-03T23:00:00Z',
  shift_code_snapshot: 'N', shift_name_snapshot: 'Ảnh chụp ca cũ', break_minutes_snapshot: 30,
  status: 'SCHEDULED', note: 'Ghi chú cá nhân', cancelled_at: null, cancelled_by: null, cancel_reason: null,
};
const card: PersonalSchedule = { row, branchName: 'Chi nhánh không khả dụng', warning: 'ASSIGNMENT_INVALID' };

function auth(role: AppRole, id = employee.user_id): {
  session: { user: { id: string } } | null;
  profile: { id: string; role: AppRole; full_name: string } | null;
  loading: boolean;
} {
  return { session: { user: { id } }, profile: { id, role, full_name: 'Tài khoản thử nghiệm' }, loading: false };
}

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-03T08:00:00Z') });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  mockFocus.current = true;
  mockWidth.current = 390;
  mockAuth.current = auth('EMPLOYEE');
  mockDashboardAttendance.mockImplementation(async (_uid, date) => ({
    date, choices: [], scope: { employee: null, assignments: [] }, decisions: new Map(),
  }));
  mockPersonalWeek.mockResolvedValue([card]);
  mockPersonalSummary.mockResolvedValue([card]);
  mockBranches.mockResolvedValue([branch]);
  mockDirectory.mockResolvedValue({ employees: [employee], eligible: [employee] });
  mockListSchedules.mockResolvedValue([row]);
  mockListShifts.mockResolvedValue([shift]);
  mockWeeklyAttendance.mockResolvedValue([]);
  mockCorrectionAssignments.mockResolvedValue([]);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.useRealTimers();
});

afterAll(() => window.close());

test('anchors the Web filter, flips at viewport edges and dismisses on Escape or outside press', () => {
  const width = jest.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800);
  const height = jest.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(600);
  const scrollHeight = jest.spyOn(window.HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(160);
  let top = 80;
  try {
    act(() => root.render(createElement(WebFilterPopover, { label: 'Chi nhánh', caption: 'Tất cả', minWidth: 220,
      children: close => createElement('button', { type: 'button', 'aria-selected': 'true', onClick: close }, 'Tất cả ✓') })));
    const trigger = host.querySelector('button')!;
    jest.spyOn(trigger, 'getBoundingClientRect').mockImplementation(() => ({
      x: 650, y: top, left: 650, right: 765, top, bottom: top + 38, width: 115, height: 38, toJSON: () => ({}),
    }));
    act(() => trigger.click());
    const menu = document.querySelector<HTMLElement>('.fnb-filter-panel')!;
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.left).toBe('572px');
    expect(menu.style.top).toBe('123px');
    expect(document.activeElement?.textContent).toBe('Tất cả ✓');
    top = 548;
    act(() => { window.dispatchEvent(new window.Event('resize')); });
    expect(menu.style.top).toBe('381px');
    act(() => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(document.querySelector('.fnb-filter-panel')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    act(() => trigger.click());
    act(() => { host.dispatchEvent(new window.Event('pointerdown', { bubbles: true })); });
    expect(document.querySelector('.fnb-filter-panel')).toBeNull();
    act(() => trigger.click());
    act(() => document.querySelector<HTMLButtonElement>('.fnb-filter-panel button')?.click());
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  } finally {
    width.mockRestore();
    height.mockRestore();
    scrollHeight.mockRestore();
  }
});

test('uses the ISO week-year across December and January', () => {
  expect(isoWeek('2025-12-29')).toMatchObject({ number: 1, year: 2026 });
  expect(isoWeek('2027-01-01')).toMatchObject({ number: 53, year: 2026 });
});

async function flush() {
  await act(async () => { jest.advanceTimersByTime(1); });
}

function click(label: string) {
  const target = [...document.body.querySelectorAll<HTMLElement>('button, [role="button"], [role="checkbox"]')].find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent) === label,
  );
  expect(target).toBeDefined();
  act(() => target?.click());
}

test('renders a scoped weekly attendance grid and opens the details modal on compact and desktop widths', async () => {
  mockAuth.current = auth('MANAGER');
  mockDirectory.mockResolvedValue({ employees: [employee, { ...employee, user_id: 'unscheduled', full_name: 'Chưa phân ca' }],
    eligible: [employee, { ...employee, user_id: 'unscheduled' }] });
  mockWeeklyAttendance.mockResolvedValue(buildTimesheet([row], [], []));
  act(() => root.render(createElement(AttendanceOverview)));
  await flush();
  await flush();
  expect(mockWeeklyAttendance).toHaveBeenCalledWith('2026-11-30', '2026-12-06', { branchId: branch.id });
  expect(host.textContent).toContain('Chưa phân ca');
  expect(host.textContent).toContain('Chủ nhật');
  click('Ảnh chụp ca cũ, 21:00 – 06:00 (+1), Chưa đến giờ');
  expect(document.body.textContent).toContain('Thông tin lịch làm việc');
  expect(document.body.textContent).toContain('Giờ Check-out gốc');
  expect(document.body.textContent).not.toContain('Bổ sung công');
  mockWidth.current = 1440;
  act(() => root.render(createElement(AttendanceOverview)));
  expect(document.body.textContent).toContain('Thông tin lịch làm việc');
});

test('opens the administrative form with its schedule, confirms and refreshes the weekly grid', async () => {
  jest.setSystemTime(new Date('2026-12-05T08:00:00Z'));
  mockAuth.current = auth('ADMIN', 'administrator');
  mockWeeklyAttendance.mockResolvedValue(buildTimesheet([row], [], []));
  mockApplyCorrection.mockImplementation(async () => {
    mockWeeklyAttendance.mockResolvedValue(buildTimesheet([row], [], [{
      schedule_id: row.id, kind: 'ADJUSTMENT', supplemental_type: 'MISSING_BOTH',
      proposed_in: row.scheduled_start_at, proposed_out: row.scheduled_end_at,
    }]));
  });
  act(() => root.render(createElement(AttendanceOverview)));
  await flush();
  await flush();
  click('Ảnh chụp ca cũ, 21:00 – 06:00 (+1), Thiếu Check-in');
  await flush();
  click('Bổ sung công');
  expect(document.body.textContent).toContain('Bổ sung công cho nhân viên');
  expect(document.body.textContent).toContain('Ảnh chụp ca cũ');
  const reason = document.body.querySelector<HTMLTextAreaElement>('textarea[aria-label="Lý do bổ sung"]');
  expect(reason).toBeTruthy();
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set?.call(reason, 'Quên chấm công');
    reason?.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  click('Xác nhận bổ sung công');
  expect(mockApplyCorrection).not.toHaveBeenCalled();
  click('Áp dụng điều chỉnh');
  await flush();
  expect(mockApplyCorrection).toHaveBeenCalledWith(expect.objectContaining({
    employee: employee.user_id, branch: branch.id, date, schedule: row.id, type: 'MISSING_BOTH', reason: 'Quên chấm công',
  }));
  expect(mockWeeklyAttendance).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).toContain('Điều chỉnh đã duyệt');
});

test('offers distinct scheduling and supplemental work actions in an unassigned daily cell', async () => {
  mockAuth.current = auth('MANAGER', 'manager');
  mockCorrectionAssignments.mockResolvedValue([{ ...employee, id: 'assignment', branch_id: branch.id,
    assigned_at: date, ended_at: null }]);
  act(() => root.render(createElement(AttendanceOverview)));
  await flush();
  await flush();
  click('Thêm ca cho Nhân viên thử nghiệm ngày 03/12');
  expect(document.body.textContent).toContain('Thêm lịch làm việc');
  click('Bổ sung công');
  expect(document.body.textContent).toContain('Bổ sung công cho nhân viên');
  expect(document.body.textContent).toContain('Bổ sung ca làm việc');
  expect(document.body.textContent).toContain('Chi nhánh A');
  expect(document.body.textContent).not.toContain('Chọn ca làm việc');
});

test('opens scheduling with the selected employee and checks the next week in the managed branch', async () => {
  mockAuth.current = auth('MANAGER');
  act(() => root.render(createElement(AttendanceOverview)));
  await flush();
  await flush();
  click('Thêm ca cho Nhân viên thử nghiệm ngày 03/12');
  await flush();
  expect(document.body.textContent).toContain('Phân lịch làm việc');
  expect(document.body.querySelector('[aria-label="Nhân viên"]')?.textContent).toContain(employee.employee_code);
  const close = document.body.querySelector<HTMLElement>('[aria-label="Đóng"]');
  expect(close).toBeTruthy();
  act(() => close?.click());
  click('Tuần sau');
  await flush();
  expect(mockWeeklyAttendance).toHaveBeenLastCalledWith('2026-12-07', '2026-12-13', { branchId: branch.id });
});

test('renders seven days and opens the selected shift details route', async () => {
  mockPersonalWeek.mockResolvedValue([
    card,
    { ...card, warning: undefined, row: { ...row, id: 'cancelled', status: 'CANCELLED', shift_name_snapshot: 'Ca khác', cancel_reason: 'Đổi ca' } },
  ]);
  act(() => root.render(createElement(PersonalScheduleScreen)));
  expect(host.querySelector('[aria-label="Đang tải"]')).toBeTruthy();
  await flush();
  expect(mockPersonalWeek).toHaveBeenCalledWith(employee.user_id, '2026-11-30');
  expect(host.textContent?.match(/Không có lịch\./g)).toHaveLength(6);
  expect(host.textContent).toContain('Ảnh chụp ca cũ');
  expect(host.textContent).toContain('Chi nhánh không khả dụng');
  expect(host.textContent).toContain('Vui lòng liên hệ quản lý.');
  expect(host.textContent).toContain('Đã hủy');
  click('Chi tiết Ca khác lúc 21:00');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/shift-details/[id]', params: { id: 'cancelled' } });
  expect(host.textContent).not.toMatch(/Chỉnh sửa lịch|Hủy lịch|Phân lịch/);
});

test('denies EMPLOYEE management and ADMIN personal access, and keeps role-aware Dashboard links', async () => {
  act(() => root.render(createElement(ScheduleScreen)));
  expect(host.textContent).toContain('Không có quyền truy cập');
  expect(mockBranches).not.toHaveBeenCalled();
  mockAuth.current = auth('ADMIN');
  act(() => root.render(createElement(PersonalScheduleScreen)));
  expect(host.textContent).toContain('Không có quyền truy cập');
  expect(mockPersonalWeek).not.toHaveBeenCalled();
  act(() => root.render(createElement(Dashboard)));
  expect(host.textContent).toMatch(/Nhân viên.*Lịch làm việc.*Bảng chấm công/);
  expect(host.textContent).not.toContain('Lịch làm việc cá nhân');
  mockAuth.current = auth('MANAGER');
  act(() => root.render(createElement(Dashboard)));
  await flush();
  expect(host.textContent).toContain('Hôm nay không có ca làm');
  expect(host.textContent).toContain('Lịch làm việc');
  expect(mockPersonalSummary).toHaveBeenCalledWith(employee.user_id, date);
});

test('expires Check-in on the dashboard with a local timer and opens the contextual missing attendance request', async () => {
  const now = Date.now();
  const schedule = { ...row, scheduled_start_at: new Date(now - 3_599_990).toISOString(),
    scheduled_end_at: new Date(now + 20).toISOString() };
  const data = { date, choices: buildShiftChoices([schedule], [], [branch]),
    scope: { employee: { is_active: true, start_date: date }, assignments: [{ branch_id: branch.id, assigned_at: date }] },
    decisions: new Map() };
  mockDashboardAttendance.mockResolvedValue(data);
  act(() => root.render(createElement(DashboardAttendanceCard, { uid: employee.user_id, date, now })));
  await flush();
  expect(host.textContent).toContain('Check-in');
  await act(async () => { jest.advanceTimersByTime(10); });
  expect(host.textContent).toContain('Không còn ca cần chấm công');
  expect(host.textContent).not.toContain('Check-in');
  await act(async () => { jest.advanceTimersByTime(10); });
  expect(host.textContent).toContain('Bạn có ca thiếu chấm công');
  click('Yêu cầu bổ sung chấm công');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/supplemental-attendance',
    params: { scheduleId: schedule.id, missing: 'MISSING_BOTH' } });
  expect(mockDashboardAttendance).toHaveBeenCalledTimes(1);
  mockDashboardAttendance.mockResolvedValue({ ...data, decisions: new Map([[schedule.id, { pending: true }]]) });
  act(() => refreshReminders());
  await act(async () => { jest.advanceTimersByTime(150); });
  expect(host.textContent).toContain('Đang chờ phê duyệt');
  expect(host.textContent).not.toContain('Yêu cầu bổ sung chấm công');
  mockDashboardAttendance.mockResolvedValue({ ...data, decisions: new Map([[schedule.id, {
    start: schedule.scheduled_start_at, end: schedule.scheduled_end_at,
  }]]) });
  act(() => refreshReminders());
  await act(async () => { jest.advanceTimersByTime(150); });
  expect(host.textContent).toContain('Đã hoàn thành ca');
  expect(host.textContent).not.toContain('Bạn có ca thiếu chấm công');
});

test('ignores an old account response after switching and clears results on logout', async () => {
  let resolveOld!: (result: PersonalSchedule[]) => void;
  mockPersonalWeek.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; })).mockResolvedValueOnce([]);
  act(() => root.render(createElement(PersonalScheduleScreen)));
  await flush();
  mockAuth.current = auth('MANAGER', 'second');
  act(() => root.render(createElement(PersonalScheduleScreen)));
  expect(host.textContent).not.toContain('Ảnh chụp');
  await flush();
  await act(async () => { resolveOld([card]); });
  expect(mockPersonalWeek).toHaveBeenLastCalledWith('second', '2026-11-30');
  expect(host.textContent?.match(/Không có lịch\./g)).toHaveLength(7);
  expect(host.textContent).not.toContain('Ảnh chụp');
  mockAuth.current = { ...mockAuth.current, session: null, profile: null };
  act(() => root.render(createElement(PersonalScheduleScreen)));
  expect(host.textContent).toBe('Đăng nhập');
});

test('separates errors from empty days and refreshes when the screen regains focus', async () => {
  mockPersonalWeek.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce([]);
  act(() => root.render(createElement(PersonalScheduleScreen)));
  await flush();
  expect(host.textContent).toContain('Không thể tải dữ liệu');
  expect(host.textContent).not.toContain('Không có lịch.');
  mockFocus.current = false;
  act(() => root.render(createElement(PersonalScheduleScreen)));
  mockFocus.current = true;
  act(() => root.render(createElement(PersonalScheduleScreen)));
  await flush();
  expect(host.textContent?.match(/Không có lịch\./g)).toHaveLength(7);
});

test('ignores a previous week response when a newer week finishes first', async () => {
  let resolveEarlier!: (result: PersonalSchedule[]) => void;
  mockPersonalWeek.mockReturnValueOnce(new Promise((resolve) => { resolveEarlier = resolve; })).mockResolvedValueOnce([]);
  act(() => root.render(createElement(PersonalScheduleScreen)));
  await flush();
  click('Tuần sau');
  await flush();
  await act(async () => { resolveEarlier([card]); });
  expect(mockPersonalWeek).toHaveBeenLastCalledWith(employee.user_id, '2026-12-07');
  expect(host.textContent?.match(/Không có lịch\./g)).toHaveLength(7);
  expect(host.textContent).not.toContain('Ảnh chụp ca cũ');
});

test('starts in mobile shift mode and opens the dedicated assignment page', async () => {
  mockAuth.current = auth('MANAGER');
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  expect(host.textContent).toContain('Ảnh chụp ca cũ');
  click('Theo nhân viên');
  expect(host.textContent).toContain('Nhân viên thử nghiệm');
  click('Theo ca làm');
  click('Phân nhân viên');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/assign-employees', params: { branch: branch.id, shift: shift.id, date } });
});

test('keeps the weekly employee table on desktop', async () => {
  mockWidth.current = 1200;
  mockAuth.current = auth('ADMIN');
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  const matrix = host.querySelector('[aria-label="Lịch làm việc theo tuần"]');
  expect(matrix?.textContent).toContain('Mẫu mới');
  expect(matrix?.textContent).toContain('Chủ nhật');
  expect(matrix?.textContent).toContain('(+1)');
  expect(matrix?.querySelectorAll('[aria-label^="Phân nhân viên"]').length).toBeGreaterThan(0);
  click('Theo nhân viên');
  expect(host.querySelector('[aria-label="Lịch làm việc theo tuần"]')).toBeTruthy();
  expect(host.textContent).toContain('Chủ nhật');
  expect(host.textContent).toContain('Ảnh chụp ca cũ');
  expect(mockListShifts).toHaveBeenCalledWith(branch.id, true);
});

test('adds only eligible new assignments and keeps employees already on the shift', async () => {
  const second = { ...employee, user_id: 'second', employee_code: 'NV02' };
  mockAuth.current = auth('MANAGER');
  mockDirectory.mockResolvedValue({ employees: [employee, second], eligible: [employee, second] });
  mockSaveScheduleCell.mockResolvedValue(undefined);
  act(() => root.render(createElement(AssignmentScreen)));
  await flush();
  expect(host.textContent).toContain('Đã phân ca');
  const bulk = 'Chọn tất cả nhân viên đủ điều kiện chưa có ca này';
  click(bulk);
  expect(host.textContent).toContain('2 nhân viên được chọn');
  click(bulk);
  expect(host.textContent).toContain('1 nhân viên được chọn · Thêm 0 · Bỏ 0');
  click(bulk);
  click('Cập nhật');
  await flush();
  expect(mockSaveScheduleCell).toHaveBeenCalledWith(branch.id, shift, date, [row], [second.user_id], []);
});
