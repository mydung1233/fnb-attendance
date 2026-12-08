import { act, createElement, type ReactNode } from 'react';
import type { AppRole } from '@/src/auth/rbac';
import { AttendanceScreen } from '@/src/phase4/AttendanceScreen';
import { AttendanceDemoScreen } from '@/src/phase4/AttendanceDemoScreen';
import { GpsVerification } from '@/src/phase4/AttendanceVerification';
import { FaceVerification } from '@/src/phase4/FaceVerification';

const mockAuth = { role: 'EMPLOYEE' as AppRole, profileId: 'user' };
const mockRead = jest.fn();
const mockAcquire = jest.fn();
const mockFaceVerify = jest.fn();
const mockIssueLiveness = jest.fn();
const mockPublicIpv4 = jest.fn();
const mockSubmitAttendance = jest.fn();
jest.mock('@/src/auth/SessionProvider', () => ({
  useSession: () => ({
    session: { user: { id: 'user' }, access_token: 'test-token' },
    profile: { id: mockAuth.profileId, role: mockAuth.role },
    loading: false,
  }),
}));
jest.mock('@/src/phase4/checkInService', () => ({ readCheckInScreen: (...args: unknown[]) => mockRead(...args) }));
jest.mock('@/src/phase4/location', () => ({ acquireForegroundGps: (...args: unknown[]) => mockAcquire(...args) }));
jest.mock('@/src/services/network.service', () => ({
  getCurrentPublicIpv4: (...args: unknown[]) => mockPublicIpv4(...args),
  getWifiConnectionStatus: jest.fn(async () => ({ isWifi: true })),
  readPublicIpv4: jest.fn(async () => '8.8.8.8'),
}));
jest.mock('@/src/hrm/UI', () => ({ Icon: () => null }));
jest.mock('@/src/components/branches/BranchMap', () => ({ BranchMap: () => null }));
jest.mock('@/src/phase4/verificationService', () => ({ verifyAttendanceGps: jest.fn() }));
jest.mock('@/src/phase4/enrollmentService', () => ({
  livenessEndpoint: () => 'https://demo.example.test/face-liveness',
  mvpAttendanceEndpoint: () => 'https://demo.example.test/attendance-mvp',
  issueLiveness: (...args: unknown[]) => mockIssueLiveness(...args),
  submitLiveness: (...args: unknown[]) => mockFaceVerify(...args),
  submitMvpAttendance: (...args: unknown[]) => mockSubmitAttendance(...args),
  EnrollmentError: Error,
}));
jest.mock('@/src/phase4/FaceCamera', () => ({
  FaceCamera: ({ onFrame }: { onFrame: (uri: string) => void }) =>
    jest.requireActual('react').createElement('button', { onClick: () => onFrame('file:///capture.jpg') }, 'Camera test'),
}));
jest.mock('@/src/phase4/CameraPreview', () => ({ discardCameraPicture: jest.fn() }));
jest.mock('@/src/phase3/hooks', () => ({
  useScheduleClock: () => Date.parse('2027-01-01T01:00:00+07:00'),
  useFocusedScheduleData: () => ({
    data: { date: '2027-01-01', choices: [], scope: { employee: null, assignments: [] } },
    loading: false, refresh: jest.fn(),
  }),
}));
jest.mock('expo-router', () => ({ useFocusEffect: jest.fn(), useLocalSearchParams: () => ({}), router: {} }));
jest.mock('@/src/components/scheduling/ScheduleHeader', () => ({
  ScheduleHeader: ({ title }: { title: string }) => jest.requireActual('react').createElement('h1', null, title),
}));
jest.mock('@/src/components/scheduling/Workspace', () => ({
  Action: ({ children, disabled, onPress }: { children: string; disabled?: boolean; onPress: () => void }) =>
    jest.requireActual('react').createElement('button', { disabled, onClick: onPress }, children),
  Choices: () => null,
  Feedback: () => null,
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: ReactNode }) => children }));
jest.mock('react-native', () => {
  const { createElement: create } = jest.requireActual<typeof import('react')>('react');
  return {
    Platform: { OS: 'ios' },
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    Pressable: ({ children, disabled, onPress }: { children?: ReactNode; disabled?: boolean; onPress?: () => void }) =>
      create('button', { disabled, onClick: onPress }, children),
    View: ({ children }: { children?: ReactNode }) => create('div', null, children),
    ScrollView: ({ children }: { children?: ReactNode }) => create('main', null, children),
    Text: ({ children }: { children?: ReactNode }) => create('span', null, children),
    StyleSheet: { create: (styles: object) => styles },
  };
});

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (node: ReactNode) => string;
}>('react-dom/server');

