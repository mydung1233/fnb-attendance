export const states = {
  INCOMPLETE: 'Chưa đủ dữ liệu', DRAFT: 'Tạm tính', CLOSED: 'Đã chốt', PAID: 'Đã thanh toán',
};
export type Status = keyof typeof states;
export const additionKinds = {
  BONUS: ['Thưởng chuyên cần', 'Thưởng hiệu suất', 'Thưởng ngày lễ', 'Thưởng khác'],
  ALLOWANCE: ['Phụ cấp ăn uống', 'Phụ cấp đi lại', 'Phụ cấp trách nhiệm', 'Phụ cấp khác'],
};
export type Category = keyof typeof additionKinds;
export type Addition = {
  id: string; revision: number; category: Category; kind: string; amount: number; note: string;
};
export type AdditionInput = Pick<Addition, 'category' | 'kind' | 'amount' | 'note'> & {
  employees: string[]; action: 'ADD' | 'EDIT' | 'CANCEL'; item?: string;
};
export function amountDigits(text: string) {
  const input = text.trim();
  if (!/^\d*$/.test(input) && !/^\d{1,3}(?:\.\d{3})+$/.test(input)) return null;
  const digits = input.replace(/\./g, '');
  return Number.isSafeInteger(Number(digits)) ? digits : null;
}

export function amountText(value: string, focused: boolean) {
  if (focused || !value) return value;
  const digits = amountDigits(value);
  return digits ? Number(digits).toLocaleString('vi-VN') : value;
}
export type Line = {
  id: string | null; date: string | null; shift: string | null; regular: number; ot: number;
  effective: string | null; hourly: number | null; amount: number | null;
};
export type Slip = {
  // Older closed slips have only the original wage fields.
  bonus?: number; allowance?: number; additions?: Addition[];
  employee: string; code: string; name: string; branch: string; regular: number; ot: number;
  shifts: number; missing: boolean; lines: Line[]; factor: number;
  normalPay: number | null; otPay: number | null; total: number | null;
};
export type Row = Slip & { status: Status; branchId: string; version: number | null; paidAt?: string | null };
export type Report = {
  branch: string; month: string; version: number | null; status: Status;
  token: string; factor: number; rows: Slip[]; paidAt: string | null; closedAt: string | null;
};
export type Change = 'PAY' | 'REOPEN' | 'CLOSE';
export type RateHistory = { today: string; rates: { effective: string; hourly: number; note?: string }[] };

export const money = (n: number | null) => n == null ? '—' : n.toLocaleString('vi-VN') + ' đ';
export const hours = (n: number) => Math.floor(n / 60) + 'h' + String(n % 60).padStart(2, '0');
export const dateLabel = (d: string) => d.split('-').reverse().join('/');
export function rateLabel(row: Slip) {
  const rates = new Set(row.lines.filter(l => l.regular || l.ot).map(l => l.hourly));
  return row.missing ? 'Thiếu mức lương' : rates.size > 1 ? 'Nhiều mức' : money([...rates][0] ?? row.lines[0]?.hourly);
}

export function reportRows(report: Report): Row[] {
  return report.rows.map(row => ({
    ...row, branchId: report.branch, version: report.version, paidAt: report.paidAt,
    status: report.status === 'INCOMPLETE' && report.version && !row.missing ? 'DRAFT' : report.status,
    total: report.version ? row.total : null, normalPay: report.version ? row.normalPay : null,
    otPay: report.version ? row.otPay : null,
  }));
}

export function totals(rows: Row[]) {
  return rows.reduce((sum, row) => ({
    regular: sum.regular + row.regular, ot: sum.ot + row.ot,
    normalPay: sum.normalPay + (row.normalPay ?? 0), otPay: sum.otPay + (row.otPay ?? 0),
    bonus: sum.bonus + (row.bonus ?? 0), allowance: sum.allowance + (row.allowance ?? 0),
    total: sum.total + (row.total ?? 0), missing: sum.missing + Number(row.total == null),
  }), { regular: 0, ot: 0, normalPay: 0, otPay: 0, bonus: 0, allowance: 0, total: 0, missing: 0 });
}

