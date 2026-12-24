/**
 * 數據紀錄的內容解讀（純函式）：文字 ↔ 數字／日期／月份、民國年換算、自動計算、欄位檢查。
 *
 * 讀取時才依欄位種類解讀（`readCell`），所以事後改欄位種類不必轉換舊資料，
 * 看不懂的內容也會原樣保留，不會因為改種類而遺失。
 */
import {
  DATASET_LIMITS,
  NUMBER_DIGITS,
  PERCENT_UNIT,
  ROC_YEAR_RANGE,
} from '../config/datasets';
import { ROC_YEAR_OFFSET } from '../config/constants';
import type { CellReading, CellValue, DatasetField, DatasetFieldType, RecordValues } from '../types/dataset';

const TRUE_WORDS = ['是', '有', '✓', '✔', 'v', 'y', 'yes', 'true', '1'];
const FALSE_WORDS = ['否', '無', '沒有', '✗', 'x', 'n', 'no', 'false', '0'];
/** 數字欄裡代表「沒有資料」的寫法。 */
const BLANK_NUMBER_WORDS = ['-', '--', '—', '－', '–', 'n/a', '#n/a', '#div/0!'];

/** 全形英數與符號轉半形，去頭尾空白。 */
export function normalizeText(text: string): string {
  return text
    .replace(/[！-～]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/[\u3000\u00a0]/g, ' ')
    .trim();
}

const pad2 = (value: number) => String(value).padStart(2, '0');

/** 西元或民國年 → 西元年；兩種都不像時回傳 null。 */
function toWesternYear(year: number): number | null {
  if (year >= 1900 && year <= 2200) return year;
  if (year >= ROC_YEAR_RANGE.min && year <= ROC_YEAR_RANGE.max) return year + ROC_YEAR_OFFSET;
  return null;
}

/** 文字 → `YYYY`。接受 115、115年、115年度、2026；填了月份或日期時取到年。 */
export function parseYearText(text: string): string | null {
  const matched = /^(?:民國)?\s*(\d{2,4})\s*(?:年度?)?$/.exec(normalizeText(text));
  if (matched) {
    const year = toWesternYear(Number(matched[1]));
    return year === null ? null : String(year);
  }
  return (parseMonthText(text) ?? parseDateText(text))?.slice(0, 4) ?? null;
}

/** 文字 → 數字；接受千分位、全形、結尾的 % 或指定單位。看不懂回傳 null。 */
export function parseNumberText(text: string, unit = ''): number | null {
  let normalized = normalizeText(text).replace(/,/g, '');
  const suffix = [normalizeText(unit), PERCENT_UNIT].find((each) => each && normalized.endsWith(each));
  if (suffix) normalized = normalized.slice(0, -suffix.length).trim();
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) return null;
  return Number(normalized);
}

/**
 * 文字 → `YYYY-MM`。接受 115/3、115-03、115年3月、2026/3；
 * `allowCompact` 時另外接受沒有分隔的 11503、202603。
 */
export function parseMonthText(text: string, allowCompact = true): string | null {
  const normalized = normalizeText(text).replace(/^民國\s*/, '');
  const matched = /^(\d{2,4})\s*[/\-年]\s*(\d{1,2})\s*月?$/.exec(normalized)
    ?? (allowCompact ? /^(\d{3,4})(\d{2})$/.exec(normalized) : null);
  if (!matched) return null;
  const year = toWesternYear(Number(matched[1]));
  const month = Number(matched[2]);
  if (year === null || month < 1 || month > 12) return null;
  return `${year}-${pad2(month)}`;
}

/**
 * 文字 → `YYYY-MM-DD`。接受 115/3/1、115.3.1、115年3月1日、2026-03-01；
 * `allowCompact` 時另外接受 1150301、20260301。帶有時刻（不是 0 點）的視為看不懂，避免默默丟掉時間。
 */
