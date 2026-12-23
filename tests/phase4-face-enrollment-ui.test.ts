import { act, createElement, type ReactNode } from 'react';
import type { AppRole } from '@/src/auth/rbac';
import { FaceCamera } from '@/src/phase4/FaceCamera';
import { FaceEnrollmentScreen } from '@/src/phase4/FaceEnrollmentScreen';
import { CameraPreview as WebCameraPreview } from '@/src/phase4/CameraPreview.web';

const mockRole = { current: 'EMPLOYEE' as AppRole };
const mockPicture = { uri: 'file:///temporary.jpg' };
const mockTake = jest.fn(async () => mockPicture);
const mockDelete = jest.fn();
const mockCameraClosed = jest.fn();
const mockBack = jest.fn();
const mockPermission = { granted: true, canAskAgain: true };
const mockGet = jest.fn(async () => mockPermission);
const mockRequest = jest.fn(async () => mockPermission);
const mockRpc = jest.fn();
const mockAppState = {
  currentState: 'active',
  handler: undefined as (() => void) | undefined,
  addEventListener: (_event: string, handler: () => void) => {
    mockAppState.handler = handler;
    return { remove: () => { mockAppState.handler = undefined; } };
  },
};

jest.mock('@/src/auth/SessionProvider', () => ({ useSession: () => ({
  session: { user: { id: 'user' }, access_token: 'local-test-token' }, profile: { id: 'user', role: mockRole.current }, loading: false,
}) }));
jest.mock('@/src/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('expo/fetch', () => ({ fetch: (url: string, options: RequestInit) => globalThis.fetch(url, options) }));
jest.mock('expo-file-system', () => ({
  File: class extends Blob {
    exists = true;
    constructor() { super(['synthetic'], { type: 'image/jpeg' }); }
  },
}));
jest.mock('expo-camera', () => ({ useCameraPermissions: () => [mockPermission, mockRequest, mockGet] }));
jest.mock('@/src/phase4/CameraPreview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    discardCameraPicture: (uri: string) => mockDelete(uri),
    CameraPreview: React.forwardRef<{ take: typeof mockTake }, { onReady: () => void }>(function Preview({ onReady }, ref) {
      React.useImperativeHandle(ref, () => ({ take: mockTake }), []);
      React.useEffect(() => { onReady(); return mockCameraClosed; }, [onReady]);
      return React.createElement('video', { 'aria-label': 'camera' });
    }),
  };
});
jest.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: () => mockBack(), navigate: jest.fn() },
  useFocusEffect: (callback: () => void) => jest.requireActual('react').useEffect(callback, [callback]),
  Redirect: () => null,
}));
jest.mock('@/src/components/scheduling/ScheduleHeader', () => ({
  ScheduleHeader: ({ title }: { title: string }) => jest.requireActual('react').createElement('h1', null, title),
}));
jest.mock('@/src/components/scheduling/Workspace', () => ({
  Action: ({ children, disabled, onPress }: { children: string; disabled?: boolean; onPress: () => void }) =>
    jest.requireActual('react').createElement('button', { disabled, onClick: onPress }, children),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: ReactNode }) => children }));
jest.mock('react-native', () => {
  const { createElement: create } = jest.requireActual<typeof import('react')>('react');
  return {
    get AppState() { return mockAppState; },
    Platform: { OS: 'ios' },
    Linking: { openSettings: jest.fn() },
    ActivityIndicator: () => null,
    View: ({ children }: { children?: ReactNode }) => create('div', null, children),
    ScrollView: ({ children }: { children?: ReactNode }) => create('main', null, children),
    Text: ({ children }: { children?: ReactNode }) => create('span', null, children),
    Image: ({ source }: { source: { uri: string } }) => create('img', { src: source.uri, alt: 'temporary' }),
    StyleSheet: { create: (styles: object) => styles },
  };
});

const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (node: ReactNode) => string;
}>('react-dom/server');

function browserRoot() {
  const { JSDOM } = jest.requireActual<{ JSDOM: new (html: string) => { window: Window } }>('jsdom');
  const { window } = new JSDOM('<div id="app"></div>');
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = jest.requireActual<{ createRoot: (node: HTMLElement) => {
    render: (node: ReactNode) => void; unmount: () => void;
  } }>('react-dom/client');
  const host = window.document.getElementById('app')!;
  return { host, root: createRoot(host) };
}

it.each(['EMPLOYEE', 'MANAGER', 'ADMIN'] as const)('guards the preparation screen for %s', (role) => {
  mockRole.current = role;
  expect(renderToStaticMarkup(createElement(FaceEnrollmentScreen)).includes('Chưa hoàn tất đăng ký khuôn mặt'))
    .toBe(role !== 'ADMIN');
});

