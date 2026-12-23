import { act, createElement, type ReactNode } from 'react';
import { router } from 'expo-router';
import AssignmentScreen from '@/src/hrm/AssignmentScreen';
import AttendanceOverview from '@/src/hrm/AttendanceOverview';
import { buildTimesheet } from '@/src/phase5/timesheet';
import Dashboard from '@/app/dashboard';
import { Avatar } from '@/src/hrm/UI';
import { DashboardAttendanceCard } from '@/src/hrm/DashboardAttendanceCard';
import { buildShiftChoices } from '@/src/phase4/checkIn';
import { refreshReminders } from '@/src/notifications/signals';
import { PersonalScheduleScreen } from '@/src/components/scheduling/PersonalScheduleScreen';
import { ScheduleScreen } from '@/src/components/scheduling/ScheduleScreen';
import { AvailabilityScreen } from '@/src/components/scheduling/AvailabilityScreen';
import { WeeklyShiftMatrix } from '@/src/components/scheduling/WeeklyShiftMatrix';
import { FilterPopover as WebFilterPopover } from '@/src/components/scheduling/FilterPopover.web';
import { isoWeek } from '@/src/phase3/dates';
import type { AppRole } from '@/src/auth/rbac';
import type { Branch, EmployeeDirectoryRow } from '@/src/phase2/types';
import type { PersonalSchedule, Shift, WorkSchedule } from '@/src/phase3/types';

jest.mock('@/src/phase5/RequestPicker', () => jest.requireActual('@/src/phase5/RequestPicker.web'));
jest.mock('@/src/phase5/RequestImageField', () => ({ RequestImageField: () => null }));
jest.mock('@/src/phase5/requestAttachments', () => ({ uploadRequestImage: async () => undefined }));
jest.mock('@/src/phase5/attendanceCorrections', () => ({
  listAttendanceCorrections: (...args: unknown[]) => mockHistory(...args), listCorrectionBranchAssignments: (...args: unknown[]) => mockCorrectionAssignments(...args),
  correctionRevision: () => null,
  newCorrectionId: () => 'test-correction', applyAttendanceCorrection: (...args: unknown[]) => mockApplyCorrection(...args),
}));

const mockPersonalWeek = jest.fn();
const mockFeed = jest.fn();
const mockMonth = jest.fn();
const mockRequests = jest.fn();
const mockBranches = jest.fn();
const mockDirectory = jest.fn();
const mockListSchedules = jest.fn();
const mockListShifts = jest.fn();
const mockSaveScheduleCell = jest.fn();
const mockShiftAvailability = jest.fn();
const mockBranchAvailability = jest.fn();
const mockCreateSchedule = jest.fn();
const mockReadCreatedSchedule = jest.fn();
const mockWeeklyAttendance = jest.fn();
const mockHistory = jest.fn();
const mockApplyCorrection = jest.fn();
const mockCorrectionAssignments = jest.fn();
const mockFocus = { current: true };
const mockDashboardAttendance = jest.fn();
const mockPlatform = { current: 'web' };
const mockWidth = { current: 390 };
const mockAuth = { current: {} as ReturnType<typeof auth> };

