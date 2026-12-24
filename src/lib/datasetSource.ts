/**
 * 數字的來源（純函式）：什麼時候從哪一批輸出、當初做什麼用，以及改過之前的數字。
 * 同一個月的數字隔一陣子再輸出常會不同，留下來源才知道該信哪一個。
 */
import { DATASET_LIMITS } from '../config/datasets';
import type {
  CellSource,
  CellValue,
  CellVersion,
  DatasetField,
  DatasetRecord,
  PeriodRange,
  RecordValues,
} from '../types/dataset';
import { formatPeriod, primaryTimeField, readCell } from './datasetValue';
import { isInRange, periodIndex, periodLabels } from './datasetStats';

/** 當月還沒過完就輸出的數字，通常還會再增加。 */
export function isProvisional(month: string, source: CellSource | null): boolean {
  return source !== null && source.asOf !== '' && source.asOf.slice(0, 7) <= month;
}

/** 例：`115/08/03 輸出（7 月局務會報）`；沒註明日期時說清楚。 */
export function describeSource(source: CellSource | null): string {
  if (source === null) return '沒有註明輸出日期';
  const date = source.asOf ? `${formatPeriod(source.asOf)} 輸出` : '沒有註明輸出日期';
  return source.purpose ? `${date}（${source.purpose}）` : date;
}

/**
 * 改了幾格之後，來源與歷史要怎麼更新。原本有數字而且真的變了，才把舊的留進歷史。
 * @returns 欄位路徑 → 新內容，可以直接交給資料庫只更新這些路徑
 */
export function cellChangePaths(
  saved: { values: RecordValues; sources: Record<string, CellSource>; history: Record<string, CellVersion[]> },
  changes: RecordValues,
  source: CellSource,
): Record<string, CellValue | CellSource | CellVersion[]> {
  const paths: Record<string, CellValue | CellSource | CellVersion[]> = {};
  for (const [fieldId, value] of Object.entries(changes)) {
    const previous = saved.values[fieldId] ?? null;
    paths[`values.${fieldId}`] = value;
    paths[`sources.${fieldId}`] = source;
    if (previous !== null && previous !== value) {
      const versions = [...(saved.history[fieldId] ?? []), { value: previous, source: saved.sources[fieldId] ?? null }];
      paths[`history.${fieldId}`] = versions.slice(-DATASET_LIMITS.maxCellHistory);
    }
  }
  return paths;
}

/** 某個項目在某筆資料的來源；自動計算的看兩個來源數字，取比較舊的那個（比較保守）。 */
export function sourceOfCell(field: DatasetField, record: DatasetRecord): CellSource | null {
  if (field.type !== 'computed') return record.sources[field.id] ?? null;
  const operands = [field.formula?.leftFieldId, field.formula?.rightFieldId].map((id) => record.sources[id ?? ''] ?? null);
  const [left, right] = operands;
  if (!left || !right) return null;
  return left.asOf <= right.asOf ? left : right;
}

/** 一個有數字的格子和它的來源。 */
export interface SourcedCell {
  field: DatasetField;
  /** `YYYY-MM`（只記到年度的表為 `YYYY`）。 */
  month: string;
  value: number;
  source: CellSource | null;
  /** 更早輸出的數字，舊到新。 */
  history: CellVersion[];
}

/** 期間內某些項目所有有數字的格子，依月份舊到新。 */
export function sourcedCells(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  targets: readonly DatasetField[],
  range: PeriodRange,
): SourcedCell[] {
  const timeField = primaryTimeField(fields);
  if (!timeField) return [];
  return targets.flatMap((field) =>
    records
      .flatMap((record): SourcedCell[] => {
        const time = readCell(timeField, fields, record.values).value;
        const { value } = readCell(field, fields, record.values);
        if (typeof value !== 'number' || typeof time !== 'string' || !isInRange(time, range)) return [];
        return [{ field, month: time.slice(0, 7), value, source: sourceOfCell(field, record), history: record.history[field.id] ?? [] }];
      })
      .sort((a, b) => a.month.localeCompare(b.month)));
}

const shortMonth = (month: string) =>
  (month.length === 4 ? formatPeriod(month) : periodLabels(periodIndex(month, 'month'), 'month').shortLabel);

/** 月份清單 → `115/1～115/3、115/5`；連著的合成一段。 */
export function describeMonths(months: readonly string[]): string {
  const sorted = [...new Set(months)].sort();
  const indexOf = (month: string) => (month.length === 4 ? Number(month) : periodIndex(month, 'month'));
  const segments: string[][] = [];
  for (const month of sorted) {
    const current = segments[segments.length - 1];
    if (current && indexOf(month) === indexOf(current[current.length - 1]) + 1) current.push(month);
    else segments.push([month]);
  }
  return segments
    .map((segment) => (segment.length === 1 ? shortMonth(segment[0]) : `${shortMonth(segment[0])}～${shortMonth(segment[segment.length - 1])}`))
    .join('、');
}

/** 把來源整理成一批一行，新的在前，例：`115/08/03 輸出（局務會報）：STEMI 人數、氣管內管 115/1～115/7`。 */
export function summarizeSources(cells: readonly SourcedCell[]): { key: string; title: string; detail: string }[] {
  const batches = new Map<string, { source: CellSource | null; monthsByField: Map<string, string[]> }>();
  for (const { field, month, source } of cells) {
    // 自動計算的來源就是那兩個數字，不重複列。
    if (field.type === 'computed') continue;
    const key = source ? `${source.asOf}|${source.purpose}` : '';
    const batch = batches.get(key) ?? { source, monthsByField: new Map<string, string[]>() };
    batch.monthsByField.set(field.name, [...(batch.monthsByField.get(field.name) ?? []), month]);
    batches.set(key, batch);
  }
  return [...batches]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, { source, monthsByField }]) => {
      const namesByMonths = new Map<string, string[]>();
      for (const [name, months] of monthsByField) {
        const text = describeMonths(months);
        namesByMonths.set(text, [...(namesByMonths.get(text) ?? []), name]);
      }
      return {
        key,
        title: describeSource(source),
        detail: [...namesByMonths].map(([months, names]) => `${names.join('、')} ${months}`).join('；'),
      };
    });
}
