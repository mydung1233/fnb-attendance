import { Platform } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { supabase } from '@/src/lib/supabase';
import type { GpsSample } from './types';

export const ENROLLMENT_CONSENT = 'face-enrollment-v1';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export type EnrollmentStatus = 'ACTIVE' | 'PENDING' | 'REJECTED' | 'NOT_ENROLLED';
export type EnrollmentDecision = { status: EnrollmentStatus; rejectionReason: string | null };

function isEnrollmentStatus(value: unknown): value is EnrollmentStatus {
  return value === 'ACTIVE' || value === 'PENDING' || value === 'REJECTED' || value === 'NOT_ENROLLED';
}

type Stage = 'status_rpc' | 'status_response' | 'capture' | 'upload' | 'upload_response' | 'delete';

export class EnrollmentError extends Error {
  constructor(readonly stage: Stage, readonly code: string) {
    super(code);
  }
}

export function deleteMyEnrollment() {
  return supabase.rpc('delete_my_face_enrollment');
}

export async function readEnrollmentDecision(signal: AbortSignal): Promise<EnrollmentDecision> {
  let result;
  try {
    result = await supabase.rpc('my_face_enrollment_decision').abortSignal(signal);
  } catch {
    throw new EnrollmentError('status_rpc', 'status_network');
  }
  const { data, error, status } = result;
  if (error) {
    if (status === 401 || error.code === 'PGRST301' || error.code === 'PGRST303') {
      throw new EnrollmentError('status_rpc', 'invalid_session');
    }
    if (status === 403 || error.code === '42501') throw new EnrollmentError('status_rpc', 'enrollment_forbidden');
    if (status === 0) throw new EnrollmentError('status_rpc', 'status_network');
    if (error.code === 'PGRST202') throw new EnrollmentError('status_rpc', 'status_function_unavailable');
    throw new EnrollmentError('status_rpc', `http_${status}`);
  }
  const row = Array.isArray(data) ? data[0] as { status?: unknown; rejection_reason?: unknown } | undefined : undefined;
  if (!row || !isEnrollmentStatus(row.status) ||
      (row.rejection_reason !== null && typeof row.rejection_reason !== 'string')) {
    throw new EnrollmentError('status_response', 'invalid_status');
  }
  return { status: row.status, rejectionReason: row.rejection_reason };
}

export async function readEnrollmentStatus(signal: AbortSignal): Promise<EnrollmentStatus> {
  return (await readEnrollmentDecision(signal)).status;
}

export function enrollmentEndpoint(value = process.env.EXPO_PUBLIC_ENROLLMENT_ORIGIN): string | undefined {
  if (!value) return;
  try {
    const origin = new URL(value);
    if (origin.protocol === 'https:' && !origin.username && !origin.password &&
        origin.pathname === '/' && !origin.search && !origin.hash) {
      if (!origin.hostname.endsWith('.ngrok-free.dev') && Platform.OS === 'web' && typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
          window.location.port === '8081') {
        return 'http://127.0.0.1:8001/enrollment';
      }
      return origin.origin + '/enrollment';
    }
  } catch {
    // An invalid public origin leaves submission disabled.
  }
}

export function aiHeaders(endpoint: string, token: string): Record<string, string> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (new URL(endpoint).hostname.endsWith('.ngrok-free.dev')) headers['ngrok-skip-browser-warning'] = 'true';
  return headers;
}

export function faceEnrollmentReviewEndpoint(): string | undefined {
  return enrollmentEndpoint()?.replace(/\/enrollment$/, '/face-enrollment-review');
}

async function waitRetryDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}

async function fetchWithRetry(input: string, init: RequestInit, signal: AbortSignal): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (signal.aborted) throw error;
    await waitRetryDelay(350, signal);
    if (signal.aborted) throw error;
    return fetch(input, init);
  }
}

