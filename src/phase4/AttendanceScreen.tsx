import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/src/auth/SessionProvider';
import { BranchMap } from '@/src/components/branches/BranchMap';
import { Icon, type IconName } from '@/src/hrm/UI';
import { businessDate, formatClock } from '@/src/phase3/dates';
import { useFocusedScheduleData, useScheduleClock } from '@/src/phase3/hooks';
import { attendanceCameraStyles as s } from '@/src/styles/attendanceCamera.styles';
import { theme } from '@/src/styles/theme';
import { AttendanceAccess } from './AttendanceAccess';
import { attendanceAction, isOvernight, selectDashboardAttendance, type AttendanceBranch, type ShiftChoice } from './checkIn';
import { readCheckInScreen } from './checkInService';
import type { LivenessAction } from './enrollmentService';
import { FaceCamera } from './FaceCamera';
import { formatAttendanceTime } from './history';
import { useAttendanceCapture } from './useAttendanceCapture';

const white = theme.colors.white;

function closeAttendance() {
  if (router.canGoBack()) router.back();
  else router.replace('/dashboard');
}

function shiftSummary(choice: ShiftChoice) {
  const schedule = choice.schedule;
  const branch = choice.branch?.name ?? 'Chi nhánh không khả dụng';
  if (!schedule) return branch;
  const start = schedule.scheduled_start_at;
  const date = businessDate(new Date(start)).split('-').reverse().join('/');
  return `${formatClock(start)} – ${formatClock(schedule.scheduled_end_at)}${isOvernight(schedule) ? ' (+1 ngày)' : ''} · ${date} · ${branch}`;
}

