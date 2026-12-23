/**
 * 數據紀錄的篩選、排序與統計（純函式）。
 *
 * 除出來的欄位（達成率）彙總時一律「先各自合計再相除」：
 * 把各月百分比直接平均，件數少的月份會被放大，算出來的整體比率是錯的。
 */
import {
  BLANK_GROUP,
  DATASET_CHART,
  DATASET_LIMITS,
  STATS_AGGREGATIONS,
  STATS_COUNT_MEASURE,
  STATS_TIME_UNITS,
} from '../config/datasets';
import { ROC_YEAR_OFFSET } from '../config/constants';
import type {
  CellValue,
  DatasetField,
  DatasetRecord,
  PeriodRange,
  RecordFilter,
  StatsAggregation,
  StatsConfig,
  StatsResult,
  StatsRow,
  StatsTimeUnit,
} from '../types/dataset';
import {
  applyFormula,
  fieldTitle,
  formatFieldNumber,
  formatNumber,
  formatPeriod,
  isNumericField,
  isPercentField,
  isRatioField,
  isTimeField,
  primaryTimeField,
  readCell,
  readFormulaOperands,
  visibleFields,
} from './datasetValue';

/** 不限期間、沒有任何條件的篩選。 */
export const EMPTY_FILTER: RecordFilter = {
  searchText: '',
  range: { preset: 'all', custom: { start: '', end: '' } },
  choices: {},
};

/** 可以用下拉選單篩選的欄位。 */
export function choiceFields(fields: readonly DatasetField[]): DatasetField[] {
  return visibleFields(fields).filter((field) => field.type === 'select' || field.type === 'boolean');
}

/** 選項欄目前有哪些選擇：設定的選項在前，資料裡出現過的其他內容接在後面。 */
export function choicesOf(field: DatasetField, records: readonly DatasetRecord[]): string[] {
  if (field.type === 'boolean') return ['是', '否'];
  const inData = records.map((record) => readCell(field, [field], record.values).text).filter(Boolean);
  return [...new Set([...field.options, ...inData])];
}

/** 時間值是否落在期間內；只有年度的，那一年有任何一個月在範圍內就算。 */
export function isInRange(value: CellValue, range: PeriodRange): boolean {
  if (typeof value !== 'string') return false;
  const isYearOnly = value.length === 4;
  const first = isYearOnly ? `${value}-01` : value.slice(0, 7);
  const last = isYearOnly ? `${value}-12` : first;
  return first <= range.end && last >= range.start;
}

/** 資料裡出現過的西元年（新到舊）。 */
export function yearsInRecords(fields: readonly DatasetField[], records: readonly DatasetRecord[]): string[] {
  const timeField = primaryTimeField(fields);
  if (!timeField) return [];
  const years = records
    .map((record) => readCell(timeField, fields, record.values).value)
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.slice(0, 4));
  return [...new Set(years)].sort().reverse();
}

/** @param range 由 filter.range 換算好的期間（見 datasetReport.resolveRange）；null＝不限 */
export function filterRecords(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  filter: Pick<RecordFilter, 'searchText' | 'choices'>,
  range: PeriodRange | null,
): DatasetRecord[] {
  const shown = visibleFields(fields);
  const timeField = primaryTimeField(fields);
  const keyword = filter.searchText.trim().toLowerCase();
  const selected = choiceFields(fields).filter((field) => filter.choices[field.id]);
  return records.filter((record) => {
    if (range && timeField && !isInRange(readCell(timeField, fields, record.values).value, range)) return false;
    if (selected.some((field) => readCell(field, fields, record.values).text !== filter.choices[field.id])) {
      return false;
    }
    return keyword === ''
      || shown.some((field) => readCell(field, fields, record.values).text.toLowerCase().includes(keyword));
  });
}

export interface RecordSort {
  fieldId: string;
  descending: boolean;
}

/** 預設順序：時間新到舊，同一期依建立時間新到舊、同一次貼上的維持原順序。 */
function compareDefault(a: DatasetRecord, b: DatasetRecord): number {
  return b.createdAt.localeCompare(a.createdAt) || a.rowOrder - b.rowOrder;
}