beforeEach(() => {
  mockAuth.role = 'EMPLOYEE';
  mockAuth.profileId = 'user';
});

it.each(['EMPLOYEE', 'MANAGER'] as const)('renders one disabled attendance action without a schedule for %s', (role) => {
  mockAuth.role = role;
  const html = renderToStaticMarkup(createElement(AttendanceScreen));
  expect(html).toContain('Public IPv4');
  expect(html).toContain('Chưa kiểm tra');
  expect(html).toContain('Chưa có ca làm cá nhân để chấm công.');
  expect(html).toContain('<button disabled=""><span>Đồng ý và chấm công vào</span></button>');
  expect(html).not.toContain('Đồng ý và chấm công ra');
});

it.each([false, true])('collects challenge frames and retries on failure (MVP=%s)', async (mvp) => {
  const { JSDOM } = jest.requireActual<{ JSDOM: new (html: string) => { window: Window } }>('jsdom');
  const { window } = new JSDOM('<div id="app"></div>');
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = jest.requireActual<{ createRoot: (node: HTMLElement) => {
    render: (node: ReactNode) => void; unmount: () => void;
  } }>('react-dom/client');
  const host = window.document.getElementById('app')!;
  const root = createRoot(host);
  const button = (label: string) => Array.from(host.querySelectorAll('button')).find((element) => element.textContent === label)!;
  mockIssueLiveness.mockResolvedValue({ id: 'challenge', poses: ['STRAIGHT', 'LEFT', 'STRAIGHT', 'RIGHT', 'STRAIGHT'], expiresIn: 90 });
  mockFaceVerify.mockRejectedValueOnce(new Error('mock network failure')).mockResolvedValueOnce(undefined);
  const sample = { latitude: 10, longitude: 106, accuracy: 10, timestamp: 1000 };
  if (mvp) {
    mockAcquire.mockResolvedValueOnce({ sample });
    mockPublicIpv4.mockResolvedValueOnce('8.8.8.8');
  }
  const refresh = jest.fn();
  const capture = async () => {
    await act(async () => button(mvp ? 'Đồng ý và chấm công vào' : 'Đồng ý và xác minh vào ca').click());
    expect(host.textContent).toContain('1/5');
    for (let i = 0; i < 5; i++) await act(async () => button('Camera test').click());
  };
  try {
    await act(async () => root.render(createElement(FaceVerification, { scheduleId: 'schedule', mvp, onAttendance: refresh })));
    await capture();
    expect(host.textContent).toContain('Vui lòng thử lại');
    expect(mockSubmitAttendance).not.toHaveBeenCalled();
    await capture();
    expect(host.textContent).toContain(mvp ? 'Đã ghi chấm công vào.' : 'Khuôn mặt khớp và đã hoàn thành thử thách chuyển động.');
    const endpoint = mvp ? 'https://demo.example.test/attendance-mvp' : 'https://demo.example.test/face-liveness';
    expect(mockFaceVerify).toHaveBeenLastCalledWith(
      endpoint, 'schedule', 'CHECK_IN', 'challenge', 'test-token',
      expect.any(AbortSignal), Array(5).fill('file:///capture.jpg'),
    );
    if (mvp) {
      expect(mockSubmitAttendance).toHaveBeenCalledWith(endpoint, 'schedule', 'CHECK_IN', 'challenge',
        'test-token', expect.any(AbortSignal), sample, '8.8.8.8');
      expect(refresh).toHaveBeenCalledTimes(1);
    }
  } finally {
    await act(async () => root.unmount());
    mockAcquire.mockClear();
  }
});

