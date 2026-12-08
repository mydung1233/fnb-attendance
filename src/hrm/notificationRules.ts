import type { EmployeeRequest } from '@/src/phase5/service';

export function notificationRows(rows: EmployeeRequest[], uid: string, canDecide: (branch: string) => boolean) {
  return rows.filter(row => row.employee_id === uid || row.counterpart_id === uid
    ? row.status !== 'PENDING' || row.counterpart_id !== null
    : canDecide(row.branch_id) && row.status === 'PENDING' && (!row.counterpart_id || row.counterpart_accepted === true));
}

export function notificationVersion(row: EmployeeRequest) {
  return [row.id, row.status, row.counterpart_accepted, row.decided_at].join(':');
}
