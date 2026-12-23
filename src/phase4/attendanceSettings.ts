import { businessDate, isWorkDate } from '@/src/phase3/dates';

export const defaults = {
  early_in_minutes: 15, late_in_minutes: 5, last_in_minutes: 60, checkout_minutes: 120, early_out_minutes: 0,
};
export type Limits = typeof defaults;
export const minuteCaps = [240, 60, 240, 720, 60] as const;
export type Revision = Limits & {
  revision: number; effective_date: string; changed_at?: string; actor?: string; changed_by?: string;
};
export type Settings = { today: string; rows: Revision[]; legacy?: boolean };

export function limitsFor(rows: Revision[], start: string, checkedIn?: string, revision?: number) {
  if (revision != null) {
    const pinned = rows.find(row => row.revision === revision);
    if (!pinned) throw new Error('Không tìm thấy phiên bản chấm công. Vui lòng tải lại.');
    return pinned;
  }
  const date = businessDate(new Date(Math.min(Date.parse(start), checkedIn ? Date.parse(checkedIn) : Infinity)));
  return rows.find(row => row.effective_date <= date);
}

export function validateSettings(date: string, today: string, fields: string[]) {
  if (!isWorkDate(date) || date <= today) return 'Chọn ngày từ ngày mai theo định dạng YYYY-MM-DD.';
  if (fields.length !== minuteCaps.length || fields.some((v,i) => !/^\d+$/.test(v) || Number(v) > minuteCaps[i]))
    return 'Nhập số phút nguyên không âm trong giới hạn ghi ở từng ô.';
  if (Number(fields[1]) > Number(fields[2])) return 'Dung sai đi trễ không được vượt quá giới hạn check-in muộn.';
  return '';
}
