import { formatClock } from '@/src/phase3/dates';
import type { UnresolvedCheckout } from '@/src/phase4/checkoutService';

export const leadTimes = [15, 30, 60, 120] as const;
export type Preferences = { enabled: boolean; lead: typeof leadTimes[number]; repeat: boolean; changes: boolean };
export const defaultPreferences: Preferences = { enabled: true, lead: 30, repeat: true, changes: true };

export type Reminder = {
  id: string; uid: string; scheduleId: string; at: number; expires: number;
  type: 'SHIFT_REMINDER' | 'SHIFT_CHANGE' | 'CHECKOUT_END' | 'CHECKOUT_DEADLINE' | 'CHECKOUT_MISSING' | 'ATTENDANCE_CORRECTION' | 'TEST';
  correctionId?: string; title: string; body: string;
};
export type ReminderShift = {
  id: string; status: string; employee_id: string; branch_id: string; shift_name_snapshot: string;
  scheduled_start_at: string; scheduled_end_at: string; updated_at: string;
};
export const minute = 60_000;
export const notificationPrefix = 'fnb-shift:';
export const localIdentifier = (item: Reminder) => notificationPrefix + item.uid + ':' + item.id;

export function localPlan(plan: Reminder[], due: Reminder[], pending: Set<string>, now: number) {
  const changes = new Set(due.filter(item => item.type === 'SHIFT_CHANGE' || item.type === 'CHECKOUT_MISSING').map(item => item.id));
  return plan.filter(item => item.at > now || pending.has(localIdentifier(item)) || changes.has(item.id)).slice(0, 60);
}

export function isCheckoutNotification(type: unknown) {
  return type === 'CHECKOUT_END' || type === 'CHECKOUT_DEADLINE' || type === 'CHECKOUT_MISSING';
}

export function isShiftNotification(type: unknown) {
  return type === 'SHIFT_REMINDER' || type === 'SHIFT_CHANGE' || type === 'ATTENDANCE_CORRECTION' || isCheckoutNotification(type);
}

export function buildCheckoutReminders(uid: string, rows: UnresolvedCheckout[], now: number): Reminder[] {
  const reminders: Reminder[] = [];
  for (const row of rows) {
    const schedule = row.schedule;
    if (schedule?.status !== 'SCHEDULED' || !schedule.branch || row.checked_out_at || row.correction === 'APPROVED') continue;
    const deadline = Date.parse(row.checkout_deadline_at);
    const checkedIn = Date.parse(row.checked_in_at);
    const name = schedule.shift_name_snapshot;
    const branch = schedule.branch.name;
    const events = [
      ['CHECKOUT_END', Date.parse(schedule.scheduled_end_at), deadline,
        'Đã đến giờ kết thúc ca!', `${name} tại ${branch} đã đến giờ kết thúc. Hãy Check-out tại chi nhánh.`],
      ['CHECKOUT_DEADLINE', deadline - 15 * minute, deadline,
        'Bạn chưa Check-out!', `Hạn Check-out ca ${name} tại ${branch} là ${formatClock(row.checkout_deadline_at)}.`],
      ['CHECKOUT_MISSING', deadline + 1, deadline + 24 * 60 * minute,
        'Bạn đã quên Check-out', `Ca ${name} tại ${branch} đã quá hạn Check-out. Bạn có thể gửi yêu cầu bổ sung chấm công.`],
    ] as const;
    for (const [type, at, expires, title, body] of events) {
      if (at <= checkedIn || at < now - 90_000 || expires <= now) continue;
      reminders.push({ id: `${row.schedule_id}:${type}:${deadline}`, uid, scheduleId: row.schedule_id,
        type, at, expires, title, body });
    }
  }
  return reminders;
}

export function belongsToAccount(data: unknown, uid: string | undefined) {
  return !!uid && (data as Partial<Reminder> | null)?.uid === uid;
}

export function buildReminders(uid: string, shifts: ReminderShift[], branches: Map<string, string>,
  leave: Set<string>, attended: Set<string>, preferences: Preferences, now: number, changesSince = now - 10 * minute) {
  return shifts.flatMap(shift => {
    const expires = Date.parse(shift.scheduled_start_at);
    if (shift.employee_id !== uid || shift.status !== 'SCHEDULED' || !Number.isFinite(expires) ||
        expires <= now || leave.has(shift.id)) return [];
    const time = formatClock(shift.scheduled_start_at);
    const name = shift.shift_name_snapshot;
    const branch = branches.get(shift.branch_id) ?? 'chi nhánh được phân công';
    const base = { uid, scheduleId: shift.id, expires };
    const result: Reminder[] = [];
    const at = Date.parse(shift.updated_at);
    if (preferences.changes && at >= changesSince && at <= now) {
      result.push({ ...base, at, id: `${shift.id}:change:${at}`, type: 'SHIFT_CHANGE',
        title: 'Lịch làm việc đã cập nhật', body: `${name} bắt đầu lúc ${time} tại ${branch}.` });
    }
    if (!preferences.enabled || attended.has(shift.id)) return result;
    for (const offset of preferences.repeat ? [preferences.lead, 5] : [preferences.lead]) {
      const at = expires - offset * minute;
      if (at < now - 90_000) continue;
      result.push({ ...base, at, id: `${shift.id}:${offset}:${expires}`, type: 'SHIFT_REMINDER',
        title: offset === 5 ? 'Còn 5 phút đến giờ làm việc' : 'Sắp đến ca làm việc!',
        body: offset === 5 ? `${name} bắt đầu lúc ${time} tại ${branch}. Đừng quên Check-in khi đến chi nhánh.`
          : `${name} của bạn sẽ bắt đầu sau ${offset} phút, lúc ${time} tại ${branch}. Hãy chuẩn bị đến nơi làm việc nhé!` });
    }
    return result;
  }).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

export function reminderTarget(data: unknown, uid: string) {
  const value = data as Partial<Reminder> | null;
  const id = value?.type === 'ATTENDANCE_CORRECTION' ? value.correctionId ?? value.scheduleId : value?.scheduleId;
  return value?.uid === uid && isShiftNotification(value.type) &&
    typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