function InfoRow({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return <View style={s.infoRow}>
    <Icon name={icon} size={18} /><Text style={s.infoLabel}>{label}</Text><Text style={s.infoValue}>{value}</Text>
  </View>;
}

function LocationDetails({ branch, mapAllowed, gpsStatus, onClose }: {
  branch: AttendanceBranch; mapAllowed: boolean; gpsStatus: string; onClose: () => void;
}) {
  const [mapError, setMapError] = useState(false);
  return <Modal animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={s.modal}>
      <ScrollView contentContainerStyle={s.details}>
        <View style={s.detailsHeader}>
          <Text accessibilityRole="header" style={s.title}>Vị trí chấm công</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng bản đồ" style={s.iconButton} onPress={onClose}><Icon name="close" /></Pressable>
        </View>
        <Text style={s.shiftName}>{branch.name}</Text>
        <InfoRow icon="navigate-outline" label="Bán kính chấm công" value={branch.attendance_radius_m + ' m'} />
        <InfoRow icon="location-outline" label="Vị trí GPS" value={gpsStatus} />
        {mapAllowed && <BranchMap latitude={branch.latitude} longitude={branch.longitude}
          radiusM={branch.attendance_radius_m} branchId={branch.id} branchName={branch.name} />}
        <Pressable accessibilityRole="link" style={s.secondary} onPress={() => {
          const point = encodeURIComponent(branch.latitude + ',' + branch.longitude);
          void Linking.openURL('https://www.google.com/maps/search/?api=1&query=' + point).catch(() => setMapError(true));
        }}><Text style={s.link}>Mở vị trí chi nhánh trong ứng dụng bản đồ</Text></Pressable>
        {mapError && <Text accessibilityRole="alert" style={s.error}>Không thể mở ứng dụng bản đồ.</Text>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

type PanelProps = {
  uid: string;
  selected?: ShiftChoice;
  options: ShiftChoice[];
  select: (id: string) => void;
  pin: (id: string) => void;
  action?: ReturnType<typeof attendanceAction>;
  intendedAction?: LivenessAction;
  mapAllowed: boolean;
  loading: boolean;
  error: string;
  missingSelection: boolean;
  refresh: () => Promise<boolean>;
};

function AttendancePanel({ uid, selected, options, select, pin, action, intendedAction, mapAllowed, loading, error, missingSelection, refresh }: PanelProps) {
  const { width, height } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 850;
  const [submittedShift, setSubmittedShift] = useState<ShiftChoice>();
  const flow = useAttendanceCapture(uid, submittedShift?.schedule?.id ?? selected?.schedule?.id, refresh);
  const [ready, setReady] = useState(false);
  const [dropdown, setDropdown] = useState(false);
  const [information, setInformation] = useState(false);
  const [map, setMap] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const pendingCheck = useRef<object | null>(null);
  useFocusEffect(useCallback(() => {
    setChecking(false);
    return () => { pendingCheck.current = null; };
  }, []));
  const checkout = action?.action === 'CHECK_OUT';
  const shiftName = selected?.schedule?.shift_name_snapshot ?? 'Phiên chấm công';
  const close = () => { pendingCheck.current = null; flow.cancel(); closeAttendance(); };
  const branch = selected?.branch;
  const busy = flow.busy || checking;
  const enabled = !!action?.enabled && ready && !busy && !loading && flow.available;

  async function confirm() {
    if (!selected || !action || !enabled || pendingCheck.current) return;
    const request = {};
    pendingCheck.current = request;
    setDropdown(false);
    setCheckError('');
    setChecking(true);
    try {
      const fresh = await readCheckInScreen(uid, businessDate(), selected.id);
      if (pendingCheck.current !== request) return;
      const choice = fresh.choices.find(item => item.id === selected.id);
      const current = choice && attendanceAction(choice, fresh.choices, fresh.scope, Date.now());
      if (!choice || !current?.enabled || current.action !== action.action) {
        setCheckError(current?.enabled ? 'Trạng thái ca đã thay đổi. Hãy kiểm tra và xác nhận lại.'
          : current?.reason ?? 'Ca đã chọn không còn khả dụng.');
        void refresh();
        return;
      }
      setSubmittedShift(choice);
      pin(choice.id);
      void flow.start(current.action);
    } catch {
      if (pendingCheck.current === request) setCheckError('Không thể kiểm tra trạng thái ca. Vui lòng thử lại.');
    } finally {
      if (pendingCheck.current === request) {
        pendingCheck.current = null;
        setChecking(false);
      }
    }
  }

  if (flow.receipt) {
    const out = flow.receipt.action === 'CHECK_OUT';
    const record = flow.receipt.session;
    const time = out ? record?.checked_out_at : record?.checked_in_at;
    return <ScrollView contentContainerStyle={s.successLayout}>
      <View style={s.successCard}>
        <Icon name="checkmark-circle" size={72} color={theme.colors.success} />
        <Text accessibilityRole="header" style={s.title}>Chấm công thành công</Text>
        <Text style={s.recordedTime}>{time ? formatAttendanceTime(time) : flow.progress ? 'Đang tải giờ ghi nhận…' : 'Xem giờ ghi nhận trong lịch sử'}</Text>
        <Text style={s.shiftName}>{submittedShift?.schedule?.shift_name_snapshot ?? shiftName}</Text>
        <Text style={s.muted}>{submittedShift?.branch?.name ?? branch?.name}</Text>
        <Text style={s.successStatus}>{out ? 'Đã hoàn thành chấm công' : 'Đã chấm công vào ca'}</Text>
        <Pressable accessibilityRole="button" style={s.primary} onPress={() => router.dismissTo('/dashboard')}>
          <Text style={s.primaryText}>Về trang chủ</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={s.secondary} onPress={() => router.replace('/attendance-history')}>
          <Text style={s.link}>Xem lịch sử chấm công</Text>
        </Pressable>
      </View>
    </ScrollView>;
  }

  return <ScrollView contentContainerStyle={[s.page, desktop && s.desktopPage]} keyboardShouldPersistTaps="handled">
    <View style={[s.camera, desktop ? s.desktopCamera : { height: Math.max(280, height * 0.47) }]}>
      {!map && <FaceCamera attendance={{ onReady: setReady, captureEnabled: !!flow.pose, overlay: <>
        <View pointerEvents="none" style={s.frameLayout}>
          <View style={s.frame}>
            <View style={[s.corner, s.topLeft]} /><View style={[s.corner, s.topRight]} />
            <View style={[s.corner, s.bottomLeft]} /><View style={[s.corner, s.bottomRight]} />
          </View>
        </View>
        <View pointerEvents="none" style={s.cameraGuide}>
          {flow.pose && <Text style={s.step}>Bước {flow.pose.step}/{flow.pose.total}</Text>}
          <Text accessibilityLiveRegion="polite" style={s.guideText}>
            {flow.pose?.instruction ?? (flow.progress || 'Đưa khuôn mặt vào giữa khung')}
          </Text>
        </View>
      </> }} onCancel={flow.cancel} onFrame={(uri) => void flow.capture(uri)} />}
      <Pressable accessibilityRole="button" accessibilityLabel="Đóng chấm công" style={s.close} onPress={close}>
        <Icon name="close" size={25} color={white} />
      </Pressable>
    </View>

    <View style={[s.panel, desktop && s.desktopPanel]}>
      <Text accessibilityRole="header" style={s.title}>{checkout ? 'Chấm công ra ca' : 'Chấm công vào ca'}</Text>
      <View style={s.field}>
        <Text style={s.fieldLabel}>Ca làm việc</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={selected ? shiftName + ' · ' + shiftSummary(selected) : 'Chọn ca làm việc'}
          accessibilityState={{ expanded: dropdown, disabled: !options.length || busy }}
          disabled={!options.length || busy} style={s.select} onPress={() => setDropdown(!dropdown)}>
          <Icon name="calendar-outline" />
          <View style={s.flex}>
            <Text style={s.shiftName}>{selected ? shiftName : 'Chọn ca làm việc'}</Text>
            {selected && <Text style={s.muted}>{shiftSummary(selected)}</Text>}
          </View>
          <Icon name={dropdown ? 'chevron-up' : 'chevron-down'} size={18} />
        </Pressable>
        {dropdown && <View style={s.options}>
          {options.map(option => <Pressable key={option.id} accessibilityRole="button"
            accessibilityState={{ selected: selected?.id === option.id }}
            style={[s.option, selected?.id === option.id && s.selectedOption]} onPress={() => {
              setDropdown(false);
              setSubmittedShift(undefined);
              setCheckError('');
              flow.resetSelection();
              select(option.id);
            }}>
            <View style={s.flex}>
              <Text style={s.shiftName}>{option.schedule?.shift_name_snapshot ?? 'Phiên chấm công'}</Text>
              <Text style={s.muted}>{shiftSummary(option)}</Text>
            </View>
            {selected?.id === option.id && <Icon name="checkmark" size={19} />}
          </Pressable>)}
        </View>}
      </View>

      <View style={s.info}>
        <View style={s.detailsHeader}>
          <Text style={s.fieldLabel}>Mạng và vị trí</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Giới hạn xác minh IP"
            accessibilityState={{ expanded: information }} style={s.iconButton} onPress={() => setInformation(!information)}>
            <Icon name="information-circle-outline" />
          </Pressable>
        </View>
        <InfoRow icon="wifi-outline" label="Kết nối mạng" value={flow.connection} />
        <InfoRow icon="globe-outline" label="Public IPv4" value={flow.ip || 'Chưa lấy được'} />
        <InfoRow icon="shield-checkmark-outline" label="Xác minh IP" value={flow.ipStatus} />
        <InfoRow icon="location-outline" label="Vị trí GPS" value={flow.gpsStatus} />
        {information && <Text style={s.muted}>IP do thiết bị báo cáo (CLIENT_REPORTED). Kết quả khớp chỉ đối chiếu địa chỉ Internet và không xác nhận kết nối Wi-Fi vật lý tại chi nhánh.</Text>}
        {!!branch && Number.isFinite(branch.latitude) && Number.isFinite(branch.longitude) &&
          <Pressable accessibilityRole="button" disabled={busy} style={s.mapLink} onPress={() => setMap(true)}>
            <Icon name="map-outline" size={18} /><Text style={s.link}>Xem trên bản đồ</Text>
          </Pressable>}
      </View>

      <View style={s.footer}>
        {loading && <ActivityIndicator accessibilityLabel="Đang tải ca làm" color={theme.colors.action} />}
        {!!error && <Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={s.link}>{error} · Tải lại</Text></Pressable>}
        {!loading && !error && !selected && <Text style={s.muted}>
          {missingSelection ? 'Ca đã chọn không còn khả dụng. Hãy chọn ca khác.'
            : options.length ? 'Chọn ca làm việc để tiếp tục.' : 'Chưa có ca làm cá nhân để chấm công.'}
        </Text>}
        {action && !action.enabled && <Text style={s.muted}>{action.reason}</Text>}
        {action?.enabled && intendedAction && intendedAction !== action.action && !checkError &&
          <Text style={s.muted}>Trạng thái ca đã thay đổi. Hãy kiểm tra thao tác hiện tại trước khi xác nhận.</Text>}
        {!flow.available && <Text style={s.error}>Dịch vụ chấm công chưa sẵn sàng.</Text>}
        {!!checkError && <Text accessibilityRole="alert" style={s.error}>{checkError}</Text>}
        {!!flow.error && <Text accessibilityRole="alert" style={s.error}>{flow.error}</Text>}
        <Text accessibilityLiveRegion="polite" style={s.muted}>
          {checking ? 'Đang kiểm tra trạng thái ca…' : flow.progress ? 'Vui lòng giữ màn hình mở.' : flow.pose ? 'Giữ nguyên tư thế rồi bấm chụp khung hình.'
            : 'Khi đồng ý, bạn cho phép gửi ảnh khuôn mặt và thông tin vị trí để xác minh lần chấm công này.'}
        </Text>
        <Pressable accessibilityRole="button" disabled={!enabled} style={[s.primary, !enabled && s.disabled]}
          onPress={() => void confirm()}>
          <Text style={s.primaryText}>{selected?.session?.state === 'COMPLETED' ? 'Đã hoàn thành chấm công'
            : checkout ? 'Đồng ý và chấm công ra' : 'Đồng ý và chấm công vào'}</Text>
        </Pressable>
      </View>
    </View>
    {map && branch && <LocationDetails branch={branch} gpsStatus={flow.gpsStatus} mapAllowed={mapAllowed} onClose={() => setMap(false)} />}
  </ScrollView>;
}

function Attendance({ uid, initialScheduleId, intendedAction }: { uid: string; initialScheduleId?: string; intendedAction?: LivenessAction }) {
  const { profile } = useSession();
  const now = useScheduleClock();
  const date = businessDate(new Date(now));
  const [selectedId, select] = useState(initialScheduleId ?? '');
  const load = useCallback(async () => ({ date, ...await readCheckInScreen(uid, date, initialScheduleId) }), [uid, date, initialScheduleId]);
  const { data, error, loading, refresh } = useFocusedScheduleData(load);
  const result = data?.date === date ? data : undefined;
  const choices = result?.choices ?? [];
  const selected = selectedId ? choices.find(choice => choice.id === selectedId)
    : result && selectDashboardAttendance(choices, result.scope, now);
  const action = result && selected ? attendanceAction(selected, choices, result.scope, now) : undefined;
  return <SafeAreaView style={s.safe}>
    <AttendancePanel uid={uid} selected={selected} options={choices} pin={select} select={select}
      action={action} intendedAction={selectedId === initialScheduleId ? intendedAction : undefined}
      loading={loading} error={error} missingSelection={!!selectedId} refresh={refresh}
      mapAllowed={profile?.role === 'MANAGER' && !!result?.scope.assignments.some(item => item.branch_id === selected?.branchId)} />
  </SafeAreaView>;
}

export function AttendanceScreen() {
  const { scheduleId, action } = useLocalSearchParams<{ scheduleId?: string; action?: string }>();
  const initial = typeof scheduleId === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(scheduleId)
    ? scheduleId : undefined;
  const intendedAction = action === 'CHECK_IN' || action === 'CHECK_OUT' ? action : undefined;
  return <AttendanceAccess>{(uid, key) => <Attendance key={key + (initial ?? '')} uid={uid}
    initialScheduleId={initial} intendedAction={intendedAction} />}</AttendanceAccess>;
}
