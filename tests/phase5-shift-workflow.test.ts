import { act, createElement, type ReactNode } from 'react';
import { InboxContext, useInbox } from '@/src/notifications/inbox';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import type { AppRole } from '@/src/auth/rbac';
import type { WorkSchedule } from '@/src/phase3/types';
import { BusinessScreen } from '@/src/phase5/BusinessScreen';
import { canRequest, requestLabels, requestStatusLabel, validateRequestTimes } from '@/src/phase5/requestPolicy';
import { ShiftRequestScreen } from '@/src/phase5/ShiftRequestScreen';
import { ShiftDetailsScreen } from '@/src/phase5/ShiftDetailsScreen';
import { SupplementalAttendanceScreen } from '@/src/phase5/SupplementalAttendanceScreen';
import { TimesheetEntry } from '@/src/phase5/TimesheetDashboard';
import { buildTimesheet } from '@/src/phase5/timesheet';

const mockReadShiftDetails = jest.fn();
const mockTimesheetRange = jest.fn();
const mockShiftRequestOptions = jest.fn();
const mockSubmitRequest = jest.fn();
const mockSaveShiftTask = jest.fn();
const mockListRequests = jest.fn();
const mockListNotifications = jest.fn();
const mockMarkNotificationsRead = jest.fn();
const mockLoadLabels = jest.fn();
const mockDecideRequest = jest.fn();
const mockRespondToRequest = jest.fn();
const mockListSchedules = jest.fn();
const mockManagementBranches = jest.fn();
const mockSupplementalBranches = jest.fn();
const mockSubmitSupplementalRequest = jest.fn();

const mockAuth = {
  current: {
    session: { user: { id: 'emp-1' } },
    profile: { id: 'emp-1', role: 'EMPLOYEE' as AppRole, full_name: 'Nguyễn Văn A' },
    loading: false,
  },
};
const mockParams: { id?: string; kind?: string; scheduleId?: string; date?: string } = { id: 'sched-1' };
const mockNow = { current: Date.parse('2026-12-08T07:00:00+07:00') };

jest.mock('@/src/phase2/departments', () => ({
  ...jest.requireActual('@/src/phase2/departments'), listDepartments: async () => [],
}));
const mockEnrollmentRpc = jest.fn();
jest.mock('@/src/lib/supabase', () => ({ supabase: {
  rpc: (name: string) => mockEnrollmentRpc(name),
  from: (table: string) => {
    if (table !== 'face_enrollment_notifications') throw new Error(table);
    return {
      select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(),
      returns: async () => ({ data: [], error: null }),
    };
  },
} }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined),
}));
jest.mock('@/src/notifications/service', () => ({
  listShiftNotifications: (...args: unknown[]) => mockListNotifications(...args),
  markShiftNotificationsRead: (...args: unknown[]) => mockMarkNotificationsRead(...args),
}));
jest.mock('@/src/auth/SessionProvider', () => ({ useSession: () => mockAuth.current }));
jest.mock('@/src/phase3/hooks', () => {
  const actual = jest.requireActual<typeof import('@/src/phase3/hooks')>('@/src/phase3/hooks');
  return {
    ...actual,
    useScheduleClock: () => mockNow.current,
  };
});
jest.mock('@/src/phase3/service', () => ({
  listSchedules: (...args: unknown[]) => mockListSchedules(...args),
  managementBranches: (...args: unknown[]) => mockManagementBranches(...args),
  SchedulingError: class SchedulingError extends Error {},
}));
jest.mock('@/src/phase5/requestAttachments', () => ({ uploadRequestImage: jest.fn(), readRequestImage: jest.fn() }));
jest.mock('@/src/phase5/RequestImageField', () => ({ RequestImageField: () => null }));
jest.mock('@/src/phase5/RequestPicker', () => jest.requireActual('@/src/phase5/RequestPicker.web'));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/src/phase5/export', () => ({ exportWorkbook: jest.fn() }));
jest.mock('@/src/phase5/service', () => ({
  readShiftDetails: (...args: unknown[]) => mockReadShiftDetails(...args),
  shiftRequestOptions: (...args: unknown[]) => mockShiftRequestOptions(...args),
  submitRequest: (...args: unknown[]) => mockSubmitRequest(...args),
  saveShiftTask: (...args: unknown[]) => mockSaveShiftTask(...args),
  listRequests: (...args: unknown[]) => mockListRequests(...args),
  loadLabels: (...args: unknown[]) => mockLoadLabels(...args),
  decideRequest: (...args: unknown[]) => mockDecideRequest(...args),
  respondToRequest: (...args: unknown[]) => mockRespondToRequest(...args),
  loadTimesheet: jest.fn(),
  loadTimesheetRange: () => mockTimesheetRange(),
  supplementalBranches: (...args: unknown[]) => mockSupplementalBranches(...args),
  submitSupplementalRequest: (...args: unknown[]) => mockSubmitSupplementalRequest(...args),
  supplementalCheckoutOptions: jest.fn(),
}));
jest.mock('expo-router', () => {
  const { createElement, useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    Link: ({ children, href }: { children: ReactNode; href: string }) => createElement('a', { href }, children),
    Redirect: () => createElement('span', null, 'Đăng nhập'),
    router: { navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => false },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (callback: () => void | (() => void)) => {
      useEffect(() => callback(), [callback]);
    },
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: ReactNode }) =>
    jest.requireActual<typeof import('react')>('react').createElement('div', null, children),
}));
jest.mock('react-native', () => {
  const { JSDOM } = jest.requireActual<{ JSDOM: new (html: string, options: { pretendToBeVisual: boolean }) => { window: Window & typeof globalThis } }>('jsdom');
  const { window } = new JSDOM('', { pretendToBeVisual: true });
  Object.assign(globalThis, { window, document: window.document, ShadowRoot: window.ShadowRoot, Node: window.Node });
  const web = jest.requireActual('react-native-web');
  return web;
});

