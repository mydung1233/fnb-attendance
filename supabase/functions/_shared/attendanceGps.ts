export type GpsSample = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
  mocked?: boolean;
};

export type Coordinates = Pick<GpsSample, 'latitude' | 'longitude'>;
export type GpsPolicy = { maxAccuracyM: number; maxAgeMs: number };

export const GPS_POLICY_V1: Readonly<GpsPolicy> = Object.freeze({ maxAccuracyM: 30, maxAgeMs: 30_000 });

function validCoordinates({ latitude, longitude }: Coordinates): boolean {
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

export function validateGpsSample(sample: GpsSample, policy: GpsPolicy, issuedAt: number, decisionAt: number) {
  if (!validCoordinates(sample)) return 'GPS_INVALID_SAMPLE';
  if (sample.mocked === true) return 'GPS_MOCKED';
  if (sample.accuracy == null) return 'GPS_ACCURACY_UNAVAILABLE';
  if (!Number.isFinite(sample.accuracy) || sample.accuracy <= 0) return 'GPS_INVALID_SAMPLE';
  if (!Number.isFinite(policy.maxAccuracyM) || policy.maxAccuracyM <= 0 ||
      !Number.isFinite(policy.maxAgeMs) || policy.maxAgeMs < 0) return 'GPS_INVALID_SAMPLE';
  if (sample.accuracy > policy.maxAccuracyM) return 'GPS_ACCURACY_LOW';
  if (![sample.timestamp, issuedAt, decisionAt].every(
    (value) => Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15,
  ) || issuedAt > decisionAt || sample.timestamp > decisionAt) return 'GPS_CLOCK_INVALID';
  if (sample.timestamp < issuedAt || decisionAt - sample.timestamp > policy.maxAgeMs) return 'GPS_STALE';
  return null;
}

export function haversineDistanceM(from: Coordinates, to: Coordinates): number | null {
  if (!validCoordinates(from) || !validCoordinates(to)) return null;
  const rad = Math.PI / 180;
  const latitudeDelta = (to.latitude - from.latitude) * rad;
  const longitudeDelta = (((to.longitude - from.longitude + 540) % 360) - 180) * rad;
  const square = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(from.latitude * rad) * Math.cos(to.latitude * rad) * Math.sin(longitudeDelta / 2) ** 2;
  const clamped = Math.max(0, Math.min(1, square));
  return 2 * 6_371_000 * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
}

export function validateGeofence(sample: GpsSample, branch: Coordinates, radiusM: number) {
  if (!validCoordinates(branch) || !Number.isInteger(radiusM) || radiusM < 10 || radiusM > 5000) {
    return 'GPS_BRANCH_INVALID';
  }
  const distanceM = haversineDistanceM(sample, branch);
  if (distanceM === null || sample.accuracy === null ||
      !Number.isFinite(sample.accuracy) || sample.accuracy <= 0) return 'GPS_INVALID_SAMPLE';
  return distanceM + sample.accuracy <= radiusM ? null : 'GPS_OUTSIDE_RADIUS';
}

export function evaluateGps(sample: GpsSample, branch: Coordinates, radiusM: number, now: number) {
  // A read-only preview has no challenge. Freshness is measured by the server clock.
  return validateGpsSample(sample, GPS_POLICY_V1, 0, now)
    ?? validateGeofence(sample, branch, radiusM)
    ?? 'GPS_WITHIN_RADIUS';
}