async function uploadFaceCapture(endpoint: string, token: string, signal: AbortSignal, capture: string | string[]) {
  const headers = aiHeaders(endpoint, token);
  const body = new FormData();
  const nativeFiles: File[] = [];
  headers['X-Face-Consent'] = ENROLLMENT_CONSENT;
  const sequence = Array.isArray(capture);
  for (const [index, uri] of (sequence ? capture : [capture]).entries()) {
    const field = sequence ? `frame${index}` : 'capture';
    const cap = sequence ? 3 * 1024 * 1024 : MAX_IMAGE_BYTES;
    if (Platform.OS === 'web') {
      if (!uri.startsWith('data:image/jpeg;base64,')) throw new EnrollmentError('capture', 'invalid_image');
      let image: Blob;
      try {
        image = await fetch(uri, { signal }).then((response) => response.blob());
      } catch {
        throw new EnrollmentError('capture', 'invalid_image');
      }
      validateCaptureSize(image.size, cap);
      body.append(field, image, `${field}.jpg`);
    } else {
      if (!uri.startsWith('file:///')) throw new EnrollmentError('capture', 'invalid_file_uri');
      let nativeFile: File;
      try {
        nativeFile = new File(uri);
      } catch {
        throw new EnrollmentError('capture', 'invalid_file_uri');
      }
      validateCaptureSize(captureSize(nativeFile), cap);
      nativeFiles.push(nativeFile);
      body.append(field, nativeFile);
    }
  }
  let response: Pick<Response, 'status' | 'ok' | 'json'>;
  try {
    const upload = Platform.OS === 'web' ? fetch : expoFetch;
    response = await upload(endpoint, { method: 'POST', headers, body, signal, redirect: 'error' });
  } catch (error) {
    if (nativeFiles.some((file) => !captureSize(file))) throw new EnrollmentError('capture', 'missing_image');
    // Inspect only known transport markers. Never surface the native error message or URI.
    const message = error instanceof Error ? error.message : '';
    if (/^Unsupported FormData(?:Part)? implementation$/.test(message)) {
      throw new EnrollmentError('capture', 'upload_format');
    }
    if (/NSURLErrorDomain\s+Code=-1001\b|\b(?:timed out|ETIMEDOUT|SocketTimeoutException)\b/i.test(message)) {
      throw new EnrollmentError('upload', 'upload_timeout');
    }
    if (/NSURLErrorDomain\s+Code=-120[0-6]\b|SSLHandshakeException|certificate verify failed/i.test(message)) {
      throw new EnrollmentError('upload', 'upload_tls');
    }
    throw new EnrollmentError('upload', 'upload_network');
  }
  let result;
  try {
    result = await response.json();
  } catch {
    if (response.ok) throw new EnrollmentError('upload_response', 'invalid_json');
  }
  if (!response.ok) {
    const code = result?.detail?.code;
    const known = ['invalid_session', 'enrollment_forbidden', 'spoof_detected', 'face_not_found',
      'multiple_faces', 'invalid_image', 'image_too_large', 'already_enrolled', 'enrollment_changed',
      'enrollment_pending',
      'duplicate_face', 'duplicate_check_unavailable',
      'not_enrolled', 'template_incompatible', 'verification_unavailable', 'model_unavailable', 'inference_failed',
      'schedule_unavailable', 'challenge_unavailable', 'challenge_expired', 'frames_repeated',
      'pose_unclear', 'movement_mismatch', 'face_mismatch', 'liveness_busy'];
    throw new EnrollmentError('upload_response', known.includes(code) ? code : `http_${response.status}`);
  }
  return { status: response.status, result };
}

export type HeadPose = 'STRAIGHT' | 'LEFT' | 'RIGHT';
export type LivenessAction = 'CHECK_IN' | 'CHECK_OUT';
export type LivenessChallenge = { id: string; poses: HeadPose[]; expiresIn: number };
export const livenessEndpoint = () => enrollmentEndpoint()?.replace(/\/enrollment$/, '/face-liveness');
export const mvpAttendanceEndpoint = () => enrollmentEndpoint()?.replace(/\/enrollment$/, '/attendance-mvp');

function challengePath(endpoint: string, scheduleId: string, action: LivenessAction) {
  return `${endpoint}/${encodeURIComponent(scheduleId)}/${action}`;
}

