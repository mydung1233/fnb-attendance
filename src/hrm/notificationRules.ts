import type { EmployeeRequest } from '@/src/phase5/service';

export function notificationRows(
  rows: EmployeeRequest[],
  uid: string,
  canDecide: (branch: string) => boolean,
  includeDecidedForReviewers = false,
) {
  return rows.filter(row => row.employee_id === uid || row.counterpart_id === uid
    ? row.status !== 'PENDING' || row.counterpart_id !== null
    : canDecide(row.branch_id) && (row.status === 'PENDING'
      ? (!row.counterpart_id || row.counterpart_accepted === true)
      : includeDecidedForReviewers));
}

export function notificationVersion(row: EmployeeRequest) {
  return [row.id, row.status, row.counterpart_accepted, row.decided_at].join(':');
}

function parseTimestamp(value?: string | null) {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function requestNotificationTime(row: EmployeeRequest) {
  return Math.max(parseTimestamp(row.decided_at), parseTimestamp(row.created_at));
}

export function sortNotificationsByNewest<T extends { at: number; id: string }>(items: T[]) {
  return [...items].sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
}
