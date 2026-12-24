import { Workbook } from 'exceljs';
import { taskGroupsFor } from '@/src/hrm/taskNavigation';
import { amountDigits, amountText, hours, money, rateLabel, reportRows, totals, type Report, type Slip } from '@/src/payroll/model';
import { payrollWorkbook } from '@/src/payroll/workbook';

const line = { id:'s', date:'2026-12-01', shift:'Ca ngày', regular:295, ot:0, hourly:25000, effective:'2026-12-01', amount:122916.67 };
const slip: Slip = { employee:'a', name:'An', code:'NV01', branch:'Cơ sở A', shifts:1, regular:295, ot:0,
  lines:[line], missing:false, factor:1, normalPay:122917, otPay:0, total:122917 };
const report: Report = { month:'2026-12-01', branch:'b', version:2, status:'CLOSED', token:'x',
  factor:1, rows:[slip], paidAt:null, closedAt:'2027-01-01' };

it('scopes payroll menus to the correct roles', () => {
  for (const role of ['ADMIN','MANAGER','EMPLOYEE'] as const) {
    const routes = taskGroupsFor(role).flatMap(group => group.tasks.map(t => t.href));
    expect(routes.includes('/payroll')).toBe(role !== 'EMPLOYEE');
    expect(routes.includes('/my-payslips')).toBe(role !== 'ADMIN');
  }
});
it('keeps zero hours distinct from missing pay rates and an open timesheet', () => {
  const zero = { ...slip, shifts:0, regular:0, total:0, normalPay:0 };
  const missing = { ...slip, missing:true, total:null, normalPay:null, otPay:null };
  const rows = reportRows({ ...report, status:'INCOMPLETE', rows:[zero,missing] });
  expect(rows.map(row => row.status)).toEqual(['DRAFT','INCOMPLETE']);
  expect(money(rows[0].total)).toBe('0 đ');
  expect(money(rows[1].total)).toBe('—');
  expect(totals(rows).missing).toBe(1);
  expect(reportRows({ ...report, version:null, status:'DRAFT' })[0].total).toBe(slip.total);
});
it('uses exact snapshot values for payroll totals and Excel, including rate changes', async () => {
  const multi = { ...slip, employee:'b', code:'NV02', name:'Bình', regular:6540, ot:60, shifts:2,
    lines:[{...line,regular:3540,ot:60,amount:1500000},{...line,id:'s2',date:'2026-12-16',effective:'2026-12-16',
      regular:3000,hourly:30000,amount:1500000}],normalPay:2975000,otPay:25000,total:3000000 };
  const rows = reportRows({...report,rows:[slip,multi]});
  expect(hours(rows[0].regular)).toBe('4h55');
  expect(rateLabel(multi)).toBe('Nhiều mức');
  expect(money(slip.total)).toBe('122.917 đ');
  const bytes = await payrollWorkbook(rows,'2026-12');
  const wb = new Workbook();
  await wb.xlsx.load(bytes.buffer as ArrayBuffer);
  const sheet = wb.worksheets[0];
  expect(sheet.getCell('G3').value).toBe('Nhiều mức');
  expect(sheet.getCell('J2').value).toBe(0);
  expect(sheet.getCell('K2').value).toBe(0);
  expect(sheet.getCell('L2').value).toBe(122917);
  expect(sheet.getCell('M3').value).toBe('Đã chốt');
  expect(sheet.getCell('L4').value).toBe(3122917);
  expect(sheet.getCell('L4').value).toBe(totals(rows).total);
  expect(sheet.getCell('I4').value).toBe(25000);
});
it('exports the backend snapshot including zero-hour allowances without adding them twice', async () => {
  const rows = reportRows({ ...report, rows: [
    { ...slip, normalPay:3000000, otPay:200000, bonus:400000, allowance:200000, total:3800000 },
    { ...slip, employee:'b', normalPay:0, otPay:0, regular:0, shifts:0, bonus:0, allowance:200000,
      total:200000, lines:[{ ...line, regular:0, hourly:null, effective:null, amount:0 }] },
  ] });
  expect(totals(rows)).toMatchObject({ bonus:400000, allowance:400000, total:4000000, missing:0 });
  const bytes = await payrollWorkbook(rows,'2026-12');
  const wb = new Workbook();
  await wb.xlsx.load(bytes.buffer as ArrayBuffer);
  const sheet = wb.worksheets[0];
  expect(['H','I','J','K','L'].map(col => sheet.getCell(col+'2').value)).toEqual([3000000,200000,400000,200000,3800000]);
  expect(sheet.getCell('L3').value).toBe(200000);
  expect(['J','K','L'].map(col => sheet.getCell(col+'4').value)).toEqual([400000,400000,4000000]);
  expect(sheet.getCell('L4').numFmt).toContain('đ');
});
it.each([['200000','200.000'], ['25000','25.000'], ['1500000','1.500.000']])('formats %s only after blur', (raw, grouped) => {
  let value = '';
  for (const digit of raw) {
    value = amountDigits(amountText(value, true) + digit)!;
    expect(amountText(value, true)).toBe(raw.slice(0, value.length));
  }
  expect(amountText(value, false)).toBe(grouped);
  expect(amountText(value, true)).toBe(raw);
  expect(Number(amountDigits(grouped))).toBe(Number(raw));
});

it('keeps edits, leading zeros and clear intact', () => {
  for (const value of ['200000', '2050000', '250000', '00025', '']) {
    expect(amountText(amountDigits(value)!, true)).toBe(value);
  }
  expect(amountText('', false)).toBe('');
  expect(money(Number(amountDigits('200.000')) * 3)).toBe('600.000 đ');
});

it('accepts grouped VND and rejects negative, fractional and unsafe amounts', () => {
  expect(amountDigits('200.000')).toBe('200000');
  expect(amountDigits('2.0000')).toBeNull();
  expect(amountDigits('20.00')).toBeNull();
  for (const value of ['-1','1.5','2,5','9007199254740992']) expect(amountDigits(value)).toBeNull();
});


it('exports provisional minutes separately from an ongoing shift', async () => {
  const active = [{ shift:'Ca tối', minutes:60, hourly:25000, amount:25000 }];
  const rows = reportRows({ ...report, version:null, status:'DRAFT', rows:[{ ...slip, active }] });
  const wb = new Workbook();
  const bytes = await payrollWorkbook(rows,'2026-12');
  await wb.xlsx.load(bytes.buffer as ArrayBuffer);
  const sheet = wb.worksheets[0];
  expect(sheet.getCell('E2').value).toEqual(new Date('1899-12-30T04:55:00.000Z'));
  expect(sheet.getCell('L2').value).toBe(122917);
  expect(sheet.getCell('N2').value).toBe('Tạm tính');
});
