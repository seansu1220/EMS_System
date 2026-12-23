/**
 * 從 Excel 貼上的解析（純函式）：剪貼簿文字 → 表格 → 猜欄位種類／對應欄位 → 資料列。
 */
import { SELECT_INFERENCE, TOTAL_ROW_LABELS, TYPE_INFERENCE_MIN_RATIO } from '../config/datasets';
import type { DatasetField, DatasetFieldType, DatasetRecord, PastedTable, RecordValues } from '../types/dataset';
import {
  createField,
  normalizeText,
  parseCellText,
  parseDateText,
  parseMonthText,
  parseNumberText,
  parseYearText,
  readCell,
} from './datasetValue';

/** 超過這個位數的整數當文字（案號、編號轉成數字會失真）。 */
const MAX_SAFE_DIGITS = 15;

/** 拆出剪貼簿的儲存格：Tab 分欄、換行分列；含換行的格子 Excel 會用雙引號包起來。 */
export function splitClipboardCells(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let position = 0;
  while (position <= text.length) {
    let cell = '';
    // 結尾引號後面要緊接分隔或結束才算包起來的格子，否則就是內容剛好以引號開頭。
    const quoted = /^"((?:[^"]|"")*)"(?=[\t\r\n]|$)/.exec(text.slice(position));
    if (quoted) {
      cell = quoted[1].replace(/""/g, '"');
      position += quoted[0].length;
    } else {
      const end = text.slice(position).search(/[\t\r\n]/);
      const stop = end === -1 ? text.length : position + end;
      cell = text.slice(position, stop);
      position = stop;
    }
    row.push(cell.trim());
    if (text[position] !== '\t') {
      rows.push(row);
      row = [];
      if (text[position] === '\r' && text[position + 1] === '\n') position += 1;
    }
    position += 1;
  }
  return rows;
}

const isTotalRow = (row: readonly string[]) => {
  const first = row.find((cell) => cell !== '');
  return first !== undefined && TOTAL_ROW_LABELS.includes(normalizeText(first).replace(/\s/g, ''));
};

/**
 * 讀出表格：略過空白列、最上面的大標題（只有一格有字的列）與合計列。
 * @param hasHeader 第一列是不是欄名；不是的話以「欄位 1、欄位 2」代替
 */
export function parsePastedTable(text: string, hasHeader: boolean): PastedTable | null {
  const filled = splitClipboardCells(text).filter((row) => row.some((cell) => cell !== ''));
  if (filled.length === 0) return null;
  const isMultiColumn = filled.some((row) => row.filter((cell) => cell !== '').length > 1);
  const headerIndex = hasHeader && isMultiColumn
    ? filled.findIndex((row) => row.filter((cell) => cell !== '').length > 1)
    : 0;
  const table = filled.slice(headerIndex);
  const width = Math.max(...table.map((row) => row.length));
  // 整欄都空白的不要（框選時多選到的）。
  const usedColumns = Array.from({ length: width }, (_unused, index) => index)
    .filter((index) => table.some((row) => (row[index] ?? '') !== ''));
  const compact = table.map((row) => usedColumns.map((index) => row[index] ?? ''));
  const body = hasHeader ? compact.slice(1) : compact;
  const rows = body.filter((row) => !isTotalRow(row));
  return {
    headers: usedColumns.map((_unused, index) => (hasHeader && compact[0][index]) || `欄位 ${index + 1}`),
    rows,
    skippedTitleRows: headerIndex,
    skippedTotalRows: body.length - rows.length,
  };
}

/** `件數（件）` → 名稱「件數」、單位「件」。 */
export function splitHeaderUnit(header: string): { name: string; unit: string } {
  const cleaned = header.replace(/\s+/g, ' ').trim();
  const matched = /^(.+?)\s*[（(]([^（）()]{1,6})[）)]$/.exec(cleaned);
  return matched ? { name: matched[1], unit: matched[2] } : { name: cleaned, unit: '' };
}

/** 數字文字轉成數字後會不會失真（位數太長或開頭有 0）。 */
function losesDigits(text: string): boolean {
  const digits = normalizeText(text).replace(/,/g, '');
  return /^0\d/.test(digits) || digits.replace(/\D/g, '').length > MAX_SAFE_DIGITS;
}