it('releases the camera and temporary preview on background and cancel', async () => {
  mockRole.current = 'EMPLOYEE';
  const { host, root } = browserRoot();
  const click = (label: string) => Array.from(host.querySelectorAll('button'))
    .find((button) => button.textContent === label)!.click();
  function switchAppState(state: string) {
    mockAppState.currentState = state;
    mockAppState.handler?.();
  }
  try {
    await act(async () => root.render(createElement(FaceEnrollmentScreen)));
    expect(host.querySelector('video')).toBeNull();
    await act(async () => click('Tôi đồng ý chụp thử'));
    expect(host.querySelector('video')).not.toBeNull();
    await act(async () => switchAppState('background'));
    expect(host.querySelector('video')).toBeNull();
    expect(mockCameraClosed).toHaveBeenCalledTimes(1);
    await act(async () => switchAppState('active'));
    await act(async () => click('Chụp ảnh'));
    expect(host.querySelector('img')?.getAttribute('src')).toBe(mockPicture.uri);
    expect(host.querySelector('video')).toBeNull();
    await act(async () => switchAppState('background'));
    expect(host.querySelector('img')).toBeNull();
    expect(mockDelete).toHaveBeenCalledTimes(1);
    await act(async () => switchAppState('active'));
    await act(async () => click('Chụp ảnh'));
    await act(async () => click('Hủy'));
    expect(mockDelete.mock.calls).toEqual([[mockPicture.uri], [mockPicture.uri]]);
    expect(mockBack).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
  }
});

it('discards the preview when trial consent is withdrawn and offers no upload', async () => {
  mockRole.current = 'MANAGER';
  mockDelete.mockClear();
  const { host, root } = browserRoot();
  const click = (label: string) => Array.from(host.querySelectorAll('button'))
    .find((button) => button.textContent === label)!.click();
  try {
    await act(async () => root.render(createElement(FaceEnrollmentScreen)));
    await act(async () => click('Tôi đồng ý chụp thử'));
    await act(async () => click('Chụp ảnh'));
    expect(host.querySelector('img')).not.toBeNull();
    expect(host.textContent).toContain('Kết nối bảo mật');
    await act(async () => click('Rút lại đồng ý chụp thử'));
    expect(host.querySelector('img, video')).toBeNull();
    expect(mockDelete).toHaveBeenCalledWith(mockPicture.uri);
  } finally {
    await act(async () => root.unmount());
  }
});

it('shows success only after a confirmed HTTPS multipart enrollment', async () => {
  mockRole.current = 'EMPLOYEE';
  const { host, root } = browserRoot();
  const initialOrigin = process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
  process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = 'https://enrollment.example.test';
  const readStatus = jest.fn().mockResolvedValue({
    data: [{ status: 'NOT_ENROLLED', rejection_reason: null }], error: null, status: 200,
  });
  mockRpc.mockClear().mockReturnValueOnce({ abortSignal: readStatus });
  const network = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'PENDING' }), { status: 201 }));
  const click = (label: string) => Array.from(host.querySelectorAll('button'))
    .find((button) => button.textContent === label)!.click();
  try {
    await act(async () => root.render(createElement(FaceEnrollmentScreen)));
    expect(mockRpc).toHaveBeenCalledWith('my_face_enrollment_decision');
    expect(readStatus).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(network).not.toHaveBeenCalled();
    await act(async () => click('Tôi đồng ý đăng ký'));
    await act(async () => click('Chụp ảnh'));
    expect(host.textContent).not.toContain('Đã đăng ký khuôn mặt');
    await act(async () => click('Gửi đăng ký'));
    expect(network).toHaveBeenLastCalledWith('https://enrollment.example.test/enrollment', expect.objectContaining({
      method: 'POST',
      headers: { Authorization: 'Bearer local-test-token', 'X-Face-Consent': 'face-enrollment-v1' },
      body: expect.any(FormData),
    }));
    expect(host.textContent).toContain('Đang chờ Admin duyệt');
    expect(host.querySelector('img')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    network.mockRestore();
    if (initialOrigin === undefined) delete process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
    else process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = initialOrigin;
  }
});

it.each([
  ['PENDING', null, 'Đang chờ Admin duyệt', false],
  ['REJECTED', 'Ảnh chưa rõ', 'Ảnh chưa rõ', true],
] as const)('shows server review state %s and gates retry correctly', async (status, reason, message, canRetry) => {
  mockRole.current = 'EMPLOYEE';
  const { host, root } = browserRoot();
  const initialOrigin = process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
  process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = 'https://enrollment.example.test';
  mockRpc.mockReturnValueOnce({
    abortSignal: jest.fn().mockResolvedValue({
      data: [{ status, rejection_reason: reason }], error: null, status: 200,
    }),
  });
  try {
    await act(async () => root.render(createElement(FaceEnrollmentScreen)));
    expect(host.textContent).toContain(message);
    expect(Array.from(host.querySelectorAll('button')).some(button =>
      button.textContent === 'Tôi đồng ý đăng ký')).toBe(canRetry);
  } finally {
    await act(async () => root.unmount());
    if (initialOrigin === undefined) delete process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
    else process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = initialOrigin;
  }
});

