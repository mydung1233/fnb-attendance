import * as Location from 'expo-location';
import { AppState } from 'react-native';
import { acquireBestForegroundGps, acquireForegroundGps, LOCATION_TIMEOUT_MS, watchForegroundGps } from '../src/phase4/location';
import { GPS_POLICY_V1, validateGpsSample } from '../src/phase4/gpsValidation';
import { evaluateGps } from '../supabase/functions/_shared/attendanceGps';

jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const location = jest.mocked(Location);
const position: Location.LocationObject = {
  coords: { latitude: 1, longitude: 2, accuracy: 3, altitude: null, altitudeAccuracy: null, heading: null, speed: null },
  timestamp: 4,
};
const granted = { granted: true, canAskAgain: true, expires: 'never', status: 'granted' } as const;
const denied = { ...granted, granted: false, status: 'denied' } as const;
let onStateChange: ((state: 'active' | 'background' | 'inactive') => void) | undefined;

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers();
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    onStateChange = handler;
    return { remove: () => { onStateChange = undefined; } };
  });
  location.getForegroundPermissionsAsync.mockResolvedValue(granted as Location.LocationPermissionResponse);
  location.hasServicesEnabledAsync.mockResolvedValue(true);
  location.getCurrentPositionAsync.mockResolvedValue(position);
});

