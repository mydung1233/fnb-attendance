import * as Location from 'expo-location';
import { AppState, Platform } from 'react-native';
import type { GpsSample } from './types';

export const LOCATION_TIMEOUT_MS = 20_000;
const PLATFORM_CHECK_TIMEOUT_MS = 5_000;
type AcquisitionError = 'GPS_PERMISSION_DENIED' | 'GPS_PERMISSION_BLOCKED' | 'GPS_SERVICES_DISABLED' |
  'GPS_PRECISE_REQUIRED' | 'GPS_TIMEOUT' | 'GPS_CANCELLED' | 'GPS_UNAVAILABLE' | 'GPS_ACCURACY_UNAVAILABLE';
type AcquisitionResult = { sample: GpsSample } | { error: AcquisitionError };

function isForeground(): boolean {
  return Platform.OS === 'web' && typeof document !== 'undefined'
    ? document.visibilityState === 'visible'
    : AppState.currentState === 'active';
}

function watchForeground(onState: (state: string) => void): () => void {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const onChange = () => onState(isForeground() ? 'active' : 'background');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }
  const listener = AppState.addEventListener('change', onState);
  return () => listener.remove();
}

/** Call from an explicit user action. Abort on account/intent change, replacement or unmount. */
export async function acquireForegroundGps(signal: AbortSignal): Promise<AcquisitionResult> {
  if (signal.aborted || !isForeground()) return { error: 'GPS_CANCELLED' };

  let invalidated: 'GPS_CANCELLED' | 'GPS_TIMEOUT' | undefined;
  let prompting = false;
  let resumed: (() => void) | undefined;
  let settleInvalidation: () => void = () => {};
  const cancelled = new Promise<undefined>((resolve) => {
    settleInvalidation = () => resolve(undefined);
  });
  function invalidate(reason: NonNullable<typeof invalidated>) {
    invalidated ??= reason;
    settleInvalidation();
  }
  const abort = () => invalidate('GPS_CANCELLED');
  const stopped = (): AcquisitionResult => ({ error: invalidated ?? 'GPS_CANCELLED' });
  const stopWatching = watchForeground((state) => {
    if (state === 'active') resumed?.();
    else if (state !== 'inactive' || !prompting) abort();
  });
  signal.addEventListener('abort', abort, { once: true });

  async function waitFor<T>(operation: Promise<T>, timeoutMs?: number, timeoutReason: NonNullable<typeof invalidated> = 'GPS_TIMEOUT') {
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => invalidate(timeoutReason), timeoutMs);
    try {
      return await Promise.race([operation, cancelled]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  const canContinue = () => !invalidated && !signal.aborted && isForeground();
  try {
    let permission = await waitFor(Location.getForegroundPermissionsAsync(), PLATFORM_CHECK_TIMEOUT_MS);
    if (!permission || !canContinue()) return stopped();
    if (!permission.granted && permission.canAskAgain) {
      prompting = true;
      permission = await waitFor(Location.requestForegroundPermissionsAsync());
      if (!permission || invalidated || signal.aborted) return stopped();
      if (permission.granted && !isForeground() && Platform.OS !== 'web' && AppState.currentState === 'inactive') {
        await waitFor(new Promise<void>((resolve) => { resumed = resolve; }), 2_000, 'GPS_CANCELLED');
        resumed = undefined;
      }
      prompting = false;
    }
    if (invalidated || signal.aborted) return stopped();
    if (!permission.granted) {
      return { error: permission.canAskAgain ? 'GPS_PERMISSION_DENIED' : 'GPS_PERMISSION_BLOCKED' };
    }
    if (!canContinue()) return stopped();
    if ((Platform.OS === 'ios' && permission.ios?.accuracy === 'reduced') ||
        (Platform.OS === 'android' && permission.android?.accuracy === 'coarse')) {
      return { error: 'GPS_PRECISE_REQUIRED' };
    }
    if (Platform.OS !== 'web') {
      const enabled = await waitFor(Location.hasServicesEnabledAsync(), PLATFORM_CHECK_TIMEOUT_MS);
      if (!canContinue()) return stopped();
      if (!enabled) return { error: 'GPS_SERVICES_DISABLED' };
    }
    const fix = await waitFor(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), LOCATION_TIMEOUT_MS);
    if (!fix || !canContinue()) return stopped();
    const { coords, timestamp, mocked } = fix;
    if (coords.accuracy == null) return { error: 'GPS_ACCURACY_UNAVAILABLE' };
    // Core Location can return fractional epoch milliseconds. Match Date.now()
    // and the server's whole-millisecond sample contract without changing units.
    const sampleTimestamp = timestamp >= 0 && timestamp <= 8.64e15 ? Math.floor(timestamp) : timestamp;
    return { sample: {
      latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, timestamp: sampleTimestamp,
      ...(typeof mocked === 'boolean' ? { mocked } : {}),
    } };
  } catch {
    return invalidated || signal.aborted ? stopped() : { error: 'GPS_UNAVAILABLE' };
  } finally {
    stopWatching();
    signal.removeEventListener('abort', abort);
  }
}

function normalizeSample(fix: Location.LocationObject): GpsSample | null {
  const { coords, timestamp, mocked } = fix;
  if (coords.accuracy == null || !Number.isFinite(coords.accuracy) || coords.accuracy <= 0) return null;
  const sampleTimestamp = timestamp >= 0 && timestamp <= 8.64e15 ? Math.floor(timestamp) : timestamp;
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy,
    timestamp: sampleTimestamp,
    ...(typeof mocked === 'boolean' ? { mocked } : {}),
  };
}