/** 排序；空白不論升冪降冪都排最後。sort 為 null 時用主要時間欄位新到舊。 */
export function sortRecords(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  sort: RecordSort | null,
): DatasetRecord[] {
  const field = sort ? fields.find((each) => each.id === sort.fieldId) : primaryTimeField(fields);
  if (!field) return [...records].sort(compareDefault);
  const direction = (sort?.descending ?? true) ? -1 : 1;
  const keyed = records.map((record) => ({ record, value: readCell(field, fields, record.values).value }));
  keyed.sort((a, b) => {
    if (a.value === null || b.value === null) {
      if (a.value === b.value) return compareDefault(a.record, b.record);
      return a.value === null ? 1 : -1;
    }
    const compared = typeof a.value === 'string'
      ? a.value.localeCompare(String(b.value), 'zh-Hant', { numeric: true })
      : Number(a.value) - Number(b.value);
    return compared * direction || compareDefault(a.record, b.record);
  });
  return keyed.map((each) => each.record);
}

/** 把一群資料算成一個數字；沒有可算的內容回傳 null。 */
export function aggregateRecords(
  records: readonly DatasetRecord[],
  measure: DatasetField | null,
  aggregation: StatsAggregation,
  fields: readonly DatasetField[],
): number | null {
  if (measure === null) return records.length;
  if (isRatioField(measure) && measure.formula) {
    const operands = records
      .map((record) => readFormulaOperands(measure, fields, record.values))
      .filter((each) => each !== null);
    if (operands.length === 0) return null;
    return applyFormula(
      measure.formula.operation,
      operands.reduce((sum, each) => sum + each.left, 0),
      operands.reduce((sum, each) => sum + each.right, 0),
    );
  }
  const numbers = records
    .map((record) => readCell(measure, fields, record.values).value)
    .filter((value): value is number => typeof value === 'number');
  if (numbers.length === 0) return null;
  const sum = numbers.reduce((total, value) => total + value, 0);
  switch (aggregation) {
    case 'average': return sum / numbers.length;
    case 'max': return numbers.reduce((a, b) => Math.max(a, b));
    case 'min': return numbers.reduce((a, b) => Math.min(a, b));
    default: return sum;
  }
}

/** 只記到年度的欄位分不出月與季，一律每年一組。 */
export function effectiveTimeUnit(field: DatasetField, unit: StatsTimeUnit): StatsTimeUnit {
  return field.type === 'year' ? 'year' : unit;
}

/** 時間值（`YYYY-MM…`）→ 期別序號，供連續補期使用。 */
export function periodIndex(value: string, unit: StatsTimeUnit): number {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  if (unit === 'year') return year;
  return unit === 'quarter' ? year * 4 + Math.floor((month - 1) / 3) : year * 12 + month - 1;
}

/** 期別序號 → 顯示文字。 */
export function periodLabels(index: number, unit: StatsTimeUnit): { label: string; shortLabel: string } {
  if (unit === 'year') {
    const label = `${index - ROC_YEAR_OFFSET} 年`;
    return { label, shortLabel: label };
  }
  const size = unit === 'quarter' ? 4 : 12;
  const year = Math.floor(index / size);
  const part = (index % size) + 1;
  const rocYear = year - ROC_YEAR_OFFSET;
  return unit === 'quarter'
    ? { label: `${rocYear} 年第 ${part} 季`, shortLabel: `${rocYear}Q${part}` }
    : { label: formatPeriod(`${year}-${String(part).padStart(2, '0')}`), shortLabel: `${rocYear}/${part}` };
}

interface RecordGroup {
  key: string;
  label: string;
  shortLabel: string;
  records: DatasetRecord[];
}

/** 依時間分組，由舊到新；中間沒資料的期別補成空的，圖上才看得出斷掉。 */
function groupByTime(
  field: DatasetField,
  requestedUnit: StatsTimeUnit,
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
): RecordGroup[] {
  const unit = effectiveTimeUnit(field, requestedUnit);
  const byIndex = new Map<number, DatasetRecord[]>();
  const blanks: DatasetRecord[] = [];
  for (const record of records) {
    const value = readCell(field, fields, record.values).value;
    if (typeof value !== 'string') {
      blanks.push(record);
      continue;
    }
    const index = periodIndex(value, unit);
    byIndex.set(index, [...(byIndex.get(index) ?? []), record]);
  }
  const present = [...byIndex.keys()].sort((a, b) => a - b);
  const span = present.length > 0 ? present[present.length - 1] - present[0] + 1 : 0;
  const indexes = span <= DATASET_LIMITS.timelineMaxGaps
    ? Array.from({ length: span }, (_unused, offset) => present[0] + offset)
    : present;
  const groups = indexes.map((index) => ({
    key: String(index),
    ...periodLabels(index, unit),
    records: byIndex.get(index) ?? [],
  }));
  return blanks.length > 0 ? [...groups, blankGroup(blanks)] : groups;
}

