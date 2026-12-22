import { File } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Platform } from 'react-native';
import { supabase } from '@/src/lib/supabase';

const avatarBucket = 'avatars';
const maxAvatarBytes = 2 * 1024 * 1024;

export type AvatarImage = {
  uri: string;
  body: ArrayBuffer;
  contentType: string;
  key: string;
};

export function extractAvatarUrl(user?: { user_metadata?: Record<string, unknown> } | null): string | undefined {
  const value = user?.user_metadata?.avatar_url;
  return typeof value === 'string' && value.startsWith('https://') ? value : undefined;
}

// The directory exposes the account ID, but only the owner can read Auth metadata.
export async function readEmployeeAvatar(uid: string): Promise<string | undefined> {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(uid)) return;
  const bucket = supabase.storage.from(avatarBucket);
  const { data, error } = await bucket.list(uid, {
    limit: 1, sortBy: { column: 'created_at', order: 'desc' },
  });
  const key = data?.[0]?.name;
  if (error || !key || !/^[0-9a-z-]+$/.test(key)) return;
  return bucket.getPublicUrl(uid + '/' + key).data.publicUrl;
}

export function validatePasswordChange(
  currentPassword: string,
  nextPassword: string,
  confirmPassword: string,
): string | null {
  if (!currentPassword) return 'Vui lòng nhập mật khẩu hiện tại.';
  if (nextPassword.length < 8 || nextPassword.length > 128) {
    return 'Mật khẩu mới phải có từ 8 đến 128 ký tự.';
  }
  if (!/[A-Za-z]/.test(nextPassword) || !/\d/.test(nextPassword)) {
    return 'Mật khẩu mới phải gồm cả chữ cái và chữ số.';
  }
  if (nextPassword === currentPassword) {
    return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  }
  if (nextPassword !== confirmPassword) {
    return 'Xác nhận mật khẩu mới không khớp.';
  }
  return null;
}

export async function changeOwnPassword(email: string, currentPassword: string, nextPassword: string): Promise<void> {
  if (!email.trim()) {
    throw new Error('Không xác định được email tài khoản để xác thực.');
  }
  const verify = await supabase.auth.signInWithPassword({ email: email.trim(), password: currentPassword });
  if (verify.error) {
    throw new Error('Mật khẩu hiện tại không đúng hoặc không thể xác thực.');
  }
  const updated = await supabase.auth.updateUser({ password: nextPassword });
  if (updated.error) {
    throw new Error('Không thể cập nhật mật khẩu mới. Vui lòng thử lại.');
  }
}

export async function prepareAvatarImage(asset: Pick<ImagePickerAsset, 'uri' | 'file'>): Promise<AvatarImage> {
  const tooLarge = 'Ảnh đại diện phải có dung lượng tối đa 2 MB.';
  const file = Platform.OS === 'web' ? asset.file : new File(asset.uri);
  if (file && file.size > maxAvatarBytes) throw new Error(tooLarge);
  const body = file ? await file.arrayBuffer() : await fetch(asset.uri).then(response => response.arrayBuffer());
  if (body.byteLength > maxAvatarBytes) throw new Error(tooLarge);
  const bytes = new Uint8Array(body);
  const signature = String.fromCharCode(...bytes.subarray(0, 12));
  const contentType = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg'
    : signature.startsWith('\x89PNG\r\n\x1a\n') ? 'image/png'
      : signature.startsWith('RIFF') && signature.slice(8) === 'WEBP' ? 'image/webp' : null;
  if (!contentType) throw new Error('Vui lòng chọn ảnh JPG, PNG hoặc WebP.');
  const key = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  return { uri: asset.uri, body, contentType, key };
}

function ownedAvatarObjectPath(uid: string, url?: string): string | null {
  if (!url) return null;
  const marker = `/object/public/${avatarBucket}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  const path = url.slice(index + marker.length).split('?')[0];
  return path.startsWith(uid + '/') ? path : null;
}

export async function uploadUserAvatar(uid: string, image: AvatarImage, previousUrl?: string): Promise<string> {
  const path = uid + '/' + image.key;
  const { error } = await supabase.storage.from(avatarBucket).upload(path, image.body, {
    contentType: image.contentType,
    cacheControl: '3600',
    upsert: false,
  });
  if (error) {
    const missingBucket = ('statusCode' in error && String(error.statusCode) === '404')
      || /bucket not found/i.test(error.message ?? '');
    throw new Error(missingBucket
      ? 'Kho ảnh đại diện chưa được khởi tạo trên cơ sở dữ liệu. Hãy áp dụng migration mới.'
      : 'Không thể tải ảnh đại diện lên. Vui lòng thử lại.');
  }
  const { data } = supabase.storage.from(avatarBucket).getPublicUrl(path);
  const publicUrl = data.publicUrl;
  const updated = await supabase.auth.updateUser({ data: { avatar_url: publicUrl } });
  if (updated.error) {
    await supabase.storage.from(avatarBucket).remove([path]).catch(() => {});
    throw new Error('Không thể lưu ảnh đại diện vào hồ sơ. Vui lòng thử lại.');
  }
  const previousPath = ownedAvatarObjectPath(uid, previousUrl);
  if (previousPath && previousPath !== path) {
    await supabase.storage.from(avatarBucket).remove([previousPath]).catch(() => {});
  }
  return publicUrl;
}

export async function removeUserAvatar(uid: string, previousUrl?: string): Promise<void> {
  const updated = await supabase.auth.updateUser({ data: { avatar_url: null } });
  if (updated.error) {
    throw new Error('Không thể gỡ ảnh đại diện. Vui lòng thử lại.');
  }
  const previousPath = ownedAvatarObjectPath(uid, previousUrl);
  if (previousPath) {
    await supabase.storage.from(avatarBucket).remove([previousPath]).catch(() => {});
  }
}