const { createRoot } = jest.requireActual<{ createRoot: (node: HTMLElement) => {
  render: (node: ReactNode) => void; unmount: () => void;
} }>('react-dom/client');

const baseShift: WorkSchedule = {
  id: 'sched-1',
  branch_id: 'branch-1',
  employee_id: 'emp-1',
  shift_id: 'shift-day',
  work_date: '2026-12-08',
  scheduled_start_at: '2026-12-08T08:00:00+07:00',
  scheduled_end_at: '2026-12-08T14:00:00+07:00',
  shift_code_snapshot: 'CA-SANG',
  shift_name_snapshot: 'Ca sáng',
  break_minutes_snapshot: 30,
  status: 'SCHEDULED',
  note: 'Mở quầy',
  cancelled_at: null,
  cancelled_by: null,
  cancel_reason: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  created_by: 'mgr-1',
  updated_by: 'mgr-1',
  assignment_request_id: null,
};

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  mockParams.id = 'sched-1';
  mockParams.kind = undefined;
  mockParams.scheduleId = undefined;
  mockParams.date = undefined;
  mockNow.current = Date.parse('2026-12-08T07:00:00+07:00');
  mockAuth.current = {
    session: { user: { id: 'emp-1' } },
    profile: { id: 'emp-1', role: 'EMPLOYEE', full_name: 'Nguyễn Văn A' },
    loading: false,
  };
  mockEnrollmentRpc.mockReset().mockResolvedValue({ data: [], error: null });
  mockTimesheetRange.mockResolvedValue([]);
  mockListSchedules.mockResolvedValue([baseShift]);
  mockListNotifications.mockResolvedValue([]);
  mockMarkNotificationsRead.mockResolvedValue(undefined);
  mockManagementBranches.mockResolvedValue([]);
  mockLoadLabels.mockResolvedValue({ employees: new Map([['emp-1', 'Nguyễn Văn A']]), branches: new Map([['branch-1', 'Chi nhánh 1']]) });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.useRealTimers();
});

afterAll(() => window.close());

