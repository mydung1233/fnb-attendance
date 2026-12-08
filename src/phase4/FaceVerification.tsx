import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { AppState, Platform, Text, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { Action } from '@/src/components/scheduling/Workspace';
import { attendanceStyles as s } from '@/src/styles/attendance.styles';
import { getCurrentPublicIpv4 } from '@/src/services/network.service';
import { acquireForegroundGps } from './location';
import { gpsMessages } from './errors';
import { FaceCamera } from './FaceCamera';
import { discardCameraPicture } from './CameraPreview';
import { EnrollmentError, issueLiveness, livenessEndpoint, mvpAttendanceEndpoint, submitLiveness, submitMvpAttendance,
  type HeadPose, type LivenessAction, type LivenessChallenge } from './enrollmentService';

export const attendanceVerificationMessages: Record<string, string> = {
  ...gpsMessages,
  IP_OBSERVATION_INVALID: 'Thiết bị chưa gửi được Public IPv4 hợp lệ.',
  IP_MISMATCH: 'Public IPv4 thiết bị báo cáo không khớp chi nhánh.',
  MANDATORY_IP_UNCONFIGURED: 'Chi nhánh chưa cấu hình Public IPv4 bắt buộc.',
  CHECK_IN_WINDOW: 'Ngoài khung giờ chấm công vào.',
  NO_OPEN_SESSION: 'Chưa có phiên chấm công mở.',
  ALREADY_CHECKED_IN: 'Ca này đã chấm công vào.',
  ALREADY_CHECKED_OUT: 'Ca này đã chấm công ra.',
  CHECKOUT_DEADLINE: 'Đã quá hạn chấm công ra.',
  CHECK_OUT_WINDOW: 'Giờ ra phải sau giờ vào.',
  OTHER_SESSION_OPEN: 'Bạn đang có phiên chấm công khác chưa đóng.',
  SCHEDULE_UNAVAILABLE: 'Ca này không còn khả dụng cho tài khoản của bạn.',
  SCHEDULE_CANCELLED: 'Ca này đã bị hủy.',
  EMPLOYEE_INACTIVE: 'Tài khoản nhân viên hiện không hoạt động.',
  EMPLOYEE_NOT_STARTED: 'Bạn chưa đến ngày bắt đầu làm việc.',
  BRANCH_INACTIVE: 'Chi nhánh hiện không hoạt động.',
  ASSIGNMENT_INVALID: 'Bạn chưa có phân công hiệu lực cho ca này.',
  VERIFICATION_CONTEXT_CHANGED: 'Thông tin ca hoặc chi nhánh đã thay đổi. Hãy tải lại và thử lại.',
  VERIFICATION_REQUIRED: 'Chưa đủ kết quả xác minh để ghi chấm công.',
  CHALLENGE_UNAVAILABLE: 'Thử thách đã dùng hoặc không còn hợp lệ. Hãy bắt đầu lại.',
  attendance_unavailable: 'Dịch vụ ghi nhận chấm công hiện không khả dụng.',
  verification_unavailable: 'Dịch vụ xác minh khuôn mặt hiện không khả dụng.',
  model_unavailable: 'Dịch vụ xác minh khuôn mặt chưa sẵn sàng.',
  inference_failed: 'Không xử lý được hình ảnh. Hãy thử lại ở nơi đủ sáng.',
  liveness_busy: 'Dịch vụ xác minh đang bận. Vui lòng thử lại.',
  ENROLLMENT_CHANGED: 'Mẫu khuôn mặt đã thay đổi. Hãy bắt đầu lại.',
  CHALLENGE_EXPIRED: 'Thử thách đã hết hạn. Hãy bắt đầu lại.',
  not_enrolled: 'Bạn chưa đăng ký khuôn mặt.',
  enrollment_changed: 'Mẫu đăng ký đã thay đổi. Vui lòng kiểm tra lại và thử lại.',
  template_incompatible: 'Mẫu khuôn mặt không tương thích với cấu hình xác minh hiện tại.',
  invalid_session: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
  enrollment_forbidden: 'Tài khoản này không được phép xác minh khuôn mặt.',
  face_not_found: 'Không tìm thấy khuôn mặt. Hãy nhìn thẳng vào camera.',
  multiple_faces: 'Chỉ để một khuôn mặt trong khung hình.',
  spoof_detected: 'Ảnh bị nghi là ảnh giả. Hãy nhìn trực tiếp vào camera.',
  invalid_image: 'Ảnh không hợp lệ. Hãy chụp lại.',
  image_too_large: 'Ảnh quá lớn. Hãy chụp lại.',
  missing_image: 'Ảnh tạm không còn trên thiết bị. Hãy chụp lại.',
  upload_format: 'Không thể chuẩn bị ảnh để gửi. Hãy chụp lại.',
  upload_timeout: 'Xác minh quá thời gian chờ. Vui lòng thử lại.',
  upload_network: 'Không kết nối được với dịch vụ xác minh. Kiểm tra phiên demo đang chạy và mở lại ứng dụng từ phiên đó.',
  tunnel_unavailable: 'Đường hầm xác minh không khả dụng. Hãy khởi động lại phiên demo và tải lại ứng dụng.',
  upload_tls: 'Không xác minh được kết nối HTTPS đến dịch vụ xử lý ảnh.',
  schedule_unavailable: 'Ca này không còn khả dụng cho tài khoản của bạn.',
  challenge_unavailable: 'Thử thách đã dùng hoặc không còn hợp lệ. Hãy bắt đầu lại.',
  challenge_expired: 'Thử thách đã hết hạn. Hãy bắt đầu lại.',
  frames_repeated: 'Phát hiện khung hình lặp lại. Hãy chụp trực tiếp lại.',
  pose_unclear: 'Không đọc rõ hướng khuôn mặt. Giữ đầu thẳng đứng và chụp lại.',
  movement_mismatch: 'Hướng quay chưa đúng thứ tự. Hãy thử lại theo từng hướng dẫn.',
  face_mismatch: 'Khuôn mặt không khớp hoặc không nhất quán giữa các khung hình.',
};

export const attendancePoseInstructions: Record<HeadPose, string> = {
  STRAIGHT: 'Nhìn thẳng vào camera.',
  LEFT: 'Quay nhẹ đầu sang bên trái của bạn.',
  RIGHT: 'Quay nhẹ đầu sang bên phải của bạn.',
};
const messages = attendanceVerificationMessages;
const instructions = attendancePoseInstructions;

type Attempt = LivenessChallenge & { action: LivenessAction };

export function FaceVerification({ scheduleId, mvp, onAttendance }: {
  scheduleId?: string; mvp?: boolean; onAttendance?: () => void;
}) {
  const { session } = useSession();
  const endpoint = mvp ? mvpAttendanceEndpoint() : livenessEndpoint();
  const [attempt, setAttempt] = useState<Attempt>();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState('');
  const [verified, setVerified] = useState(false);
  const current = useRef<AbortController | null>(null);
  const frames = useRef<string[]>([]);
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    clearTimeout(expiry.current);
    frames.current.forEach(discardCameraPicture);
    frames.current = [];
    setBusy(false);
    setAttempt(undefined);
    setStep(0);
  }, []);
  useFocusEffect(useCallback(() => {
    setOutcome('');
    setVerified(false);
    return cancel;
  }, [cancel]));

  useEffect(() => {
    const visibility = () => { if (document.visibilityState === 'hidden') cancel(); };
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', visibility);
      return () => document.removeEventListener('visibilitychange', visibility);
    }
    const listener = AppState?.addEventListener('change', (state) => { if (state === 'background') cancel(); });
    return () => listener?.remove();
  }, [cancel]);

  function showError(error: unknown) {
    setOutcome(error instanceof EnrollmentError && Object.hasOwn(messages, error.code)
      ? messages[error.code] : 'Chưa thể xác minh khuôn mặt. Vui lòng thử lại.');
  }

  async function start(action: LivenessAction) {
    if (!session?.access_token || !endpoint || !scheduleId || current.current || attempt) return;
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setOutcome('');
    setVerified(false);
    const timer = setTimeout(() => {
      if (current.current !== controller) return;
      cancel();
      setOutcome(messages.upload_timeout);
    }, 15_000);
    try {
      const challenge = await issueLiveness(endpoint, scheduleId, action, session.access_token, controller.signal);
      if (current.current !== controller) return;
      setAttempt({ ...challenge, action });
      expiry.current = setTimeout(() => {
        cancel();
        setOutcome(messages.challenge_expired);
      }, challenge.expiresIn * 1000);
    } catch (error) {
      if (current.current === controller) showError(error);
    } finally {
      clearTimeout(timer);
      if (current.current === controller) {
        current.current = null;
        setBusy(false);
      }
    }
  }

  async function captureFrame(uri: string) {
    if (!attempt || !session?.access_token || !endpoint || !scheduleId || current.current) {
      discardCameraPicture(uri);
      return;
    }
    frames.current.push(uri);
    setStep(frames.current.length);
    if (frames.current.length < attempt.poses.length) return;
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    try {
      await submitLiveness(endpoint, scheduleId, attempt.action, attempt.id, session.access_token, controller.signal, frames.current);
      if (current.current !== controller) return;
      if (mvp) {
        clearTimeout(expiry.current);
        expiry.current = setTimeout(() => {
          cancel();
          setOutcome('Đã hết thời gian ghi nhận. Hãy làm mới lịch để kiểm tra kết quả.');
        }, 45_000);
        setOutcome('Khuôn mặt và liveness đã đạt. Đang kiểm tra GPS và Public IPv4…');
        const [gps, ip] = await Promise.all([
          acquireForegroundGps(controller.signal),
          getCurrentPublicIpv4({ allowUnknownNetwork: Platform.OS === 'web', signal: controller.signal }).catch(() => null),
        ]);
        if (current.current !== controller) return;
        if ('error' in gps) throw new EnrollmentError('capture', gps.error);
        if (!ip) throw new EnrollmentError('capture', 'IP_OBSERVATION_INVALID');
        await submitMvpAttendance(endpoint, scheduleId, attempt.action, attempt.id, session.access_token, controller.signal, gps.sample, ip);
      }
      if (current.current === controller) {
        setVerified(true);
        setOutcome(mvp ? (attempt.action === 'CHECK_IN' ? 'Đã ghi chấm công vào.' : 'Đã ghi chấm công ra.')
          : 'Khuôn mặt khớp và đã hoàn thành thử thách chuyển động.');
        if (mvp) onAttendance?.();
      }
    } catch (error) {
      if (current.current === controller) showError(error);
    } finally {
      if (current.current === controller) cancel();
    }
  }

  return <View style={s.card}>
    <Text style={s.title}>Xác minh khuôn mặt</Text>
    <Text style={s.body}>Khuôn mặt 1:1: {verified ? 'Đạt trong thử thách vừa kiểm tra.' : 'Chưa đạt trong phiên này.'}</Text>
    <Text style={s.body}>Xác minh người thật: {verified ? 'Đạt kiểm tra chuyển động và chống giả mạo.' : 'Chưa đạt trong phiên này.'}</Text>
    <Text style={s.muted}>{mvp
      ? 'Thử thách quay đầu dùng FaceNet512 và FasNet. GPS và Public IPv4 được kiểm tra trước khi ghi chấm công.'
      : 'Thử thách quay đầu được kiểm tra cùng khuôn mặt. Bước này chưa ghi chấm công.'}</Text>
    {!endpoint && <Text style={s.warning}>Chưa cấu hình dịch vụ xác minh khuôn mặt.</Text>}
    {!scheduleId && <Text style={s.warning}>Chọn một ca cá nhân để thực hiện thử thách.</Text>}
    {busy && <Text accessibilityLiveRegion="polite">{attempt ? 'Đang kiểm tra khuôn mặt và chuyển động…' : 'Đang tạo thử thách…'}</Text>}
    {!!outcome && <Text accessibilityLiveRegion="polite" style={s.body}>{outcome}</Text>}
    {attempt ? <>
      {step < attempt.poses.length && <Text accessibilityLiveRegion="polite" style={s.title}>
        {step + 1}/{attempt.poses.length} · {instructions[attempt.poses[step]]} Giữ nguyên trước khi chụp.
      </Text>}
      {step < attempt.poses.length
        ? <FaceCamera submitting={busy} onFrame={(uri) => void captureFrame(uri)} onCancel={cancel} />
        : <Action onPress={cancel}>Hủy xác minh</Action>}
    </>
      : <View style={s.actions}>
        <Action disabled={!endpoint || !session?.access_token || !scheduleId || busy} onPress={() => void start('CHECK_IN')}>
          {mvp ? 'Đồng ý và chấm công vào' : 'Đồng ý và xác minh vào ca'}
        </Action>
        <Action disabled={!endpoint || !session?.access_token || !scheduleId || busy} onPress={() => void start('CHECK_OUT')}>
          {mvp ? 'Đồng ý và chấm công ra' : 'Đồng ý và xác minh ra ca'}
        </Action>
        <Action onPress={() => router.push('./face-enrollment')}>Đăng ký khuôn mặt</Action>
      </View>}
  </View>;
}
