import { aiHeaders, enrollmentEndpoint, issueLiveness, requestEnrollment, requestFaceVerification, submitMvpAttendance } from '@/src/phase4/enrollmentService';

const mockPlatform = { OS: 'ios' };
const mockFile = { exists: true, size: 3 };
const mockFetch = jest.fn();

jest.mock('react-native', () => ({ get Platform() { return mockPlatform; } }));
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));
jest.mock('expo-file-system', () => ({
  File: class {
    name = 'synthetic.jpg';
    type = 'image/jpeg';
    get exists() { return mockFile.exists; }
    get size() { return mockFile.size; }
    async bytes() { return Uint8Array.of(1, 2, 3); }
  },
}));
jest.mock('@/src/lib/supabase', () => ({ supabase: {} }));

const { convertFormDataAsync } = jest.requireActual<{
  convertFormDataAsync: (form: unknown, boundary: string) => Promise<{ body: Uint8Array }>;
}>('../node_modules/expo/src/winter/fetch/convertFormData');

const originalFormData = globalThis.FormData;
const uri = 'file:///synthetic.jpg';
const endpoint = 'https://enrollment.example.test/enrollment';
it.each(['web', 'ios', 'android'])('targets the configured ngrok endpoint on %s', platform => {
  mockPlatform.OS = platform;
  const origin = 'https://demo.ngrok-free.dev';
  expect(enrollmentEndpoint(origin)).toBe(origin + '/enrollment');
  expect(aiHeaders(origin + '/face-liveness', 'sample')).toEqual({
    Authorization: 'Bearer sample', 'ngrok-skip-browser-warning': 'true',
  });
  expect(aiHeaders(endpoint, 'sample')).toEqual({ Authorization: 'Bearer sample' });
});
const upload = (capture = uri) => requestEnrollment(endpoint, 'test-token', new AbortController().signal, capture);

beforeEach(() => {
  mockPlatform.OS = 'ios';
  mockFile.exists = true;
  mockFile.size = 3;
  mockFetch.mockReset();
  // Expo adds this iterator to React Native FormData without browser string coercion.
  globalThis.FormData = class NativeFormData {
    parts: [string, unknown][] = [];
    append(name: string, value: unknown) { this.parts.push([name, value]); }
    entries() { return this.parts.values(); }
  } as unknown as typeof FormData;
});

afterEach(() => { globalThis.FormData = originalFormData; });

it('reproduces the original pre-network failure in the installed Expo serializer', async () => {
  const legacy = { entries: () => [['capture', { uri, name: 'capture.jpg', type: 'image/jpeg' }]] };
  await expect(convertFormDataAsync(legacy, 'test-boundary')).rejects.toThrow('Unsupported FormDataPart implementation');
});

it.each(['ios', 'android'])('serializes a native camera file on %s with Expo fetch', async (platform) => {
  mockPlatform.OS = platform;
  mockFetch.mockImplementation(async (_url: string, options: RequestInit) => {
    const { body } = await convertFormDataAsync(options.body, 'test-boundary');
    const multipart = Buffer.from(body).toString('latin1');
    expect(multipart).toContain('name="capture"; filename="synthetic.jpg"');
    expect(multipart).toContain('content-type: image/jpeg');
    expect(multipart).toContain('\r\n\r\n\x01\x02\x03\r\n--test-boundary--');
    return new Response(JSON.stringify({ status: 'PENDING' }), { status: 201 });
  });
  await expect(upload()).resolves.toBe('PENDING');
  expect(mockFetch).toHaveBeenCalledWith(endpoint, expect.objectContaining({
    method: 'POST', headers: { Authorization: 'Bearer test-token', 'X-Face-Consent': 'face-enrollment-v1' },
  }));
});

it('keeps browser Blob uploads on browser fetch', async () => {
  mockPlatform.OS = 'web';
  globalThis.FormData = originalFormData;
  const browser = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(new Blob(['synthetic'], { type: 'image/jpeg' })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'PENDING' }), { status: 201 }));
  try {
    await expect(upload('data:image/jpeg;base64,c3ludGhldGlj')).resolves.toBe('PENDING');
    const [, options] = browser.mock.calls[1];
    const capture = (options?.body as FormData).get('capture') as File;
    expect(capture.name).toBe('capture.jpg');
    expect(capture.type).toBe('image/jpeg');
    expect(options?.headers).toEqual({ Authorization: 'Bearer test-token', 'X-Face-Consent': 'face-enrollment-v1' });
    expect(mockFetch).not.toHaveBeenCalled();
  } finally {
    browser.mockRestore();
  }
});

