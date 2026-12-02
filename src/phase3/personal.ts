import { addDays, businessMidnight } from './dates';
import type { PersonalSchedule, WorkSchedule } from './types';

export const personalRoles = ['EMPLOYEE', 'MANAGER'] as const;

export function scheduleStatus(row: WorkSchedule, now: number) {
  if (row.status === 'CANCELLED') return 'Đã hủy';
  if (now < Date.parse(row.scheduled_start_at)) return 'Sắp tới';
  if (now < Date.parse(row.scheduled_end_at)) return 'Trong giờ ca';
  return 'Đã qua';
}

export function personalDays(monday: string, cards: PersonalSchedule[]) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(monday, index);
    return { date, cards: cards.filter(({ row }) => row.work_date === date) };
  });
}

export function personalSummary(cards: PersonalSchedule[], date: string, now: number) {
  const dayStart = Date.parse(businessMidnight(date));
  const dayEnd = Date.parse(businessMidnight(addDays(date, 1)));
  const today = cards.filter(({ row }) => Date.parse(row.scheduled_start_at) < dayEnd &&
    Date.parse(row.scheduled_end_at) > dayStart);
  const byStart = [...cards].sort((a, b) => Date.parse(a.row.scheduled_start_at) - Date.parse(b.row.scheduled_start_at));
  return {
    today,
    current: byStart.find(({ row }) => scheduleStatus(row, now) === 'Trong giờ ca'),
    next: byStart.find(({ row }) => scheduleStatus(row, now) === 'Sắp tới'),
  };
}
