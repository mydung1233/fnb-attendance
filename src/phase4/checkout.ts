export type CheckoutSession = {
  state: string; checked_in_at: string; checked_out_at: string | null; checkout_deadline_at: string;
};

export function missedCheckout(session: CheckoutSession, now: number) {
  return !session.checked_out_at && now > Date.parse(session.checkout_deadline_at);
}

type Correction = { kind: string; status?: string; supplemental_type?: string | null; proposed_out: string | null };

export function checkoutCorrection(request: Correction) {
  return request.kind === 'ADJUSTMENT' && !!request.proposed_out &&
    (request.supplemental_type == null || request.supplemental_type === 'MISSING_OUT' || request.supplemental_type === 'CORRECTION');
}

export function checkoutSupplementStatus(requests: Correction[]) {
  const relevant = requests.filter(checkoutCorrection);
  if (relevant.some(request => request.status === 'APPROVED')) return 'APPROVED';
  if (relevant.some(request => request.status === 'PENDING')) return 'PENDING';
}

export const checkoutSupplementLabels = {
  APPROVED: 'Đã bổ sung chấm công',
  PENDING: 'Đang chờ phê duyệt',
};
