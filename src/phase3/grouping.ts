import { shiftInterval } from './dates';
import type { Shift, WorkSchedule } from './types';

type TimeRange = { start: number; end: number; key: string };

function compareRanges(a: TimeRange, b: TimeRange) {
  return a.start - b.start || (a.end - a.start) - (b.end - b.start) || a.key.localeCompare(b.key, 'vi');
}

function clockSeconds(value: string) {
  const [hours, minutes, seconds = 0] = value.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

export function sortShiftTimes<T extends { id: string; start_time: string; end_time: string }>(items: readonly T[]): T[] {
  return items.map(item => {
    const start = clockSeconds(item.start_time);
    const end = clockSeconds(item.end_time);
    return { item, start, end: end < start ? end + 86400 : end, key: item.id };
  }).sort(compareRanges).map(entry => entry.item);
}

function shiftGroupKey(branch: string, date: string, id: string, code: string, name: string, breakMinutes: number, start: number, end: number, offset?: number | null, paid?: boolean) {
  return JSON.stringify([branch, date, id, code, name, breakMinutes, start, end, offset ?? null, !!paid]);
}

export function scheduleGroupKey(row: WorkSchedule) {
  return shiftGroupKey(row.branch_id, row.work_date, row.shift_id, row.shift_code_snapshot, row.shift_name_snapshot,
    row.break_minutes_snapshot, Date.parse(row.scheduled_start_at), Date.parse(row.scheduled_end_at), row.break_offset_snapshot, row.break_paid_snapshot);
}

export function templateGroupKey(shift: Shift, date: string) {
  const { startAt, endAt } = shiftInterval(date, shift.start_time, shift.end_time);
  return shiftGroupKey(shift.branch_id, date, shift.id, shift.code, shift.name, shift.break_minutes, startAt, endAt, shift.break_offset, shift.break_paid);
}

export function canAssignFromShift(shift: Shift | undefined, date: string, now: number) {
  return !!shift?.is_active && shiftInterval(date, shift.start_time, shift.end_time).startAt > now;
}

export type ShiftGroup = {
  key: string; name: string; code: string; breakMinutes: number; start: number; end: number;
  rows: WorkSchedule[]; template?: Shift; changed: boolean;
};

export function groupDailyShifts(rows: WorkSchedule[], shifts: Shift[], branchId: string, date: string) {
  const templates = new Map(shifts.filter((shift) => shift.is_active && shift.branch_id === branchId).map((shift) => [shift.id, shift]));
  const groups = new Map<string, ShiftGroup>();
  for (const row of rows) {
    if (row.work_date !== date || row.branch_id !== branchId) continue;
    const start = Date.parse(row.scheduled_start_at);
    const end = Date.parse(row.scheduled_end_at);
    const key = scheduleGroupKey(row);
    const template = templates.get(row.shift_id);
    const group = groups.get(key) ?? {
      key, name: row.shift_name_snapshot, code: row.shift_code_snapshot, breakMinutes: row.break_minutes_snapshot, start, end,
      rows: [], template, changed: !!template && key !== templateGroupKey(template, date),
    };
    group.rows.push(row);
    groups.set(key, group);
  }
  for (const template of templates.values()) {
    const key = templateGroupKey(template, date);
    if (groups.has(key)) continue;
    const { startAt, endAt } = shiftInterval(date, template.start_time, template.end_time);
    groups.set(key, { key, name: template.name, code: template.code, breakMinutes: template.break_minutes, start: startAt, end: endAt, rows: [], template, changed: false });
  }
  return [...groups.values()].sort(compareRanges);
}

export function activeEmployeeCount(rows: WorkSchedule[]) {
  return new Set(rows.filter(({ status }) => status === 'SCHEDULED').map(({ employee_id }) => employee_id)).size;
}

export function groupSchedulesByEmployee(rows: WorkSchedule[]) {
  const employees = new Map<string, Map<string, WorkSchedule[]>>();
  for (const row of rows) {
    const days = employees.get(row.employee_id) ?? new Map<string, WorkSchedule[]>();
    const schedules = days.get(row.work_date) ?? [];
    schedules.push(row);
    days.set(row.work_date, schedules);
    employees.set(row.employee_id, days);
  }
  for (const days of employees.values()) {
    for (const [day, schedules] of days) {
      const ordered = schedules.map(item => ({
        item, start: Date.parse(item.scheduled_start_at), end: Date.parse(item.scheduled_end_at),
        key: item.shift_id + ':' + item.id,
      })).sort(compareRanges);
      days.set(day, ordered.map(entry => entry.item));
    }
  }
  return employees;
}
