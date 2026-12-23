import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { Action } from '@/src/components/scheduling/Workspace';
import { useSession } from '@/src/auth/SessionProvider';
import { attendanceStyles as s } from '@/src/styles/attendance.styles';
import { AttendanceAccess } from './AttendanceAccess';
import { FaceCamera } from './FaceCamera';
import { EnrollmentError, deleteMyEnrollment, enrollmentEndpoint, readEnrollmentDecision, requestEnrollment, type EnrollmentStatus } from './enrollmentService';

const errors: Record<string, string> = {
  invalid_session: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  enrollment_forbidden: 'Tài khoản này không có quyền đăng ký khuôn mặt.',
  spoof_detected: 'Ảnh không vượt qua kiểm tra chống giả mạo. Hãy chụp trực tiếp bằng camera.',
  face_not_found: 'Không tìm thấy khuôn mặt trong ảnh.',
  multiple_faces: 'Ảnh cần có đúng một khuôn mặt.',
  invalid_image: 'Ảnh không hợp lệ. Vui lòng chụp lại.',
  image_too_large: 'Ảnh quá lớn. Vui lòng chụp lại.',
  already_enrolled: 'Đã có mẫu đăng ký. Kiểm tra lại trạng thái trước khi tiếp tục.',
  enrollment_pending: 'Đăng ký đang chờ Admin duyệt. Vui lòng không gửi lại.',
  duplicate_face: 'Khuôn mặt có thể đã được đăng ký bằng tài khoản khác. Vui lòng liên hệ Admin để được hỗ trợ.',
  reset_blocked_by_pending: 'Đăng ký đang chờ Admin duyệt nên chưa thể reset khuôn mặt.',
  duplicate_check_unavailable: 'Chưa thể kiểm tra trùng khuôn mặt an toàn. Vui lòng thử lại sau hoặc liên hệ Admin.',
  enrollment_changed: 'Đăng ký đã thay đổi. Vui lòng kiểm tra lại trạng thái.',
  status_network: 'Không kết nối được với dịch vụ trạng thái. Vui lòng thử lại.',
  status_timeout: 'Kiểm tra trạng thái mất quá nhiều thời gian. Vui lòng thử lại.',
  status_function_unavailable: 'Dịch vụ chưa cung cấp chức năng kiểm tra trạng thái đăng ký.',
  invalid_status: 'Dịch vụ chưa trả về trạng thái đăng ký hợp lệ. Vui lòng thử lại.',
  upload_network: 'Không kết nối được với máy chủ xử lý ảnh. Vui lòng kiểm tra kết nối.',
  upload_tls: 'Không xác minh được kết nối HTTPS đến máy chủ xử lý ảnh.',
  upload_timeout: 'Chưa nhận được kết quả đăng ký. Hãy kiểm tra lại trạng thái trước khi gửi lại.',
  invalid_file_uri: 'Không đọc được địa chỉ ảnh trên thiết bị. Vui lòng chụp lại.',
  missing_image: 'Ảnh tạm không còn trên thiết bị. Vui lòng chụp lại.',
  upload_format: 'Không thể chuẩn bị ảnh để gửi. Hãy tải lại ứng dụng và chụp lại.',
  invalid_json: 'Máy chủ trả về kết quả không đọc được. Hãy kiểm tra lại trạng thái trước khi gửi lại.',
};