afterEach(() => {
  delete (Location as unknown as Record<string, unknown>).watchPositionAsync;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('returns only the requested fields from a high-accuracy fix', async () => {
  await expect(acquireForegroundGps(new AbortController().signal)).resolves.toEqual({
    sample: { latitude: 1, longitude: 2, accuracy: 3, timestamp: 4 },
  });
  expect(location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: Location.Accuracy.High });
});

test('ignores transient native inactivity during the permission dialog', async () => {
  location.getForegroundPermissionsAsync.mockResolvedValue(denied as Location.LocationPermissionResponse);
  location.requestForegroundPermissionsAsync.mockImplementation(async () => {
    AppState.currentState = 'inactive';
    onStateChange?.('inactive');
    AppState.currentState = 'active';
    onStateChange?.('active');
    return granted as Location.LocationPermissionResponse;
  });
  await expect(acquireForegroundGps(new AbortController().signal)).resolves.toHaveProperty('sample');
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}

test('validates a fractional iOS fix against the clock after asynchronous acquisition', async () => {
  const requestedAt = Date.now();
  const fix = deferred<Location.LocationObject>();
  location.getCurrentPositionAsync.mockReturnValueOnce(fix.promise);
  const pending = acquireForegroundGps(new AbortController().signal);
  await jest.advanceTimersByTimeAsync(2_000);
  const measuredAt = Date.now() - 1;
  fix.resolve({ ...position, timestamp: measuredAt + 0.75 });
  const result = await pending;
  if (!('sample' in result)) throw new Error('Expected the GPS sample');
  expect(result.sample.timestamp).toBe(measuredAt);
  expect(validateGpsSample(result.sample, GPS_POLICY_V1, requestedAt, requestedAt)).toBe('GPS_CLOCK_INVALID');
  expect(validateGpsSample(result.sample, GPS_POLICY_V1, requestedAt, Date.now())).toBeNull();
  expect(evaluateGps(result.sample, position.coords, 100, Date.now())).toBe('GPS_WITHIN_RADIUS');
});

test.each([
  { offset: -30_000, error: null, server: 'GPS_WITHIN_RADIUS' },
  { offset: -30_001, error: 'GPS_STALE', server: 'GPS_STALE' },
  { offset: 1, error: 'GPS_CLOCK_INVALID', server: 'GPS_CLOCK_INVALID' },
])('preserves native sample age and future checks at offset $offset ms', async ({ offset, error, server }) => {
  const now = Date.now();
  location.getCurrentPositionAsync.mockResolvedValueOnce({ ...position, timestamp: now + offset + 0.5 });
  const result = await acquireForegroundGps(new AbortController().signal);
  if (!('sample' in result)) throw new Error('Expected the GPS sample');
  expect(validateGpsSample(result.sample, GPS_POLICY_V1, 0, now)).toBe(error);
  expect(evaluateGps(result.sample, position.coords, 100, now)).toBe(server);
});

test.each(['lookup', 'prompt', 'services'] as const)('invalidates a GPS attempt on background during %s', async (stage) => {
  const permission = deferred<Location.LocationPermissionResponse>();
  const services = deferred<boolean>();
  if (stage === 'lookup') location.getForegroundPermissionsAsync.mockReturnValueOnce(permission.promise);
  if (stage === 'prompt') {
    location.getForegroundPermissionsAsync.mockResolvedValueOnce(denied as Location.LocationPermissionResponse);
    location.requestForegroundPermissionsAsync.mockReturnValueOnce(permission.promise);
  }
  if (stage === 'services') location.hasServicesEnabledAsync.mockReturnValueOnce(services.promise);
  const pending = acquireForegroundGps(new AbortController().signal);
  await jest.advanceTimersByTimeAsync(0);
  onStateChange?.('background');
  onStateChange?.('active');
  await expect(pending).resolves.toEqual({ error: 'GPS_CANCELLED' });
  permission.resolve(granted as Location.LocationPermissionResponse);
  services.resolve(true);
  await jest.advanceTimersByTimeAsync(0);
  expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
  expect(onStateChange).toBeUndefined();
  expect(jest.getTimerCount()).toBe(0);
});

test.each(['lookup', 'services'] as const)('bounds non-interactive %s at five seconds and ignores late results', async (stage) => {
  const permission = deferred<Location.LocationPermissionResponse>();
  const services = deferred<boolean>();
  if (stage === 'lookup') location.getForegroundPermissionsAsync.mockReturnValueOnce(permission.promise);
  else location.hasServicesEnabledAsync.mockReturnValueOnce(services.promise);
  const pending = acquireForegroundGps(new AbortController().signal);
  await jest.advanceTimersByTimeAsync(4999);
  expect(onStateChange).toBeDefined();
  await jest.advanceTimersByTimeAsync(1);
  await expect(pending).resolves.toEqual({ error: 'GPS_TIMEOUT' });
  permission.resolve(granted as Location.LocationPermissionResponse);
  services.resolve(true);
  await jest.advanceTimersByTimeAsync(0);
  expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
  expect(onStateChange).toBeUndefined();
  expect(jest.getTimerCount()).toBe(0);
});

test('does not time out an interactive prompt and aborts before a fix can start', async () => {
  const permission = deferred<Location.LocationPermissionResponse>();
  location.getForegroundPermissionsAsync.mockResolvedValueOnce(denied as Location.LocationPermissionResponse);
  location.requestForegroundPermissionsAsync.mockReturnValueOnce(permission.promise);
  const controller = new AbortController();
  const pending = acquireForegroundGps(controller.signal);
  await jest.advanceTimersByTimeAsync(30_000);
  expect(onStateChange).toBeDefined();
  controller.abort();
  await expect(pending).resolves.toEqual({ error: 'GPS_CANCELLED' });
  permission.resolve(granted as Location.LocationPermissionResponse);
  await jest.advanceTimersByTimeAsync(0);
  expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
  expect(onStateChange).toBeUndefined();
});

test('waits for native foreground to resume when permission resolves while inactive', async () => {
  location.getForegroundPermissionsAsync.mockResolvedValue(denied as Location.LocationPermissionResponse);
  location.requestForegroundPermissionsAsync.mockImplementation(async () => {
    AppState.currentState = 'inactive';
    return granted as Location.LocationPermissionResponse;
  });
  const pending = acquireForegroundGps(new AbortController().signal);
  await jest.advanceTimersByTimeAsync(0);
  expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
  AppState.currentState = 'active';
  onStateChange?.('active');
  await expect(pending).resolves.toHaveProperty('sample');
});

test('distinguishes denied, blocked, disabled, missing accuracy and API exception', async () => {
  const acquire = () => acquireForegroundGps(new AbortController().signal);
  location.getForegroundPermissionsAsync.mockResolvedValueOnce(denied as Location.LocationPermissionResponse);
  location.requestForegroundPermissionsAsync.mockResolvedValueOnce(denied as Location.LocationPermissionResponse);
  await expect(acquire()).resolves.toEqual({ error: 'GPS_PERMISSION_DENIED' });
  location.getForegroundPermissionsAsync.mockResolvedValueOnce({ ...denied, canAskAgain: false } as Location.LocationPermissionResponse);
  await expect(acquire()).resolves.toEqual({ error: 'GPS_PERMISSION_BLOCKED' });
  location.hasServicesEnabledAsync.mockResolvedValueOnce(false);
  await expect(acquire()).resolves.toEqual({ error: 'GPS_SERVICES_DISABLED' });
  location.getCurrentPositionAsync.mockResolvedValueOnce({ ...position, coords: { ...position.coords, accuracy: null } });
  await expect(acquire()).resolves.toEqual({ error: 'GPS_ACCURACY_UNAVAILABLE' });
  location.getCurrentPositionAsync.mockRejectedValueOnce(new Error('SDK error'));
  await expect(acquire()).resolves.toEqual({ error: 'GPS_UNAVAILABLE' });
});

test.each(['timeout', 'caller abort', 'background'])('drops a late fix after %s', async (event) => {
  const controller = new AbortController();
  let complete!: (value: Location.LocationObject) => void;
  location.getCurrentPositionAsync.mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }));
  const pending = acquireForegroundGps(controller.signal);
  await jest.advanceTimersByTimeAsync(0);
  expect(location.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
  if (event === 'timeout') await jest.advanceTimersByTimeAsync(LOCATION_TIMEOUT_MS);
  else if (event === 'background') onStateChange?.('background');
  else controller.abort();
  complete(position);
  await expect(pending).resolves.toEqual({ error: event === 'timeout' ? 'GPS_TIMEOUT' : 'GPS_CANCELLED' });
  expect(onStateChange).toBeUndefined();
});