it('blocks ADMIN and a profile from a different account from self-attendance', () => {
  mockAuth.role = 'ADMIN';
  expect(renderToStaticMarkup(createElement(AttendanceScreen))).toContain('Không có quyền truy cập.');
  expect(renderToStaticMarkup(createElement(AttendanceDemoScreen))).not.toContain('CHẾ ĐỘ MÔ PHỎNG');
  mockAuth.role = 'MANAGER';
  mockAuth.profileId = 'other';
  expect(renderToStaticMarkup(createElement(AttendanceScreen))).not.toContain('Chấm công vào');
});

it('renders an independent demo with no attendance read or device acquisition', () => {
  const html = renderToStaticMarkup(createElement(AttendanceDemoScreen));
  expect(html).toContain('CHẾ ĐỘ MÔ PHỎNG');
  expect(html).toContain('Chi nhánh mẫu');
  expect(html).toContain('<button disabled="">Ghi chấm công vào mô phỏng</button>');
  expect(html).not.toContain('Lấy vị trí GPS');
  expect(mockRead).not.toHaveBeenCalled();
  expect(mockAcquire).not.toHaveBeenCalled();
});

it('supports cancellation and retry, then uses the acquisition clock instead of a stale screen tick', async () => {
  const { JSDOM } = jest.requireActual<{ JSDOM: new (html: string) => { window: Window } }>('jsdom');
  const { window } = new JSDOM('<div id="app"></div>');
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = jest.requireActual<{ createRoot: (node: HTMLElement) => {
    render: (node: ReactNode) => void; unmount: () => void;
  } }>('react-dom/client');
  const host = window.document.getElementById('app')!;
  const root = createRoot(host);
  const click = (label: string) => Array.from(host.querySelectorAll('button'))
    .find((button) => button.textContent === label)!.click();
  let signal: AbortSignal | undefined;
  let complete: (result: { error: string }) => void = () => undefined;
  mockAcquire.mockImplementationOnce((value: AbortSignal) => {
    signal = value;
    return new Promise((resolve) => { complete = resolve; });
  }).mockResolvedValueOnce({ error: 'GPS_PERMISSION_DENIED' })
    .mockImplementationOnce(async () => ({
      sample: { latitude: 10, longitude: 106, accuracy: 10, timestamp: Date.now() },
    }));
  try {
    await act(async () => root.render(createElement(GpsVerification, {
      scheduleId: 'schedule', now: Date.now() - 60_000,
      branch: { id: 'branch', name: 'Chi nhánh', latitude: 10, longitude: 106, attendance_radius_m: 100, is_active: true },
    })));
    expect(host.textContent).toContain('Bán kính chấm công: 100 m');
    await act(async () => click('Lấy vị trí GPS'));
    expect(host.textContent).toContain('Đang lấy vị trí');
    await act(async () => click('Hủy'));
    expect(signal?.aborted).toBe(true);
    await act(async () => complete({ error: 'GPS_TIMEOUT' }));
    expect(host.textContent).not.toContain('Không lấy được vị trí kịp thời');
    await act(async () => click('Lấy lại vị trí GPS'));
    expect(host.textContent).toContain('Bạn cần cấp quyền vị trí');
    expect(host.textContent).toContain('Lấy lại vị trí GPS');
    await act(async () => click('Lấy lại vị trí GPS'));
    expect(host.textContent).toContain('Thiết bị: Trong bán kính chấm công (tham khảo).');
    expect(host.textContent).not.toContain('Thời gian lấy vị trí không hợp lệ');
  } finally {
    await act(async () => root.unmount());
  }
});