export function parseDateText(text: string, allowCompact = true): string | null {
  const normalized = normalizeText(text).replace(/^民國\s*/, '').replace(/\s+0?0:00(:00)?$/, '');
  const matched = /^(\d{2,4})\s*[/\-.年]\s*(\d{1,2})\s*[/\-.月]\s*(\d{1,2})\s*日?$/.exec(normalized)
    ?? (allowCompact ? /^(\d{3,4})(\d{2})(\d{2})$/.exec(normalized) : null);
  if (!matched) return null;
  const year = toWesternYear(Number(matched[1]));
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  if (year === null) return null;
  // 用 Date 驗證日期真的存在（2 月 30 日會進位成 3 月）。
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function parseBooleanText(text: string): boolean | null {
  const normalized = normalizeText(text).toLowerCase();
  if (TRUE_WORDS.includes(normalized)) return true;
  if (FALSE_WORDS.includes(normalized)) return false;
  return null;
}

/** 依欄位種類解讀一段文字。空白回傳 `{ value: null, invalid: false }`。 */
export function parseCellText(
  field: Pick<DatasetField, 'type' | 'unit'>,
  text: string,
): { value: CellValue; invalid: boolean } {
  const trimmed = text.trim();
  if (trimmed === '') return { value: null, invalid: false };
  if (field.type === 'number' && BLANK_NUMBER_WORDS.includes(normalizeText(trimmed).toLowerCase())) {
    return { value: null, invalid: false };
  }
  const parsers: Record<DatasetFieldType, () => CellValue> = {
    number: () => parseNumberText(trimmed, field.unit),
    // 月份欄貼進完整日期時取到月；日期欄不反過來猜是幾號。
    month: () => parseMonthText(trimmed) ?? parseDateText(trimmed)?.slice(0, 7) ?? null,
    year: () => parseYearText(trimmed),
    date: () => parseDateText(trimmed),
    boolean: () => parseBooleanText(trimmed),
    select: () => trimmed,
    text: () => trimmed,
    computed: () => null,
  };
  const value = parsers[field.type]();
  return { value, invalid: value === null && field.type !== 'computed' };
}

/** 數字 → 有千分位的文字。 */
export function formatNumber(value: number, maxDigits: number = NUMBER_DIGITS.raw, minDigits = 0): string {
  return value.toLocaleString('zh-TW', { maximumFractionDigits: maxDigits, minimumFractionDigits: minDigits });
}

/** `2026` → `115 年`；`2026-09` → `115 年 9 月`；`2026-09-01` → `115/09/01`。 */
export function formatPeriod(value: string): string {
  const [year, month, day] = value.split('-');
  const rocYear = Number(year) - ROC_YEAR_OFFSET;
  if (month === undefined) return `${rocYear} 年`;
  return day === undefined ? `${rocYear} 年 ${Number(month)} 月` : `${rocYear}/${month}/${day}`;
}

/** 欄位是不是百分比（自動計算的百分比，或單位為 % 的數字）。 */
export function isPercentField(field: DatasetField): boolean {
  if (field.type === 'computed') return field.formula?.operation === 'percent';
  return field.type === 'number' && field.unit === PERCENT_UNIT;
}

/** 欄位是不是「除出來的」——這種欄位彙總時要先各自合計再相除，不能直接平均。 */
export function isRatioField(field: DatasetField): boolean {
  return field.type === 'computed'
    && (field.formula?.operation === 'percent' || field.formula?.operation === 'divide');
}

/** 能不能當數字統計。 */
export function isNumericField(field: DatasetField): boolean {
  return field.type === 'number' || field.type === 'computed';
}

export function isTimeField(field: DatasetField): boolean {
  return field.type === 'date' || field.type === 'month' || field.type === 'year';
}

/** 數字欄位的顯示文字（百分比補 %，其餘單位寫在欄名旁）。 */
export function formatFieldNumber(field: DatasetField, value: number, derived = false): string {
  if (isPercentField(field)) {
    // 算出來的百分比固定小數位數（87.0%），直的看才對得齊；自己填的照填的顯示。
    const isDerived = derived || field.type === 'computed';
    const text = isDerived
      ? formatNumber(value, NUMBER_DIGITS.percent, NUMBER_DIGITS.percent)
      : formatNumber(value, NUMBER_DIGITS.derived);
    return `${text}${PERCENT_UNIT}`;
  }
  return formatNumber(value, derived || isRatioField(field) ? NUMBER_DIGITS.derived : NUMBER_DIGITS.raw);
}

/** 欄名＋單位，例：`件數（件）`。百分比的單位已經跟著數字顯示，不重複寫。 */
export function fieldTitle(field: DatasetField): string {
  const showUnit = field.unit !== '' && isNumericField(field) && !isPercentField(field);
  return showUnit ? `${field.name}（${field.unit}）` : field.name;
}

/** 兩個數字依算法算出結果；除以 0 回傳 null。 */
export function applyFormula(operation: string, left: number, right: number): number | null {
  if (operation === 'add') return left + right;
  if (operation === 'subtract') return left - right;
  if (right === 0) return null;
  return operation === 'percent' ? (left / right) * 100 : left / right;
}

/** 讀出自動計算欄位的兩個來源數字；任一個沒填就是 null。 */
export function readFormulaOperands(
  field: DatasetField,
  fields: readonly DatasetField[],
  values: RecordValues,
): { left: number; right: number } | null {
  if (field.formula === null) return null;
  const { leftFieldId, rightFieldId } = field.formula;
  const [left, right] = [leftFieldId, rightFieldId].map((id) => {
    const source = fields.find((each) => each.id === id);
    if (!source || source.type !== 'number') return null;
    const value = readCell(source, fields, values).value;
    return typeof value === 'number' ? value : null;
  });
  return left === null || right === null ? null : { left, right };
}

function formatCellValue(field: DatasetField, value: CellValue): string {
  if (value === null) return '';
  if (typeof value === 'number') return formatFieldNumber(field, value);
  if (typeof value === 'boolean') return value ? '是' : '否';
  return isTimeField(field) ? formatPeriod(value) : value;
}

/** 依欄位種類讀出一格。 */
export function readCell(
  field: DatasetField,
  fields: readonly DatasetField[],
  values: RecordValues,
): CellReading {
  if (field.type === 'computed') {
    const operands = readFormulaOperands(field, fields, values);
    const value = operands && field.formula
      ? applyFormula(field.formula.operation, operands.left, operands.right)
      : null;
    return { value, invalid: false, text: formatCellValue(field, value) };
  }
  const raw = values[field.id] ?? null;
  if (raw === null) return { value: null, invalid: false, text: '' };
  // 是／否改成文字欄時仍要看得懂，不能變成 true／false。
  const rawText = typeof raw === 'boolean' ? (raw ? '是' : '否') : String(raw);
  if (field.type === 'number' && typeof raw === 'number') {
    return { value: raw, invalid: false, text: formatFieldNumber(field, raw) };
  }
  const parsed = parseCellText(field, rawText);
  return {
    value: parsed.value,
    invalid: parsed.invalid,
    text: parsed.invalid ? rawText : formatCellValue(field, parsed.value),
  };
}

/** 一格放進輸入框時的文字（日期、月份為西元格式，數字不加千分位）。 */
export function cellToInputText(field: DatasetField, values: RecordValues): string {
  const raw = values[field.id] ?? null;
  if (raw === null) return '';
  const rawText = typeof raw === 'boolean' ? (raw ? '是' : '否') : String(raw);
  const { value, invalid } = parseCellText(field, rawText);
  if (invalid || value === null) return rawText;
  return typeof value === 'boolean' ? (value ? '是' : '否') : String(value);
}

/** 顯示中的欄位（沒有被移除的）。 */
export function visibleFields(fields: readonly DatasetField[]): DatasetField[] {
  return fields.filter((field) => !field.hidden);
}

/** 主要時間欄位：第一個年度、月份或日期欄位；沒有為 null。 */
export function primaryTimeField(fields: readonly DatasetField[]): DatasetField | null {
  return visibleFields(fields).find(isTimeField) ?? null;
}

/** 新欄位的空白定義。 */
export function createField(type: DatasetFieldType = 'number', name = ''): DatasetField {
  return {
    id: `f${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    name,
    type,
    unit: '',
    options: [],
    formula: type === 'computed' ? { operation: 'percent', leftFieldId: '', rightFieldId: '' } : null,
    aggregation: 'sum',
    target: null,
    targetDirection: 'atLeast',
    hidden: false,
  };
}

/** 換欄位種類：補上該種類需要的設定，其他設定先留著（換回來時不必重填）。 */
export function changeFieldType(field: DatasetField, type: DatasetFieldType): DatasetField {
  return { ...field, type, formula: type === 'computed' ? field.formula ?? createField('computed').formula : null };
}

/** 檢查整份欄位設定；沒問題回傳 null，否則回傳給人看的說明。 */
export function validateFields(fields: readonly DatasetField[]): string | null {
  const shown = visibleFields(fields);
  if (shown.length === 0) return '至少要有一個欄位。';
  if (fields.length > DATASET_LIMITS.maxFields) return `欄位最多 ${DATASET_LIMITS.maxFields} 個（含已移除的）。`;
  if (shown.every((field) => field.type === 'computed')) return '除了自動計算，至少要有一個可以填的欄位。';
  const seen = new Set<string>();
  for (const field of shown) {
    const name = field.name.trim();
    if (!name) return '有欄位還沒取名稱。';
    if (seen.has(name)) return `有兩個欄位都叫「${name}」，請改成不同名稱。`;
    seen.add(name);
    if (field.type === 'computed') {
      const sources = [field.formula?.leftFieldId, field.formula?.rightFieldId]
        .map((id) => fields.find((each) => each.id === id));
      if (sources.some((source) => !source || source.type !== 'number')) {
        return `自動計算欄位「${name}」還沒選好要用哪兩個數字欄位。`;
      }
    }
  }
  return null;
}