jest.mock('@/src/phase2/departments', () => ({
  ...jest.requireActual('@/src/phase2/departments'), listDepartments: async () => [],
}));
jest.mock('@/src/lib/supabase', () => ({
  supabase: {
    rpc: async (name: string, filters: unknown) => ({ data: name === 'news_feed' ? await mockFeed(filters) : 0 }),
    from: () => ({
      select() { return this; }, in() { return this; }, is() { return this; }, order() { return this; },
      limit: async () => ({ data: [] }), range: () => ({ returns: async () => ({ data: [] }) }),
    }),
  },
}));
jest.mock('@/src/phase4/checkInService', () => ({
  readDashboardAttendance: (...args: unknown[]) => mockDashboardAttendance(...args),
}));
jest.mock('@/src/phase4/checkoutService', () => ({ readUnresolvedCheckouts: async () => [] }));
jest.mock('@/src/phase2/service', () => ({ listEmployees: async () => ({ data: [] }) }));
jest.mock('@/src/phase5/BusinessScreen', () => ({ Timesheet: () => null }));
jest.mock('@/src/phase5/export', () => ({ exportWorkbook: async () => {} }));
jest.mock('@/src/phase5/service', () => ({
  listRequests: () => mockRequests(),
  loadTimesheet: (...args: unknown[]) => mockMonth(...args),
  loadTimesheetRange: (...args: unknown[]) => mockWeeklyAttendance(...args),
  loadLabels: async () => ({ employees: new Map(), branches: new Map() }),
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/src/auth/SessionProvider', () => ({ useSession: () => mockAuth.current }));
jest.mock('@/src/phase3/service', () => ({
  listPersonalWeek: (...args: unknown[]) => mockPersonalWeek(...args),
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
jest.mock('@/src/phase3/availability', () => ({
  availabilityKey: (shiftId: string, date: string) => shiftId + ':' + date,
  canToggleAvailability: () => true,
  listShiftAvailabilityForAssignment: (...args: unknown[]) => mockShiftAvailability(...args),
  listBranchAvailabilityWeek: (...args: unknown[]) => mockBranchAvailability(...args),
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
    Platform: Object.defineProperty({ ...web.Platform }, 'OS', { get: () => mockPlatform?.current ?? 'web' }),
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
  mockPlatform.current = 'web';
  mockWidth.current = 390;
  mockAuth.current = auth('EMPLOYEE');
  mockDashboardAttendance.mockImplementation(async (_uid, date) => ({
    date, choices: [], scope: { employee: null, assignments: [] }, decisions: new Map(),
  }));
  mockPersonalWeek.mockResolvedValue([card]);
  mockFeed.mockResolvedValue([]);
  mockMonth.mockResolvedValue([]);
  mockRequests.mockResolvedValue([]);
  mockBranches.mockResolvedValue([branch]);
  mockDirectory.mockResolvedValue({ employees: [employee], eligible: [employee] });
  mockListSchedules.mockResolvedValue([row]);
  mockListShifts.mockResolvedValue([shift]);
  mockShiftAvailability.mockResolvedValue([]);
  mockBranchAvailability.mockResolvedValue([]);
  mockWeeklyAttendance.mockResolvedValue([]);
  mockHistory.mockResolvedValue([]);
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
  expect(document.body.textContent).toContain('Chỉ có thể bổ sung công sau khi ca kết thúc.');
  const disabled = document.body.querySelector<HTMLElement>('[aria-label="Bổ sung công"]');
  expect(disabled?.getAttribute('aria-disabled')).toBe('true');
  act(() => disabled?.click());
  expect(document.body.textContent).not.toContain('Bổ sung công cho nhân viên');
  mockWidth.current = 1440;
  act(() => root.render(createElement(AttendanceOverview)));
  expect(document.body.textContent).toContain('Thông tin lịch làm việc');
});

test.each([360, 390, 430, 1366])('opens the correct schedule from the two-button footer and refreshes at %ipx', async width => {
  mockWidth.current = width;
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
  click('Ảnh chụp ca cũ, 21:00 – 06:00 (+1), Chờ xác nhận');
  expect(document.body.textContent).toContain('Đang tải lịch sử điều chỉnh công.');
  await flush();
  expect(document.body.textContent).toContain('Chưa có điều chỉnh công.');
  expect(document.body.textContent).not.toContain('Đến phần bổ sung công');
  const buttons = document.body.querySelectorAll<HTMLElement>('[aria-label="Bổ sung công"]');
  expect(buttons).toHaveLength(1);
  const footer = buttons[0].parentElement!;
  expect([...footer.querySelectorAll('[role="button"],button')].map(button => button.getAttribute('aria-label')))
    .toEqual(['Đóng', 'Bổ sung công']);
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

test('prevents edits until the selected schedule history has successfully reloaded', async () => {
  jest.setSystemTime(new Date('2026-12-05T08:00:00Z'));
  mockAuth.current = auth('ADMIN', 'administrator');
  mockWeeklyAttendance.mockResolvedValue(buildTimesheet([row], [], []));
  act(() => root.render(createElement(AttendanceOverview)));
  await flush();
  await flush();
  mockHistory.mockRejectedValueOnce(new Error('offline'));
  click('Ảnh chụp ca cũ, 21:00 – 06:00 (+1), Chờ xác nhận');
  await flush();
  expect(mockHistory).toHaveBeenCalledWith(expect.objectContaining({ scheduleId: row.id }));
  expect(document.body.textContent).toContain('Hãy tải lại lịch sử điều chỉnh công trước khi bổ sung.');
  expect(document.body.textContent).not.toContain('Chưa có điều chỉnh công.');
  click('Bổ sung công');
  expect(document.body.textContent).not.toContain('Bổ sung công cho nhân viên');
  click('Tải lại lịch sử');
  await flush();
  click('Bổ sung công');
  expect(document.body.textContent).toContain('Bổ sung công cho nhân viên');
});

test('keeps the manager’s own shift on the personal supplemental request route', async () => {
  jest.setSystemTime(new Date('2026-12-05T08:00:00Z'));
  mockAuth.current = auth('MANAGER');
  mockWeeklyAttendance.mockResolvedValue(buildTimesheet([row], [], []));
  act(() => root.render(createElement(AttendanceOverview)));
  await flush();
  await flush();
  click('Ảnh chụp ca cũ, 21:00 – 06:00 (+1), Chờ xác nhận');
  await flush();
  click('Bổ sung công');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/supplemental-attendance', params: { scheduleId: row.id, date } });
  expect(document.body.textContent).not.toContain('Bổ sung công cho nhân viên');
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
  expect(host.textContent).toContain('Hôm nay bạn không có ca làm');
  expect(host.textContent).toContain('Lịch làm');
  expect(mockMonth).toHaveBeenCalledWith(date.slice(0, 7), employee.user_id, true);
  expect(mockDashboardAttendance).toHaveBeenCalledWith(employee.user_id, date);
});

test('renders the whole check-in banner as the attendance action and opens missing attendance requests on expiry', async () => {
  const now = Date.now();
  const schedule = { ...row, scheduled_start_at: new Date(now - 3_599_990).toISOString(),
    scheduled_end_at: new Date(now + 20).toISOString() };
  const data = { date, choices: buildShiftChoices([schedule], [], [branch]),
    scope: { employee: { is_active: true, start_date: date }, assignments: [{ branch_id: branch.id, assigned_at: date }] },
    decisions: new Map() };
  mockDashboardAttendance.mockResolvedValue(data);
  act(() => root.render(createElement(DashboardAttendanceCard, { uid: employee.user_id, date, now })));
  await flush();
  expect(host.textContent).toContain('Chấm công vào');
  expect(host.querySelector('[aria-label="Check-in"]')).toBeNull();
  const banner = host.querySelector<HTMLElement>('[aria-label="Chấm công vào"]');
  expect(banner?.textContent).toContain(schedule.shift_name_snapshot);
  expect(banner?.textContent).toMatch(/\d{2}:\d{2} – \d{2}:\d{2}/);
  expect(banner?.textContent).not.toContain('Chi nhánh');
  expect(banner?.textContent).not.toContain('Hôm nay');
  expect(window.getComputedStyle(banner!).backgroundImage).toContain('linear-gradient');
  const checkInGradient = window.getComputedStyle(banner!).backgroundImage;
  act(() => banner?.click());
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/attendance', params: { scheduleId: schedule.id, action: 'CHECK_IN' } });
  await act(async () => { jest.advanceTimersByTime(10); });
  expect(host.textContent).toContain('Ngoài khung giờ chấm công vào.');
  expect(host.textContent).not.toContain('Check-in');
  await act(async () => { jest.advanceTimersByTime(10); });
  expect(host.textContent).toContain('Chờ xác nhận');
  const warningBanner = host.querySelector<HTMLElement>('[aria-label="Chờ xác nhận"]');
  expect(window.getComputedStyle(warningBanner!).backgroundImage).not.toBe(checkInGradient);
  click('Yêu cầu bổ sung công');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/supplemental-attendance',
    params: { scheduleId: schedule.id, missing: 'MISSING_BOTH' } });
  expect(mockDashboardAttendance).toHaveBeenCalledTimes(1);
  mockDashboardAttendance.mockResolvedValue({ ...data, decisions: new Map([[schedule.id, { pending: true }]]) });
  act(() => refreshReminders());
  await act(async () => { jest.advanceTimersByTime(150); });
  expect(host.textContent).toContain('Đang chờ phê duyệt');
  expect(host.textContent).not.toContain('Yêu cầu bổ sung công');
  mockDashboardAttendance.mockResolvedValue({ ...data, decisions: new Map([[schedule.id, {
    start: schedule.scheduled_start_at, end: schedule.scheduled_end_at,
  }]]) });
  act(() => refreshReminders());
  await act(async () => { jest.advanceTimersByTime(150); });
  expect(host.textContent).toContain('Đã hoàn thành ca');
  const completeBanner = host.querySelector<HTMLElement>('[aria-label="Đã hoàn thành ca"]');
  expect(window.getComputedStyle(completeBanner!).backgroundImage).not.toBe(checkInGradient);
  expect(host.textContent).not.toContain('Chi tiết ca');
  expect(host.textContent).not.toContain('Xem kết quả chấm công');
  expect(host.textContent).not.toContain('Chờ xác nhận');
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
  mockPlatform.current = 'ios';
  mockAuth.current = auth('MANAGER');
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  expect(host.querySelector('[aria-label="Chế độ xem lịch"]')).toBeTruthy();
  expect(host.querySelector('button[aria-label="Theo ca làm"]')).toBeTruthy();
  expect(host.querySelector('button[aria-label="Theo nhân viên"]')).toBeTruthy();
  expect(host.textContent).toContain('Ảnh chụp ca cũ');
  expect(host.textContent).toContain('NV01');
  expect(host.textContent).toContain('Toàn thời gian');
  expect(host.textContent).not.toContain('Nghỉ 30 phút');
  click('Theo nhân viên');
  expect(host.textContent).toContain('Nhân viên thử nghiệm');
  click('Theo ca làm');
  click('Phân nhân viên vào ca · Ảnh chụp ca cũ');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/assign-employees', params: { branch: branch.id, shift: shift.id, date } });
  click('Công việc · Nhân viên thử nghiệm');
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/shift-details/[id]', params: { id: row.id, panel: 'TASKS' },
  });
});

test('mobile empty shift cards show a zero count without a duplicate empty message', async () => {
  mockPlatform.current = 'ios';
  mockAuth.current = auth('MANAGER');
  mockListSchedules.mockResolvedValue([]);
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  expect(host.textContent).toContain('Mẫu mới');
  expect(host.textContent).toContain('0 nhân viên');
  expect(host.textContent).not.toContain('Chưa có nhân viên');
  expect(host.textContent).not.toContain('Chưa có lịch làm việc trong tuần này.');
});

test.each(['ios','android'])('mobile employee availability lists only the selected day on %s', async platform => {
  mockPlatform.current = platform;
  mockAuth.current = auth('MANAGER', 'manager');
  mockBranchAvailability.mockResolvedValue([{ employee_id: employee.user_id, shift_id: shift.id, work_date: '2026-12-04' }]);
  act(() => root.render(createElement(AvailabilityScreen)));
  await flush();
  await flush();
  expect(mockBranchAvailability).toHaveBeenCalledWith(branch.id, '2026-11-30');
  expect(host.textContent).toContain('Mẫu mới');
  expect(host.textContent).toContain('0 nhân viên đăng ký rảnh');
  expect(host.textContent).toContain('Chưa có đăng ký');
  expect(host.textContent).not.toContain('Chưa có đăng ký trong ngày.');
  expect(host.textContent).not.toContain('NV01');
  click('T6 2026-12-04');
  expect(host.textContent).toContain('1 nhân viên đăng ký rảnh');
  expect(host.textContent).toContain('NV01');
  click('T7 2026-12-05');
  expect(host.textContent).not.toContain('NV01');
});

test.each([390, 1200])('keeps the availability week matrix on web at %ipx', async width => {
  mockWidth.current = width;
  mockAuth.current = auth('MANAGER', 'manager');
  act(() => root.render(createElement(AvailabilityScreen)));
  await flush();
  await flush();
  const matrix = host.querySelector('[aria-label="Lịch làm việc theo tuần"]');
  expect(matrix?.textContent).toContain('Chủ nhật');
  expect(host.textContent).not.toContain('0 nhân viên đăng ký rảnh');
});

test('keeps the weekly employee table on desktop', async () => {
  mockWidth.current = 1200;
  mockAuth.current = auth('ADMIN');
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  const matrix = host.querySelector('[aria-label="Lịch làm việc theo tuần"]');
  expect(host.querySelector('.plan-tools > .plan-filters')).toBeTruthy();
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

test('desktop preserves the weekly empty state without mobile staff counts', async () => {
  mockWidth.current = 1200;
  mockAuth.current = auth('MANAGER');
  mockListSchedules.mockResolvedValue([]);
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  const matrix = host.querySelector('[aria-label="Lịch làm việc theo tuần"]');
  expect(matrix).toBeTruthy();
  expect(matrix?.textContent).not.toContain('0 nhân viên');
  expect(host.textContent).toContain('Chưa có lịch làm việc trong tuần này.');
});

test('renders the availability matrix as optional checkboxes, not assignment actions', () => {
  const toggle = jest.fn();
  act(() => root.render(createElement(WeeklyShiftMatrix, {
    days: [date], today: date, shifts: [shift], schedules: [], employeeLabel: () => 'Nhân viên thử nghiệm',
    canCreate: false, now: Date.parse('2026-12-03T08:00:00Z'), assign: jest.fn(), inspect: jest.fn(),
    availabilityMode: true, availability: [], selectedAvailability: new Set<string>(), lockedDates: new Set<string>(),
    toggleAvailability: toggle,
  })));
  const checkbox = host.querySelector('[aria-label="Đăng ký Mẫu mới · 03/12"]');
  expect(checkbox?.getAttribute('role')).toBe('checkbox');
  expect(host.textContent).not.toContain('Chọn ca');
  expect(host.querySelector('[aria-label^="Phân nhân viên"]')).toBeNull();
  click('Đăng ký Mẫu mới · 03/12');
  expect(toggle).toHaveBeenCalledWith(shift.id, date);
});

test('adds only eligible new assignments and keeps employees already on the shift', async () => {
  const second = { ...employee, user_id: 'second', employee_code: 'NV02' };
  mockAuth.current = auth('MANAGER');
  mockDirectory.mockResolvedValue({ employees: [employee, second], eligible: [employee, second] });
  mockSaveScheduleCell.mockResolvedValue(undefined);
  mockShiftAvailability.mockResolvedValue([]);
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

test('availability is an optional assignment filter and does not remove existing assignments', async () => {
  const second = { ...employee, user_id: 'second', employee_code: 'NV02', full_name: 'Nhân viên thứ hai' };
  mockAuth.current = auth('MANAGER', 'manager');
  mockDirectory.mockResolvedValue({ employees: [employee, second], eligible: [employee, second] });
  mockListSchedules.mockResolvedValue([row]);
  mockShiftAvailability.mockResolvedValue([]);
  act(() => root.render(createElement(AssignmentScreen)));
  await flush();
  click('Chỉ hiện nhân viên đã đăng ký có thể làm ca này');
  expect(host.textContent).toContain('Nhân viên thử nghiệm');
  expect(host.textContent).not.toContain('Nhân viên thứ hai');
  expect(host.textContent).toContain('Đã phân ca');
  expect(mockShiftAvailability).toHaveBeenCalledWith(branch.id, shift.id, date);
});

test.each([['ADMIN', 1366], ['MANAGER', 1440], ['MANAGER', 390]] as const)(
  'shows scoped shifts and actionable approvals for %s at %ipx', async (role, width) => {
    mockAuth.current = auth(role, 'reviewer');
    mockWidth.current = width;
    mockWeeklyAttendance.mockResolvedValue(buildTimesheet([row], [], []));
    mockRequests.mockResolvedValue([
      { kind: 'LEAVE', status: 'PENDING', employee_id: employee.user_id, branch_id: branch.id },
      { status: 'PENDING', employee_id: 'reviewer', branch_id: branch.id },
      { status: 'PENDING', employee_id: 'other', branch_id: 'outside' },
      { status: 'PENDING', employee_id: employee.user_id, branch_id: branch.id, counterpart_id: 'peer', counterpart_accepted: false },
    ]);
    act(() => root.render(createElement(Dashboard)));
    await flush();
    await flush();
    expect(mockWeeklyAttendance).toHaveBeenCalledWith(date, date, { branchId: branch.id });
    expect(host.textContent).toContain(width < 720 ? 'Có lịch làm1' : 'Nhân viên có lịch làm1');
    expect(host.textContent).toContain('Xin nghỉ ca1');
    expect(host.textContent).toContain('21:00 – 06:00 (+1)');
    expect(host.textContent).toContain('Thiếu chấm công0');
    click('Phân ca ' + row.shift_name_snapshot);
    expect(host.textContent).toContain(employee.employee_code);
    if (role === 'ADMIN') expect(mockDashboardAttendance).not.toHaveBeenCalled();
    else expect(mockDashboardAttendance).toHaveBeenCalledWith('reviewer', date);
    click('Xem lịch làm việc');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/schedules', params: { branch: branch.id, date } });
    mockWeeklyAttendance.mockResolvedValue([]);
    click('Tuần sau');
    await flush();
    expect(mockWeeklyAttendance).toHaveBeenLastCalledWith('2026-12-10', '2026-12-10', { branchId: branch.id });
    expect(host.textContent).toContain('Không có ca làm trong ngày đã chọn.');
    mockRequests.mockResolvedValue([]);
    click('Làm mới');
    await flush();
    await flush();
    expect(host.textContent).toContain('Không có yêu cầu chờ duyệt.');
  },
);

test.each([360, 390, 430, 768, 1366])('prioritizes the open shift and keeps other shift links distinct at %ipx', async width => {
  mockWidth.current = width;
  const current = { ...row, id: 'active', shift_name_snapshot: 'Ca chiều',
    scheduled_start_at: '2026-12-03T07:00:00Z', scheduled_end_at: '2026-12-03T11:00:00Z' };
  const earlier = { ...row, id: 'early', shift_name_snapshot: 'Ca sáng',
    scheduled_start_at: '2026-12-03T00:00:00Z', scheduled_end_at: '2026-12-03T04:00:00Z' };
  const session = { schedule_id: current.id, branch_id: branch.id, state: 'OPEN' as const, checked_in_at: current.scheduled_start_at,
    checked_out_at: null, checkout_deadline_at: '2026-12-03T13:00:00Z' };
  mockDashboardAttendance.mockResolvedValue({
    date, choices: buildShiftChoices([row, current, earlier], [session], [branch]), decisions: new Map(),
    scope: { employee, assignments: [{ branch_id: branch.id, assigned_at: date }] },
  });
  act(() => root.render(createElement(Dashboard)));
  expect(host.querySelector('[aria-label="Đang tải thông tin chấm công"]')).toBeTruthy();
  await flush();
  expect(mockBranches).not.toHaveBeenCalled();
  expect(mockRequests).not.toHaveBeenCalled();
  expect(host.textContent).toContain('Chấm công ra');
  expect(host.textContent).toContain('1 ca thiếu chấm công');
  expect(host.textContent?.split(row.shift_name_snapshot)).toHaveLength(2);
  click('Chấm công ra');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/attendance', params: { scheduleId: current.id, action: 'CHECK_OUT' } });
  click('Yêu cầu bổ sung công');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/supplemental-attendance', params: { scheduleId: earlier.id, missing: 'MISSING_BOTH' } });
  click('Chi tiết');
  expect(router.push).toHaveBeenLastCalledWith('/timesheet');
});

test('uses employee initials when no photo is available and switches to an image when provided', () => {
  act(() => root.render(createElement(Avatar, { name: employee.full_name!, size: 34 })));
  expect(host.textContent).toBe('TN');
  act(() => root.render(createElement(Avatar, { name: employee.full_name!, size: 34, uri: 'https://example.test/avatar' })));
  expect(host.querySelector('img')).toBeTruthy();
  expect(host.textContent).not.toContain('TN');
});

test('retries a failed attendance load without claiming the employee has an empty day', async () => {
  mockDashboardAttendance.mockRejectedValueOnce(new Error('offline'));
  act(() => root.render(createElement(Dashboard)));
  await flush();
  expect(host.textContent).toContain('Không tải được thông tin chấm công');
  expect(host.textContent).not.toContain('Hôm nay bạn không có ca làm');
  click('Thử tải lại');
  await flush();
  expect(host.textContent).toContain('Hôm nay bạn không có ca làm');
  click('Xem lịch cá nhân');
  expect(router.push).toHaveBeenLastCalledWith('/my-schedule');
});

test.each([
  [4, 'Chào buổi tối'], [5, 'Chào buổi sáng'], [11, 'Chào buổi sáng'],
  [12, 'Chào buổi trưa'], [13, 'Chào buổi trưa'], [14, 'Chào buổi chiều'],
  [17, 'Chào buổi chiều'], [18, 'Chào buổi tối'],
] as const)('greets the user at %i:00 in Vietnam', async (hour, greeting) => {
  jest.setSystemTime(new Date(date + 'T' + String(hour).padStart(2, '0') + ':00:00+07:00'));
  mockWidth.current = hour % 2 ? 360 : 1366;
  mockAuth.current = auth('MANAGER', 'manager');
  act(() => root.render(createElement(Dashboard)));
  await flush();
  expect(host.textContent).toContain(greeting);
  expect(host.textContent).toContain('Tài khoản thử nghiệm');
  expect(host.textContent).toContain('Quản lý');
});

test('shows the latest visible publication beyond pinned pages and caps the progress bar', async () => {
  const pinned = { item: { pinned: true, title: 'Tin ghim', category: 'NOTICE', published_at: '2026-12-01T08:00:00Z' } };
  mockFeed.mockResolvedValueOnce(Array(25).fill(pinned)).mockResolvedValueOnce([
    { item: { id: 'post', pinned: false, title: 'Tin mới', category: 'EVENT', published_at: '2026-12-02T20:00:00Z' } },
  ]);
  mockMonth.mockResolvedValue([{ ...buildTimesheet([row], [], [])[0], minutes: 600, scheduledMinutes: 480, start: row.scheduled_start_at, end: row.scheduled_end_at }]);
  act(() => root.render(createElement(Dashboard)));
  await flush();
  expect(mockFeed).toHaveBeenLastCalledWith(expect.objectContaining({ p_manage: false, p_offset: 25 }));
  expect(host.textContent).toContain('Tin mớiSự kiện · 03/12/2026');
  expect(host.textContent).not.toContain('Tin ghim');
  expect(host.textContent).toContain('125%');
  expect(host.textContent).toContain('1 ca hoàn tất');
  click('Tin mớiSự kiện · 03/12/2026');
  expect(router.push).toHaveBeenLastCalledWith({ pathname: '/newsfeed/[id]', params: { id: 'post' } });
});

test('shows empty news and shift states without dividing by zero', async () => {
  act(() => root.render(createElement(Dashboard)));
  await flush();
  expect(host.textContent).toContain('Chưa có giờ theo lịch');
  expect(host.textContent).not.toMatch(/NaN|Infinity/);
  expect(host.textContent).toContain('Chưa có ca tiếp theo.');
  expect(host.textContent).toContain('Chưa có bài viết.');
  click('Xem lịch');
  expect(router.push).toHaveBeenLastCalledWith('/my-schedule');
});
