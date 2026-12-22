export const BUSINESS_TIMEZONE = 'Asia/Ho_Chi_Minh';
const dateFormat = new Intl.DateTimeFormat('en', { timeZone: BUSINESS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const instantFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: BUSINESS_TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const DAY = 86_400_000;

export function businessDate(now = new Date()): string {
  const parts = dateFormat.formatToParts(now);
  return ['year', 'month', 'day'].map((part) => parts.find(({ type }) => type === part)?.value).join('-');
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);
}

export function isWorkDate(date: string): boolean {
  return /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date + 'T00:00:00Z')) && addDays(date, 0) === date;
}

export function weekStart(date: string): string {
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

export function clockMinutes(time: string): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function shiftDuration(start: string, end: string): number {
  return (clockMinutes(end) - clockMinutes(start) + 1440) % 1440;
}

export function shiftPreview(date: string, start: string, end: string) {
  const { startAt, endDate } = shiftInterval(date, start, end);
  return { startAt, endDate };
}

export function shiftInterval(date: string, start: string, end: string) {
  const time = (value: string) => value.length === 5 ? value + ':00' : value;
  const startAt = Date.parse(date + 'T' + time(start) + '+07:00');
  const sameDayEnd = Date.parse(date + 'T' + time(end) + '+07:00');
  const overnight = sameDayEnd < startAt;
  return { startAt, endAt: sameDayEnd + (overnight ? DAY : 0), endDate: overnight ? addDays(date, 1) : date };
}

export const formatInstant = (instant: string) => instantFormat.format(new Date(instant));

const clockFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: BUSINESS_TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export const formatClock = (instant: string) => clockFormat.format(new Date(instant));
export const displayDay = (date: string) => date.slice(8) + '/' + date.slice(5, 7);
export const businessMidnight = (date: string) => date + 'T00:00:00+07:00';

export function isoWeek(date: string) {
  const monday = weekStart(date);
  const year = Number(addDays(monday, 3).slice(0, 4));
  const firstMonday = weekStart(year + '-01-04');
  const number = 1 + (Date.parse(monday) - Date.parse(firstMonday)) / (7 * DAY);
  return { year, number };
}

/** YYYY-MM-DD hoặc YYYY-MM, không chuyển múi giờ. */
export function formatCalendarDate(value: string) {
  return value.split('-').reverse().join('/');
}
