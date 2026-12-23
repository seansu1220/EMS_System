/** 數據紀錄的 Excel 下載（資料表、統計表）。在瀏覽器產檔，套件按下載時才載入。不依賴 React。 */
import { NUMBER_DIGITS } from '../config/datasets';
import { fieldTitle, isPercentField, readCell, visibleFields } from '../lib/datasetValue';
import { describeStats, measureField } from '../lib/datasetStats';
import type { CellValue, Dataset, DatasetRecord, StatsConfig, StatsResult } from '../types/dataset';

type SheetCell = string | number | null;

/** 檔名與分頁名稱不能用的字元換成底線。 */
const safeName = (text: string) => text.replace(/[\\/:*?"<>|[\]]/g, '_').trim();

const todayText = () => {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
};

/** 欄寬：取最長內容，中文字算兩格。 */
function columnWidths(rows: readonly SheetCell[][]): { wch: number }[] {
  const widthOf = (cell: SheetCell) => [...String(cell ?? '')].reduce((sum, char) => sum + (char > '\u00ff' ? 2 : 1), 0);
  return rows[0].map((_unused, column) => ({
    wch: Math.min(50, Math.max(8, ...rows.map((row) => widthOf(row[column]))) + 2),
  }));
}

async function saveSheet(fileName: string, sheetName: string, rows: SheetCell[][]): Promise<void> {
  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = columnWidths(rows);
  sheet['!autofilter'] = {
    ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }),
  };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  XLSX.writeFile(workbook, `${safeName(fileName)}_${todayText()}.xlsx`, { compression: true });
}

const roundTo = (value: number, digits: number) => Number(value.toFixed(digits));

/** 數字寫成真正的數字（可以再加總），百分比欄位在欄名註明 %。 */
const numberCell = (value: CellValue, digits: number): number | null =>
  (typeof value === 'number' ? roundTo(value, digits) : null);

/** 下載目前篩選出來的資料。 */
export async function downloadRecords(dataset: Dataset, records: readonly DatasetRecord[]): Promise<void> {
  try {
    const fields = visibleFields(dataset.fields);
    const header = fields.map((field) => (isPercentField(field) ? `${field.name}（%）` : fieldTitle(field)));
    const body = records.map((record) =>
      fields.map((field): SheetCell => {
        const cell = readCell(field, dataset.fields, record.values);
        if (typeof cell.value === 'number') return numberCell(cell.value, field.type === 'computed' ? NUMBER_DIGITS.derived : NUMBER_DIGITS.raw);
        return cell.text;
      }));
    await saveSheet(dataset.name, '資料', [header, ...body]);
  } catch (error) {
    throw new Error(`下載資料失敗（datasetExport.downloadRecords）：${(error as Error).message}`);
  }
}

/** 下載目前的統計表。 */
export async function downloadStats(dataset: Dataset, config: StatsConfig, stats: StatsResult): Promise<void> {
  try {
    const measure = measureField(dataset.fields, config);
    const groupName = dataset.fields.find((field) => field.id === config.groupBy)?.name ?? '';
    const digits = measure && isPercentField(measure) ? NUMBER_DIGITS.percent : NUMBER_DIGITS.derived;
    const line = (label: string, cells: readonly (number | null)[], total: number | null): SheetCell[] =>
      [label, ...cells.map((cell) => numberCell(cell, digits)), numberCell(total, digits)];
    const totalTitle = `${measure ? measure.name : '資料筆數'}${measure && isPercentField(measure) ? '（%）' : ''}`;
    await saveSheet(`${dataset.name}_統計_${describeStats(dataset.fields, config)}`.slice(0, 100), '統計', [
      [groupName, ...stats.columns.map((column) => column.label), stats.columns.length > 0 ? '全部' : totalTitle],
      ...stats.rows.map((row) => line(row.label, row.cells, row.total)),
      line('全部', stats.columnTotals, stats.grandTotal),
    ]);
  } catch (error) {
    throw new Error(`下載統計表失敗（datasetExport.downloadStats）：${(error as Error).message}`);
  }
}