async function flush() {
  await act(async () => { jest.advanceTimersByTime(1); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

function findButton(label: string) {
  return [...host.querySelectorAll<HTMLElement>('button, [role="button"]')].find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent)?.includes(label),
  );
}

function click(label: string) {
  const target = findButton(label);
  expect(target).toBeDefined();
  act(() => target?.click());
}

function setInput(label: string, value: string) {
  const input = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`);
  expect(input).toBeTruthy();
  const proto = input instanceof window.HTMLTextAreaElement
    ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input!.dispatchEvent(new window.Event('input', { bubbles: true }));
    input!.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}

describe('Phase 5 requestPolicy', () => {
  it('restricts shift actions by shift status and timing', () => {
    const before = Date.parse('2026-12-08T07:30:00+07:00');
    const during = Date.parse('2026-12-08T10:00:00+07:00');
    const after = Date.parse('2026-12-08T15:00:00+07:00');

    expect(canRequest('LEAVE', baseShift, before)).toBe(true);
    expect(canRequest('EXCHANGE', baseShift, before)).toBe(true);
    expect(canRequest('REPLACEMENT', baseShift, before)).toBe(true);
    expect(canRequest('RESCHEDULE', baseShift, before)).toBe(true);
    expect(canRequest('LATE', baseShift, before)).toBe(true);
    expect(canRequest('ADJUSTMENT', baseShift, before)).toBe(false);

    expect(canRequest('LEAVE', baseShift, during)).toBe(false);
    expect(canRequest('LATE', baseShift, during)).toBe(false);
    expect(canRequest('EARLY', baseShift, during)).toBe(true);
    expect(canRequest('TEMPORARY_LEAVE', baseShift, during)).toBe(true);
    expect(canRequest('ADJUSTMENT', baseShift, during)).toBe(false);

    expect(canRequest('EARLY', baseShift, after)).toBe(false);
    expect(canRequest('TEMPORARY_LEAVE', baseShift, after)).toBe(false);
    expect(canRequest('ADJUSTMENT', baseShift, after)).toBe(true);

    const cancelled = { ...baseShift, status: 'CANCELLED' as const };
    expect(canRequest('LEAVE', cancelled, before)).toBe(false);
    expect(canRequest('ADJUSTMENT', cancelled, after)).toBe(false);
  });

  it('validates time windows for LATE, EARLY, TEMPORARY_LEAVE and ADJUSTMENT', () => {
    const before = Date.parse('2026-12-08T07:30:00+07:00');
    const during = Date.parse('2026-12-08T10:00:00+07:00');
    const after = Date.parse('2026-12-08T15:00:00+07:00');

    expect(validateRequestTimes('LATE', baseShift, '2026-12-08T08:30:00+07:00', null, before)).toBeNull();
    expect(validateRequestTimes('LATE', baseShift, '2026-12-08T07:45:00+07:00', null, before)).not.toBeNull();
    expect(validateRequestTimes('EARLY', baseShift, null, '2026-12-08T13:00:00+07:00', during)).toBeNull();
    expect(validateRequestTimes('EARLY', baseShift, null, '2026-12-08T09:30:00+07:00', during)).not.toBeNull();
    expect(validateRequestTimes('TEMPORARY_LEAVE', baseShift, '2026-12-08T11:00:00+07:00', '2026-12-08T11:30:00+07:00', during)).toBeNull();
    expect(validateRequestTimes('TEMPORARY_LEAVE', baseShift, '2026-12-08T09:00:00+07:00', '2026-12-08T09:30:00+07:00', during)).not.toBeNull();
    expect(validateRequestTimes('ADJUSTMENT', baseShift, '2026-12-08T07:30:00+07:00', '2026-12-08T14:00:00+07:00', after)).toBeNull();
    expect(validateRequestTimes('ADJUSTMENT', baseShift, '2026-12-08T05:00:00+07:00', '2026-12-08T14:00:00+07:00', after)).not.toBeNull();
  });

  it('formats Vietnamese request tracking statuses including counterpart gating', () => {
    expect(requestStatusLabel({ status: 'PENDING', counterpart_id: 'emp-2', counterpart_accepted: null })).toBe('Chờ nhân viên đồng ý');
    expect(requestStatusLabel({ status: 'PENDING', counterpart_id: 'emp-2', counterpart_accepted: true })).toBe('Chờ quản lý duyệt');
    expect(requestStatusLabel({ status: 'PENDING' })).toBe('Chờ duyệt');
    expect(requestStatusLabel({ status: 'APPROVED' })).toBe('Đã duyệt');
    expect(requestStatusLabel({ status: 'REJECTED' })).toBe('Đã từ chối');
  });
});

describe('Phase 5 ShiftDetailsScreen', () => {
  it('renders Supabase shift metrics, all 9 menu items, and opens attendance with scheduleId populated', async () => {
    mockTimesheetRange.mockResolvedValue(buildTimesheet([baseShift], [], []));
    mockNow.current = Date.parse('2026-12-08T07:50:00+07:00');
    mockReadShiftDetails.mockResolvedValue({
      row: { ...baseShift, assignment_request_id: 'req-src' },
      branch: 'Chi nhánh Trung tâm',
      employee: 'Nguyễn Văn A',
      session: null,
      requests: [{
        id: 'req-away',
        kind: 'TEMPORARY_LEAVE',
        status: 'APPROVED',
        reason: 'Việc cá nhân',
        proposed_in: '2026-12-08T10:00:00+07:00',
        proposed_out: '2026-12-08T10:30:00+07:00',
        created_at: '2026-12-08T07:00:00+07:00',
        decided_at: '2026-12-08T07:10:00+07:00',
        counterpart_id: null,
        counterpart_accepted: null,
        counterpart_name: null,
        counterpart_label: null,
        proposed_shift_label: null,
      }],
      tasks: [{ id: 'task-1', title: 'Kiểm kê quầy', completed_at: null, reviewed_at: null, review_note: null }],
      canManage: false,
      source: 'EXCHANGE',
    });

    act(() => root.render(createElement(ShiftDetailsScreen)));
    await flush();

    expect(host.textContent).toContain('Chi nhánh Trung tâm');
    expect(host.textContent).toContain('08/12/2026');
    expect(host.textContent).toContain('Nguyễn Văn A');
    expect(host.textContent).toContain('Ca sáng');
    click('Xem chi tiết');
    expect(host.textContent).toContain('Đổi ca đã duyệt');
    expect(host.textContent).toContain('Công việc của ca');
    for (const label of Object.values(requestLabels)) {
      expect(host.textContent).toContain(label);
    }

    click('Chấm công vào');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/attendance', params: { scheduleId: 'sched-1' } });
  });

  it('allows check-in on shift details at the approved late boundary', async () => {
    const proposed = '2026-12-08T09:15:00+07:00';
    mockNow.current = Date.parse(proposed);
    mockTimesheetRange.mockResolvedValue(buildTimesheet([baseShift], [], [{
      kind: 'LATE', status: 'APPROVED', proposed_in: proposed, proposed_out: null,
      employee_id: baseShift.employee_id, schedule_id: baseShift.id,
    }]));
    mockReadShiftDetails.mockResolvedValue({ row: baseShift, session: null, requests: [], tasks: [], canManage: false });
    act(() => root.render(createElement(ShiftDetailsScreen)));
    await flush();
    click('Chấm công vào');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/attendance', params: { scheduleId: baseShift.id } });
  });

  it('keeps the shift timeline to three rows, formats overnight dates, and collapses secondary metrics', async () => {
    const overnight = {
      ...baseShift,
      work_date: '2026-12-01',
      scheduled_start_at: '2026-12-01T23:00:00+07:00',
      scheduled_end_at: '2026-12-02T05:00:00+07:00',
    };
    mockReadShiftDetails.mockResolvedValue({
      row: overnight,
      branch: 'Chi nhánh Trung tâm',
      employee: 'Nguyễn Văn A',
      session: { schedule_id: 'sched-1', state: 'COMPLETED', checked_in_at: '2026-12-01T23:10:00+07:00',
        checked_out_at: '2026-12-02T04:50:00+07:00', checkout_deadline_at: '2026-12-02T23:10:00+07:00' },
      requests: [],
      tasks: [],
      canManage: false,
      source: 'EXCHANGE',
    });

    act(() => root.render(createElement(ShiftDetailsScreen)));
    await flush();

    expect(host.textContent).toContain('23:00 · 01/12/2026');
    expect(host.textContent).toContain('05:00 · 02/12/2026');
    expect(host.textContent).toContain('23:10 · 01/12/2026');
    expect(host.textContent).toContain('04:50 · 02/12/2026');
    expect(host.textContent).toContain('Đã duyệt');
    expect(host.textContent).not.toContain('Nguồn phân ca');
    expect(host.textContent).not.toContain('Ca này chưa có công việc');

    click('Xem chi tiết');
    expect(host.textContent).toContain('Nguồn phân ca');
    click('Công việc của ca');
    expect(host.textContent).toContain('Ca này chưa có công việc');
  });

  it('shows compact work credits and three timestamp rows in the timesheet detail modal', () => {
    const [row] = buildTimesheet([baseShift], [{
      schedule_id: 'sched-1',
      state: 'COMPLETED',
      checked_in_at: '2026-12-08T08:00:00+07:00',
      checked_out_at: '2026-12-08T14:00:00+07:00',
    }], [{
      schedule_id: 'sched-1', kind: 'ADJUSTMENT', status: 'APPROVED', supplemental_type: 'OVERTIME',
      proposed_in: '2026-12-08T14:00:00+07:00', proposed_out: '2026-12-08T15:00:00+07:00',
    }]);
    act(() => root.render(createElement(TimesheetEntry, {
      row, now: mockNow.current, employee: 'Nguyễn Văn A', department: 'Bếp', table: false, personal: true,
    })));

    click('08/12 · Ca sáng');
    expect(document.body.textContent).toContain('Tổng giờ công');
    expect(document.body.textContent).toContain('6h 30p');
    expect(document.body.textContent).toContain('Công trong ca');
    expect(document.body.textContent).toContain('5h 30p');
    expect(document.body.textContent).toContain('Công bổ sung');
    expect(document.body.textContent).toContain('1h');
    for (const label of ['Theo lịch', 'Thực tế', 'Đã duyệt']) {
      expect(document.body.textContent?.split(label)).toHaveLength(2);
    }
    expect(document.body.textContent).not.toContain('Bộ phận');

    const detailsButton = [...document.body.querySelectorAll<HTMLElement>('button, [role="button"]')]
      .find(item => (item.getAttribute('aria-label') ?? item.textContent)?.includes('Xem chi tiết'));
    expect(detailsButton).toBeDefined();
    act(() => detailsButton?.click());
    expect(document.body.textContent).toContain('Bộ phận');
  });

  it('submits shift-specific requests with the selected shift populated', async () => {
    mockReadShiftDetails.mockResolvedValue({
      row: baseShift,
      branch: 'Chi nhánh Trung tâm',
      employee: 'Nguyễn Văn A',
      session: null,
      requests: [],
      tasks: [],
      canManage: false,
      source: undefined,
    });
    mockShiftRequestOptions.mockResolvedValue({
      departmentAssigned: true,
      employees: [{ id: 'emp-2', label: 'Trần Thị B' }],
      exchanges: [
        { id: 'sched-2', label: 'Lịch B', date: '2026-12-09', shiftId: 'shift-pm',
          shiftLabel: 'Ca tối · 15:00–21:00', employeeLabel: 'Trần Thị B' },
        { id: 'sched-3', label: 'Lịch C', date: '2026-12-10', shiftId: 'shift-pm',
          shiftLabel: 'Ca tối · 15:00–21:00', employeeLabel: 'Trần Thị C' },
      ],
      shifts: [{ id: 'shift-pm', label: 'Ca tối · 15:00–21:00' }],
    });
    mockSubmitRequest.mockResolvedValue(undefined);

    act(() => root.render(createElement(ShiftDetailsScreen)));
    await flush();

    click('Đổi ca');
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/shift-request/[id]/[kind]', params: { id: 'sched-1', kind: 'EXCHANGE' },
    });
    expect(host.textContent).not.toContain('Gửi yêu cầu');

    mockParams.kind = 'EXCHANGE';
    act(() => root.render(createElement(ShiftRequestScreen)));
    await flush();
    await flush();
    setInput('Ngày muốn đổi', '2026-12-09');
    click('Ca muốn đổi');
    click('Ca tối · 15:00–21:00');
    click('Nhân viên đổi ca');
    expect(host.textContent).not.toContain('Trần Thị C');
    click('Trần Thị B');
    click('Gửi yêu cầu');
    await flush();

    expect(mockSubmitRequest).toHaveBeenCalledWith('sched-1', 'EXCHANGE', 'Đề nghị đổi ca.', null, null,
      { schedule: 'sched-2' }, undefined);
    expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/shift-details/[id]', params: { id: 'sched-1', sent: '1' } });
  });

  it.each(['EXCHANGE', 'REPLACEMENT'])('blocks %s when the requester has no department', async kind => {
    mockParams.kind = kind;
    mockReadShiftDetails.mockResolvedValue({
      row: baseShift, branch: 'Chi nhánh Trung tâm', employee: 'Nguyễn Văn A',
      session: null, requests: [], tasks: [], canManage: false,
    });
    mockShiftRequestOptions.mockResolvedValue({ departmentAssigned: false, employees: [], exchanges: [], shifts: [] });

    act(() => root.render(createElement(ShiftRequestScreen)));
    await flush();
    await flush();

    expect(host.textContent).toContain('Cả hai nhân viên phải được phân bộ phận');
    expect(findButton('Gửi yêu cầu')?.getAttribute('aria-disabled')).toBe('true');
  });

  it('uses the eligible replacement list in the replacement picker', async () => {
    mockParams.kind = 'REPLACEMENT';
    mockReadShiftDetails.mockResolvedValue({
      row: baseShift, branch: 'Chi nhánh Trung tâm', employee: 'Nguyễn Văn A',
      session: null, requests: [], tasks: [], canManage: false,
    });
    mockShiftRequestOptions.mockResolvedValue({
      departmentAssigned: true,
      employees: [{ id: 'emp-2', label: 'Trần Thị B' }],
      leaveEmployees: [{ id: 'emp-3', label: 'Lê Thị C' }],
      exchanges: [], shifts: [],
    });
    mockSubmitRequest.mockResolvedValue(undefined);

    act(() => root.render(createElement(ShiftRequestScreen)));
    await flush();
    await flush();
    click('Nhân viên làm thay');
    expect(host.textContent).toContain('Trần Thị B');
    expect(host.textContent).not.toContain('Lê Thị C');
    click('Trần Thị B');
    click('Gửi yêu cầu');
    await flush();

    expect(mockSubmitRequest).toHaveBeenCalledWith('sched-1', 'REPLACEMENT', 'Đề nghị nhân viên làm thay ca.',
      null, null, { employee: 'emp-2' }, undefined);
  });

  it('lets manager assign, review tasks and approve pending shift requests', async () => {
    mockNow.current = Date.parse('2026-12-08T10:00:00+07:00');
    mockAuth.current = {
      session: { user: { id: 'mgr-1' } },
      profile: { id: 'mgr-1', role: 'MANAGER', full_name: 'Quản lý M' },
      loading: false,
    };
    mockReadShiftDetails.mockResolvedValue({
      row: baseShift,
      branch: 'Chi nhánh Trung tâm',
      employee: 'Nguyễn Văn A',
      session: { schedule_id: 'sched-1', state: 'OPEN', checked_in_at: '2026-12-08T08:00:00+07:00', checked_out_at: null, checkout_deadline_at: '2026-12-08T16:00:00+07:00' },
      requests: [{
        id: 'req-1',
        kind: 'EARLY',
        status: 'PENDING',
        reason: 'Có việc gia đình',
        proposed_in: null,
        proposed_out: '2026-12-08T13:00:00+07:00',
        created_at: '2026-12-08T09:30:00+07:00',
        decided_at: null,
        counterpart_id: null,
        counterpart_accepted: null,
        counterpart_name: null,
        counterpart_label: null,
        proposed_shift_label: null,
      }],
      tasks: [{ id: 'task-1', title: 'Lau quầy', completed_at: '2026-12-08T09:45:00+07:00', reviewed_at: null, review_note: null }],
      canManage: true,
      source: undefined,
    });
    mockSaveShiftTask.mockResolvedValue(undefined);
    mockDecideRequest.mockResolvedValue(undefined);

    act(() => root.render(createElement(ShiftDetailsScreen)));
    await flush();

    expect(host.textContent).toContain('Lau quầy');
    click('Xem xét');
    setInput('Nhận xét của quản lý', 'Đạt yêu cầu');
    click('Xác nhận hoàn thành');
    await flush();
    expect(mockSaveShiftTask).toHaveBeenCalledWith('sched-1', 'REVIEW', 'task-1', 'Đạt yêu cầu');

    setInput('Công việc cần giao', 'Vệ sinh máy pha');
    click('Giao công việc');
    await flush();
    expect(mockSaveShiftTask).toHaveBeenCalledWith('sched-1', 'ASSIGN', null, 'Vệ sinh máy pha');

    click('Duyệt');
    await flush();
    expect(mockDecideRequest).toHaveBeenCalledWith('req-1', true);
  });
});

function TestInbox() {
  const { id, role } = mockAuth.current.profile;
  const inbox = useInbox(id, role, true);
  return createElement(InboxContext.Provider, { value: inbox },
    createElement('output', null, inbox.unread), createElement(BusinessScreen, { screen: 'notifications' }));
}

describe('Phase 5 notifications and approvals', () => {
  it('keeps the admin queue independent of cleanup and distinguishes a failed read from zero pending', async () => {
    mockAuth.current.profile.role = 'ADMIN';
    mockListRequests.mockResolvedValue([]);
    mockEnrollmentRpc.mockResolvedValueOnce({ error: new Error('queue unavailable') })
      .mockImplementation(async name => name === 'admin_face_enrollment_cleanup_queue'
        ? { error: new Error('cleanup unavailable') } : { data: [], error: null });
    act(() => root.render(createElement(BusinessScreen, { screen: 'requests' })));
    await flush();
    expect(host.textContent).toContain('Đăng ký khuôn mặtThử lại');
    click('Đăng ký khuôn mặt');
    await flush();
    expect(host.textContent).toContain('Không tải được danh sách ảnh chờ dọn.');
    expect(host.textContent).toContain('Không có đăng ký khuôn mặt đang chờ duyệt.');
  });

  it.each(['EMPLOYEE', 'MANAGER', 'ADMIN'] as const)(
    'renders the standalone request center for %s without loading the notification inbox',
    async role => {
      mockAuth.current.profile.role = role;
      mockListRequests.mockResolvedValue([]);

      act(() => root.render(createElement(BusinessScreen, { screen: 'requests' })));
      await flush();

      expect(mockListRequests).toHaveBeenCalledWith(undefined, undefined);
      if (role === 'ADMIN') {
        expect(mockEnrollmentRpc).toHaveBeenCalledWith('admin_face_enrollment_queue');
        expect(host.textContent).toContain('Đăng ký khuôn mặt0 chờ duyệt');
      } else {
        expect(mockEnrollmentRpc).not.toHaveBeenCalled();
        expect(findButton('Đăng ký khuôn mặt')).toBeUndefined();
      }
      expect(host.textContent).toContain('Chưa có yêu cầu phù hợp.');
      expect(mockListNotifications).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['SHIFT_CHANGE', '/shift-details/[id]', { id: 'sched-1' }],
    ['SHIFT_REMINDER', '/shift-details/[id]', { id: 'sched-1' }],
    ['CHECKOUT_END', '/shift-details/[id]', { id: 'sched-1' }],
    ['CHECKOUT_DEADLINE', '/shift-details/[id]', { id: 'sched-1' }],
    ['CHECKOUT_MISSING', '/supplemental-attendance', { scheduleId: 'sched-1', checkout: '1' }],
    ['ATTENDANCE_CORRECTION', '/shift-details/[id]', { id: 'fix', correction: '1' }],
  ] as const)('marks %s read and opens its destination', async (type, pathname, params) => {
    mockListRequests.mockResolvedValue([]);
    mockListNotifications.mockResolvedValue([{ type, id: 'event', title: 'Thông báo ca', scheduleId: 'sched-1',
      body: 'Nội dung', at: mockNow.current, correctionId: 'fix', read: false }]);
    act(() => root.render(createElement(TestInbox)));
    await flush();
    expect(host.querySelector('output')?.textContent).toBe('1');
    click('Thông báo ca');
    await flush();
    expect(mockMarkNotificationsRead).toHaveBeenCalledWith('emp-1', ['event']);
    expect(host.querySelector('output')?.textContent).toBe('0');
    expect(router.push).toHaveBeenCalledWith({ pathname, params });
  });

  it('groups by local day and marks the entire admin inbox across tabs and types', async () => {
    mockAuth.current.profile.role = 'ADMIN';
    mockListRequests.mockResolvedValue([{ id: 'a', status: 'REJECTED', kind: 'LEAVE', employee_id: 'other',
      created_at: '2026-12-06T17:01:00Z', counterpart_id: null, reason: 'Thông tin riêng' }]);
    mockListNotifications.mockResolvedValue([
      { id: 'old', type: 'SHIFT_CHANGE', title: 'Tin cũ', body: 'Đã xem', at: mockNow.current - 172800000, read: true },
      { id: 'new', type: 'SHIFT_CHANGE', title: 'Tin mới', body: 'Chưa xem', at: mockNow.current, read: false },
    ]);
    act(() => root.render(createElement(TestInbox)));
    await flush();
    expect(host.textContent).toMatch(/Hôm nay.*Tin mới.*Hôm qua.*Đã từ chối.*06\/12\/2026.*Tin cũ/);
    expect(host.textContent).not.toContain('Thông tin riêng');
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(host.querySelector('output')?.textContent).toBe('2');
    act(() => host.querySelectorAll<HTMLElement>('[role="tab"]')[1].click());
    expect(host.textContent).not.toContain('Tin cũ');
    click('Đánh dấu tất cả đã đọc');
    await flush();
    expect(mockMarkNotificationsRead).toHaveBeenCalledWith('emp-1', ['new']);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('hrm-notifications-seen:emp-1', '["a:REJECTED::"]');
    expect(host.querySelector('output')?.textContent).toBe('0');
    expect(host.textContent).toContain('Không có thông báo chưa đọc.');
  });

  it('retries failed loads and keeps unread items when read persistence fails', async () => {
    mockListRequests.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
    mockListNotifications.mockResolvedValue([{ type: 'SHIFT_CHANGE', id: 'a', title: 'Lịch mới', body: 'Ca', at: mockNow.current }]);
    mockMarkNotificationsRead.mockRejectedValueOnce(new Error('storage'));
    act(() => root.render(createElement(TestInbox)));
    await flush();
    expect(host.textContent).toContain('Không tải được thông báo');
    click('Làm mới');
    await flush();
    click('Lịch mới');
    await flush();
    expect(host.textContent).toContain('Không lưu được');
    expect(host.querySelector('output')?.textContent).toBe('1');
  });

  it('opens the specific announcement from the notification center', async () => {
    mockListRequests.mockResolvedValue([]);
    mockListNotifications.mockResolvedValue([{
      id: 'announcement:news-1', announcementId: 'news-1', type: 'INTERNAL_ANNOUNCEMENT',
      title: 'Bảng tin nội bộ mới', body: 'Hướng dẫn cuối ca', at: mockNow.current, read: false,
    }]);
    act(() => root.render(createElement(TestInbox)));
    await flush();
    click('Bảng tin nội bộ mới');
    await flush();
    expect(mockMarkNotificationsRead).toHaveBeenCalledWith('emp-1', ['announcement:news-1']);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/newsfeed/[id]', params: { id: 'news-1' } });
  });
  it('submits a supplemental request without looking up or displaying a personal shift', async () => {
    mockParams.date = '2026-12-07';
    mockSupplementalBranches.mockResolvedValue([{ id: 'branch-1', label: 'Chi nhánh 1' }]);
    mockSubmitSupplementalRequest.mockResolvedValue('supp-new');
    act(() => root.render(createElement(SupplementalAttendanceScreen)));
    await flush();
    expect(host.textContent).not.toMatch(/Chọn ca làm việc|Ca làm cá nhân/);
    click('Chi nhánh');
    click('Chi nhánh 1');
    setInput('Giờ vào thực tế', '08:00');
    setInput('Giờ ra thực tế', '12:30');
    setInput('Lý do bổ sung chấm công', 'Thiết bị bị hỏng');
    expect(host.textContent).toContain('4 giờ 30 phút');
    click('Gửi yêu cầu');
    await flush();
    expect(mockListSchedules).not.toHaveBeenCalled();
    expect(mockSubmitSupplementalRequest).toHaveBeenCalledWith(expect.objectContaining({
      type: 'CORRECTION', date: '2026-12-07', schedule: null, branch: 'branch-1',
      start: '2026-12-07T08:00:00+07:00', end: '2026-12-07T12:30:00+07:00',
    }));
  });

  it('shows the original attendance and sends the manager decision note for a supplemental request', async () => {
    mockAuth.current = {
      session: { user: { id: 'mgr-1' } },
      profile: { id: 'mgr-1', role: 'MANAGER', full_name: 'Quản lý M' },
      loading: false,
    };
    mockManagementBranches.mockResolvedValue([{ id: 'branch-1', name: 'Chi nhánh 1', is_active: true }]);
    mockListRequests.mockResolvedValue([{
      id: 'supp-1', schedule_id: 'sched-1', employee_id: 'emp-1', branch_id: 'branch-1',
      kind: 'ADJUSTMENT', supplemental_type: 'MISSING_OUT', requester_role: 'EMPLOYEE', status: 'PENDING',
      created_at: '2026-12-08T15:00:00+07:00', counterpart_id: null, counterpart_accepted: null,
      work_date: '2026-12-08', schedule_label: 'Ca sáng · 08:00–14:00', reason: 'Hết pin',
      original_in: '2026-12-08T08:05:00+07:00', original_out: null,
      proposed_in: '2026-12-08T08:05:00+07:00', proposed_out: '2026-12-08T14:00:00+07:00',
    }]);
    mockDecideRequest.mockResolvedValue(undefined);
    act(() => root.render(createElement(BusinessScreen, { screen: 'requests', detailId: 'supp-1' })));
    await flush();
    expect(host.textContent).toContain('Bổ sung giờ ra');
    expect(host.textContent).toContain('Giờ gốc');
    expect(host.textContent).toContain('Giờ đề xuất');
    setInput('Ghi chú xử lý', 'Đã đối chiếu lịch');
    click('Phê duyệt');
    await flush();
    expect(mockDecideRequest).toHaveBeenCalledWith('supp-1', true, 'Đã đối chiếu lịch');
  });

  it('requires the reviewer to select an ambiguous schedule before approval', async () => {
    mockAuth.current = {
      session: { user: { id: 'mgr-1' } },
      profile: { id: 'mgr-1', role: 'MANAGER', full_name: 'Quản lý M' }, loading: false,
    };
    mockManagementBranches.mockResolvedValue([{ id: 'branch-1' }]);
    mockListRequests.mockResolvedValue([{
      id: 'supp-2', schedule_id: null, employee_id: 'emp-1', branch_id: 'branch-1',
      kind: 'ADJUSTMENT', supplemental_type: 'CORRECTION', requester_role: 'EMPLOYEE', status: 'PENDING',
      created_at: '2026-12-08T15:00:00+07:00', counterpart_id: null, work_date: '2026-12-08',
      schedule_candidates: [
        { id: 'early', label: 'Ca đầu', start: baseShift.scheduled_start_at, end: baseShift.scheduled_end_at },
        { id: 'late', label: 'Ca sau', start: '2026-12-08T15:00:00+07:00', end: '2026-12-08T18:00:00+07:00' },
      ],
    }]);
    act(() => root.render(createElement(BusinessScreen, { screen: 'requests', detailId: 'supp-2' })));
    await flush();
    expect(findButton('Phê duyệt')?.getAttribute('aria-disabled')).toBe('true');
    click('Ca xác nhận khi duyệt');
    click('Ca sau');
    click('Phê duyệt');
    await flush();
    expect(mockDecideRequest).toHaveBeenCalledWith('supp-2', true, '', 'late');
  });

  it('allows counterpart employee to accept exchange and notifies manager only after acceptance', async () => {
    const pendingCounterpart = {
      id: 'req-ex',
      schedule_id: 'sched-1',
      employee_id: 'emp-1',
      branch_id: 'branch-1',
      kind: 'EXCHANGE' as const,
      reason: 'Đổi ca cuối tuần',
      proposed_in: null,
      proposed_out: null,
      created_at: '2026-12-07T00:00:00Z',
      decided_at: null,
      status: 'PENDING' as const,
      counterpart_id: 'emp-2',
      counterpart_accepted: null,
      schedule_label: 'Ca sáng · 08/12/2026',
      counterpart_label: 'Ca tối · 09/12/2026',
      proposed_shift_label: null,
      requester_name: 'Nguyễn Văn A',
      counterpart_name: 'Trần Thị B',
      schedule: { work_date: '2026-12-08', shift_name_snapshot: 'Ca sáng' },
    };

    mockAuth.current = {
      session: { user: { id: 'emp-2' } },
      profile: { id: 'emp-2', role: 'EMPLOYEE', full_name: 'Trần Thị B' },
      loading: false,
    };
    mockListRequests.mockResolvedValue([pendingCounterpart]);
    mockRespondToRequest.mockResolvedValue(undefined);

    act(() => root.render(createElement(TestInbox)));
    await flush();
    expect(host.textContent).toContain('Chờ nhân viên đồng ý');
    expect(host.textContent).not.toContain(pendingCounterpart.reason);
    click('Chờ nhân viên đồng ý');
    await flush();
    expect(router.push).toHaveBeenCalledWith({ pathname: '/request-details/[id]', params: { id: 'req-ex' } });
    act(() => root.render(createElement(BusinessScreen, { screen: 'requests', detailId: 'req-ex' })));
    await flush();
    click('Đồng ý');
    await flush();
    expect(mockRespondToRequest).toHaveBeenCalledWith('req-ex', true);

    mockAuth.current = {
      session: { user: { id: 'mgr-1' } },
      profile: { id: 'mgr-1', role: 'MANAGER', full_name: 'Quản lý M' },
      loading: false,
    };
    mockManagementBranches.mockResolvedValue([{ id: 'branch-1', name: 'Chi nhánh 1', is_active: true }]);
    mockListRequests.mockResolvedValue([pendingCounterpart]);

    act(() => root.render(createElement(TestInbox)));
    await flush();
    expect(host.textContent).toContain('Chưa có thông báo.');

    mockListRequests.mockResolvedValue([{ ...pendingCounterpart, counterpart_accepted: true }]);
    mockDecideRequest.mockResolvedValue(undefined);
    click('Làm mới');
    await flush();
    expect(host.textContent).toContain('Chờ quản lý duyệt');
    click('Chờ quản lý duyệt');
    await flush();
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/request-details/[id]', params: { id: 'req-ex' } });
    act(() => root.render(createElement(BusinessScreen, { screen: 'requests', detailId: 'req-ex' })));
    await flush();
    click('Phê duyệt');
    await flush();
    expect(mockDecideRequest).toHaveBeenCalledWith('req-ex', true);
  });
});