/** 依欄名與內容猜欄位種類。 */
export function inferFieldType(header: string, cells: readonly string[]): DatasetFieldType {
  const samples = cells.filter((cell) => cell !== '');
  if (samples.length === 0) return 'text';
  // 「1150301」「11503」這種沒有分隔的寫法，只有欄名提到日期或月份時才當成日期。
  const dateHint = /日期|日$|時間/.test(header);
  const monthHint = /月份|年月|^月$/.test(header);
  const most = (test: (cell: string) => boolean) =>
    samples.filter(test).length >= samples.length * TYPE_INFERENCE_MIN_RATIO;
  if (most((cell) => parseMonthText(cell, monthHint) !== null)) return 'month';
  if (most((cell) => parseDateText(cell, dateHint) !== null)) return 'date';
  if (/年度|年份|^年$/.test(header) && most((cell) => parseYearText(cell) !== null)) return 'year';
  const isNumber = (cell: string) => {
    const parsed = parseCellText({ type: 'number', unit: '' }, cell);
    return !parsed.invalid;
  };
  // 只要有一格轉成數字會失真（案號、001），整欄就不能當數字。
  if (most(isNumber) && !samples.some(losesDigits) && samples.some((cell) => parseNumberText(cell) !== null)) return 'number';
  if (samples.every((cell) => ['是', '否'].includes(cell))) return 'boolean';
  const distinct = new Set(samples).size;
  const looksLikeOptions = distinct <= SELECT_INFERENCE.maxDistinct
    && distinct <= samples.length * SELECT_INFERENCE.maxDistinctRatio;
  return looksLikeOptions ? 'select' : 'text';
}

/** 由一欄的欄名與內容產生欄位定義。 */
export function inferField(header: string, cells: readonly string[]): DatasetField {
  const type = inferFieldType(header, cells);
  const { name, unit } = splitHeaderUnit(header);
  const field = createField(type, type === 'number' ? name : header.replace(/\s+/g, ' ').trim());
  if (type === 'number') {
    const isPercent = cells.some((cell) => normalizeText(cell).endsWith('%'));
    return { ...field, unit: isPercent ? '%' : unit, aggregation: isPercent ? 'average' : 'sum' };
  }
  if (type === 'select') return { ...field, options: [...new Set(cells.filter((cell) => cell !== ''))] };
  return field;
}

/** 整張貼上的表 → 欄位定義；重複的欄名補上編號。 */
export function inferFields(table: PastedTable): DatasetField[] {
  const used = new Set<string>();
  return table.headers.map((header, column) => {
    const field = inferField(header, table.rows.map((row) => row[column]));
    let name = field.name;
    for (let suffix = 2; used.has(name); suffix += 1) name = `${field.name} ${suffix}`;
    used.add(name);
    return { ...field, name };
  });
}

const headerKey = (text: string) => normalizeText(text).replace(/\s/g, '').toLowerCase();

/** 欄名是不是某個自動計算欄位（系統會自己算，貼上時略過是正常的）。 */
export function isComputedHeader(header: string, fields: readonly DatasetField[]): boolean {
  const keys = [headerKey(header), headerKey(splitHeaderUnit(header).name)];
  return fields.some((field) => field.type === 'computed' && keys.includes(headerKey(field.name)));
}

/**
 * 貼上的每一欄對應到既有的哪個欄位（欄位 ID）；對不到為 null。
 * 有欄名時比對欄名（有沒有寫單位都認得），沒有欄名時照順序對。
 */
export function matchColumns(
  table: PastedTable,
  fields: readonly DatasetField[],
  hasHeader: boolean,
): (string | null)[] {
  const writable = fields.filter((field) => !field.hidden && field.type !== 'computed');
  if (!hasHeader) return table.headers.map((_unused, index) => writable[index]?.id ?? null);
  const taken = new Set<string>();
  return table.headers.map((header) => {
    const keys = [headerKey(header), headerKey(splitHeaderUnit(header).name)];
    const matched = writable.find((field) => !taken.has(field.id) && keys.includes(headerKey(field.name)));
    if (matched) taken.add(matched.id);
    return matched?.id ?? null;
  });
}

/** 依對應把貼上的列轉成資料；看不懂的格子照原文字保留，並回報幾格。 */
export function buildPastedRecords(
  rows: readonly string[][],
  mapping: readonly (DatasetField | null)[],
): { records: RecordValues[]; invalidCount: number } {
  let invalidCount = 0;
  const records = rows.map((row) => {
    const values: RecordValues = {};
    mapping.forEach((field, column) => {
      if (field === null) return;
      const { value, invalid } = parseCellText(field, row[column] ?? '');
      if (invalid) invalidCount += 1;
      values[field.id] = invalid ? row[column] : value;
    });
    return values;
  });
  return { records: records.filter((values) => Object.values(values).some((value) => value !== null)), invalidCount };
}

/** 去掉跟既有資料完全相同的列（整份重貼時不會變兩份）；貼上的內容彼此重複不處理。 */
export function splitDuplicates(
  incoming: readonly RecordValues[],
  existing: readonly DatasetRecord[],
  mappedFields: readonly DatasetField[],
): { fresh: RecordValues[]; duplicateCount: number } {
  const signature = (values: RecordValues) =>
    JSON.stringify(mappedFields.map((field) => readCell(field, mappedFields, values).text));
  const known = new Set(existing.map((record) => signature(record.values)));
  const fresh = incoming.filter((values) => !known.has(signature(values)));
  return { fresh, duplicateCount: incoming.length - fresh.length };
}
