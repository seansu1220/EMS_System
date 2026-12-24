/**
 * 總表的邏輯（純函式）：期間換算、月／季／年分欄、各指標彙總，以及在格子裡填數字要寫進哪一筆。
 *
 * 每月記一筆，任何期間都由各月重新算出來，所以同一份資料可以隨時換成月、季、年或自訂範圍。
 */
import {
  DATASET_LIMITS,
  DEFAULT_REPORT_RANGE_PRESET,
  RECENT_MONTHS,
} from '../config/datasets';
import type {
  Dataset,
  DatasetField,
  DatasetLayout,
  DatasetRecord,
  MonthWrite,
  PeriodRange,
  PeriodReport,
  RangeChoice,
  RecordValues,
  ReportCell,
  ReportColumn,
  ReportEdit,
  ReportUnit,
  StatsTimeUnit,
} from '../types/dataset';
import { aggregateRecords, defaultAggregation, isInRange, periodIndex, periodLabels } from './datasetStats';
import { formatPeriod, isNumericField, primaryTimeField, readCell, visibleFields } from './datasetValue';

/** `YYYY-MM` ↔ 連續的月序號，方便加減。 */
const monthIndexOf = (month: string) => periodIndex(month, 'month');
const monthOfIndex = (index: number) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;

/** 某個時間點的 `YYYY-MM`（本機時區）。 */
export function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** 預設的期間選擇；自訂的起訖先帶今年一月到這個月。 */
export function defaultRangeChoice(now: Date, preset: string = DEFAULT_REPORT_RANGE_PRESET): RangeChoice {
  return { preset, custom: { start: `${now.getFullYear()}-01`, end: monthKeyOf(now) } };
}

/** 期間選擇 → 起訖月；不限期間為 null。今年只算到這個月，還沒到的月份不列。 */
export function resolveRange(choice: RangeChoice, now: Date): PeriodRange | null {
  const thisMonth = monthKeyOf(now);
  const thisYear = now.getFullYear();
  const wholeYear = (year: number): PeriodRange => ({
    start: `${year}-01`,
    end: year === thisYear ? thisMonth : `${year}-12`,
  });
  if (choice.preset === 'last12') {
    return { start: monthOfIndex(monthIndexOf(thisMonth) - RECENT_MONTHS + 1), end: thisMonth };
  }
  if (choice.preset === 'thisYear') return wholeYear(thisYear);
  if (choice.preset === 'lastYear') return wholeYear(thisYear - 1);
  if (choice.preset.startsWith('year:')) return wholeYear(Number(choice.preset.slice(5)));
  if (choice.preset === 'custom') {
    const { start, end } = choice.custom;
    // 起訖選反了就對調，不必叫使用者重選。
    return start <= end ? { start, end } : { start: end, end: start };
  }
  return null;
}

/** 期間的文字，例：`115 年 1 月～115 年 6 月`。 */
export function formatRange(range: PeriodRange): string {
  return range.start === range.end
    ? formatPeriod(range.start)
    : `${formatPeriod(range.start)}～${formatPeriod(range.end)}`;
}

/** 資料實際涵蓋的月份；沒有資料為 null。 */
export function rangeOfRecords(fields: readonly DatasetField[], records: readonly DatasetRecord[]): PeriodRange | null {
  const timeField = primaryTimeField(fields);
  if (!timeField) return null;
  const values = records
    .map((record) => readCell(timeField, fields, record.values).value)
    .filter((value): value is string => typeof value === 'string')
    .sort();
  if (values.length === 0) return null;
  const last = values[values.length - 1];
  return {
    start: values[0].length === 4 ? `${values[0]}-01` : values[0].slice(0, 7),
    end: last.length === 4 ? `${last}-12` : last.slice(0, 7),
  };
}

const MONTHS_PER_UNIT: Record<StatsTimeUnit, number> = { month: 1, quarter: 3, year: 12 };

/** 把期間切成一欄一欄；頭尾不滿一季、一年的，欄名註明只含哪幾個月。 */
export function buildReportColumns(range: PeriodRange, unit: ReportUnit): ReportColumn[] {
  if (unit === 'total') return [];
  const size = MONTHS_PER_UNIT[unit];
  const first = monthIndexOf(range.start);
  const last = monthIndexOf(range.end);
  const columns: ReportColumn[] = [];
  for (let start = first; start <= last && columns.length < DATASET_LIMITS.reportMaxColumns;) {
    // 季與年的邊界：月序號以 0 起算、每 12 個一年，整除就是季初、年初。
    const naturalStart = Math.floor(start / size) * size;
    const end = Math.min(last, naturalStart + size - 1);
    const monthCount = end - start + 1;
    const startMonth = monthOfIndex(start);
    const { label, shortLabel } = periodLabels(periodIndex(startMonth, unit), unit);
    const partial = monthCount < size
      ? `（${(start % 12) + 1}${monthCount > 1 ? `～${(end % 12) + 1}` : ''} 月）`
      : '';
    columns.push({
      key: startMonth,
      label: `${unit === 'month' ? shortLabel : label}${partial}`,
      range: { start: startMonth, end: monthOfIndex(end) },
      monthCount,
    });
    start = end + 1;
  }
  return columns;
}

/** 總表的列：所有顯示中的數字與自動計算欄位。 */
export function reportFields(fields: readonly DatasetField[]): DatasetField[] {
  return visibleFields(fields).filter(isNumericField);
}

