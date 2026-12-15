import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { useCameraPermissions } from 'expo-camera';
import { AppState, Image, Linking, Platform, Text, View } from 'react-native';
import { Action } from '@/src/components/scheduling/Workspace';
import { attendanceStyles as s } from '@/src/styles/attendance.styles';
import { faceCameraStyles as cameraStyles } from '@/src/styles/faceCamera.styles';
import { CameraPreview, discardCameraPicture, type PreviewHandle, type PreviewProps } from './CameraPreview';
import { cameraPermissionState, createTemporaryCapture } from './faceCapture';

type CameraActions = {
  onCancel: () => void;
  onSubmit?: (uri: string) => void;
  submitting?: boolean;
  submitLabel?: string;
  onFrame?: (uri: string) => void;
  autoCapture?: boolean;
  autoCaptureDelayMs?: number;
  attendance?: {
    overlay: ReactNode;
    captureEnabled: boolean;
    onReady: (ready: boolean) => void;
    autoCapture?: boolean;
    autoCaptureDelayMs?: number;
  };
};

function CameraCapture({
  onCancel, onSubmit, submitting, submitLabel = 'Gửi đăng ký', onFrame,
  autoCapture: propAutoCapture, autoCaptureDelayMs: propDelayMs, attendance,
}: CameraActions) {
  const web = Platform.OS === 'web';
  const webSupported = !web || (typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia);
  const [permission, requestPermission, getPermission] = useCameraPermissions({ get: false });
  const [permissionError, setPermissionError] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [webStarted, setWebStarted] = useState(!!attendance || !!propAutoCapture);
  const automaticallyRequested = useRef(false);
  const [captureError, setCaptureError] = useState('');
  const [mountError, setMountError] = useState<Parameters<PreviewProps['onError']>[0]>();
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [picture, setPicture] = useState<string>();
  const capture = useRef<PreviewHandle>(null);
  const autoCaptured = useRef(false);
  const takeLatest = useRef<() => Promise<void>>(async () => {});
  const [temporary] = useState(() => createTemporaryCapture(discardCameraPicture));

  useEffect(() => {
    if (!web) void getPermission().catch(() => setPermissionError(true));
    return temporary.clear;
  }, [getPermission, temporary, web]);
  const reportReady = attendance?.onReady;
  useEffect(() => {
    reportReady?.(ready);
    return () => reportReady?.(false);
  }, [ready, reportReady]);

  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback<PreviewProps['onError']>((kind) => {
    setReady(false);
    setMountError(kind);
  }, []);

  function reset() {
    autoCaptured.current = false;
    temporary.clear();
    setPicture(undefined);
    setReady(false);
    setTaking(false);
    setCaptureError('');
    setMountError(undefined);
  }

  const request = useCallback(async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      await requestPermission();
    } catch {
      setPermissionError(true);
    } finally {
      setRequesting(false);
    }
  }, [requestPermission, requesting]);

  async function take() {
    const preview = capture.current;
    if (!preview || !ready || taking) return;
    setTaking(true);
    setCaptureError('');
    const result = await temporary.take(() => preview.take());
    if (result.status === 'discarded' || result.status === 'busy') return;
    setTaking(false);
    if (result.status === 'captured') {
      if (onFrame) {
        const uri = temporary.release();
        if (uri) onFrame(uri);
      } else setPicture(result.uri);
    }
    else setCaptureError('Không chụp được ảnh. Vui lòng thử lại.');
  }
  useEffect(() => {
    takeLatest.current = take;
  });

  const autoCapture = attendance?.autoCapture ?? propAutoCapture ?? false;
  const captureEnabled = attendance ? attendance.captureEnabled : !!onFrame && !picture && !submitting;
  const autoCaptureDelayMs = attendance?.autoCaptureDelayMs ?? propDelayMs ?? 700;
  useEffect(() => {
    if (!captureEnabled) {
      autoCaptured.current = false;
      return;
    }
    if (!autoCapture || !ready || taking || submitting || autoCaptured.current) return;
    const timer = setTimeout(() => {
      autoCaptured.current = true;
      void takeLatest.current();
    }, autoCaptureDelayMs);
    return () => clearTimeout(timer);
  }, [autoCapture, autoCaptureDelayMs, captureEnabled, ready, submitting, taking]);

  const cancel = () => { autoCaptured.current = false; onCancel(); temporary.clear(); };
  const status = cameraPermissionState(permission);
  const canPreview = web ? webStarted : status === 'granted';
  useEffect(() => {
    if (!attendance || web || status !== 'ask' || automaticallyRequested.current) return;
    automaticallyRequested.current = true;
    void request();
  }, [attendance, request, status, web]);

  if (attendance) return <View style={cameraStyles.live}>
    {webSupported && canPreview && !mountError && !permissionError
      ? <CameraPreview ref={capture} onReady={onReady} onError={onError} /> : null}
    {ready && attendance.overlay}
    {!ready && <View style={cameraStyles.cameraPrompt}>
      <Text accessibilityLiveRegion="polite" style={cameraStyles.cameraText}>
        {!webSupported ? 'Hãy mở ứng dụng qua HTTPS hoặc localhost để dùng camera.'
          : mountError === 'denied' ? 'Hãy cấp quyền camera trong cài đặt trình duyệt.'
            : mountError || permissionError ? 'Không mở được camera.'
              : canPreview || requesting || status === 'loading' ? 'Đang mở camera…' : 'Cần quyền camera để chấm công.'}
      </Text>
      {webSupported && (mountError || permissionError) && <Action onPress={() => { setPermissionError(false); reset(); }}>
        Thử mở lại
      </Action>}
      {!web && !permissionError && status === 'blocked' && <Action onPress={() => void Linking.openSettings()}>Mở cài đặt</Action>}
      {!web && !permissionError && status === 'ask' && !requesting && <Action onPress={() => void request()}>Cho phép dùng camera</Action>}
    </View>}
    {attendance.captureEnabled && ready && <View style={cameraStyles.captureControl}>
      {!!captureError && <Text accessibilityRole="alert" style={cameraStyles.cameraText}>{captureError}</Text>}
      {attendance.autoCapture && !captureError && <Text accessibilityLiveRegion="polite" style={cameraStyles.cameraText}>
        {taking ? 'Đang chụp…' : 'Đang tự động chụp…'}
      </Text>}
      <Action kind="primary" disabled={taking || submitting} onPress={() => { autoCaptured.current = true; void take(); }}>
        {taking ? 'Đang chụp…' : attendance.autoCapture ? (captureError ? 'Chụp lại ngay' : 'Chụp ngay') : 'Chụp khung hình'}
      </Action>
    </View>}
  </View>;

  return <View style={s.card}>
    <Text style={s.title}>{picture ? 'Xem trước ảnh tạm' : 'Camera trước'}</Text>
    <Text style={s.body}>{picture ? 'Bạn có thể chụp lại hoặc hủy để xóa ảnh.' :
      'Đưa khuôn mặt vào giữa khung, nhìn thẳng và chọn nơi đủ sáng.'}</Text>
    {!webSupported ? <Text accessibilityRole="alert" style={s.warning}>Camera trên Web cần HTTPS hoặc localhost và trình duyệt hỗ trợ camera.</Text>
      : permissionError ? <Text accessibilityRole="alert" style={s.warning}>Không truy cập được camera trên thiết bị này.</Text>
      : !canPreview ? (
        web ? <Action kind="primary" onPress={() => setWebStarted(true)}>Mở camera</Action>
          : status === 'loading' ? <Text style={s.muted}>Đang kiểm tra quyền camera…</Text>
          : <>
            <Text style={s.warning}>Chưa được cấp quyền camera.</Text>
            {status === 'blocked'
              ? <Action onPress={() => void Linking.openSettings().catch(() => setPermissionError(true))}>Mở cài đặt</Action>
              : <Action kind="primary" disabled={requesting} onPress={() => void request()}>Cho phép dùng camera</Action>}
          </>
      ) : mountError ? <>
        <Text accessibilityRole="alert" style={s.warning}>{mountError === 'denied'
          ? 'Trình duyệt đã từ chối quyền camera. Hãy kiểm tra quyền của trang.'
          : 'Không mở được camera. Hãy kiểm tra thiết bị hoặc đóng ứng dụng đang sử dụng camera.'}</Text>
        <Action onPress={reset}>Thử mở lại</Action>
      </> : <>
        <View style={cameraStyles.frame}>
          {picture ? <Image accessibilityLabel="Ảnh khuôn mặt tạm" source={{ uri: picture }} resizeMode="contain" style={cameraStyles.image} />
            : <>
              <CameraPreview ref={capture} onReady={onReady} onError={onError} />
              <View pointerEvents="none" style={cameraStyles.overlay}><View style={cameraStyles.oval} /></View>
            </>}
        </View>
        {!picture && !ready && <Text style={cameraStyles.feedback}>Đang mở camera…</Text>}
        {!!captureError && <Text accessibilityRole="alert" style={s.error}>{captureError}</Text>}
        <View style={s.actions}>{picture
          ? <>
            <Action disabled={submitting} onPress={reset}>Chụp lại</Action>
            {onSubmit && <Action kind="primary" disabled={submitting} onPress={() => onSubmit(picture)}>
              {submitting ? 'Đang xử lý…' : submitLabel}
            </Action>}
          </>
          : <Action kind="primary" disabled={!ready || taking || submitting} onPress={() => { autoCaptured.current = true; void take(); }}>
            {taking ? 'Đang chụp…' : onFrame ? (autoCapture ? 'Chụp ngay' : 'Chụp khung hình') : 'Chụp ảnh'}
          </Action>}
        </View>
      </>}
    <Action onPress={cancel}>Hủy</Action>
  </View>;
}

export function FaceCamera(props: CameraActions) {
  const [active, setActive] = useState(false);
  useFocusEffect(useCallback(() => {
    const update = () => setActive(Platform.OS === 'web'
      ? typeof document !== 'undefined' && document.visibilityState !== 'hidden'
      : AppState.currentState === 'active');
    update();
    const lifecycle = AppState.addEventListener('change', update);
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', update);
    return () => {
      lifecycle.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', update);
      setActive(false);
    };
  }, []));
  return active ? <CameraCapture {...props} /> : null;
}