const blankGroup = (records: DatasetRecord[]): RecordGroup => ({
  key: BLANK_GROUP.key,
  label: BLANK_GROUP.label,
  shortLabel: BLANK_GROUP.label,
  records,
});

/** 依內容分組，順序為選項設定的順序，其餘照出現順序。 */
function groupByCategory(
  field: DatasetField,
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
): RecordGroup[] {
  const byText = new Map<string, DatasetRecord[]>();
  for (const record of records) {
    const { text } = readCell(field, fields, record.values);
    const members = byText.get(text);
    if (members) members.push(record);
    else byText.set(text, [record]);
  }
  const ordered = [...choicesOf(field, []), ...byText.keys()];
  const groups = [...new Set(ordered)]
    .filter((text) => text !== '' && byText.has(text))
    .map((text) => ({ key: text, label: text, shortLabel: text, records: byText.get(text) ?? [] }));
  const blanks = byText.get('');
  return blanks ? [...groups, blankGroup(blanks)] : groups;
}

function groupRecords(
  field: DatasetField,
  unit: StatsTimeUnit,
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
): RecordGroup[] {
  return isTimeField(field)
    ? groupByTime(field, unit, fields, records)
    : groupByCategory(field, fields, records);
}

/** 可以拿來分組的欄位（數字與自動計算以外）。 */
export function groupableFields(fields: readonly DatasetField[]): DatasetField[] {
  return visibleFields(fields).filter((field) => !isNumericField(field));
}

/** 「看什麼」對應的欄位；資料筆數為 null。 */
export function measureField(fields: readonly DatasetField[], config: StatsConfig): DatasetField | null {
  return fields.find((field) => field.id === config.measure) ?? null;
}

/** 某個欄位預設怎麼彙總：數字依欄位設定，資料筆數與自動計算用合計。 */
export function defaultAggregation(field: DatasetField | null): StatsAggregation {
  return field?.type === 'number' ? field.aggregation : 'sum';
}

/** 依欄位猜一個有用的統計方式；沒有可以分組的欄位時回傳 null。 */
export function suggestStats(fields: readonly DatasetField[]): StatsConfig | null {
  const shown = visibleFields(fields);
  const groupable = groupableFields(fields);
  const group = primaryTimeField(fields) ?? groupable.find((field) => field.type === 'select') ?? groupable[0];
  if (!group) return null;
  const measure = shown.find(isRatioField) ?? shown.find(isNumericField) ?? null;
  return {
    measure: measure?.id ?? STATS_COUNT_MEASURE,
    aggregation: defaultAggregation(measure),
    groupBy: group.id,
    timeUnit: 'month',
    splitBy: null,
  };
}

/** 存下來的統計方式還能不能用（欄位可能已被移除或改種類）；不能用就改成建議的。 */
export function resolveStats(fields: readonly DatasetField[], saved: StatsConfig | null): StatsConfig | null {
  if (saved === null) return suggestStats(fields);
  const shown = visibleFields(fields);
  const groupIds = groupableFields(fields).map((field) => field.id);
  const measureOk = saved.measure === STATS_COUNT_MEASURE
    || shown.some((field) => field.id === saved.measure && isNumericField(field));
  if (!measureOk || !groupIds.includes(saved.groupBy)) return suggestStats(fields);
  const splitOk = saved.splitBy !== null && saved.splitBy !== saved.groupBy && groupIds.includes(saved.splitBy);
  return { ...saved, splitBy: splitOk ? saved.splitBy : null };
}

