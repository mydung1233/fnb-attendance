import { clockMinutes, shiftDuration } from './dates';
import type { Shift, WorkSchedule } from './types';

export function clockAfter(start: string, offset: number) {
  const value = (clockMinutes(start.slice(0, 5)) + offset) % 1440;
  return [Math.floor(value / 60), value % 60].map(n => String(n).padStart(2, '0')).join(':');
}

export function breakWindow(start: string, from: string, to: string, paid: boolean) {
  return { break_offset: shiftDuration(start, from), break_minutes: shiftDuration(from, to), break_paid: paid };
}

export function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours ? hours + ' giờ' : '', rest || !hours ? rest + ' phút' : ''].filter(Boolean).join(' ');
}

export function breakLabel(row: Pick<WorkSchedule, 'scheduled_start_at' | 'break_minutes_snapshot' |
  'break_offset_snapshot' | 'break_paid_snapshot'> | Shift) {
  const template = 'start_time' in row;
  const minutes = template ? row.break_minutes : row.break_minutes_snapshot;
  if (!minutes) return '';
  const offset = template ? row.break_offset : row.break_offset_snapshot;
  if (offset == null) return 'Nghỉ ' + durationLabel(minutes);
  const paid = template ? row.break_paid : row.break_paid_snapshot;
  const start = template ? row.start_time :
    new Date(Date.parse(row.scheduled_start_at) + 7 * 3600000).toISOString().slice(11, 16);
  return 'Nghỉ ' + clockAfter(start, offset) + '–' + clockAfter(start, offset + minutes)
    + (paid ? ' (tính công)' : ' (không tính công)');
}
