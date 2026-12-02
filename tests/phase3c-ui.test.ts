import { act, createElement, type ReactNode } from 'react';
import Dashboard from '@/app/dashboard';
import { PersonalScheduleScreen } from '@/src/components/scheduling/PersonalScheduleScreen';
import { ScheduleScreen } from '@/src/components/scheduling/ScheduleScreen';
import type { AppRole } from '@/src/auth/rbac';
import type { Branch, EmployeeDirectoryRow } from '@/src/phase2/types';
import type { PersonalSchedule, Shift, WorkSchedule } from '@/src/phase3/types';

const mockPersonalWeek = jest.fn();
const mockPersonalSummary = jest.fn();
const mockBranches = jest.fn();
const mockDirectory = jest.fn();
const mockListSchedules = jest.fn();
const mockListShifts = jest.fn();
const mockCreateSchedule = jest.fn();
const mockReadCreatedSchedule = jest.fn();
const mockFocus = { current: true };
const mockWidth = { current: 390 };
const mockAuth = { current: {} as ReturnType<typeof auth> };

jest.mock('@/src/auth/SessionProvider', () => ({ useSession: () => mockAuth.current }));
jest.mock('@/src/phase3/service', () => ({
  listPersonalWeek: (...args: unknown[]) => mockPersonalWeek(...args),
  listPersonalSummary: (...args: unknown[]) => mockPersonalSummary(...args),
  managementBranches: (...args: unknown[]) => mockBranches(...args),
  schedulingEmployees: (...args: unknown[]) => mockDirectory(...args),
  listSchedules: (...args: unknown[]) => mockListSchedules(...args),
  listShifts: (...args: unknown[]) => mockListShifts(...args),
  createSchedule: (...args: unknown[]) => mockCreateSchedule(...args),
  readCreatedSchedule: (...args: unknown[]) => mockReadCreatedSchedule(...args),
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
  mockPersonalWeek.mockResolvedValue([card]);
  mockPersonalSummary.mockResolvedValue([card]);
  mockBranches.mockResolvedValue([branch]);
  mockDirectory.mockResolvedValue({ employees: [employee], eligible: [employee] });
  mockListSchedules.mockResolvedValue([row]);
  mockListShifts.mockResolvedValue([shift]);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.useRealTimers();
});

afterAll(() => window.close());

async function flush() {
  await act(async () => { jest.advanceTimersByTime(1); });
}

function click(label: string) {
  const target = [...host.querySelectorAll<HTMLElement>('button, [role="button"]')].find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent) === label,
  );
  expect(target).toBeDefined();
  act(() => target?.click());
}

test('renders seven days, multiple snapshots and read-only cancellation details', async () => {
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
  expect(host.textContent).toContain('Lý do hủy · Đổi ca');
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
  expect(host.textContent).toMatch(/Quản lý chi nhánh.*Quản lý nhân viên.*Quản lý ca làm.*Lịch làm việc/);
  expect(host.textContent).not.toContain('Lịch làm việc cá nhân');
  mockAuth.current = auth('MANAGER');
  act(() => root.render(createElement(Dashboard)));
  await flush();
  expect(host.textContent).toContain('Quản lý ca làm');
  expect(host.textContent).toContain('Lịch làm việc cá nhân');
  expect(mockPersonalSummary).toHaveBeenCalledWith(employee.user_id, date);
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

test('starts in mobile shift mode and confirms the current template interval before assigning', async () => {
  mockAuth.current = auth('MANAGER');
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  expect(host.textContent).toContain('Ảnh chụp ca cũ');
  expect(host.textContent).toContain('Lịch mới dùng mẫu hiện hành · Mẫu mới');
  click('Theo nhân viên');
  expect(host.textContent).toContain('Nhân viên thử nghiệm');
  expect(host.textContent).not.toContain('Lịch mới dùng mẫu hiện hành');
  click('Theo ca làm');
  click('Thêm nhân viên vào mẫu ca Mẫu mới');
  await flush();
  expect(host.querySelector<HTMLInputElement>('input[aria-label="Ngày làm việc"]')?.value).toBe(date);
  expect(host.textContent).toContain('Mẫu ca hiện hành · Mẫu mới');
  click('Nhân viên');
  click('Nhân viên thử nghiệm · NV01');
  click('Lưu lịch');
  expect(host.textContent).toContain('Xác nhận khung giờ phân lịch');
  expect(host.textContent).toContain('22:00');
  expect(host.textContent).toContain('06:00');
  expect(mockCreateSchedule).not.toHaveBeenCalled();
  mockListShifts.mockResolvedValue([{ ...shift, start_time: '23:00:00' }]);
  click('Xác nhận');
  await flush();
  expect(mockCreateSchedule).not.toHaveBeenCalled();
  expect(host.textContent).toContain('Dữ liệu vừa thay đổi.');
});

test('keeps the weekly employee table on desktop', async () => {
  mockWidth.current = 1200;
  mockAuth.current = auth('ADMIN');
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  expect(host.querySelector('[aria-label="Lịch làm việc theo tuần"]')).toBeTruthy();
  expect(host.textContent).toContain('Chủ nhật');
  expect(host.textContent).toContain('Ảnh chụp ca cũ');
  expect(mockListShifts).not.toHaveBeenCalled();
});

test('reports the saved interval if the template changes between preflight and RPC', async () => {
  mockAuth.current = auth('MANAGER');
  mockCreateSchedule.mockResolvedValue('created');
  mockReadCreatedSchedule.mockResolvedValue({
    ...row, id: 'created', shift_name_snapshot: shift.name, scheduled_start_at: '2026-12-03T16:00:00Z',
  });
  act(() => root.render(createElement(ScheduleScreen)));
  await flush();
  await flush();
  click('Thêm nhân viên vào mẫu ca Mẫu mới');
  await flush();
  click('Nhân viên');
  click('Nhân viên thử nghiệm · NV01');
  click('Lưu lịch');
  click('Xác nhận');
  await flush();
  expect(mockCreateSchedule).toHaveBeenCalledTimes(1);
  expect(mockCreateSchedule).toHaveBeenCalledWith(expect.objectContaining({
    branch_id: branch.id, shift_id: shift.id, work_date: date, employee_id: employee.user_id,
  }));
  expect(mockReadCreatedSchedule).toHaveBeenCalledWith('created', branch.id);
  expect(host.textContent).toContain('Mẫu ca đã thay đổi trong lúc lưu');
  expect(host.textContent).toContain('23:00');
});
