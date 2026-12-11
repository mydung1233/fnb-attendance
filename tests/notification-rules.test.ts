import {
  notificationRows,
  requestNotificationTime,
  sortNotificationsByNewest,
} from '@/src/hrm/notificationRules';
import type { EmployeeRequest } from '@/src/phase5/service';

function makeRequest(overrides: Partial<EmployeeRequest>): EmployeeRequest {
  return {
    id: 'req-1',
    schedule_id: 'sch-1',
    employee_id: 'emp-1',
    branch_id: 'branch-1',
    kind: 'LEAVE',
    attachment_path: null,
    reason: 'Xin nghỉ phép',
    proposed_in: null,
    proposed_out: null,
    created_at: '2026-12-10T08:00:00Z',
    decided_at: null,
    status: 'PENDING',
    counterpart_id: null,
    counterpart_accepted: null,
    schedule_label: 'Ca sáng',
    counterpart_label: null,
    proposed_shift_label: null,
    requester_name: 'Nhân viên A',
    counterpart_name: null,
    schedule: { work_date: '2026-12-11', shift_name_snapshot: 'Ca sáng' },
    ...overrides,
  };
}

describe('notificationRules', () => {
  it('keeps decided requests visible for reviewers when includeDecidedForReviewers is true while still hiding unconfirmed peer swaps', () => {
    const pendingDirect = makeRequest({ id: 'pending-direct', status: 'PENDING' });
    const approved = makeRequest({
      id: 'approved',
      status: 'APPROVED',
      decided_at: '2026-12-10T09:30:00Z',
    });
    const rejected = makeRequest({
      id: 'rejected',
      status: 'REJECTED',
      decided_at: '2026-12-10T10:00:00Z',
    });
    const unconfirmedSwap = makeRequest({
      id: 'unconfirmed-swap',
      kind: 'EXCHANGE',
      counterpart_id: 'emp-2',
      counterpart_accepted: null,
    });
    const confirmedSwap = makeRequest({
      id: 'confirmed-swap',
      kind: 'EXCHANGE',
      counterpart_id: 'emp-2',
      counterpart_accepted: true,
    });

    const visibleForAdmin = notificationRows(
      [pendingDirect, approved, rejected, unconfirmedSwap, confirmedSwap],
      'admin-1',
      () => true,
      true,
    );

    expect(visibleForAdmin.map(item => item.id)).toEqual([
      'pending-direct',
      'approved',
      'rejected',
      'confirmed-swap',
    ]);
  });

  it('uses the newer of decided_at and created_at for request notification timestamps', () => {
    const decidedLater = makeRequest({
      created_at: '2026-12-10T08:00:00Z',
      decided_at: '2026-12-11T04:15:00Z',
    });
    const undecided = makeRequest({
      created_at: '2026-12-11T02:00:00Z',
      decided_at: null,
    });

    expect(requestNotificationTime(decidedLater)).toBe(Date.parse('2026-12-11T04:15:00Z'));
    expect(requestNotificationTime(undecided)).toBe(Date.parse('2026-12-11T02:00:00Z'));
  });

  it('sorts mixed reminders and requests strictly newest-first', () => {
    const ordered = sortNotificationsByNewest([
      { id: 'rem:old', at: Date.parse('2026-12-10T08:00:00Z') },
      { id: 'req:mid', at: Date.parse('2026-12-11T03:00:00Z') },
      { id: 'rem:newest', at: Date.parse('2026-12-11T06:00:00Z') },
    ]);

    expect(ordered.map(item => item.id)).toEqual(['rem:newest', 'req:mid', 'rem:old']);
  });
});