it('explains that a pending face review blocks a concurrent reset', async () => {
  mockRole.current = 'EMPLOYEE';
  const { host, root } = browserRoot();
  const initialOrigin = process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
  process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = 'https://enrollment.example.test';
  mockRpc.mockReset()
    .mockReturnValueOnce({
      abortSignal: jest.fn().mockResolvedValue({
        data: [{ status: 'ACTIVE', rejection_reason: null }], error: null, status: 200,
      }),
    })
    .mockReturnValueOnce({ error: { code: '55000', message: 'ENROLLMENT_REVIEW_PENDING' } });
  const click = (label: string) => Array.from(host.querySelectorAll('button'))
    .find((button) => button.textContent === label)!.click();
  try {
    await act(async () => root.render(createElement(FaceEnrollmentScreen)));
    await act(async () => click('Xóa mẫu khuôn mặt'));
    await act(async () => click('Xác nhận xóa mẫu'));
    expect(host.textContent).toContain('Đăng ký đang chờ Admin duyệt nên chưa thể reset khuôn mặt.');
  } finally {
    await act(async () => root.unmount());
    if (initialOrigin === undefined) delete process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
    else process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = initialOrigin;
  }
});

it('keeps status and consent available when the upload tunnel returns an HTML error', async () => {
  mockRole.current = 'MANAGER';
  const { host, root } = browserRoot();
  const initialOrigin = process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
  process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = 'https://enrollment.example.test';
  mockRpc.mockReturnValueOnce({
    abortSignal: jest.fn().mockResolvedValue({
      data: [{ status: 'NOT_ENROLLED', rejection_reason: null }], error: null, status: 200,
    }),
  });
  const network = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('<html>private proxy body</html>', { status: 502 }));
  const click = (label: string) => Array.from(host.querySelectorAll('button'))
    .find((button) => button.textContent === label)!.click();
  try {
    await act(async () => root.render(createElement(FaceEnrollmentScreen)));
    expect(network).not.toHaveBeenCalled();
    await act(async () => click('Tôi đồng ý đăng ký'));
    await act(async () => click('Chụp ảnh'));
    await act(async () => click('Gửi đăng ký'));
    expect(host.textContent).toContain('upload_response/http_502');
    expect(host.textContent).not.toContain('private proxy body');
    expect(host.textContent).not.toContain('Đã đăng ký khuôn mặt');
    expect(host.querySelector('img, video')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    network.mockRestore();
    if (initialOrigin === undefined) delete process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
    else process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = initialOrigin;
  }
});

it.each([
  [{ data: null, error: { code: 'PGRST301', message: 'private detail' }, status: 401 }, 'status_rpc/invalid_session'],
  [{ data: null, error: { code: '', message: 'private detail' }, status: 0 }, 'status_rpc/status_network'],
  [{ data: { status: 'NOT_ENROLLED' }, error: null, status: 200 }, 'status_response/invalid_status'],
])('keeps enrollment blocked on an unverified status and shows %s safely', async (response, diagnostic) => {
  mockRole.current = 'EMPLOYEE';
  const { host, root } = browserRoot();
  const initialOrigin = process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
  process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = 'https://enrollment.example.test';
  mockRpc.mockReturnValueOnce({ abortSignal: jest.fn().mockResolvedValue(response) });
  try {
    await act(async () => root.render(createElement(FaceEnrollmentScreen)));
    expect(host.textContent).toContain(diagnostic);
    expect(host.textContent).not.toContain('private detail');
    expect(host.textContent).not.toContain('Tôi đồng ý đăng ký');
    expect(host.querySelector('img, video')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    if (initialOrigin === undefined) delete process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN;
    else process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN = initialOrigin;
  }
});

it('stops a browser camera stream that resolves after navigation', async () => {
  const { root } = browserRoot();
  const stop = jest.fn();
  const onError = jest.fn();
  let resolve!: (stream: { getTracks: () => { stop: () => void }[] }) => void;
  const getUserMedia = jest.fn(() => new Promise((complete) => { resolve = complete; }));
  const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  try {
    await act(async () => root.render(createElement(WebCameraPreview, { onReady: jest.fn(), onError })));
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: 'user' } }, audio: false });
    await act(async () => root.render(null));
    await act(async () => resolve({ getTracks: () => [{ stop }] }));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    if (original) Object.defineProperty(navigator, 'mediaDevices', original);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  }
});

it('auto-captures a frame once after delay when attendance autoCapture is enabled', async () => {
  jest.useFakeTimers();
  mockRole.current = 'EMPLOYEE';
  mockAppState.currentState = 'active';
  mockTake.mockClear();
  const { root } = browserRoot();
  const onFrame = jest.fn();
  const onReady = jest.fn();
  try {
    await act(async () => {
      root.render(createElement(FaceCamera, {
        onCancel: jest.fn(),
        onFrame,
        attendance: { overlay: null, captureEnabled: true, autoCapture: true, autoCaptureDelayMs: 500, onReady },
      }));
    });
    expect(onReady).toHaveBeenCalledWith(true);
    expect(onFrame).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    expect(mockTake).toHaveBeenCalledTimes(1);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(onFrame).toHaveBeenCalledWith(mockPicture.uri);

    await act(async () => {
      jest.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    expect(onFrame).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    jest.useRealTimers();
  }
});
