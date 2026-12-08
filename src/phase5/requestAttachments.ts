import { File } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Platform } from 'react-native';
import { supabase } from '@/src/lib/supabase';
import { SchedulingError } from '@/src/phase3/service';

const bucket = 'request-attachments';
const maxBytes = 6 * 1024 * 1024;

export type RequestImage = {
  uri: string; body: ArrayBuffer; contentType: string; key: string;
};

export async function prepareRequestImage(asset: Pick<ImagePickerAsset, 'uri' | 'file'>): Promise<RequestImage> {
  const tooLarge = 'Ảnh phải có dung lượng tối đa 6 MB.';
  const file = Platform.OS === 'web' ? asset.file : new File(asset.uri);
  if (file && file.size > maxBytes) throw new Error(tooLarge);
  const body = file ? await file.arrayBuffer() : await fetch(asset.uri).then(response => response.arrayBuffer());
  if (body.byteLength > maxBytes) throw new Error(tooLarge);
  const bytes = new Uint8Array(body);
  const signature = String.fromCharCode(...bytes.subarray(0, 12));
  const contentType = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg'
    : signature.startsWith('\x89PNG\r\n\x1a\n') ? 'image/png'
      : signature.startsWith('RIFF') && signature.slice(8) === 'WEBP' ? 'image/webp' : null;
  if (!contentType) throw new Error('Vui lòng chọn ảnh JPG, PNG hoặc WebP.');
  const key = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  return { uri: asset.uri, body, contentType, key };
}

export async function uploadRequestImage(uid: string, image: RequestImage) {
  const path = uid + '/' + image.key;
  const { error } = await supabase.storage.from(bucket).upload(path, image.body, {
    contentType: image.contentType, cacheControl: '0', upsert: false,
  });
  // A retry can reuse the same uploaded object if the first response was lost.
  if (error && !('statusCode' in error && String(error.statusCode) === '409')) {
    throw new SchedulingError(error, undefined, 'Không thể tải ảnh đính kèm lên. Vui lòng thử lại.');
  }
  return path;
}

export async function readRequestImage(path: string, signal: AbortSignal) {
  const { data, error } = await supabase.storage.from(bucket).download(path, {}, { signal, cache: 'no-store' });
  if (error) throw error;
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error());
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(data);
  });
}
