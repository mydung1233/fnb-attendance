import { supabase } from '@/src/lib/supabase';
import { checkoutSupplementStatus, type CheckoutSession } from './checkout';

type Correction = Parameters<typeof checkoutSupplementStatus>[0][number] & { schedule_id: string };
export type UnresolvedCheckout = CheckoutSession & {
  schedule_id: string;
  schedule: {
    work_date: string; shift_name_snapshot: string; scheduled_end_at: string;
    status: string; branch: { name: string } | null;
  } | null;
  correction?: 'APPROVED' | 'PENDING';
};

export async function readCheckoutCorrections(ids: string[]) {
  const corrections = new Map<string, NonNullable<UnresolvedCheckout['correction']>>();
  for (let offset = 0; offset < ids.length; offset += 80) {
    const batch = ids.slice(offset, offset + 80);
    const [{ data, error }, administrative] = await Promise.all([
      supabase.from('employee_requests').select('schedule_id,kind,status,supplemental_type,proposed_out').eq('kind', 'ADJUSTMENT')
        .in('status', ['PENDING', 'APPROVED']).in('schedule_id', batch).returns<Correction[]>(),
      supabase.from('attendance_corrections').select('schedule_id').eq('status', 'EFFECTIVE')
        .neq('correction_type', 'OVERTIME').in('schedule_id', batch).returns<{ schedule_id: string }[]>(),
    ]);
    if (error) throw error;
    if (administrative.error && !['PGRST205', '42P01'].includes(administrative.error.code)) throw administrative.error;
    for (const row of administrative.data ?? []) corrections.set(row.schedule_id, 'APPROVED');
    for (const request of data ?? []) {
      const status = checkoutSupplementStatus([request]);
      if (status && corrections.get(request.schedule_id) !== 'APPROVED') corrections.set(request.schedule_id, status);
    }
  }
  return corrections;
}

export async function readUnresolvedCheckouts(uid: string, deadlineFrom?: string) {
  const rows: UnresolvedCheckout[] = [];
  for (let offset = 0; ; offset += 100) {
    let query = supabase.from('attendance_sessions')
      .select('schedule_id,state,checked_in_at,checked_out_at,checkout_deadline_at,schedule:work_schedules(work_date,shift_name_snapshot,scheduled_end_at,status,branch:branches(name))')
      .eq('employee_id', uid).not('checked_in_at', 'is', null).is('checked_out_at', null)
      .in('state', ['OPEN', 'MISSING_CHECKOUT']);
    if (deadlineFrom) query = query.gte('checkout_deadline_at', deadlineFrom);
    const { data, error } = await query.order('checkout_deadline_at', { ascending: false }).order('schedule_id')
      .range(offset, offset + 99).returns<UnresolvedCheckout[]>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < 100) break;
  }
  const corrections = await readCheckoutCorrections(rows.map(row => row.schedule_id));
  return rows.map(row => ({ ...row, correction: corrections.get(row.schedule_id) }));
}