export function watchForegroundGps(onSample: (sample: GpsSample) => void): () => void {
  let cancelled = false;
  let subscription: Location.LocationSubscription | undefined;

  const stop = () => {
    cancelled = true;
    subscription?.remove();
    subscription = undefined;
  };

  const stopWatching = watchForeground((state) => {
    if (state !== 'active') stop();
  });

  if (isForeground() && typeof Location.watchPositionAsync === 'function') {
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (cancelled || !isForeground() || !permission.granted) return;
        if ((Platform.OS === 'ios' && permission.ios?.accuracy === 'reduced') ||
            (Platform.OS === 'android' && permission.android?.accuracy === 'coarse')) return;
        if (Platform.OS !== 'web') {
          const enabled = await Location.hasServicesEnabledAsync();
          if (cancelled || !isForeground() || !enabled) return;
        }
        const accuracy = Location.Accuracy.BestForNavigation ?? Location.Accuracy.High;
        const sub = await Location.watchPositionAsync(
          { accuracy, timeInterval: 1000, distanceInterval: 1 },
          (fix) => {
            if (cancelled || !isForeground()) return;
            const sample = normalizeSample(fix);
            if (sample) onSample(sample);
          },
        );
        if (cancelled) sub.remove();
        else subscription = sub;
      } catch {
        // Warm-up watch is opportunistic; active acquisition reports errors cleanly.
      }
    })();
  }

  return () => {
    stop();
    stopWatching();
  };
}

