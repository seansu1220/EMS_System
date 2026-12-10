/**
 * 試算表檔 → RawSheet（讀檔轉接層）。
 * .xlsx／.xlsm 用 ExcelJS 讀，框線、底色、字型、對齊都拿得到；
 * .xls／.ods／.csv 用 SheetJS 讀，只有內容與欄寬（沒有框線時畫面會補淡格線）。
 * 數字、日期的顯示格式一律用 SheetJS 的 SSF，跟 Excel 畫面一致。
 */
import type { Cell, Row, Worksheet } from 'exceljs';
import { SHEET_CONVERT_CONFIG } from '../config/pdfTools';
import type { RawSheet, RawSheetCell, SheetCellStyle, SheetMerge } from '../types/pdfConvert';
import { columnWidthPx, estimateTextWidthChars, excelBorderCss, parseCellRange, resolveExcelColor } from './pdfConvertSheetGrid';
import { decodeTextBytes } from './pdfConvertText';

type SheetJs = typeof import('xlsx');

/** Excel 日期序號的起點（1899-12-30，UTC 毫秒）。 */
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;

// ---------- 共用 ----------

/** 用 SSF 依數字格式顯示；格式看不懂時退回一般寫法。 */
function formatNumber(XLSX: SheetJs, value: number, numFmt: string | undefined): string {
  try {
    return XLSX.SSF.format(numFmt || 'General', value);
  } catch {
    return String(value);
  }
}

/** ExcelJS 的各種值（公式、RTF 文字、超連結…）→ 純值。 */
function primitiveOf(value: unknown): string | number | boolean | Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || value instanceof Date) return value as string | number | boolean | Date;
  const record = value as Record<string, unknown>;
  if ('result' in record || 'formula' in record || 'sharedFormula' in record) return primitiveOf(record.result);
  if (Array.isArray(record.richText)) return (record.richText as { text?: string }[]).map((run) => run.text ?? '').join('');
  if ('text' in record) return primitiveOf(record.text);
  if ('error' in record) return String(record.error);
  return null;
}

function displayValue(XLSX: SheetJs, value: unknown, numFmt: string | undefined): { text: string; isNumber: boolean } {
  const primitive = primitiveOf(value);
  if (primitive === null) return { text: '', isNumber: false };
  if (typeof primitive === 'number') return { text: formatNumber(XLSX, primitive, numFmt), isNumber: true };
  if (primitive instanceof Date) {
    const serial = (primitive.getTime() - EXCEL_EPOCH_MS) / MS_PER_DAY;
    return { text: formatNumber(XLSX, serial, numFmt && numFmt !== 'General' ? numFmt : 'yyyy/m/d'), isNumber: true };
  }
  if (typeof primitive === 'boolean') return { text: primitive ? 'TRUE' : 'FALSE', isNumber: false };
  return { text: String(primitive), isNumber: false };
}

// ---------- ExcelJS（.xlsx）----------

const H_ALIGN: Record<string, SheetCellStyle['hAlign']> = {
  left: 'left',
  center: 'center',
  centerContinuous: 'center',
  distributed: 'justify',
  justify: 'justify',
  right: 'right',
};
const V_ALIGN: Record<string, SheetCellStyle['vAlign']> = { top: 'top', middle: 'middle', bottom: 'bottom', distributed: 'middle', justify: 'top' };

function styleOf(cell: Cell): SheetCellStyle {
  const { font, fill, alignment, border } = cell.style;
  const fillColor = fill?.type === 'pattern' && fill.pattern !== 'none' ? resolveExcelColor(fill.fgColor) : undefined;
  const borders = {
    top: excelBorderCss(border?.top),
    right: excelBorderCss(border?.right),
    bottom: excelBorderCss(border?.bottom),
    left: excelBorderCss(border?.left),
  };
  return {
    fontName: font?.name,
    fontSize: font?.size,
    bold: font?.bold,
    italic: font?.italic,
    underline: Boolean(font?.underline) && font?.underline !== 'none',
    strike: font?.strike,
    color: resolveExcelColor(font?.color),
    fill: fillColor,
    hAlign: alignment?.horizontal ? H_ALIGN[alignment.horizontal] : undefined,
    vAlign: alignment?.vertical ? V_ALIGN[alignment.vertical] : undefined,
    wrap: alignment?.wrapText,
    indent: alignment?.indent,
    borders: Object.values(borders).some(Boolean) ? borders : undefined,
  };
}

