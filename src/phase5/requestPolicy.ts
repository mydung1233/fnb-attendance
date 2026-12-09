import { clockMinutes, isWorkDate } from '@/src/phase3/dates';
import type { WorkSchedule } from '@/src/phase3/types';

export const requestLabels = {
  LEAVE: 'Xin nghỉ ca',
  EXCHANGE: 'Đổi ca',
  REPLACEMENT: 'Nhờ làm thay',
  RESCHEDULE: 'Xoay ca trong ngày',
  LATE: 'Xin đi muộn',
  EARLY: 'Xin về sớm',
  TEMPORARY_LEAVE: 'Xin ra ngoài trong ca',
  ADJUSTMENT: 'Điều chỉnh chấm công',
};

export type RequestKind = keyof typeof requestLabels;
export const requestKinds = Object.keys(requestLabels) as RequestKind[];

export const shiftRequestDepartmentRequired = 'Cả hai nhân viên phải được phân bộ phận để đổi ca hoặc nhờ làm thay. Vui lòng liên hệ quản lý.';

export function inputInstant(value: string) {
  const [date, time, extra] = value.trim().split(/\s+/);
  return date && time && !extra && isWorkDate(date) && Number.isFinite(clockMinutes(time))
    ? `${date}T${time}:00+07:00` : null;
}

export function canRequest(kind: RequestKind, shift: WorkSchedule, now: number) {
  if (shift.status !== 'SCHEDULED') return false;
  if (kind === 'ADJUSTMENT') return now >= Date.parse(shift.scheduled_end_at);
  if (kind === 'EARLY' || kind === 'TEMPORARY_LEAVE') return now < Date.parse(shift.scheduled_end_at);
  return now < Date.parse(shift.scheduled_start_at);
}

const TWO_HOURS = 2 * 60 * 60_000;

export function validateRequestTimes(
  kind: RequestKind,
  shift: WorkSchedule,
  fromInstant: string | null,
  toInstant: string | null,
  now: number,
): string | null {
  const start = Date.parse(shift.scheduled_start_at);
  const end = Date.parse(shift.scheduled_end_at);
  if (kind === 'LATE') {
    if (!fromInstant) return 'Nhập ngày và giờ vào đề xuất theo mẫu YYYY-MM-DD HH:mm.';
    const from = Date.parse(fromInstant);
    if (from <= start || from >= end) return 'Giờ đi muộn đề xuất phải nằm trong khung giờ ca làm.';
  } else if (kind === 'EARLY') {
    if (!toInstant) return 'Nhập ngày và giờ ra đề xuất theo mẫu YYYY-MM-DD HH:mm.';
    const to = Date.parse(toInstant);
    if (to <= Math.max(now, start) || to >= end) return 'Giờ về sớm đề xuất phải sau hiện tại và trước giờ kết thúc ca.';
  } else if (kind === 'TEMPORARY_LEAVE') {
    if (!fromInstant || !toInstant) return 'Nhập đủ giờ ra ngoài và giờ quay lại theo mẫu YYYY-MM-DD HH:mm.';
    const from = Date.parse(fromInstant);
    const to = Date.parse(toInstant);
    if (from >= to) return 'Giờ quay lại phải sau giờ ra ngoài.';
    if (from <= now || from < start || to > end) return 'Thời gian ra ngoài phải nằm trong ca làm và bắt đầu sau hiện tại.';
  } else if (kind === 'ADJUSTMENT') {
    if (!fromInstant || !toInstant) return 'Nhập đủ giờ vào và giờ ra đề xuất theo mẫu YYYY-MM-DD HH:mm.';
    const from = Date.parse(fromInstant);
    const to = Date.parse(toInstant);
    if (from >= to) return 'Giờ ra đề xuất phải sau giờ vào đề xuất.';
    if (to > now) return 'Giờ ra đề xuất không được vượt quá thời điểm hiện tại.';
    if (from < start - TWO_HOURS || to > end + TWO_HOURS) return 'Giờ điều chỉnh chỉ được lệch tối đa 2 giờ quanh khung giờ ca.';
  }
  return null;
}

export function requestStatusLabel(row: {
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  counterpart_id?: string | null;
  counterpart_accepted?: boolean | null;
}) {
  if (row.status === 'APPROVED') return 'Đã duyệt';
  if (row.status === 'REJECTED') return 'Đã từ chối';
  if (row.counterpart_id && row.counterpart_accepted === null) return 'Chờ nhân viên đồng ý';
  if (row.counterpart_id && row.counterpart_accepted === true) return 'Chờ quản lý duyệt';
  return 'Chờ duyệt';
}