export async function acquireBestForegroundGps(
  signal: AbortSignal,
  options?: { minTimestampMs?: number; targetAccuracyM?: number; refineWindowMs?: number },
): Promise<AcquisitionResult> {
  if (Platform.OS === 'web' || typeof Location.watchPositionAsync !== 'function') {
    return acquireForegroundGps(signal);
  }
  if (signal.aborted || !isForeground()) return { error: 'GPS_CANCELLED' };

  let invalidated: 'GPS_CANCELLED' | 'GPS_TIMEOUT' | undefined;
  let prompting = false;
  let resumed: (() => void) | undefined;
  let settleInvalidation: () => void = () => {};
  const cancelled = new Promise<undefined>((resolve) => {
    settleInvalidation = () => resolve(undefined);
  });
  function invalidate(reason: NonNullable<typeof invalidated>) {
    invalidated ??= reason;
    settleInvalidation();
  }
  const abort = () => invalidate('GPS_CANCELLED');
  const stopped = (): AcquisitionResult => ({ error: invalidated ?? 'GPS_CANCELLED' });
  const stopWatching = watchForeground((state) => {
    if (state === 'active') resumed?.();
    else if (state !== 'inactive' || !prompting) abort();
  });
  signal.addEventListener('abort', abort, { once: true });

  async function waitFor<T>(operation: Promise<T>, timeoutMs?: number, timeoutReason: NonNullable<typeof invalidated> = 'GPS_TIMEOUT') {
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => invalidate(timeoutReason), timeoutMs);
    try {
      return await Promise.race([operation, cancelled]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  const canContinue = () => !invalidated && !signal.aborted && isForeground();
  let subscription: Location.LocationSubscription | undefined;
  try {
    let permission = await waitFor(Location.getForegroundPermissionsAsync(), PLATFORM_CHECK_TIMEOUT_MS);
    if (!permission || !canContinue()) return stopped();
    if (!permission.granted && permission.canAskAgain) {
      prompting = true;
      permission = await waitFor(Location.requestForegroundPermissionsAsync());
      if (!permission || invalidated || signal.aborted) return stopped();
      if (permission.granted && !isForeground() && AppState.currentState === 'inactive') {
        await waitFor(new Promise<void>((resolve) => { resumed = resolve; }), 2_000, 'GPS_CANCELLED');
        resumed = undefined;
      }
      prompting = false;
    }
    if (invalidated || signal.aborted) return stopped();
    if (!permission.granted) {
      return { error: permission.canAskAgain ? 'GPS_PERMISSION_DENIED' : 'GPS_PERMISSION_BLOCKED' };
    }
    if (!canContinue()) return stopped();
    if ((Platform.OS === 'ios' && permission.ios?.accuracy === 'reduced') ||
        (Platform.OS === 'android' && permission.android?.accuracy === 'coarse')) {
      return { error: 'GPS_PRECISE_REQUIRED' };
    }
    const enabled = await waitFor(Location.hasServicesEnabledAsync(), PLATFORM_CHECK_TIMEOUT_MS);
    if (!canContinue()) return stopped();
    if (!enabled) return { error: 'GPS_SERVICES_DISABLED' };

    const minTimestampMs = options?.minTimestampMs ?? 0;
    const targetAccuracyM = options?.targetAccuracyM ?? 25;
    const refineWindowMs = options?.refineWindowMs ?? 1_500;
    const accuracyLevel = Location.Accuracy.BestForNavigation ?? Location.Accuracy.High;

    let bestFresh: GpsSample | undefined;
    let bestAny: GpsSample | undefined;
    let settled = false;
    let finishWait: ((result: AcquisitionResult) => void) | undefined;
    let refineTimer: ReturnType<typeof setTimeout> | undefined;
    let overallTimer: ReturnType<typeof setTimeout> | undefined;

    const complete = (result: AcquisitionResult) => {
      if (settled) return;
      settled = true;
      if (refineTimer !== undefined) clearTimeout(refineTimer);
      if (overallTimer !== undefined) clearTimeout(overallTimer);
      finishWait?.(result);
    };

    const resultPromise = new Promise<AcquisitionResult>((resolve) => {
      finishWait = resolve;
      overallTimer = setTimeout(() => {
        if (bestFresh) complete({ sample: bestFresh });
        else if (bestAny) complete({ sample: bestAny });
        else complete({ error: 'GPS_TIMEOUT' });
      }, LOCATION_TIMEOUT_MS);
    });

    const onInvalidated = () => {
      complete(stopped());
    };
    void cancelled.then(onInvalidated);

    subscription = await waitFor(
      Location.watchPositionAsync(
        { accuracy: accuracyLevel, timeInterval: 500, distanceInterval: 0 },
        (fix) => {
          if (settled || !canContinue()) return;
          if (fix.coords.accuracy == null) {
            if (!bestFresh && !bestAny) {
              bestAny = undefined;
            }
            return;
          }
          const sample = normalizeSample(fix);
          if (!sample) return;
          if (!bestAny || (sample.accuracy ?? Infinity) < (bestAny.accuracy ?? Infinity)) {
            bestAny = sample;
          }
          const recentEnough = sample.timestamp >= minTimestampMs || Date.now() - sample.timestamp <= 20_000;
          if (recentEnough) {
            if (!bestFresh || (sample.accuracy ?? Infinity) < (bestFresh.accuracy ?? Infinity)) {
              bestFresh = sample;
            }
            if ((sample.accuracy ?? Infinity) <= targetAccuracyM) {
              complete({ sample: bestFresh });
              return;
            }
            if (refineTimer === undefined) {
              refineTimer = setTimeout(() => {
                if (bestFresh) complete({ sample: bestFresh });
              }, refineWindowMs);
            }
          }
        },
      ),
      LOCATION_TIMEOUT_MS,
    );

    if (!subscription || !canContinue()) {
      complete(stopped());
      return await resultPromise;
    }

    return await resultPromise;
  } catch {
    return invalidated || signal.aborted ? stopped() : { error: 'GPS_UNAVAILABLE' };
  } finally {
    subscription?.remove();
    stopWatching();
    signal.removeEventListener('abort', abort);
  }
}