/** 要印的範圍：有設定列印範圍就照它，否則是有內容或有框線的最大範圍。 */
function printRange(sheet: Worksheet): SheetMerge | null {
  const configured = parseCellRange(sheet.pageSetup?.printArea);
  if (configured) return configured;
  let bottom = -1;
  let right = -1;
  const lastRow = Math.min(sheet.rowCount, SHEET_CONVERT_CONFIG.maxRows);
  for (let rowNumber = 1; rowNumber <= lastRow; rowNumber++) {
    // includeEmpty：只有框線、沒有值的格子（表單的空白欄位）也要算進範圍。
    sheet.findRow(rowNumber)?.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const hasBorder = Object.values(cell.style.border ?? {}).some((side) => side?.style);
      if (primitiveOf(cell.value) === null && !hasBorder && !cell.isMerged) return;
      bottom = Math.max(bottom, rowNumber - 1);
      right = Math.max(right, colNumber - 1);
    });
  }
  return bottom < 0 ? null : { top: 0, left: 0, bottom, right };
}

/** 合併儲存格：同一個 master 的格子圍出的範圍（座標相對於列印範圍）。 */
function collectMerges(masters: Map<string, SheetMerge>, cell: Cell, row: number, col: number): void {
  if (!cell.isMerged) return;
  const key = cell.master.address;
  const merge = masters.get(key);
  if (!merge) masters.set(key, { top: row, left: col, bottom: row, right: col });
  else Object.assign(merge, { top: Math.min(merge.top, row), left: Math.min(merge.left, col), bottom: Math.max(merge.bottom, row), right: Math.max(merge.right, col) });
}

function rowHeightPx(row: Row | undefined): number | null {
  return row?.height ? (row.height / 72) * 96 : null;
}

function readExcelJsSheet(XLSX: SheetJs, sheet: Worksheet): RawSheet | null {
  const range = printRange(sheet);
  if (!range) return null;
  const rowCount = Math.min(range.bottom - range.top + 1, SHEET_CONVERT_CONFIG.maxRows);
  const colCount = Math.min(range.right - range.left + 1, SHEET_CONVERT_CONFIG.maxColumns);
  const defaultWidth = sheet.properties.defaultColWidth ?? SHEET_CONVERT_CONFIG.defaultColumnWidthChars;
  const columns = Array.from({ length: colCount }, (_, index) => sheet.getColumn(range.left + index + 1));
  const masters = new Map<string, SheetMerge>();
  const rowObjects = Array.from({ length: rowCount }, (_, index) => sheet.findRow(range.top + index + 1));
  const cells = rowObjects.map((row, rowIndex) =>
    Array.from({ length: colCount }, (_, colIndex): RawSheetCell | null => {
      if (!row) return null;
      const cell = row.getCell(range.left + colIndex + 1);
      collectMerges(masters, cell, rowIndex, colIndex);
      return { ...displayValue(XLSX, cell.value, cell.numFmt), style: styleOf(cell) };
    }),
  );
  return {
    name: sheet.name,
    rowCount,
    colCount,
    columnWidthsPx: columns.map((column) => columnWidthPx(column.width ?? defaultWidth)),
    columnHidden: columns.map((column) => Boolean(column.hidden)),
    rowHeightsPx: rowObjects.map(rowHeightPx),
    rowHidden: rowObjects.map((row) => Boolean(row?.hidden)),
    merges: [...masters.values()].filter((merge) => merge.bottom > merge.top || merge.right > merge.left),
    cells,
    hasBorders: cells.some((row) => row.some((cell) => cell?.style.borders)),
    // ExcelJS 沒設定時也回傳 portrait，分不出來；只有明確設成橫向才照辦，其餘依寬度自動決定。
    orientation: sheet.pageSetup?.orientation === 'landscape' ? 'landscape' : undefined,
  };
}

async function readWithExcelJs(XLSX: SheetJs, bytes: Uint8Array): Promise<RawSheet[]> {
  const module = await import('exceljs');
  const ExcelJS = (module as unknown as { default?: typeof module }).default ?? module;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes.slice().buffer as ArrayBuffer);
  return workbook.worksheets
    .filter((sheet) => sheet.state === 'visible' || sheet.state === undefined)
    .map((sheet) => readExcelJsSheet(XLSX, sheet))
    .filter((sheet): sheet is RawSheet => sheet !== null);
}

