import type { AppRole } from '@/src/auth/rbac';
import { supabase } from '@/src/lib/supabase';
import { shiftInboxChanged } from '@/src/notifications/signals';
import type { RequestImage } from '@/src/phase5/requestAttachments';
import { SchedulingError } from '@/src/phase3/service';
import { theme } from '@/src/styles/theme';

const { colors } = theme;

export const categories = {
  NOTICE: { label: 'Thông báo', icon: 'megaphone-outline', color: colors.lightBlue },
  RULES: { label: 'Nội quy', icon: 'shield-checkmark-outline', color: '#E8EEF5' },
  GUIDE: { label: 'Hướng dẫn', icon: 'book-outline', color: colors.successSoft },
  EVENT: { label: 'Sự kiện', icon: 'calendar-outline', color: colors.accentSoft },
  OTHER: { label: 'Khác', icon: 'document-text-outline', color: colors.surfaceSubtle },
} as const;
export type Category = keyof typeof categories;
export type Audience = 'SYSTEM' | 'BRANCH' | 'DEPARTMENT';
export type NewsStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export const newsStatuses = { DRAFT: 'Bản nháp', PUBLISHED: 'Đã đăng', ARCHIVED: 'Đã gỡ' };
export const audiences: Record<Audience, string> = { SYSTEM: 'Toàn hệ thống', BRANCH: 'Theo chi nhánh', DEPARTMENT: 'Theo bộ phận trong chi nhánh' };
export type NewsItem = {
  id: string; author_id: string; author_name: string; author_role: AppRole; editor_id: string;
  title: string; content: string; category: Category; audience: Audience; audience_label: string;
  branch_id: string | null; department_id: string | null; image_path: string | null;
  pinned: boolean; important: boolean; notify: boolean; status: NewsStatus;
  published_at: string | null; updated_at: string; created_at: string; recipient?: boolean;
};
export type NewsRow = { item: NewsItem; first_read_at: string | null; eligible_count: number | null; read_count: number | null };
export type Reader = { user_id: string; full_name: string; first_read_at: string | null; eligible_count: number; read_count: number };
export type HistoryEvent = { id: string; actor_name: string; action: 'CREATE' | 'EDIT' | 'PUBLISH' | 'ARCHIVE' | 'PIN' | 'UNPIN'; occurred_at: string };
export const newsPageSize = 25;
export const readerPageSize = 50;
const bucket = 'announcement-images';
const missing = (code: string) => ['PGRST202', 'PGRST205', '42P01', '42883'].includes(code);

function serverError(error: { code: string; message: string }, status?: number) {
  return new SchedulingError(error, status, missing(error.code)
    ? 'Bảng tin nội bộ chưa được cập nhật trên cơ sở dữ liệu.' : error.message);
}

export function announcementRoute(id: string) {
  return { pathname: '/newsfeed/[id]', params: { id } } as const;
}

export async function unreadNewsCount() {
  const { data, error } = await supabase.rpc('news_unread_count');
  if (error) {
    if (missing(error.code)) return undefined;
    throw serverError(error);
  }
  return Number(data);
}

export async function listNews(filters: { category: string; mode: string; search: string; manage: boolean; offset: number }) {
  const { data, error } = await supabase.rpc('news_feed', { p_category: filters.category || null,
    p_mode: filters.mode, p_search: filters.search.trim(), p_manage: filters.manage, p_offset: filters.offset });
  if (error) throw serverError(error);
  return (data ?? []) as NewsRow[];
}

export async function readNews(id: string, management = false) {
  let query = supabase.from('internal_announcements').select('*').eq('id', id);
  if (!management) query = query.eq('status', 'PUBLISHED');
  const { data, error } = await query.maybeSingle<NewsItem>();
  if (error) throw serverError(error);
  return data;
}

export async function markNewsRead(id: string) {
  const { error } = await supabase.rpc('news_mark_read', { p_id: id });
  if (error) throw serverError(error);
}

export async function readNewsHistory(id: string, offset = 0) {
  const { data, error } = await supabase.from('announcement_history').select('id,actor_name,action,occurred_at')
    .eq('announcement_id', id).order('occurred_at', { ascending: false }).order('id')
    .range(offset, offset + readerPageSize - 1).returns<HistoryEvent[]>();
  if (error) throw serverError(error);
  return data;
}

export async function readNewsReaders(id: string, offset = 0) {
  const { data, error } = await supabase.rpc('news_readership', { p_id: id, p_offset: offset });
  if (error) throw serverError(error);
  return (data ?? []) as Reader[];
}

export async function saveNews(input: Pick<NewsItem, 'title' | 'content' | 'category' | 'audience' | 'branch_id' |
  'department_id' | 'image_path' | 'pinned' | 'important' | 'notify'>, publish: boolean, existing?: NewsItem) {
  const { data, error, status } = await supabase.rpc('news_save', {
    p_id: existing?.id ?? null, p_expected: existing?.updated_at ?? null,
    p_title: input.title, p_content: input.content, p_category: input.category, p_audience: input.audience,
    p_branch: input.branch_id, p_department: input.department_id, p_image: input.image_path,
    p_pinned: input.pinned, p_important: input.important, p_notify: input.notify, p_publish: publish,
  });
  if (error) throw serverError(error, status);
  shiftInboxChanged();
  return data as string;
}

export async function changeNews(item: NewsItem, action: 'ARCHIVE' | 'PIN' | 'UNPIN') {
  const { error, status } = await supabase.rpc('news_action', { p_id: item.id, p_expected: item.updated_at, p_action: action });
  if (error) throw serverError(error, status);
  shiftInboxChanged();
}

export async function uploadNewsImage(uid: string, image: RequestImage) {
  const path = uid + '/' + image.key;
  const { error } = await supabase.storage.from(bucket).upload(path, image.body,
    { contentType: image.contentType, cacheControl: '0', upsert: false });
  if (error && (!('statusCode' in error) || String(error.statusCode) !== '409')) {
    throw new Error('Không thể tải ảnh lên. Vui lòng thử lại.');
  }
  return path;
}

export async function newsImageUrl(path: string) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 90);
  if (error) throw new Error('Ảnh không còn khả dụng.');
  return data.signedUrl;
}

export async function cleanNewsUploads() {
  const { data, error } = await supabase.rpc('news_stale_uploads');
  if (!error && Array.isArray(data) && data.length) {
    await supabase.storage.from(bucket).remove((data as { path: string }[]).map(row => row.path));
  }
}
