/** 數據紀錄的 Excel 下載（資料表、統計表）。在瀏覽器產檔，套件按下載時才載入。不依賴 React。 */
import { NUMBER_DIGITS } from '../config/datasets';
import { fieldTitle, formatPeriod, isPercentField, readCell, visibleFields } from '../lib/datasetValue';
import { describeStats, measureField } from '../lib/datasetStats';
import { buildPeriodReport, missingMonthsNote, reportFields } from '../lib/datasetReport';
import { isProvisional, sourcedCells } from '../lib/datasetSource';
import { buildReportMatrix } from '../lib/datasetSummary';
import { exportTimeNote, saveWorkbook, type SheetCell, type SheetContent } from './workbook';
import type { CellSource, CellValue, Dataset, DatasetRecord, PeriodRange, ReportUnit, StatsConfig, StatsResult } from '../types/dataset';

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
    await saveWorkbook(dataset.name, [{ name: '資料', rows: [header, ...body] }]);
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
    const rows = [
      [groupName, ...stats.columns.map((column) => column.label), stats.columns.length > 0 ? '全部' : totalTitle],
      ...stats.rows.map((row) => line(row.label, row.cells, row.total)),
      line('全部', stats.columnTotals, stats.grandTotal),
    ];
    await saveWorkbook(`${dataset.name}_統計_${describeStats(dataset.fields, config)}`.slice(0, 100), [{ name: '統計', rows }]);
  } catch (error) {
    throw new Error(`下載統計表失敗（datasetExport.downloadStats）：${(error as Error).message}`);
  }
}

/**
 * 下載總表：一張數據表一個分頁，最後加一頁「資料來源」列出每個月的數字是哪天輸出、做什麼用。
 * @param reports records 不可先用期間篩掉，去年同期要從裡面找
 */
export async function downloadReports(
  fileName: string,
  reports: readonly { dataset: Dataset; records: readonly DatasetRecord[] }[],
  range: PeriodRange,
  unit: ReportUnit,
): Promise<void> {
  try {
    const sheets = reports.map(({ dataset, records }): SheetContent => ({
      name: dataset.name,
      rows: buildReportMatrix<SheetCell>(dataset.fields, records, range, unit, (field, value) =>
        numberCell(value, isPercentField(field) ? NUMBER_DIGITS.percent : NUMBER_DIGITS.derived)),
      notes: [exportTimeNote(), ...missingNotes(dataset, records, range, unit)],
    }));
    const sourceRows = reports.flatMap(({ dataset, records }) => sourceRowsOf(dataset, records, range));
    await saveWorkbook(fileName, [
      ...sheets,
      { name: '資料來源', rows: [['數據表', '項目', '月份', '數字', '狀態', '輸出日期', '用途', '登錄者', '說明'], ...sourceRows] },
    ]);
  } catch (error) {
    throw new Error(`下載總表失敗（datasetExport.downloadReports）：${(error as Error).message}`);
  }
}

/** 只有部分月份有記的格子，寫在表格下方。 */
function missingNotes(dataset: Dataset, records: readonly DatasetRecord[], range: PeriodRange, unit: ReportUnit): string[] {
  // 摘要另外有一欄寫有記幾個月，不必重複。
  const report = unit === 'total' ? null : buildPeriodReport(dataset.fields, records, range, unit);
  if (!report) return [];
  const columns = [...report.columns, report.whole];
  return report.rows.flatMap((row) => [...row.cells, row.total].flatMap((cell, index) => {
    const note = missingMonthsNote(dataset.fields, cell, columns[index]);
    return note ? [`${row.field.name}，${columns[index].label}：只有 ${note}有資料`] : [];
  }));
}

/** 每個數字一列，改掉之前的也列出來。 */
function sourceRowsOf(dataset: Dataset, records: readonly DatasetRecord[], range: PeriodRange): SheetCell[][] {
  const numbers = reportFields(dataset.fields).filter((field) => field.type === 'number');
  return sourcedCells(dataset.fields, records, numbers, range).flatMap((cell) => {
    const line = (value: CellValue, source: CellSource | null, status: string, note: string): SheetCell[] => [
      dataset.name, cell.field.name, formatPeriod(cell.month), typeof value === 'number' ? value : String(value ?? ''), status,
      source?.asOf ? formatPeriod(source.asOf) : '沒有註明', source?.purpose ?? '', source?.byName ?? '', note,
    ];
    return [
      line(cell.value, cell.source, '目前採用', isProvisional(cell.month, cell.source) ? '輸出時當月還沒過完，可能不完整' : ''),
      ...[...cell.history].reverse().map((version) => line(version.value, version.source, '改之前', '')),
    ];
  });
}