function EnrollmentPreparation() {
  const { session } = useSession();
  const token = session?.access_token;
  const endpoint = enrollmentEndpoint();
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<EnrollmentStatus>();
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [error, setError] = useState<EnrollmentError>();
  const [revision, refresh] = useState(0);
  const [cameraKey, resetCamera] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [working, setWorking] = useState(false);
  const submit = useRef<AbortController | null>(null);

  function reload() {
    setStatus(undefined);
    setRejectionReason(null);
    setError(undefined);
    refresh((value) => value + 1);
  }

  useEffect(() => {
    if (!endpoint || !token) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      setStatus(undefined);
      setRejectionReason(null);
      setConsent(false);
      setError(new EnrollmentError('status_rpc', 'status_timeout'));
    }, 15000);
    void readEnrollmentDecision(controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setStatus(result.status);
        setRejectionReason(result.rejectionReason);
        setError(undefined);
      }
    }).catch((problem: unknown) => {
      if (!controller.signal.aborted) {
        setStatus(undefined);
        setRejectionReason(null);
        setConsent(false);
        setError(problem instanceof EnrollmentError ? problem : new EnrollmentError('status_rpc', 'status_network'));
      }
    }).finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [endpoint, token, revision]);

  useEffect(() => () => submit.current?.abort(), []);

  async function enroll(uri: string) {
    if (!endpoint || !token || !consent || status !== 'NOT_ENROLLED' || submit.current) return;
    const controller = new AbortController();
    submit.current = controller;
    setWorking(true);
    setError(undefined);
    const timer = setTimeout(() => {
      controller.abort();
      setStatus(undefined);
      setConsent(false);
      setError(new EnrollmentError('upload', 'upload_timeout'));
    }, 30000);
    try {
      const result = await requestEnrollment(endpoint, token, controller.signal, uri);
      if (!controller.signal.aborted) {
        setStatus(result);
        setRejectionReason(null);
        setConsent(false);
      }
    } catch (problem) {
      if (!controller.signal.aborted) {
        const failure = problem instanceof EnrollmentError ? problem : new EnrollmentError('upload', 'upload_network');
        setError(failure);
        if (failure.stage !== 'capture' &&
            !['spoof_detected', 'face_not_found', 'multiple_faces', 'invalid_image', 'image_too_large'].includes(failure.code)) {
          setStatus(undefined);
          setConsent(false);
        }
      }
    } finally {
      clearTimeout(timer);
      submit.current = null;
      setWorking(false);
      resetCamera((value) => value + 1);
    }
  }

  async function removeEnrollment() {
    setWorking(true);
    setError(undefined);
    try {
      const { error: failure } = await deleteMyEnrollment();
      if (failure?.message.includes('ENROLLMENT_REVIEW_PENDING')) {
        throw new EnrollmentError('delete', 'reset_blocked_by_pending');
      }
      if (failure) throw failure;
      setConfirmDelete(false);
      reload();
    } catch (problem) {
      setError(new EnrollmentError(
        'delete', problem instanceof EnrollmentError ? problem.code : 'delete_failed',
      ));
    } finally {
      setWorking(false);
    }
  }

  const cancel = () => {
    submit.current?.abort();
    if (router.canGoBack()) router.back();
    else router.navigate('/dashboard');
  };
  const canCapture = !endpoint || status === 'NOT_ENROLLED' || status === 'REJECTED';
  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.content}>
      <ScheduleHeader title="Chuẩn bị đăng ký khuôn mặt" onBack={cancel} />
      <View style={s.notice}>
        <Text style={s.title}>{status === 'ACTIVE' ? 'Đã đăng ký khuôn mặt'
          : status === 'PENDING' ? 'Đang chờ Admin duyệt'
            : status === 'REJECTED' ? 'Đăng ký chưa được duyệt'
          : endpoint && !status && !error ? 'Đang kiểm tra trạng thái…' : 'Chưa hoàn tất đăng ký khuôn mặt'}</Text>
        {!endpoint && <Text style={s.body}>Kết nối bảo mật để xử lý và lưu đăng ký chưa khả dụng. Ảnh chụp ở bước này chỉ xem tạm trên thiết bị.</Text>}
        {status === 'PENDING' && <Text style={s.body}>Mẫu khuôn mặt chưa được kích hoạt. Bạn có thể chấm công sau khi Admin phê duyệt.</Text>}
        {status === 'PENDING' && <Action disabled={working} onPress={reload}>Kiểm tra trạng thái duyệt</Action>}
        {status === 'REJECTED' && <>
          <Text style={s.body}>Bạn có thể đăng ký lại. Nếu cần hỗ trợ, liên hệ Admin.</Text>
          {!!rejectionReason && <Text style={s.warning}>Lý do: {rejectionReason}</Text>}
        </>}
        {!!error && <>
          <Text accessibilityRole="alert" style={s.warning}>{Object.hasOwn(errors, error.code)
            ? errors[error.code] : 'Không thể xác nhận kết quả. Kiểm tra kết nối và thử tải lại trạng thái.'}</Text>
          <Text style={s.muted}>Mã lỗi {error.stage}/{error.code}</Text>
        </>}
        {!!endpoint && !!error && <Action disabled={working} onPress={reload}>Tải lại trạng thái</Action>}
      </View>
      {status === 'ACTIVE' && <View style={s.card}>
        {confirmDelete && <Text style={s.body}>Xóa mẫu sẽ hủy đăng ký hiện tại. Bạn cần đồng ý và đăng ký lại để tạo mẫu mới.</Text>}
        <Action disabled={working} onPress={confirmDelete ? () => void removeEnrollment() : () => setConfirmDelete(true)}>
          {confirmDelete ? 'Xác nhận xóa mẫu' : 'Xóa mẫu khuôn mặt'}
        </Action>
        {confirmDelete && <Action disabled={working} onPress={() => setConfirmDelete(false)}>Giữ mẫu</Action>}
      </View>}
      {canCapture && <View style={s.card}>
        <Text style={s.title}>{endpoint ? 'Đồng ý đăng ký sinh trắc học' : 'Đồng ý sử dụng camera'}</Text>
        <Text style={s.body}>Mẫu khuôn mặt dùng để đối chiếu danh tính khi chấm công. Mẫu chỉ được kích hoạt sau khi Admin phê duyệt.</Text>
        <Text style={s.body}>{endpoint ? 'Ảnh chụp được gửi qua HTTPS để kiểm tra và lưu riêng tư trong thời gian chờ duyệt; ảnh được xóa sau khi hoàn tất xác minh.'
          : 'Đồng ý bên dưới chỉ cho phép chụp thử, chưa phải đồng ý lưu mẫu sinh trắc học.'}</Text>
        {consent
          ? <Action disabled={working} onPress={() => setConsent(false)}>{endpoint ? 'Rút lại đồng ý' : 'Rút lại đồng ý chụp thử'}</Action>
          : <Action kind="primary" onPress={() => setConsent(true)}>{endpoint ? 'Tôi đồng ý đăng ký' : 'Tôi đồng ý chụp thử'}</Action>}
      </View>}
      {consent && canCapture ? <FaceCamera key={cameraKey} onCancel={cancel}
        onSubmit={endpoint ? (uri) => void enroll(uri) : undefined} submitting={working} /> : <Action onPress={cancel}>Hủy</Action>}
    </ScrollView>
  </SafeAreaView>;
}

export function FaceEnrollmentScreen() {
  return <AttendanceAccess>{(_uid, key) => <EnrollmentPreparation key={key} />}</AttendanceAccess>;
}
