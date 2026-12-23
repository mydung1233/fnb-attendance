import { dateLabel, rateLabel, states, totals, type Row } from './model';

export async function payrollWorkbook(rows: Row[], month: string) {
  const { Workbook } = require('exceljs/dist/exceljs.bare.min.js') as typeof import('exceljs/dist/exceljs.bare.min.js');
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet('Lương ' + dateLabel(month).replace('/', '-'), {
    views: [{ state: 'frozen', ySplit: 1, xSplit: 3 }],
  });
  sheet.addRow(['STT', 'Mã nhân viên', 'Họ tên', 'Chi nhánh', 'Giờ thường', 'Giờ OT', 'Đơn giá/giờ',
    'Lương thường', 'Lương OT', 'Tổng thưởng', 'Tổng phụ cấp', 'Tổng thực nhận', 'Trạng thái']);
  [7,18,32,26,16,13,23,22,18,21,21,24,22].forEach((width,index) => { sheet.getColumn(index+1).width = width; });
  for (const index of [5,6]) sheet.getColumn(index).numFmt = '[h]"h"mm';
  for (const index of [7,8,9,10,11,12]) sheet.getColumn(index).numFmt = '#,##0 "đ"';
  rows.forEach((row,i) => {
    const rate = rateLabel(row);
    sheet.addRow([i+1,row.code,row.name,row.branch,row.version ? row.regular/1440 : null,
      row.version ? row.ot/1440 : null,row.missing || rate === 'Nhiều mức' ? rate :
        row.lines.find(line => line.regular || line.ot)?.hourly ?? row.lines[0]?.hourly ?? null,
      row.normalPay,row.otPay,row.bonus ?? 0,row.allowance ?? 0,row.total,states[row.status]]);
  });
  const t = totals(rows);
  const complete = t.missing < rows.length;
  sheet.addRow([null,null,t.missing ? 'Tổng đã đủ dữ liệu tiền lương' : 'Tổng cộng',null,
    t.regular/1440,t.ot/1440,null,complete ? t.normalPay : null,complete ? t.otPay : null,
    t.bonus,t.allowance,complete ? t.total : null]);
  for (const idx of [1,sheet.rowCount]) {
    const line = sheet.getRow(idx);
    line.height = 24;
    line.eachCell({ includeEmpty: true }, cell => {
      cell.font = { bold: true, color: { argb: idx === 1 ? 'FFFFFFFF' : 'FF134E4A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx === 1 ? 'FF0F766E' : 'FFE6F4F1' } };
    });
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

