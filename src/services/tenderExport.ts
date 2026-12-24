/** 標案的 Excel 下載：歷年金額、重大日期、核銷明細各一個分頁。不依賴 React。 */
import { formatPeriod } from '../lib/datasetValue';
import { describeExtension, moneyOf } from '../lib/tenderLogic';
import type { Tender } from '../types/tender';
import { exportTimeNote, saveWorkbook } from './workbook';

export async function downloadTenders(tenders: readonly Tender[]): Promise<void> {
  try {
    const years = tenders.flatMap((tender) => tender.years.map((year) => ({ tender, year })));
    await saveWorkbook('標案', [
      {
        name: '歷年金額',
        rows: [
          ['標案', '年度', '預算（元）', '已核銷（元）', '剩餘（元）', '核銷率（%）', '後擴', '備註'],
          ...years.map(({ tender, year }) => {
            const money = moneyOf(year);
            return [
              tender.name, formatPeriod(year.year), money.budget, money.spent, money.remaining,
              money.spentPercent === null ? null : Number(money.spentPercent.toFixed(1)),
              describeExtension(year) ?? '', tender.note,
            ];
          }),
        ],
        notes: [exportTimeNote()],
      },
      {
        name: '重大日期',
        rows: [
          ['標案', '年度', '項目', '日期'],
          ...years.flatMap(({ tender, year }) => year.milestones
            .filter((milestone) => milestone.date !== '')
            .map((milestone) => [tender.name, formatPeriod(year.year), milestone.name, formatPeriod(milestone.date)])),
        ],
      },
      {
        name: '核銷明細',
        rows: [
          ['標案', '年度', '核銷日期', '金額（元）', '說明', '登錄者'],
          ...years.flatMap(({ tender, year }) => year.expenses
            .map((each) => [tender.name, formatPeriod(year.year), formatPeriod(each.date), each.amount, each.note, each.createdByName])),
        ],
      },
    ]);
  } catch (error) {
    throw new Error(`下載標案失敗（tenderExport.downloadTenders）：${(error as Error).message}`);
  }
}