it('rejects invalid or missing file captures before any network request', async () => {
  await expect(upload('content://synthetic')).rejects.toMatchObject({ stage: 'capture', code: 'invalid_file_uri' });
  mockFile.exists = false;
  await expect(upload()).rejects.toMatchObject({ stage: 'capture', code: 'missing_image' });
  expect(mockFetch).not.toHaveBeenCalled();
});

it.each([
  ['NSURLErrorDomain Code=-1202 internal detail', 'upload_tls'],
  ['NSURLErrorDomain Code=-1001 internal detail', 'upload_timeout'],
  ['Network request failed', 'upload_network'],
])('reports a safe transport code %s', async (message, code) => {
  mockFetch.mockRejectedValue(new Error(message));
  await expect(upload()).rejects.toMatchObject({ stage: 'upload', code, message: code });
});

it('classifies an Expo multipart serializer failure before treating it as a network error', async () => {
  mockFetch.mockRejectedValue(new Error('Unsupported FormDataPart implementation'));
  await expect(upload()).rejects.toMatchObject({ stage: 'capture', code: 'upload_format' });
});

it('rejects an oversized native image before preparing the request', async () => {
  mockFile.size = 10 * 1024 * 1024 + 1;
  await expect(upload()).rejects.toMatchObject({ stage: 'capture', code: 'image_too_large' });
  expect(mockFetch).not.toHaveBeenCalled();
});

it('distinguishes malformed success bodies from HTTP errors', async () => {
  mockFetch.mockResolvedValueOnce(new Response('not JSON', { status: 201 }))
    .mockResolvedValueOnce(new Response('not JSON', { status: 502 }));
  await expect(upload()).rejects.toMatchObject({ stage: 'upload_response', code: 'invalid_json' });
  await expect(upload()).rejects.toMatchObject({ stage: 'upload_response', code: 'http_502' });
});

it('parses the face comparison without accepting a liveness claim', async () => {
  const verify = () => requestFaceVerification(
    'https://enrollment.example.test/face-verification', 'test-token', new AbortController().signal, uri,
  );
  mockFetch
    .mockResolvedValueOnce(new Response(JSON.stringify({ face_match: true, liveness_verified: false })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ face_match: false, liveness_verified: false })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ face_match: true, liveness_verified: true })));
  await expect(verify()).resolves.toBe('MATCHED');
  await expect(verify()).resolves.toBe('FACE_MISMATCH');
  await expect(verify()).rejects.toMatchObject({ stage: 'upload_response', code: 'invalid_status' });
});

it('issues single straight pose challenges and submits attendance without Wi-Fi IPv4', async () => {
  const challengeId = 'a'.repeat(32);
  const sample = { latitude: 10.77, longitude: 106.7, accuracy: 12, timestamp: 1_700_000_000_000 };
  const browser = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(JSON.stringify({ challenge_id: challengeId, poses: ['STRAIGHT'], expires_in_seconds: 90 })))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      challenge_id: challengeId,
      poses: ['STRAIGHT', 'LEFT', 'STRAIGHT', 'RIGHT', 'STRAIGHT'],
      expires_in_seconds: 90,
    })))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      outcome: 'ACCEPTED',
      decided_at: '2026-12-15T05:00:00Z',
      ipv4_evidence_source: 'NOT_REQUIRED',
    })));
  try {
    const challenge = await issueLiveness(
      'https://enrollment.example.test/attendance-mvp',
      'schedule-1',
      'CHECK_IN',
      'test-token',
      new AbortController().signal,
    );
    expect(challenge).toEqual({ id: challengeId, poses: ['STRAIGHT'], expiresIn: 90 });

    await expect(issueLiveness(
      'https://enrollment.example.test/attendance-mvp',
      'schedule-1',
      'CHECK_IN',
      'test-token',
      new AbortController().signal,
    )).rejects.toMatchObject({ stage: 'upload_response', code: 'invalid_status' });

    await expect(submitMvpAttendance(
      'https://enrollment.example.test/attendance-mvp',
      'schedule-1',
      'CHECK_IN',
      challengeId,
      'test-token',
      new AbortController().signal,
      sample,
    )).resolves.toEqual({ decidedAt: '2026-12-15T05:00:00Z' });

    const [, submitOptions] = browser.mock.calls[2];
    expect(JSON.parse(String(submitOptions?.body))).toEqual({ sample });
  } finally {
    browser.mockRestore();
  }
});
