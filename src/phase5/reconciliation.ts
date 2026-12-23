import { supabase } from '../lib/supabase';

export type Member = { employee: string; revision: number; confirmed: string | null;
  source?: 'SYSTEM' | 'EMPLOYEE' | null; confirmedRevision?: number | null; pending: boolean; extend: boolean };
export type Review = { id: string; branch: string; name: string; month: string; note?: string; deadline: string;
  closed: boolean; members: Member[] };
export type ReviewData = { now: string; reviews: Review[] };
export const kinds = {
  HOURS: 'Thiếu giờ công', CLOCK: 'Sai giờ vào/ra', OT: 'Sai giờ tăng ca', ABSENCE: 'Ghi nhận vắng không chính xác',
  BREAK: 'Sai thời gian nghỉ giữa ca', MISSING: 'Thiếu ca làm', OTHER: 'Khác',
};
export type Report = {
  id: string; employee_id: string; name: string; code: string; branch: string; branchName: string; month: string;
  work_date: string; shift_id: string | null; kind: keyof typeof kinds; body: string; attachment?: string;
  sent_at: string; escalated: boolean; adminOnly: boolean; decision?: 'APPLIED' | 'REJECTED'; reason?: string;
};
export const states = {
  confirmed: ['Đã xác nhận', '#dcfce7', '#166534'], pending: ['Có phản hồi', '#fee2e2', '#991b1b'],
  waiting: ['Chưa xác nhận', '#fef3c7', '#92400e'], changed: ['Cần xác nhận lại', '#dbeafe', '#1e40af'],
  automatic: ['Tự động xác nhận', '#dbeafe', '#1e40af'],
};
export type State = keyof typeof states;
export function progress(review: Review, now: number) {
  const expired = now >= Date.parse(review.deadline);
  const byId = new Map<string, State>();
  let pending = 0, confirmed = 0, automatic = 0;
  for (const m of review.members) {
    let state: State = m.extend || m.revision > 1 ? 'changed' : 'waiting';
    if (m.pending) {
      pending++;
      state = 'pending';
    } else if (!m.extend && m.confirmed && (m.confirmedRevision == null || m.confirmedRevision === m.revision)) {
      confirmed++;
      state = m.source === 'SYSTEM' ? 'automatic' : 'confirmed';
      if (state === 'automatic') automatic++;
    }
    byId.set(m.employee, state);
  }
  const total = byId.size;
  const waiting = total - confirmed - pending;
  const extend = review.members.some(m => m.extend);
  return { byId, total, waiting, pending, confirmed, automatic, expired, extend,
    allowed: !review.closed && !extend && !pending && !waiting };
}

export async function sheetRpc<T = void>(name: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.code === 'PGRST202' ? 'Chưa cập nhật chức năng đối chiếu trên máy chủ.' : error.message);
  return data as T;
}
export async function readReviews(month?: string, branch?: string) {
  const result = await sheetRpc<ReviewData>('sheet_read', {
    p_month: month ? month + '-01' : null, p_branch: branch ?? null, p_manage: !!branch,
  });
  return { ...result, offset: Date.parse(result.now) - Date.now() };
}
export const reviewRoute = (month: string, branch: string) => ({
  pathname: '/timesheet' as const, params: { month: month.slice(0, 7), branch },
});
