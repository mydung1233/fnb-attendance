import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSession } from '@/src/auth/SessionProvider';
import { Feedback } from '@/src/components/scheduling/Workspace';
import { Icon } from '@/src/hrm/UI';
import { formatInstant } from '@/src/phase3/dates';
import { supabase } from '@/src/lib/supabase';
import { useFocusedScheduleData } from '@/src/phase3/hooks';
import { theme } from '@/src/styles/theme';
import { faceEnrollmentReviewEndpoint } from './enrollmentService';

const c = theme.colors;
const bucket = 'face-enrollment-pending';
const approveLabel = 'Duyệt đăng ký khuôn mặt';

type PendingEnrollment = {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  requested_at: string;
  photo_path: string;
};

type CleanupEnrollment = {
  id: string | null;
  employee_name: string;
  employee_code: string;
  status: 'APPROVED' | 'REJECTED' | 'ORPHAN';
  reviewed_at: string;
  photo_path: string;
  is_orphan: boolean;
};


function isCleanupStatus(value: unknown): value is CleanupEnrollment['status'] {
  return value === 'APPROVED' || value === 'REJECTED' || value === 'ORPHAN';
}

function pendingRecord(value: unknown): PendingEnrollment {
  if (!value || typeof value !== 'object') throw new Error('Invalid enrollment queue response');
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.employee_id !== 'string' ||
      typeof row.employee_name !== 'string' || typeof row.employee_code !== 'string' ||
      typeof row.requested_at !== 'string' || typeof row.photo_path !== 'string') {
    throw new Error('Invalid enrollment queue response');
  }
  return {
    id: row.id, employee_id: row.employee_id, employee_name: row.employee_name,
    employee_code: row.employee_code, requested_at: row.requested_at, photo_path: row.photo_path,
  };
}

function cleanupRecord(value: unknown): CleanupEnrollment {
  if (!value || typeof value !== 'object') throw new Error('Invalid enrollment cleanup response');
  const row = value as Record<string, unknown>;
  const isOrphan = row.is_orphan === true;
  if ((isOrphan ? row.id !== null : typeof row.id !== 'string') ||
      typeof row.employee_name !== 'string' ||
      typeof row.employee_code !== 'string' || typeof row.reviewed_at !== 'string' ||
      typeof row.photo_path !== 'string' || !isCleanupStatus(row.status) ||
      (isOrphan ? row.status !== 'ORPHAN' : row.status === 'ORPHAN')) {
    throw new Error('Invalid enrollment cleanup response');
  }
  return {
    id: typeof row.id === 'string' ? row.id : null,
    employee_name: row.employee_name, employee_code: row.employee_code,
    status: row.status, reviewed_at: row.reviewed_at, photo_path: row.photo_path, is_orphan: isOrphan,
  };
}

function messageForError(code: unknown) {
  if (code === 'duplicate_face') return 'Kiểm tra lại phát hiện khả năng trùng khuôn mặt. Đăng ký chưa được kích hoạt.';
  if (code === 'review_photo_unavailable') return 'Dịch vụ chưa đọc được ảnh đăng ký.';
  if (code === 'review_forbidden') return 'Chỉ Admin mới có quyền xử lý đăng ký khuôn mặt.';
  if (code === 'request_already_processed') return 'Yêu cầu đã được xử lý. Hãy tải lại danh sách.';
  if (code === 'photo_integrity_failed') return 'Ảnh không còn khớp với dữ liệu đăng ký. Không thể duyệt; vui lòng liên hệ quản trị hệ thống.';
  return 'Không thể xử lý yêu cầu. Hãy thử lại.';
}

