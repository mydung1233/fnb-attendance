import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Platform, Text, View } from 'react-native';
import { Action } from '@/src/components/scheduling/Workspace';
import { attendanceStyles as s } from '@/src/styles/attendance.styles';
import { gpsPreview, verificationLabels, type AttendanceBranch } from './checkIn';
import { gpsMessages } from './errors';
import { GPS_POLICY_V1, haversineDistanceM } from './gpsValidation';
import { acquireForegroundGps } from './location';
import type { GpsSample } from './types';
import { verifyAttendanceGps, type GpsServerResult } from './verificationService';

export function GpsVerification({ scheduleId, branch, now }: {
  scheduleId?: string; branch: AttendanceBranch | null; now: number;
}) {
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<'acquiring' | 'verifying'>();
  const [error, setError] = useState('');
  const [reading, setReading] = useState<{ sample: GpsSample; requestedAt: number; completedAt: number }>();
  const [serverResult, setServerResult] = useState<GpsServerResult>();
  const insecureWeb = Platform.OS === 'web' && typeof window !== 'undefined' && window.isSecureContext === false;
  useFocusEffect(useCallback(() => {
    setReading(undefined);
    setError('');
    setBusy(undefined);
    setServerResult(undefined);
    return () => {
      current.current?.abort();
      current.current = null;
    };
  }, []));

  function start(operation: 'acquiring' | 'verifying') {
    const controller = new AbortController();
    current.current = controller;
    setBusy(operation);
    setError('');
    setServerResult(undefined);
    return controller;
  }

  function finish(controller: AbortController) {
    if (current.current !== controller) return false;
    current.current = null;
    setBusy(undefined);
    return true;
  }

  function cancel() {
    current.current?.abort();
    current.current = null;
    setBusy(undefined);
    setError(busy === 'verifying' ? 'Đã hủy kiểm tra GPS trên máy chủ.' : gpsMessages.GPS_CANCELLED);
  }

  async function obtain() {
    if (!branch || insecureWeb || current.current) return;
    const controller = start('acquiring');
    const requestedAt = Date.now();
    setReading(undefined);
    const result = await acquireForegroundGps(controller.signal);
    const completedAt = Date.now();
    if (!finish(controller)) return;
    if ('error' in result) setError(gpsMessages[result.error]);
    else setReading({ sample: result.sample, requestedAt, completedAt });
  }

  async function verify() {
    if (!scheduleId || !branch || !reading || current.current) return;
    if (Date.now() - reading.sample.timestamp > GPS_POLICY_V1.maxAgeMs) {
      setError(gpsMessages.GPS_STALE);
      return;
    }
    const controller = start('verifying');
    const result = await verifyAttendanceGps(scheduleId, reading.sample, controller.signal).catch(() => null);
    if (!finish(controller)) return;
    if (result) setServerResult(result);
    else setError('Chưa thể kiểm tra GPS trên máy chủ. Hãy thử lại nếu chức năng đã được triển khai.');
  }

  const distance = reading && branch ? haversineDistanceM(reading.sample, branch) : null;
  const fresh = reading && Math.max(now, reading.completedAt) - reading.sample.timestamp <= GPS_POLICY_V1.maxAgeMs;

  return <><View style={s.card}>
    <Text style={s.title}>{verificationLabels.GPS}</Text>
    <Text style={s.muted}>Kết quả trên thiết bị chỉ để tham khảo. Kiểm tra GPS trên máy chủ không ghi chấm công.</Text>
    {!branch && <Text style={s.warning}>Không xem được cấu hình vị trí của chi nhánh này.</Text>}
    {insecureWeb && <Text style={s.warning}>Trình duyệt cần HTTPS hoặc localhost để lấy vị trí.</Text>}
    {branch && <Text style={s.body}>Bán kính chấm công: {branch.attendance_radius_m} m</Text>}
    {branch && reading && <>
      <Text style={s.body}>Độ chính xác GPS: {reading.sample.accuracy?.toFixed(1) ?? '—'} m</Text>
      {distance !== null && <Text style={s.body}>Khoảng cách đến chi nhánh: {distance.toFixed(1)} m</Text>}
      <Text accessibilityLiveRegion="polite" style={s.body}>
        Thiết bị: {gpsPreview(reading.sample, reading.requestedAt, Math.max(now, reading.completedAt), branch)}
      </Text>
    </>}
    {busy && <Text accessibilityLiveRegion="polite" style={s.muted}>
      {busy === 'acquiring' ? 'Đang lấy vị trí…' : 'Đang xác minh GPS…'}
    </Text>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {!serverResult && !busy && <Text style={s.muted}>Máy chủ: Chưa xác minh vị trí.</Text>}
    {serverResult && !fresh && <Text style={s.warning}>Máy chủ: Kết quả GPS đã hết hạn. Hãy lấy lại vị trí.</Text>}
    {serverResult && fresh && <Text accessibilityLiveRegion="polite" style={s.body}>
      Máy chủ: {serverResult.gps === 'GPS_WITHIN_RADIUS' ? 'Trong bán kính chấm công.' : gpsMessages[serverResult.gps]}
    </Text>}
    <View style={s.actions}>
      <Action disabled={!branch || insecureWeb || !!busy} onPress={() => void obtain()}>
        {reading || error ? 'Lấy lại vị trí GPS' : 'Lấy vị trí GPS'}
      </Action>
      {busy && <Action onPress={cancel}>Hủy</Action>}
      {reading && scheduleId && branch && <Action disabled={!fresh || !!busy} onPress={() => void verify()}>
        Kiểm tra GPS trên máy chủ
      </Action>}
    </View>
    {reading && scheduleId && branch && <Text style={s.muted}>
      Kiểm tra trên máy chủ sẽ gửi mẫu vị trí hiện tại để đối chiếu cấu hình chi nhánh.
    </Text>}
  </View>
  <View style={s.card}>
    <Text style={s.title}>{verificationLabels.PUBLIC_IPV4}</Text>
    <Text accessibilityLiveRegion="polite" style={s.warning}>
      {serverResult?.ipv4 === 'MANDATORY_IP_UNCONFIGURED'
        ? 'Chi nhánh chưa bật hoặc chưa có địa chỉ IPv4 công cộng hợp lệ.'
        : 'Chưa thể xác minh địa chỉ IP · Chưa có nguồn IPv4 được máy chủ xác minh.'}
    </Text>
    <Text style={s.muted}>Địa chỉ IPv4 khớp chỉ xác nhận điểm ra Internet của yêu cầu.</Text>
  </View></>;
}
