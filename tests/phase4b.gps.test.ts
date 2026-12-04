import { GPS_POLICY_V1, haversineDistanceM, validateGeofence, validateGpsSample } from '../src/phase4/gpsValidation';
import type { GpsSample } from '../src/phase4/types';

const origin = { latitude: 0, longitude: 0 };
const sample: GpsSample = { ...origin, accuracy: 30, timestamp: 40_000 };

test('Haversine handles identical points, reference distance, wraparound and invalid coordinates', () => {
  expect(haversineDistanceM(origin, origin)).toBe(0);
  expect(haversineDistanceM(origin, { latitude: 0, longitude: 1 })).toBeCloseTo(111194.9266, 3);
  expect(haversineDistanceM({ latitude: 0, longitude: 179.5 }, { latitude: 0, longitude: -179.5 }))
    .toBeCloseTo(111194.9266, 3);
  expect(haversineDistanceM(origin, { latitude: 0, longitude: 180 })).toBeCloseTo(Math.PI * 6_371_000);
  for (const point of [{ latitude: NaN, longitude: 0 }, { latitude: 0, longitude: Infinity },
    { latitude: 91, longitude: 0 }, { latitude: 0, longitude: -181 }]) {
    expect(haversineDistanceM(origin, point)).toBeNull();
  }
});

test('geofence includes the boundary without rounding, and checks the uncertainty margin', () => {
  expect(validateGeofence(sample, origin, 31)).toBeNull();
  expect(validateGeofence(sample, origin, 30)).toBeNull();
  expect(validateGeofence({ ...sample, accuracy: 30.00001 }, origin, 30)).toBe('GPS_OUTSIDE_RADIUS');
  expect(validateGeofence(sample, { latitude: 0, longitude: 0.001 }, 100)).toBe('GPS_OUTSIDE_RADIUS');
  expect(validateGeofence(sample, origin, Infinity)).toBe('GPS_BRANCH_INVALID');
});

test.each([
  [{ accuracy: 0 }, 'GPS_INVALID_SAMPLE'],
  [{ accuracy: -1 }, 'GPS_INVALID_SAMPLE'],
  [{ accuracy: 30 }, null],
  [{ accuracy: 30.001 }, 'GPS_ACCURACY_LOW'],
  [{ accuracy: null }, 'GPS_ACCURACY_UNAVAILABLE'],
  [{ accuracy: NaN }, 'GPS_INVALID_SAMPLE'],
  [{ latitude: Infinity }, 'GPS_INVALID_SAMPLE'],
  [{ timestamp: NaN }, 'GPS_CLOCK_INVALID'],
  [{ timestamp: 70_001 }, 'GPS_CLOCK_INVALID'],
  [{ timestamp: 39_999 }, 'GPS_STALE'],
  [{ timestamp: 40_000 }, null],
  [{ mocked: true }, 'GPS_MOCKED'],
  [{ mocked: false }, null],
] satisfies [Partial<GpsSample>, string | null][])('validates sample update %j', (update, result) => {
  expect(validateGpsSample({ ...sample, ...update }, GPS_POLICY_V1, 40_000, 70_000)).toBe(result);
});

test('rejects an over-age sample even when it was collected after issue', () => {
  expect(validateGpsSample(sample, GPS_POLICY_V1, 39_000, 70_001)).toBe('GPS_STALE');
});