// ---------- SheetJS（.xls／.ods／.csv）----------

function readSheetJsSheet(XLSX: SheetJs, name: string, sheet: import('xlsx').WorkSheet, autoWidth: boolean): RawSheet | null {
  if (!sheet['!ref']) return null;
  const range = XLSX.utils.decode_range(sheet['!ref']);
  const rowCount = Math.min(range.e.r - range.s.r + 1, SHEET_CONVERT_CONFIG.maxRows);
  const colCount = Math.min(range.e.c - range.s.c + 1, SHEET_CONVERT_CONFIG.maxColumns);
  const cells = Array.from({ length: rowCount }, (_, rowIndex) =>
    Array.from({ length: colCount }, (_, colIndex): RawSheetCell | null => {
      const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r + rowIndex, c: range.s.c + colIndex })] as import('xlsx').CellObject | undefined;
      if (!cell) return null;
      const text = cell.w ?? (cell.v === undefined || cell.v === null ? '' : String(cell.v));
      return { text, isNumber: cell.t === 'n' || cell.t === 'd', style: {} };
    }),
  );
  const colInfo = Array.from({ length: colCount }, (_, index) => sheet['!cols']?.[range.s.c + index]);
  const rowInfo = Array.from({ length: rowCount }, (_, index) => sheet['!rows']?.[range.s.r + index]);
  const fittedChars = (colIndex: number) =>
    Math.min(60, Math.max(SHEET_CONVERT_CONFIG.defaultColumnWidthChars, ...cells.map((row) => estimateTextWidthChars(row[colIndex]?.text ?? '') + 1)));
  return {
    name,
    rowCount,
    colCount,
    columnWidthsPx: colInfo.map((info, index) =>
      info?.wpx ?? columnWidthPx(info?.wch ?? (autoWidth ? fittedChars(index) : SHEET_CONVERT_CONFIG.defaultColumnWidthChars)),
    ),
    columnHidden: colInfo.map((info) => Boolean(info?.hidden)),
    rowHeightsPx: rowInfo.map((info) => info?.hpx ?? (info?.hpt ? (info.hpt / 72) * 96 : null)),
    rowHidden: rowInfo.map((info) => Boolean(info?.hidden)),
    merges: (sheet['!merges'] ?? []).map((merge) => ({
      top: merge.s.r - range.s.r,
      left: merge.s.c - range.s.c,
      bottom: merge.e.r - range.s.r,
      right: merge.e.c - range.s.c,
    })),
    cells,
    hasBorders: false,
  };
}

function readWithSheetJs(XLSX: SheetJs, bytes: Uint8Array, isCsv: boolean): RawSheet[] {
  // CSV 自己判斷編碼（UTF-8／Big5），並保留原文字（不把 001 變成 1）。
  const workbook = isCsv
    ? XLSX.read(decodeTextBytes(bytes), { type: 'string', raw: true })
    : XLSX.read(bytes, { type: 'array', cellNF: true, cellStyles: true });
  return workbook.SheetNames.filter((_, index) => !workbook.Workbook?.Sheets?.[index]?.Hidden)
    .map((name) => readSheetJsSheet(XLSX, name, workbook.Sheets[name], isCsv))
    .filter((sheet): sheet is RawSheet => sheet !== null);
}

/** 讀試算表；副檔名決定用哪個函式庫。 */
export async function readWorkbook(bytes: Uint8Array, extension: string, fileName: string): Promise<RawSheet[]> {
  const XLSX = await import('xlsx');
  try {
    if (extension === 'xlsx' || extension === 'xlsm') return await readWithExcelJs(XLSX, bytes);
    return readWithSheetJs(XLSX, bytes, extension === 'csv');
  } catch (error) {
    console.warn('[pdfConvertSheetRead] 讀取試算表失敗', error);
    if (/password|encrypt/i.test(String((error as Error)?.message ?? error))) throw new Error(`「${fileName}」有密碼保護，請先解除密碼再處理`);
    throw new Error(`「${fileName}」不是有效的 Excel 檔或檔案已損毀`);
  }
}