/** 能不能做成總表：要有時間欄位和至少一個數字。 */
export function canShowReport(fields: readonly DatasetField[]): boolean {
  return primaryTimeField(fields) !== null && reportFields(fields).length > 0;
}

/**
 * 能不能直接在總表的格子裡填：每月一筆才對得上格子。
 * 有「選項」欄位（例如分隊）時一個月有很多筆，要到資料分頁一筆一筆填。
 */
export function canEditReport(fields: readonly DatasetField[]): boolean {
  return canShowReport(fields)
    && primaryTimeField(fields)?.type === 'month'
    && !visibleFields(fields).some((field) => field.type === 'select');
}

/** 依欄位猜適合的呈現方式。 */
export function suggestLayout(fields: readonly DatasetField[]): DatasetLayout {
  return canEditReport(fields) ? 'report' : 'list';
}

/** 首頁要顯示的數據表：總表在前、清單在後。 */
export function pinnedDatasets(datasets: readonly Dataset[]): Dataset[] {
  const shown = datasets.filter((dataset) => dataset.pinned && !dataset.archived);
  return [...shown.filter((dataset) => dataset.layout === 'report'), ...shown.filter((dataset) => dataset.layout === 'list')];
}

/** 算出總表。只記到年度的資料分不出月與季，一律以年分欄。 */
export function buildPeriodReport(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  range: PeriodRange,
  unit: ReportUnit,
): PeriodReport | null {
  const timeField = primaryTimeField(fields);
  if (!timeField) return null;
  const columnUnit = timeField.type === 'year' && unit !== 'total' ? 'year' : unit;
  const columns = buildReportColumns(range, columnUnit);
  const whole: ReportColumn = {
    key: 'whole',
    label: formatRange(range),
    range,
    monthCount: monthIndexOf(range.end) - monthIndexOf(range.start) + 1,
  };
  const timed = records.map((record) => ({ record, time: readCell(timeField, fields, record.values).value }));
  const membersOf = (column: ReportColumn) => timed.filter(({ time }) => isInRange(time, column.range));
  const columnMembers = columns.map(membersOf);
  const wholeMembers = membersOf(whole);

  const cellOf = (field: DatasetField, members: typeof timed): ReportCell => ({
    value: aggregateRecords(members.map(({ record }) => record), field, defaultAggregation(field), fields),
    recordedMonths: new Set(
      members
        .filter(({ record }) => typeof readCell(field, fields, record.values).value === 'number')
        .map(({ time }) => String(time).slice(0, 7)),
    ).size,
  });
  return {
    columns,
    whole,
    rows: reportFields(fields).map((field) => ({
      field,
      cells: columnMembers.map((members) => cellOf(field, members)),
      total: cellOf(field, wholeMembers),
    })),
  };
}

/**
 * 這一格是不是只有部分月份有記，例：一季只記了兩個月 → `2/3 個月`；完整或整格沒資料回傳 null。
 * 只有「每月一筆」的表才提醒：事件類的資料某個月沒有，通常就是真的沒發生。
 */
export function missingMonthsNote(
  fields: readonly DatasetField[],
  cell: ReportCell,
  column: ReportColumn,
): string | null {
  if (primaryTimeField(fields)?.type !== 'month') return null;
  if (cell.recordedMonths === 0 || cell.recordedMonths >= column.monthCount) return null;
  return `${cell.recordedMonths}/${column.monthCount} 個月`;
}

/** 某個月份的所有資料。 */
export function recordsOfMonth(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  month: string,
): DatasetRecord[] {
  const timeField = primaryTimeField(fields);
  if (!timeField) return [];
  return records.filter((record) => readCell(timeField, fields, record.values).value === month);
}

/**
 * 新月份的文件 ID。固定由月份決定，兩個人同時填同一個新月份也不會變成兩筆。
 * 那個 ID 的資料可能後來被改成別的月份了，這時往後加編號，不去動它。
 */
function newMonthRecordId(month: string, usedIds: ReadonlySet<string>): string {
  const baseId = `month-${month}`;
  let candidate = baseId;
  for (let suffix = 2; usedIds.has(candidate); suffix += 1) candidate = `${baseId}-${suffix}`;
  return candidate;
}

/**
 * 把改過的格子整理成每個月一筆寫入：已有那個月就改那一筆，沒有就新建。
 * @throws 某個月已經有兩筆以上時（不知道該改哪一筆）
 */
export function planMonthWrites(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  edits: readonly ReportEdit[],
): MonthWrite[] {
  const timeField = primaryTimeField(fields);
  if (!timeField) throw new Error('這張表沒有月份欄位，不能在總表填寫（datasetReport.planMonthWrites）');
  const byMonth = new Map<string, RecordValues>();
  for (const { month, fieldId, value } of edits) byMonth.set(month, { ...byMonth.get(month), [fieldId]: value });
  const usedIds = new Set(records.map((record) => record.id));
  return [...byMonth].map(([month, values]) => {
    const existing = recordsOfMonth(fields, records, month);
    if (existing.length > 1) {
      throw new Error(`${formatPeriod(month)}有 ${existing.length} 筆資料，請到「資料」分頁修改或刪掉多的`);
    }
    if (existing.length === 1) return { recordId: existing[0].id, isNew: false, timeFieldId: timeField.id, values };
    return {
      recordId: newMonthRecordId(month, usedIds),
      isNew: true,
      timeFieldId: timeField.id,
      values: { ...values, [timeField.id]: month },
    };
  });
}
