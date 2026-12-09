import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, Platform } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { refreshReminders } from '@/src/notifications/signals';
import { getCurrentPublicIpv4, getWifiConnectionStatus, readPublicIpv4 } from '@/src/services/network.service';
import { discardCameraPicture } from './CameraPreview';
import { readPersonalAttendanceSession } from './checkInService';
import { attendancePoseInstructions, attendanceVerificationMessages } from './FaceVerification';
import {
  EnrollmentError, issueLiveness, mvpAttendanceEndpoint, submitLiveness, submitMvpAttendance,
  type LivenessAction, type LivenessChallenge,
} from './enrollmentService';
import { acquireForegroundGps } from './location';
import { previewAttendanceEvidence } from './verificationService';
import type { CheckInSession } from './checkIn';

type Attempt = {
  action: LivenessAction;
  controller: AbortController;
  frames: string[];
  challenge?: LivenessChallenge;
  timer?: ReturnType<typeof setTimeout>;
  submitting: boolean;
};
type Receipt = { action: LivenessAction; session: CheckInSession | null };

export function useAttendanceCapture(uid: string, scheduleId: string | undefined, refresh: () => Promise<boolean>) {
  const { session } = useSession();
  const token = session?.access_token;
  const endpoint = mvpAttendanceEndpoint();
  const current = useRef<Attempt | null>(null);
  const preview = useRef<AbortController | null>(null);
  const [connection, setConnection] = useState('Chưa xác định');
  const [ip, setIp] = useState('');
  const [ipStatus, setIpStatus] = useState('Chưa kiểm tra');
  const [gpsStatus, setGpsStatus] = useState('Chưa xác định');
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
    const controller = new AbortController();
    preview.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    void getWifiConnectionStatus().then(value => {
      if (!controller.signal.aborted) setConnection(value.isWifi ? 'Wi-Fi' : value.label);
    }).catch(() => {});
    void readPublicIpv4(controller.signal).then(value => {
      if (!controller.signal.aborted) setIp(value);
    }).catch(() => {});
    return () => { clearTimeout(timeout); controller.abort(); cancel(); };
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
    if (code === 'IP_MISMATCH') setIpStatus('Không khớp');
    if (code === 'GPS_OUTSIDE_RADIUS') setGpsStatus('Ngoài phạm vi');
    setError(attendanceVerificationMessages[code] ?? 'Không thể xác minh lúc này. Vui lòng thử lại.');
    cancel();
    if (attempt.submitting || ['ALREADY_CHECKED_IN', 'ALREADY_CHECKED_OUT', 'OTHER_SESSION_OPEN',
      'NO_OPEN_SESSION', 'VERIFICATION_CONTEXT_CHANGED'].includes(code)) void refresh();
  }

  async function evidence(attempt: Attempt, initial = false) {
    const signal = attempt.controller.signal;
    setProgress('Đang kiểm tra vị trí…');
    const gps = await acquireForegroundGps(signal);
    if (signal.aborted) return;
    if ('error' in gps) {
      setGpsStatus('Chưa xác định');
      throw new EnrollmentError('capture', gps.error);
    }
    setProgress('Đang kiểm tra mạng…');
    if (initial) clock(attempt, 12_000, 'Không lấy được địa chỉ IP kịp thời. Vui lòng thử lại.');
    const connection = await getWifiConnectionStatus().catch(() => null);
    if (signal.aborted) return;
    setConnection(connection?.isWifi ? 'Wi-Fi' : connection?.label ?? 'Chưa xác định');
    const reportedIp = await getCurrentPublicIpv4({ allowUnknownNetwork: Platform.OS === 'web', signal }).catch(() => null);
    if (signal.aborted) return;
    if (!reportedIp) {
      setIpStatus('Chưa kiểm tra');
      throw new EnrollmentError('capture', 'IP_OBSERVATION_INVALID');
    }
    if (!initial && ip !== reportedIp) setIpStatus('Chưa kiểm tra');
    setIp(reportedIp);
    return { sample: gps.sample, reportedIp };
  }

  function showPose(challenge: LivenessChallenge, index: number) {
    setPose({ instruction: attendancePoseInstructions[challenge.poses[index]], step: index + 1, total: challenge.poses.length });
  }

  async function start(action: LivenessAction) {
    if (!endpoint || !token || !scheduleId || current.current || receipt) return;
    preview.current?.abort();
    const attempt: Attempt = { action, controller: new AbortController(), frames: [], submitting: false };
    current.current = attempt;
    setError('');
    setIpStatus('Chưa kiểm tra');
    setGpsStatus('Chưa xác định');
    const signal = attempt.controller.signal;
    try {
      const reading = await evidence(attempt, true);
      if (!reading || current.current !== attempt) return;
      clock(attempt, 25_000, 'Kiểm tra quá thời gian chờ. Vui lòng thử lại.');
      const result = await previewAttendanceEvidence(scheduleId, reading.sample, reading.reportedIp, signal);
      if (current.current !== attempt) return;
      if (!result) throw new EnrollmentError('upload', 'verification_unavailable');
      setIpStatus(result.ipv4 === 'IP_MATCH' ? 'Khớp chi nhánh' : result.ipv4 === 'IP_MISMATCH' ? 'Không khớp' : 'Chưa kiểm tra');
      setGpsStatus(result.gps === 'GPS_WITHIN_RADIUS' ? 'Trong phạm vi'
        : result.gps === 'GPS_OUTSIDE_RADIUS' ? 'Ngoài phạm vi' : 'Chưa xác định');
      if (result.gps !== 'GPS_WITHIN_RADIUS') throw new EnrollmentError('capture', result.gps);
      if (result.ipv4 !== 'IP_MATCH') throw new EnrollmentError('capture', result.ipv4);
      setProgress('Đang chuẩn bị xác minh khuôn mặt…');
      const challenge = await issueLiveness(endpoint, scheduleId, action, token, signal);
      if (current.current !== attempt) return;
      attempt.challenge = challenge;
      clock(attempt, challenge.expiresIn * 1_000, attendanceVerificationMessages.challenge_expired);
      showPose(challenge, 0);
      setProgress('');
    } catch (failure) {
      fail(attempt, failure);
    }
  }

  function resetSelection() {
    cancel();
    setError('');
    setIpStatus('Chưa kiểm tra');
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
      showPose(challenge, attempt.frames.length);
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
      // The transaction requires a fresh GPS fix obtained after the challenge was issued.
      const reading = await evidence(attempt);
      if (!reading || current.current !== attempt) return;
      setProgress('Đang ghi nhận chấm công…');
      attempt.submitting = true;
      await submitMvpAttendance(endpoint, scheduleId, action, challenge.id, token, signal, reading.sample, reading.reportedIp);
      refreshReminders();
      if (current.current !== attempt) return;
      setReceipt({ action, session: null });
      setProgress('Đang tải giờ chấm công…');
      const recorded = await readPersonalAttendanceSession(uid, scheduleId, signal).catch(() => null);
      if (current.current !== attempt) return;
      setReceipt({ action, session: recorded });
      cancel();
      void refresh();
    } catch (failure) {
      fail(attempt, failure);
    }
  }

  return { connection, ip, ipStatus, gpsStatus, pose, progress, error, receipt,
    available: !!endpoint && !!token, busy: !!progress || !!pose, start, capture, cancel, resetSelection };
}