export function useEnrollmentQueue(enabled: boolean) {
  const { session, profile } = useSession();
  const admin = enabled && profile?.role === 'ADMIN' && session?.user.id === profile.id;
  const load = useCallback(async (): Promise<PendingEnrollment[]> => {
    if (!admin) return [];
    const { data, error } = await supabase.rpc('admin_face_enrollment_queue');
    if (error || !Array.isArray(data)) throw error ?? new Error('Invalid enrollment queue');
    return data.map(pendingRecord);
  }, [admin]);
  return useFocusedScheduleData(load);
}

async function loadCleanup(): Promise<CleanupEnrollment[]> {
  const { data, error } = await supabase.rpc('admin_face_enrollment_cleanup_queue');
  if (error || !Array.isArray(data)) throw error ?? new Error('Invalid cleanup queue');
  return data.map(cleanupRecord);
}

function EnrollmentPhoto({ item, token, ready }: {
  item: PendingEnrollment; token: string; ready: (id: string) => void;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const endpoint = faceEnrollmentReviewEndpoint();
      if (!endpoint || !token) throw new Error('Không có kết nối dịch vụ duyệt khuôn mặt. Kiểm tra cấu hình Expo và phiên đăng nhập.');
      const response = await fetch(endpoint + '/' + encodeURIComponent(item.id) + '/verify-photo', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: controller.signal,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.verified !== true) {
        throw new Error(result?.detail?.code ? messageForError(result.detail.code) : 'Không xác minh được ảnh đăng ký.');
      }
      if (controller.signal.aborted) return;
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(item.photo_path, 90);
      if (error || !data?.signedUrl) throw new Error('Không tải được ảnh đăng ký từ kho riêng tư.');
      if (!controller.signal.aborted) setUrl(data.signedUrl);
    }
    void load().catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Không tải được ảnh đăng ký.');
    });
    return () => { controller.abort(); ready(''); };
  }, [item.id, item.photo_path, token, attempt, ready]);
  if (error) return <Pressable accessibilityRole="button" onPress={() => {
    setError(''); setUrl(''); setAttempt(value => value + 1);
  }}><Text style={s.rejectText}>{error} Thử lại</Text></Pressable>;
  if (!url) return <Text style={s.meta}>Đang xác minh ảnh đăng ký…</Text>;
  return <Image accessibilityLabel="Ảnh đăng ký khuôn mặt cần duyệt" source={{ uri: url }}
    resizeMode="contain" style={s.photo} onLoad={() => ready(item.id)}
    onError={() => { ready(''); setError('Không hiển thị được ảnh đăng ký.'); }} />;
}

export function FaceEnrollmentReview({ queue }: { queue: ReturnType<typeof useEnrollmentQueue> }) {
  const { session, profile } = useSession();
  if (profile?.role !== 'ADMIN' || session?.user.id !== profile.id) return null;
  return <AdminReview queue={queue} token={session.access_token} />;
}

