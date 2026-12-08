const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

export function parseVerificationInput(input: unknown) {
  const body = object(input);
  const sample = object(body?.sample);
  if (!body || typeof body.scheduleId !== 'string' || !uuid.test(body.scheduleId)
    || Object.keys(body).some((key) => key !== 'scheduleId' && key !== 'sample') || !sample
    || Object.keys(sample).some((key) => !['latitude', 'longitude', 'accuracy', 'timestamp', 'mocked'].includes(key))) return null;
  const { latitude, longitude, accuracy, timestamp, mocked } = sample;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || typeof timestamp !== 'number'
    || (accuracy !== null && typeof accuracy !== 'number') || (mocked !== undefined && typeof mocked !== 'boolean')) return null;
  return { scheduleId: body.scheduleId, sample: { latitude, longitude, accuracy, timestamp, mocked } };
}