export async function issueLiveness(endpoint: string, scheduleId: string, action: LivenessAction,
  token: string, signal: AbortSignal): Promise<LivenessChallenge> {
  let response: Response;
  try {
    response = await fetchWithRetry(challengePath(endpoint, scheduleId, action), {
      method: 'POST', headers: aiHeaders(endpoint, token), signal, redirect: 'error',
    }, signal);
  } catch {
    throw new EnrollmentError('upload', 'upload_network');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if ([502, 503, 504, 530].includes(response.status) && !data?.detail?.code) {
      throw new EnrollmentError('upload_response', 'tunnel_unavailable');
    }
    const code = data?.detail?.code;
    throw new EnrollmentError('upload_response', typeof code === 'string' ? code : `http_${response.status}`);
  }
  if (!data || typeof data.challenge_id !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(data.challenge_id) ||
      !Array.isArray(data.poses) || data.poses.length !== 1 || data.poses[0] !== 'STRAIGHT' ||
      !Number.isInteger(data.expires_in_seconds) ||
      data.expires_in_seconds <= 0 || data.expires_in_seconds > 90) {
    throw new EnrollmentError('upload_response', 'invalid_status');
  }
  return { id: data.challenge_id, poses: data.poses, expiresIn: data.expires_in_seconds };
}

export async function submitLiveness(endpoint: string, scheduleId: string, action: LivenessAction, challengeId: string,
  token: string, signal: AbortSignal, frames: string[]) {
  const { status, result } = await uploadFaceCapture(
    `${challengePath(endpoint, scheduleId, action)}/${encodeURIComponent(challengeId)}`, token, signal, frames,
  );
  if (status !== 200 || result?.face_match !== true || result?.liveness_verified !== true) {
    throw new EnrollmentError('upload_response', 'invalid_status');
  }
}

export async function submitMvpAttendance(endpoint: string, scheduleId: string, action: LivenessAction, challengeId: string,
  token: string, signal: AbortSignal, sample: GpsSample, reportedIpv4?: string | null): Promise<{ decidedAt?: string | null }> {
  let response: Response;
  try {
    response = await fetchWithRetry(`${challengePath(endpoint, scheduleId, action)}/${encodeURIComponent(challengeId)}/submit`, {
      method: 'POST', signal, redirect: 'error',
      headers: { ...aiHeaders(endpoint, token), 'Content-Type': 'application/json' },
      body: JSON.stringify(reportedIpv4 ? { sample, reportedIpv4 } : { sample }),
    }, signal);
  } catch {
    throw new EnrollmentError('upload', 'upload_network');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.outcome !== 'ACCEPTED') {
    const code = result?.detail?.code;
    throw new EnrollmentError('upload_response', typeof code === 'string' ? code : 'attendance_unavailable');
  }
  return { decidedAt: typeof result?.decided_at === 'string' ? result.decided_at : null };
}

export async function requestEnrollment(endpoint: string, token: string, signal: AbortSignal, capture: string) {
  const { status, result } = await uploadFaceCapture(endpoint, token, signal, capture);
  if (status !== 201 || result?.status !== 'PENDING') {
    throw new EnrollmentError('upload_response', 'invalid_status');
  }
  return 'PENDING' as const;
}

export async function requestFaceVerification(endpoint: string, token: string, signal: AbortSignal, capture: string) {
  const { status, result } = await uploadFaceCapture(endpoint, token, signal, capture);
  if (status !== 200 || typeof result?.face_match !== 'boolean' || result.liveness_verified !== false) {
    throw new EnrollmentError('upload_response', 'invalid_status');
  }
  return result.face_match ? 'MATCHED' as const : 'FACE_MISMATCH' as const;
}

function captureSize(file: File): number {
  try {
    return file.exists ? file.size : 0;
  } catch {
    return 0;
  }
}

function validateCaptureSize(size: number, maxBytes: number) {
  if (!Number.isFinite(size) || size <= 0) throw new EnrollmentError('capture', 'missing_image');
  if (size > maxBytes) throw new EnrollmentError('capture', 'image_too_large');
}