test('acquireBestForegroundGps falls back to acquireForegroundGps when watchPositionAsync is unavailable', async () => {
  await expect(acquireBestForegroundGps(new AbortController().signal)).resolves.toEqual({
    sample: { latitude: 1, longitude: 2, accuracy: 3, timestamp: 4 },
  });
  expect(location.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
});

test('acquireBestForegroundGps returns early on tight accuracy and refines coarse fixes over window', async () => {
  const remove = jest.fn();
  let callback: ((fix: Location.LocationObject) => void) | undefined;
  (Location as unknown as Record<string, unknown>).watchPositionAsync = jest.fn(async (_opts, cb) => {
    callback = cb;
    return { remove };
  });

  const now = Date.now();
  const fastPromise = acquireBestForegroundGps(new AbortController().signal, {
    minTimestampMs: now, targetAccuracyM: 25, refineWindowMs: 1_500,
  });
  await jest.advanceTimersByTimeAsync(0);
  callback?.({ ...position, coords: { ...position.coords, accuracy: 20 }, timestamp: now + 10 });
  await expect(fastPromise).resolves.toEqual({
    sample: { latitude: 1, longitude: 2, accuracy: 20, timestamp: now + 10 },
  });
  expect(remove).toHaveBeenCalledTimes(1);

  remove.mockClear();
  const refinePromise = acquireBestForegroundGps(new AbortController().signal, {
    minTimestampMs: now, targetAccuracyM: 25, refineWindowMs: 1_500,
  });
  await jest.advanceTimersByTimeAsync(0);
  callback?.({ ...position, coords: { ...position.coords, accuracy: 108 }, timestamp: now + 10 });
  await jest.advanceTimersByTimeAsync(750);
  callback?.({ ...position, coords: { ...position.coords, accuracy: 40 }, timestamp: now + 750 });
  await jest.advanceTimersByTimeAsync(750);
  await expect(refinePromise).resolves.toEqual({
    sample: { latitude: 1, longitude: 2, accuracy: 40, timestamp: now + 750 },
  });
  expect(remove).toHaveBeenCalledTimes(1);

  remove.mockClear();
  const stationaryPromise = acquireBestForegroundGps(new AbortController().signal, {
    minTimestampMs: Date.now(), targetAccuracyM: 25, refineWindowMs: 1_500,
  });
  await jest.advanceTimersByTimeAsync(0);
  const cachedTimestamp = Date.now() - 3_000;
  callback?.({ ...position, coords: { ...position.coords, accuracy: 65 }, timestamp: cachedTimestamp });
  await jest.advanceTimersByTimeAsync(1_500);
  await expect(stationaryPromise).resolves.toEqual({
    sample: { latitude: 1, longitude: 2, accuracy: 65, timestamp: cachedTimestamp },
  });
  expect(remove).toHaveBeenCalledTimes(1);
});

test('watchForegroundGps skips ungranted permissions and cleans up subscription on stop', async () => {
  const remove = jest.fn();
  let callback: ((fix: Location.LocationObject) => void) | undefined;
  const watchMock = jest.fn(async (_opts, cb) => {
    callback = cb;
    return { remove };
  });
  (Location as unknown as Record<string, unknown>).watchPositionAsync = watchMock;

  location.getForegroundPermissionsAsync.mockResolvedValueOnce(denied as Location.LocationPermissionResponse);
  const onSample = jest.fn();
  const stopDenied = watchForegroundGps(onSample);
  await jest.advanceTimersByTimeAsync(0);
  expect(watchMock).not.toHaveBeenCalled();
  stopDenied();

  const stopGranted = watchForegroundGps(onSample);
  await jest.advanceTimersByTimeAsync(0);
  expect(watchMock).toHaveBeenCalledTimes(1);
  callback?.({ ...position, coords: { ...position.coords, accuracy: 9 }, timestamp: 500.9 });
  expect(onSample).toHaveBeenCalledWith({ latitude: 1, longitude: 2, accuracy: 9, timestamp: 500 });
  stopGranted();
  expect(remove).toHaveBeenCalledTimes(1);
});