function AdminReview({ queue, token }: { queue: ReturnType<typeof useEnrollmentQueue>; token: string }) {
  const cleanup = useFocusedScheduleData(loadCleanup);
  const [selected, setSelected] = useState('');
  const [verified, setVerified] = useState('');
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});

  async function refresh() {
    setSelected('');
    setVerified('');
    setError('');
    void cleanup.refresh();
    await queue.refresh();
  }

  async function review(id: string, decision: 'approve' | 'reject') {
    if (working) return;
    if (id !== selected || verified !== id || queue.loading) return;
    const reason = reasons[id]?.trim() ?? '';
    if (decision === 'reject' && !reason) {
      setError('Nhập lý do từ chối trước khi tiếp tục.');
      return;
    }
    const endpoint = faceEnrollmentReviewEndpoint();
    if (!endpoint || !token) {
      setError('Phiên đăng nhập hoặc dịch vụ duyệt khuôn mặt không khả dụng.');
      return;
    }
    setWorking(id);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(`${endpoint}/${encodeURIComponent(id)}/${decision}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(decision === 'reject' ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(decision === 'reject' ? { body: JSON.stringify({ reason }) } : {}),
        redirect: 'error',
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.status !== (decision === 'approve' ? 'APPROVED' : 'REJECTED')) {
        if (result?.detail?.code === 'request_already_processed') await refresh();
        throw new Error(messageForError(result?.detail?.code));
      }
      setReasons({});
      setSuccess(result?.image_cleanup_pending
        ? 'Đã lưu quyết định nhưng chưa xóa được ảnh. Có thể thử dọn lại ở mục bên dưới.'
        : decision === 'approve' ? 'Đã duyệt đăng ký khuôn mặt.' : 'Đã từ chối đăng ký khuôn mặt.');
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể xử lý yêu cầu. Hãy thử lại.');
    } finally {
      setWorking('');
    }
  }

  async function retryCleanup(id: string) {
    if (working) return;
    const endpoint = faceEnrollmentReviewEndpoint();
    if (!endpoint || !token) {
      setError('Phiên đăng nhập hoặc dịch vụ duyệt khuôn mặt không khả dụng.');
      return;
    }
    setWorking(id);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(`${endpoint}/${encodeURIComponent(id)}/cleanup`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, redirect: 'error',
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.image_cleanup_pending) throw new Error('Chưa dọn được ảnh riêng tư. Hãy thử lại.');
      setSuccess('Đã xóa ảnh đăng ký đã được xử lý.');
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa dọn được ảnh riêng tư. Hãy thử lại.');
    } finally {
      setWorking('');
    }
  }

  async function retryOrphanCleanup(path: string) {
    if (working) return;
    const endpoint = faceEnrollmentReviewEndpoint();
    if (!endpoint || !token) {
      setError('Phiên đăng nhập hoặc dịch vụ duyệt khuôn mặt không khả dụng.');
      return;
    }
    setWorking(path);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(`${endpoint}/orphan-cleanup`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
        redirect: 'error',
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.image_cleanup_pending) throw new Error('Chưa dọn được ảnh tải lên bị bỏ dở. Hãy thử lại.');
      setSuccess('Đã xóa ảnh tải lên bị bỏ dở.');
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa dọn được ảnh tải lên bị bỏ dở. Hãy thử lại.');
    } finally {
      setWorking('');
    }
  }

  return <View style={s.wrap}>
    <View style={s.headingRow}>
      <View style={s.grow}>
        <Text accessibilityRole="header" style={s.title}>Đăng ký khuôn mặt · {queue.data?.length ?? '…'} chờ duyệt</Text>
        <Text style={s.subtitle}>Ảnh và mẫu chỉ dùng để xác minh; khuôn mặt chỉ hoạt động sau khi được duyệt.</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Làm mới hàng đợi"
        disabled={queue.loading || !!working} onPress={() => void refresh()} style={s.refresh}>
        <Icon name="refresh-outline" size={20} color={c.action} />
      </Pressable>
    </View>
    <Feedback loading={queue.loading} error={queue.error || error} success={success} />

    {queue.data?.map(item => (
      <View key={item.id} style={s.card}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: selected === item.id }}
          disabled={!!working} style={s.identity} onPress={() => {
            setError(''); setSuccess(''); setVerified('');
            setSelected(selected === item.id ? '' : item.id);
          }}>
          <View style={s.grow}>
            <Text style={s.name}>{item.employee_name} · {item.employee_code}</Text>
            <Text style={s.meta}>{formatInstant(item.requested_at)} · Chờ duyệt</Text>
          </View>
          <Text style={s.cleanupText}>{selected === item.id ? 'Thu gọn' : 'Chi tiết'}</Text>
        </Pressable>
        {selected === item.id && <>
        <EnrollmentPhoto key={item.id} item={item} token={token} ready={setVerified} />
        <TextInput
          accessibilityLabel={`Lý do từ chối ${item.employee_name}`}
          value={reasons[item.id] ?? ''}
          onChangeText={value => setReasons(previous => ({ ...previous, [item.id]: value }))}
          editable={working !== item.id}
          maxLength={500}
          multiline
          placeholder="Lý do từ chối (bắt buộc nếu từ chối)"
          placeholderTextColor={c.placeholder}
          style={s.reason}
        />
        <View style={s.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Từ chối ${item.employee_name}`}
            disabled={queue.loading || !!working || verified !== item.id} onPress={() => void review(item.id, 'reject')} style={[s.button, s.reject]}>
            <Text style={s.rejectText}>Từ chối</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`${approveLabel}: ${item.employee_name}`}
            disabled={queue.loading || !!working || verified !== item.id} onPress={() => void review(item.id, 'approve')} style={[s.button, s.approve]}>
            <Text style={s.approveText}>{working === item.id ? 'Đang xử lý…' : 'Phê duyệt'}</Text>
          </Pressable>
        </View>
        </>}
      </View>
    ))}

    {!queue.loading && !queue.error && queue.data?.length === 0 && <Text style={s.empty}>Không có đăng ký khuôn mặt đang chờ duyệt.</Text>}

    {!!cleanup.error && <Text style={s.meta}>Không tải được danh sách ảnh chờ dọn.</Text>}
    {!!cleanup.data?.length && <View style={s.cleanupSection}>
      <Text style={s.sectionTitle}>Ảnh chờ dọn sau khi xử lý</Text>
      {cleanup.data.map(item => <View key={item.id ?? item.photo_path} style={s.cleanupRow}>
        <View style={s.grow}>
          <Text style={s.name}>{item.employee_name} · {item.employee_code}</Text>
          <Text style={s.meta}>{item.is_orphan ? 'Ảnh tải lên bị bỏ dở (quá 1 giờ)' :
            item.status === 'APPROVED' ? 'Đã duyệt' : 'Đã từ chối'}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Thử xóa ảnh riêng tư"
          disabled={!!working}
          onPress={() => void (item.is_orphan ? retryOrphanCleanup(item.photo_path) :
            item.id ? retryCleanup(item.id) : Promise.resolve())}
          style={[s.button, s.cleanupButton]}>
          <Text style={s.cleanupText}>{working === (item.id ?? item.photo_path) ? 'Đang dọn…' : 'Dọn ảnh'}</Text>
        </Pressable>
      </View>)}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  title: { color: c.ink, fontSize: 17, fontWeight: '700' },
  subtitle: { color: c.muted, fontSize: 13, lineHeight: 18, marginTop: 3 },
  refresh: { minWidth: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: c.white },
  card: { backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, gap: 10 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photo: { width: '100%', height: 300, borderRadius: 10, backgroundColor: c.surfaceSubtle },
  name: { color: c.ink, fontSize: 14, fontWeight: '700' },
  meta: { color: c.muted, fontSize: 12, lineHeight: 17 },
  reason: { minHeight: 66, maxHeight: 120, textAlignVertical: 'top', borderWidth: 1, borderColor: c.border,
    borderRadius: 8, padding: 10, color: c.ink, fontSize: 14 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 40, minWidth: 96, alignItems: 'center', justifyContent: 'center', borderRadius: 8, paddingHorizontal: 14 },
  approve: { backgroundColor: c.action },
  approveText: { color: c.white, fontSize: 13, fontWeight: '700' },
  reject: { borderWidth: 1, borderColor: c.danger, backgroundColor: c.white },
  rejectText: { color: c.danger, fontSize: 13, fontWeight: '700' },
  empty: { color: c.muted, textAlign: 'center', padding: 16 },
  cleanupSection: { gap: 8, marginTop: 8 },
  sectionTitle: { color: c.ink, fontSize: 14, fontWeight: '700' },
  cleanupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.white,
    borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10 },
  cleanupButton: { borderWidth: 1, borderColor: c.action, backgroundColor: c.white },
  cleanupText: { color: c.action, fontSize: 13, fontWeight: '700' },
});