/** 算出統計結果。依內容分組時由大到小排，沒填的固定在最後。 */
export function buildStats(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  config: StatsConfig,
): StatsResult | null {
  const groupField = fields.find((field) => field.id === config.groupBy);
  if (!groupField) return null;
  const splitField = fields.find((field) => field.id === config.splitBy) ?? null;
  const measure = measureField(fields, config);
  const compute = (members: readonly DatasetRecord[]) =>
    aggregateRecords(members, measure, config.aggregation, fields);

  const splitGroups = splitField ? groupRecords(splitField, config.timeUnit, fields, records) : [];
  const columnMembers = splitGroups.map((group) => new Set(group.records));
  const isTimeline = isTimeField(groupField);
  const rows: StatsRow[] = groupRecords(groupField, config.timeUnit, fields, records).map((group) => ({
    key: group.key,
    label: group.label,
    shortLabel: group.shortLabel,
    recordCount: group.records.length,
    // 補出來的空白期別不是 0 件，是沒有記。
    total: group.records.length === 0 ? null : compute(group.records),
    cells: columnMembers.map((members) => {
      const matched = group.records.filter((record) => members.has(record));
      return matched.length === 0 ? null : compute(matched);
    }),
  }));
  if (!isTimeline) {
    rows.sort((a, b) => {
      if (a.key === BLANK_GROUP.key || b.key === BLANK_GROUP.key) return a.key === BLANK_GROUP.key ? 1 : -1;
      return (b.total ?? -Infinity) - (a.total ?? -Infinity) || 0;
    });
  }
  return {
    isTimeline,
    columns: splitGroups.map(({ key, label }) => ({ key, label })),
    rows,
    columnTotals: splitGroups.map((group) => compute(group.records)),
    grandTotal: records.length === 0 ? null : compute(records),
  };
}

/** 這個統計是「加總得起來的量」（畫柱狀）還是比率、平均、極值（畫折線）。 */
export function isAdditiveStats(fields: readonly DatasetField[], config: StatsConfig): boolean {
  const measure = measureField(fields, config);
  return measure === null || (config.aggregation === 'sum' && !isRatioField(measure) && !isPercentField(measure));
}

/** 統計數字的顯示文字；沒有資料為「—」。 */
export function formatStatsValue(fields: readonly DatasetField[], config: StatsConfig, value: number | null): string {
  if (value === null) return '—';
  const measure = measureField(fields, config);
  return measure === null ? formatNumber(value) : formatFieldNumber(measure, value, true);
}

/** 統計的標題，例：`達成率，依月份（每月）`、`件數（件）合計，依分隊`。 */
export function describeStats(fields: readonly DatasetField[], config: StatsConfig): string {
  const measure = measureField(fields, config);
  const nameOf = (id: string | null) => fields.find((field) => field.id === id)?.name ?? '';
  const groupField = fields.find((field) => field.id === config.groupBy);
  const aggregationLabel = measure === null || isRatioField(measure)
    ? ''
    : STATS_AGGREGATIONS.find((each) => each.value === config.aggregation)?.label ?? '';
  const unitLabel = groupField && isTimeField(groupField)
    ? `（${STATS_TIME_UNITS.find((each) => each.value === effectiveTimeUnit(groupField, config.timeUnit))?.label ?? ''}）`
    : '';
  const split = config.splitBy ? `，再分${nameOf(config.splitBy)}` : '';
  return `${measure ? fieldTitle(measure) : '資料筆數'}${aggregationLabel}，依${nameOf(config.groupBy)}${unitLabel}${split}`;
}

/** 座標軸範圍與整齊的刻度。柱狀一定從 0 起；折線取資料範圍，起伏才看得出來。 */
export function chartScale(values: readonly number[], includeZero: boolean): { min: number; max: number; ticks: number[] } {
  let low = values.length > 0 ? Math.min(...values) : 0;
  let high = values.length > 0 ? Math.max(...values) : 1;
  if (includeZero) {
    low = Math.min(0, low);
    high = Math.max(0, high);
  }
  if (low === high) {
    if (includeZero || low === 0) high = low + 1;
    else {
      const margin = Math.abs(low) * 0.1;
      low -= margin;
      high += margin;
    }
  }
  const rough = (high - low) / DATASET_CHART.tickCount;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((each) => each >= rough) ?? rough;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  // 乘完再修掉浮點誤差（0.1 * 3）。
  const ticks = Array.from({ length: last - first + 1 }, (_unused, index) => Number(((first + index) * step).toPrecision(12)));
  return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
}
