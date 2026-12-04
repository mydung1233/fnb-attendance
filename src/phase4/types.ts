export type GpsSample = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
  mocked?: boolean;
};

export type Coordinates = Pick<GpsSample, 'latitude' | 'longitude'>;
export type GpsPolicy = { maxAccuracyM: number; maxAgeMs: number };
