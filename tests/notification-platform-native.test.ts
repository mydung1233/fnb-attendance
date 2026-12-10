import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';

const mockRemove = jest.fn();

jest.mock('expo', () => ({
  isRunningInExpoGo: jest.fn(),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    executionEnvironment: 'bare',
    easConfig: { projectId: 'proj-1' },
    expoConfig: null,
  },
  ExecutionEnvironment: {
    Bare: 'bare',
    Standalone: 'standalone',
    StoreClient: 'storeClient',
  },
}));

jest.mock('expo-notifications', () => ({
  addPushTokenListener: jest.fn(() => ({ remove: mockRemove })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[test]' })),
}));

jest.mock('expo-notifications/build/NotificationChannelManager.types', () => ({
  AndroidImportance: { HIGH: 4 },
}));

jest.mock('expo-notifications/build/NotificationPermissions.types', () => ({
  IosAuthorizationStatus: { PROVISIONAL: 3 },
}));

const { onTokenChange, remoteToken }: typeof import('@/src/notifications/platform.native') =
  jest.requireActual('../src/notifications/platform.native.ts');

beforeEach(() => {
  jest.clearAllMocks();
});

it('skips push token listener and remote token lookup in Expo Go even when executionEnvironment is bare', async () => {
  jest.mocked(isRunningInExpoGo).mockReturnValue(true);

  const cleanup = onTokenChange(jest.fn());
  expect(typeof cleanup).toBe('function');
  expect(Notifications.addPushTokenListener).not.toHaveBeenCalled();

  await expect(remoteToken()).resolves.toBeNull();
  expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
});

it('registers and cleans up push token listener in standalone builds outside Expo Go', async () => {
  const Constants = jest.requireMock('expo-constants').default as { executionEnvironment: string };
  Constants.executionEnvironment = 'standalone';
  jest.mocked(isRunningInExpoGo).mockReturnValue(false);

  const handler = jest.fn();
  const cleanup = onTokenChange(handler);

  expect(Notifications.addPushTokenListener).toHaveBeenCalledWith(handler);
  cleanup();
  expect(mockRemove).toHaveBeenCalledTimes(1);
});
