import { act, createElement, Fragment, type ReactNode } from 'react';
import type { WorkSchedule } from '@/src/phase3/types';
import { buildTimesheet, summarizeTimesheet } from '@/src/phase5/timesheet';
import { monthlyGroups } from '@/src/phase5/monthlyAttendance';
import { Daily, MonthlyAttendanceTable, MonthlyStats } from '@/src/phase5/MonthlyAttendanceTable';
import { monthLayout } from '@/src/phase5/MonthlyUI';
import { PersonalHeader, phone } from '@/src/phase5/PersonalMobile';
import { MonthPicker } from '@/src/phase5/TimesheetDashboard';
import { PersonalReview, PersonalSummary, ReviewActions } from '@/src/phase5/ReviewControls';
import { TimesheetClosingToolbar } from '@/src/phase5/TimesheetClosingToolbar';
import { progress, reviewRoute, type Review } from '@/src/phase5/reconciliation';

jest.mock('expo-router', () => ({ router: {} }));
jest.mock('@/src/phase5/RequestImageField', () => ({}));
jest.mock('@/src/phase5/requestAttachments', () => ({}));
jest.mock('@/src/phase5/RequestPicker', () => ({ RequestPicker: () => null }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'div' }));
jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/src/phase5/timesheetClosing', () => ({}));
jest.mock('@/src/payroll/service', () => ({}));
jest.mock('@/src/phase4/history', () => ({ currentAttendanceMonth: () => '2026-12' }));
const mockReview = { period: { closed: false }, issues: [] as { kind: string; record_id: string; work_date: string }[], locked: false };
jest.mock('@/src/phase3/hooks', () => ({
  useFocusedScheduleData: () => ({ data: mockReview }), useScheduleClock: () => Date.parse('2027-01-01'),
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

const now = Date.parse('2027-01-01');
const labels = { branches: new Map(), employees: new Map([['emp-1', 'An'], ['emp-2', 'Bình']]),
  employeeCodes: new Map([['emp-1', 'NV02'], ['emp-2', 'NV01']]) };
const shifts = Array.from({ length: 6 }, (_, i) => ({ ...baseShift, id: String(i), shift_name_snapshot: 'Ca ' + i,
  work_date: '2026-12-0' + (i + 1) }));
const rows = buildTimesheet([...shifts, { ...baseShift, employee_id: 'emp-2' }], [{
  schedule_id: baseShift.id, state: 'COMPLETED', checked_in_at: baseShift.scheduled_start_at, checked_out_at: baseShift.scheduled_end_at,
}], [{ schedule_id: baseShift.id, kind: 'ADJUSTMENT', status: 'APPROVED', supplemental_type: 'OVERTIME',
  proposed_in: baseShift.scheduled_end_at, proposed_out: '2026-12-08T15:00:00+07:00' }]);
const people = monthlyGroups(rows, labels, now);
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

function click(label: string) {
  const target = [...host.querySelectorAll<HTMLElement>('[role="button"],button')].find(el =>
    el.getAttribute('aria-label') === label || el.textContent?.includes(label));
  expect(target).toBeDefined();
  act(() => target?.click());
}

it('preserves credits including OT once and sorts by code then newest day', () => {
  expect(people.map(p => p.name)).toEqual(['Bình', 'An']);
  expect(people[0].totals.overtime).toBe(60);
  for (const p of people) {
    expect(p.totals).toEqual(summarizeTimesheet(rows.filter(row => row.schedule.employee_id === p.id), now));
  }
  expect(people.reduce((sum, p) => sum + p.totals.credited, 0)).toBe(summarizeTimesheet(rows, now).credited);
  expect(people[1].shifts.map(row => row.schedule.id)).toEqual(['5', '4', '3', '2', '1', '0']);
});

it.each([true, false])('opens one employee, limits shifts and filters pending rows (table=%s)', table => {
  const show = jest.fn();
  const toggle = jest.fn();
  const render = (pending: boolean) => act(() => root.render(createElement(Fragment, null,
    createElement(MonthlyStats, { people, wide: table, pending, toggle }),
    createElement(MonthlyAttendanceTable, { people, table, pending, now, uid: 'admin',
      renderShift: (row, trigger) => createElement(Fragment, { key: row.schedule.id }, trigger(show)) }))));
  render(false);
  expect(host.textContent).not.toContain('Chi tiết theo ngày');
  click('An');
  expect(host.textContent).toContain('Ca 5');
  expect(host.textContent).not.toContain('Ca 0');
  click('Xem tất cả các ca');
  click('Ca 0');
  expect(show).toHaveBeenCalledTimes(1);
  click('Thu gọn');
  expect(host.textContent).not.toContain('Ca 0');
  click('Bình');
  expect(host.textContent).not.toContain('Ca 5');
  expect(host.textContent).toContain('Ca sáng');
  click('Bình');
  expect(host.textContent).not.toContain('Chi tiết theo ngày');
  click('Cần xử lý');
  expect(toggle).toHaveBeenCalled();
  render(true);
  expect(host.textContent).not.toContain('Bình');
  expect(host.textContent).toContain('An');
});

const review: Review = { id: 'id', branch: 'branch', name: 'A', month: '2026-12-01', closed: false,
  deadline: new Date(now + 1000).toISOString(), members: people.map(p => ({
    employee: p.id, revision: 1, confirmed: new Date(now).toISOString(), pending: false, extend: false,
  })) };

it.each([360, 390, 768, 1440])('renders personal shifts directly and adapts the management view at %i px', width => {
  host.style.width = width + 'px';
  const { wide } = monthLayout(width, true);
  const manager = monthLayout(width, false);
  expect(manager.fourColumns).toBe(width >= 768);
  expect(manager.wide).toBe(width === 1440);
  const person = people[1];
  const show = jest.fn();
  act(() => root.render(createElement(Fragment, null,
    createElement(PersonalSummary, { rows: person.shifts, now, wide }),
    createElement(Daily, { personal: true, rows: person.shifts, table: wide, pending: false, now,
      renderShift: (row, trigger) => createElement(Fragment, { key: row.schedule.id }, trigger(show)) }))));
  expect(host.textContent).toContain('Tạm tính');
  expect(host.textContent).not.toContain('Xác nhận công');
  expect(host.textContent).not.toContain(person.code);
  expect(host.textContent?.includes('Giờ vào')).toBe(width >= 768);
  expect(host.textContent).not.toContain('Ca 0');
  click('Xem tất cả 6 ca');
  click('Ca 0');
  expect(show).toHaveBeenCalledTimes(1);
  click('Thu gọn');
  expect(host.textContent).not.toContain('Ca 0');
  act(() => root.render(createElement(MonthlyAttendanceTable, {
    people, pending: false, table: manager.wide, uid: 'admin', now, renderShift: () => null,
  })));
  expect(host.textContent?.includes('Đi muộn')).toBe(manager.wide);
  expect(host.textContent).toContain('NV02');
});

it('renders one progress bar, handles empty periods and filters confirmations', () => {
  const select = jest.fn();
  const render = (members: Review['members']) => act(() => root.render(createElement(ReviewActions, {
    review: { ...review, members }, now, branch: review.branch, month: '2026-12', name: 'A', count: members.length,
    admin: true, canSend: true, filter: '', select, refresh: async () => true, mobile: false, history: jest.fn(),
  })));
  render([]);
  expect(host.textContent).toContain('0%');
  expect(host.textContent).not.toMatch(/NaN|Infinity/);
  render([review.members[0], { ...review.members[1], confirmed: null }]);
  expect(host.querySelectorAll('[role="progressbar"]')).toHaveLength(1);
  expect(host.textContent).toContain('50%');
  click('1/2 đã xác nhận');
  expect(select).toHaveBeenCalledWith('confirmed');
  click('Chờ 1 nhân viên');
  expect(select).toHaveBeenCalledWith('waiting');
});

it('shows Vietnam time and allows short deadlines only on open reviews', () => {
  const render = (closed: boolean) => act(() => root.render(createElement(ReviewActions, {
    review: { ...review, closed, deadline: '2027-01-01T18:15:00Z' }, now, branch: review.branch, month: '2026-12',
    name: 'A', count: 2, admin: true, canSend: true, filter: '', select: jest.fn(), refresh: async () => true,
    mobile: false, history: jest.fn(),
  })));
  render(true);
  expect(host.textContent).not.toContain('Chỉnh thời hạn');
  render(false);
  click('Chỉnh thời hạn');
  expect(document.body.textContent).toContain('Thời hạn hiện tại (Việt Nam) · 01:15 · 02/01/2027');
  for (const minute of [1, 2]) {
    const button = [...document.body.querySelectorAll<HTMLElement>('[role="button"],button')]
      .find(el => el.textContent?.includes(`Sau ${minute} phút`));
    act(() => button!.click());
    expect(document.body.textContent).toContain(`Hạn mới · 01/01/2027 07:0${minute}`);
  }
});

it('displays personal confirmation and deadline actions without repeating the branch', () => {
  const render = (confirmed: string | null, time = now, source?: 'SYSTEM') => act(() => root.render(createElement(PersonalReview, {
    review: { ...review, members: [{ ...review.members[0], confirmed, source }] }, rows: people[0].shifts,
    uid: people[0].id, wide: false, now: time, refresh: async () => true,
  })));
  render(null);
  expect(host.textContent).toContain('Nếu bạn không phản hồi trước thời hạn, hệ thống sẽ tự động xác nhận bảng công.');
  expect(host.textContent).toContain('Xác nhận công');
  expect(host.textContent).toContain('Hạn phản hồi');
  render(review.members[0].confirmed);
  expect(host.textContent).toContain('Nhân viên xác nhận lúc');
  expect(host.textContent).not.toContain('Phản hồi sai sót');
  render(review.members[0].confirmed, now + 2000, 'SYSTEM');
  expect(host.textContent).toContain('Tự động xác nhận');
  expect(host.textContent).toContain('Hệ thống tự xác nhận lúc');
  expect(host.textContent).not.toContain('Nhân viên xác nhận lúc');
  render(null, now + 2000);
  expect(host.textContent).not.toContain('Xác nhận công');
});

it.each([360, 390, 414])('personal mobile layout at %i px', width => {
  host.style.width = width + 'px';
  const show = jest.fn();
  const move = jest.fn();
  const reload = jest.fn();
  const person = people[1];
  act(() => root.render(createElement(Fragment, null,
    createElement(PersonalHeader, { back: jest.fn(), reload, loading: false }),
    createElement(MonthPicker, { compact: true, month: '2026-12', years: ['2026'], latest: '2026-12', move, select: jest.fn() }),
    createElement(PersonalSummary, { mobile: true, rows: person.shifts, now, wide: false,
      review: { ...review, members: [review.members[1]] } }),
    createElement(Daily, { mobile: true, personal: true, table: false, pending: false, rows: person.shifts, now,
      renderShift: (row, trigger) => createElement(Fragment, { key: row.schedule.id }, trigger(show)) }))));
  const inner = width - 2 * (phone.page.paddingHorizontal + phone.list.paddingHorizontal);
  const shiftSpace = inner * 0.65 - phone.date.width - phone.shift.gap * 3 - 15 - phone.shiftName.paddingLeft;
  expect(shiftSpace).toBeGreaterThanOrEqual(96);
  expect(width - 2 * phone.page.paddingHorizontal).toBeGreaterThanOrEqual(4 * phone.icon.width + 100 + 36);
  expect(host.textContent).toContain('Đã xác nhận');
  expect(host.textContent).toContain('Nhân viên xác nhận lúc');
  click('Làm mới');
  click('Tháng trước');
  expect(reload).toHaveBeenCalledTimes(1);
  expect(move).toHaveBeenCalledWith(-1);
  click('Xem tất cả 6 ca');
  click('Ca 0');
  expect(show).toHaveBeenCalledTimes(1);
  click('Thu gọn');
  expect(host.textContent).not.toContain('Ca 0');
});

it('routes review notices to the personal branch and calendar month', () => {
  expect(reviewRoute('2026-12-01', 'my-branch')).toEqual({
    pathname: '/timesheet', params: { month: '2026-12', branch: 'my-branch' },
  });
});

it('keeps feedback and post-deadline edits blocking expiry, without auto-confirming', () => {
  const changed = { ...review.members[0], revision: 2, confirmed: null };
  const period = { ...review, members: [changed, review.members[1]] };
  expect(progress(period, now)).toMatchObject({ confirmed: 1, waiting: 1, allowed: false });
  expect(progress(period, now).byId.get(changed.employee)).toBe('changed');
  expect(progress(period, now + 1000)).toMatchObject({ confirmed: 1, waiting: 1, allowed: false });
  const auto = { ...changed, confirmed: new Date(now + 1000).toISOString(), source: 'SYSTEM' as const, confirmedRevision: 2 };
  const result = progress({ ...period, members: [auto, review.members[1]] }, now + 1000);
  expect(result).toMatchObject({ confirmed: 2, automatic: 1, waiting: 0, allowed: true });
  expect(result.byId.get(auto.employee)).toBe('automatic');
  expect(progress({ ...period, members: [{ ...auto, revision: 3 }] }, now + 1000).allowed).toBe(false);
  expect(progress({ ...period, members: [{ ...changed, pending: true }] }, now + 1000).allowed).toBe(false);
  expect(progress({ ...period, members: [{ ...changed, extend: true }] }, now + 1000).allowed).toBe(false);
});

it('offers a single closing action based on period, issues, access and payroll lock', () => {
  const handleIssues = jest.fn();
  const render = (month: string, admin = true, sent = true) => act(() => root.render(createElement(TimesheetClosingToolbar, {
    serverNow: now, reconciliation: sent ? review : undefined, filter: '', select: jest.fn(),
    month, branch: 'branch', branchName: 'A', admin, rows, events: [], ready: true, canCloseMonth: month < '2026-12',
    refresh: async () => true, handleIssues,
  })));
  render('2026-12', true, false);
  expect(host.textContent).toContain('Gửi đối chiếu');
  expect(host.textContent).not.toContain('Chốt công sớm');
  render('2026-12', false, false);
  expect(host.textContent).not.toContain('Gửi đối chiếu');
  render('2026-12');
  expect(host.textContent).toContain('Chốt công sớm');
  expect(host.textContent).not.toContain('Chốt bảng công');
  render('2026-11');
  expect(host.textContent).toContain('Chốt bảng công');
  render('2026-11', false);
  expect(host.textContent).not.toContain('Chốt bảng công');
  mockReview.issues = [{ kind: 'MISSING', record_id: '1', work_date: '2026-12-02' }];
  render('2026-12');
  click('Xử lý công');
  expect(handleIssues).toHaveBeenCalled();
  mockReview.issues = [];
  mockReview.period.closed = true;
  render('2026-12');
  expect(host.textContent).toContain('Mở khóa');
  mockReview.locked = true;
  render('2026-12');
  expect(host.textContent).not.toContain('Mở khóa');
  expect(host.textContent).toContain('Đã khóa do bảng lương');
});
