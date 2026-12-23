import { supabase } from '@/src/lib/supabase';
import type { AdditionInput, Change, RateHistory, Report, Row } from './model';

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(['42501','40001','22023','55000'].includes(error.code)
    ? error.message : 'Không thể xử lý dữ liệu lương. Hãy tải lại và thử lại.');
  return data as T;
}
export const history = (id: string) => rpc<RateHistory>('pay_rate_history', { p_employee: id });
export const addRate = (id: string, date: string, amount: number, note: string) =>
  rpc<void>('pay_rate_add', { p_employee: id, p_effective: date, p_hourly: amount, p_note: note });
export const addFactor = (factor: string) => rpc<void>('pay_factor_add', { p_factor: factor });
export const readPayroll = (branch: string, month: string) =>
  rpc<Report>('payroll_read', { p_branch: branch, p_month: month + '-01' });
export const readMine = (month: string) => rpc<Row[]>('payroll_mine', { p_month: month + '-01' });
export const changeAddition = (report: Report, input: AdditionInput) =>
  rpc<void>('payroll_addition_change', {
    p_branch: report.branch, p_month: report.month, p_token: report.token, p_action: input.action,
    p_employees: input.employees, p_item: input.item ?? null, p_category: input.category,
    p_kind: input.kind, p_amount: input.amount, p_note: input.note,
  });
export const changePayroll = (report: Report, action: Change, reason: string) =>
  rpc<void>('payroll_change', { p_branch: report.branch, p_month: report.month,
    p_action: action, p_token: report.token, p_reason: reason });

