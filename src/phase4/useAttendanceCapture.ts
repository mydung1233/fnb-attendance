import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, Platform } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { refreshReminders } from '@/src/notifications/signals';
import { discardCameraPicture } from './CameraPreview';
import type { AttendanceBranch, CheckInSession } from './checkIn';
import { readPersonalAttendanceSession } from './checkInService';
import { attendanceVerificationMessages } from './FaceVerification';
import {
  EnrollmentError, issueLiveness, mvpAttendanceEndpoint, submitLiveness, submitMvpAttendance,
  type LivenessAction, type LivenessChallenge,
} from './enrollmentService';
import { haversineDistanceM } from './gpsValidation';
import { acquireBestForegroundGps, watchForegroundGps } from './location';
import type { GpsSample } from './types';

type GpsAcquisition = Awaited<ReturnType<typeof acquireBestForegroundGps>>;

type Attempt = {
  action: LivenessAction;
  controller: AbortController;
  frames: string[];
  challenge?: LivenessChallenge;
  issuedAtMs?: number;
  gpsPromise?: Promise<GpsAcquisition>;
  timer?: ReturnType<typeof setTimeout>;
  submitting: boolean;
};
type Receipt = { action: LivenessAction; session: CheckInSession | null; recordedAt?: string | null };

function formatLiveGpsStatus(sample: GpsSample | undefined, branch: AttendanceBranch | null | undefined): string | undefined {
  if (!sample || !branch) return undefined;
  if (sample.mocked) return 'Phát hiện vị trí giả lập';
  const acc = Math.round(sample.accuracy ?? 0);
  if (sample.accuracy != null && sample.accuracy > 200) {
    return `Tín hiệu GPS quá yếu (±${acc} m)`;
  }
  const distance = haversineDistanceM(sample, branch);
  if (distance === null) return undefined;
  const distRounded = Math.round(distance);
  return distance <= branch.attendance_radius_m
    ? `Trong phạm vi · Cách ${distRounded} m (±${acc} m)`
    : `Ngoài phạm vi · Cách ${distRounded} m (±${acc} m)`;
}

export function useAttendanceCapture(
  uid: string,
  scheduleId: string | undefined,
  refresh: () => Promise<boolean>,
  branch?: AttendanceBranch | null,
) {
  const { session } = useSession();
  const token = session?.access_token;
  const endpoint = mvpAttendanceEndpoint();
  const current = useRef<Attempt | null>(null);
  const [gpsStatus, setGpsStatus] = useState('Chưa xác định');
  const [liveSample, setLiveSample] = useState<GpsSample>();
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [pose, setPose] = useState<{ instruction: string; step: number; total: number }>();
  const [receipt, setReceipt] = useState<Receipt>();

  const cancel = useCallback(() => {
    const attempt = current.current;
    current.current = null;
    if (attempt) {
      clearTimeout(attempt.timer);
      attempt.controller.abort();
      attempt.frames.forEach(discardCameraPicture);
    }
    setPose(undefined);
    setProgress('');
  }, []);

  useFocusEffect(useCallback(() => {
    const stopGpsWatch = watchForegroundGps((sample) => {
      setLiveSample(sample);
    });
    return () => {
      stopGpsWatch();
      cancel();
    };
  }, [cancel]));

  useEffect(() => {
    if (Platform.OS === 'web') {
      const hidden = () => { if (document.visibilityState === 'hidden') cancel(); };
      document.addEventListener('visibilitychange', hidden);
      return () => document.removeEventListener('visibilitychange', hidden);
    }
    const listener = AppState.addEventListener('change', state => { if (state === 'background') cancel(); });
    return () => listener.remove();
  }, [cancel]);

  function clock(attempt: Attempt, duration: number, message: string) {
    clearTimeout(attempt.timer);
    attempt.timer = setTimeout(() => {
      if (current.current !== attempt) return;
      cancel();
      setError(message);
      if (attempt.submitting) void refresh();
    }, duration);
  }

  function fail(attempt: Attempt, failure: unknown) {
    if (current.current !== attempt) return;
    const code = failure instanceof EnrollmentError ? failure.code : '';
    if (code === 'GPS_OUTSIDE_RADIUS') setGpsStatus('Ngoài phạm vi');
    setError(attendanceVerificationMessages[code] ?? 'Không thể xác minh lúc này. Vui lòng thử lại.');
    cancel();
    if (attempt.submitting || ['ALREADY_CHECKED_IN', 'ALREADY_CHECKED_OUT', 'OTHER_SESSION_OPEN',
      'NO_OPEN_SESSION', 'VERIFICATION_CONTEXT_CHANGED'].includes(code)) void refresh();
  }

  async function start(action: LivenessAction) {
    if (!endpoint || !token || !scheduleId || current.current || receipt) return;
    const attempt: Attempt = { action, controller: new AbortController(), frames: [], submitting: false };
    current.current = attempt;
    setError('');
    setGpsStatus('Đang lấy vị trí…');
    setProgress('Đang chuẩn bị xác minh…');
    const signal = attempt.controller.signal;
    clock(attempt, 20_000, 'Kiểm tra quá thời gian chờ. Vui lòng thử lại.');
    try {
      const challenge = await issueLiveness(endpoint, scheduleId, action, token, signal);
      if (current.current !== attempt) return;
      const issuedAtMs = Date.now();
      attempt.challenge = challenge;
      attempt.issuedAtMs = issuedAtMs;
      clock(attempt, challenge.expiresIn * 1_000, attendanceVerificationMessages.challenge_expired);
      attempt.gpsPromise = acquireBestForegroundGps(signal, {
        minTimestampMs: issuedAtMs,
        targetAccuracyM: 25,
        refineWindowMs: 1_500,
      }).then((gps) => {
        if (current.current === attempt) {
          if ('error' in gps) setGpsStatus('Chưa xác định');
          else {
            setLiveSample(gps.sample);
            setGpsStatus('Đã lấy vị trí');
          }
        }
        return gps;
      });
      setPose({
        instruction: 'Nhìn thẳng vào khung — hệ thống sẽ tự động chụp',
        step: 1,
        total: challenge.poses.length,
      });
      setProgress('');
    } catch (failure) {
      fail(attempt, failure);
    }
  }

  function resetSelection() {
    cancel();
    setError('');
    setGpsStatus('Chưa xác định');
  }

  async function capture(uri: string) {
    const attempt = current.current;
    const challenge = attempt?.challenge;
    if (!attempt || !challenge || attempt.frames.length >= challenge.poses.length || !token || !endpoint || !scheduleId) {
      discardCameraPicture(uri);
      return;
    }
    attempt.frames.push(uri);
    if (attempt.frames.length < challenge.poses.length) {
      setPose({
        instruction: 'Nhìn thẳng vào khung — hệ thống sẽ tự động chụp',
        step: attempt.frames.length + 1,
        total: challenge.poses.length,
      });
      return;
    }
    const signal = attempt.controller.signal;
    const action = attempt.action;
    setPose(undefined);
    setProgress('Đang xác minh khuôn mặt…');
    try {
      await submitLiveness(endpoint, scheduleId, action, challenge.id, token, signal, attempt.frames);
      if (current.current !== attempt) return;
      clock(attempt, 45_000, 'Đã hết thời gian xử lý. Hãy kiểm tra lịch sử trước khi thử lại.');
      setProgress('Đang kiểm tra vị trí GPS…');
      const minTimestampMs = attempt.issuedAtMs ?? Date.now();
      let gps = attempt.gpsPromise
        ? await attempt.gpsPromise
        : await acquireBestForegroundGps(signal, { minTimestampMs, targetAccuracyM: 25, refineWindowMs: 1_500 });
      if (current.current !== attempt) return;
      if (!('error' in gps) && Date.now() - gps.sample.timestamp > 20_000) {
        gps = await acquireBestForegroundGps(signal, { minTimestampMs, targetAccuracyM: 25, refineWindowMs: 1_500 });
        if (current.current !== attempt) return;
      }
      if ('error' in gps) {
        setGpsStatus('Chưa xác định');
        throw new EnrollmentError('capture', gps.error);
      }
      setLiveSample(gps.sample);
      setGpsStatus('Đã lấy vị trí');
      setProgress('Đang ghi nhận chấm công…');
      attempt.submitting = true;
      const { decidedAt } = await submitMvpAttendance(
        endpoint, scheduleId, action, challenge.id, token, signal, gps.sample,
      );
      setGpsStatus('Trong phạm vi');
      refreshReminders();
      if (current.current !== attempt) return;
      if (decidedAt) {
        setReceipt({ action, session: null, recordedAt: decidedAt });
      } else {
        setReceipt({ action, session: null });
        setProgress('Đang tải giờ chấm công…');
        const recorded = await readPersonalAttendanceSession(uid, scheduleId, signal).catch(() => null);
        if (current.current !== attempt) return;
        setReceipt({ action, session: recorded });
      }
      cancel();
      void refresh();
    } catch (failure) {
      fail(attempt, failure);
    }
  }

  const liveFormatted = formatLiveGpsStatus(liveSample, branch);
  const gpsDisplayStatus = (gpsStatus === 'Chưa xác định' || gpsStatus === 'Đang lấy vị trí…') && liveFormatted
    ? liveFormatted
    : gpsStatus;

  return {
    gpsStatus: gpsDisplayStatus, pose, progress, error, receipt,
    available: !!endpoint && !!token, busy: !!progress || !!pose, start, capture, cancel, resetSelection,
  };
}
