/**
 * 摘要（純函式）：每個項目目前多少、跟去年同期比、有沒有達到目標、逐月走勢，
 * 以及把總表轉成可以下載、複製的表格與一段文字。
 */
import type {
  DatasetField,
  DatasetRecord,
  PeriodRange,
  ReportCell,
  ReportComparison,
  ReportUnit,
  SummaryRow,
  TargetResult,
} from '../types/dataset';
import { isProvisional, sourcedCells, summarizeSources } from './datasetSource';
import { aggregateRecords, defaultAggregation } from './datasetStats';
import { buildPeriodReport, formatRange, missingMonthsNote, reportFields } from './datasetReport';
import { formatFieldNumber, isPercentField, primaryTimeField, readCell } from './datasetValue';

/** `YYYY-MM` 往前一年。 */
const lastYearOf = (month: string) => `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;

export const lastYearRange = (range: PeriodRange): PeriodRange => ({ start: lastYearOf(range.start), end: lastYearOf(range.end) });

/**
 * 跟去年同期比。每月一筆的表只拿**兩年都有記的月份**來比，
 * 今年記到 7 月就只跟去年 1～7 月比，不會因為月份數不同而看起來變少。
 * @returns 去年同期完全沒有資料為 null
 */
export function compareWithLastYear(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  range: PeriodRange,
  field: DatasetField,
): ReportComparison | null {
  const timeField = primaryTimeField(fields);
  if (!timeField) return null;
  const now = sourcedCells(fields, records, [field], range).map((cell) => cell.month);
  const before = new Set(sourcedCells(fields, records, [field], lastYearRange(range)).map((cell) => cell.month));
  const nowMonths = [...new Set(now)];
  // 事件類的資料（記到哪一天）某個月沒有就是真的沒發生，整段直接比。
  const comparesAll = timeField.type === 'date';
  const common = comparesAll ? nowMonths : nowMonths.filter((month) => before.has(lastYearOf(month)));
  if (before.size === 0 || common.length === 0) return null;
  const valueIn = (months: ReadonlySet<string>) =>
    aggregateRecords(
      records.filter((record) => months.has(String(readCell(timeField, fields, record.values).value ?? '').slice(0, 7))),
      field,
      defaultAggregation(field),
      fields,
    );
  const current = valueIn(new Set(common));
  const previous = valueIn(comparesAll ? before : new Set(common.map(lastYearOf)));
  if (current === null || previous === null) return null;
  return {
    current,
    previous,
    difference: current - previous,
    percent: previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100,
    months: common.sort(),
    isPartial: common.length < nowMonths.length,
  };
}

/** 有沒有達到目標。合計的項目目標是「每個月」，依實際有記的月數放大。 */
export function evaluateTarget(field: DatasetField, cell: ReportCell): TargetResult | null {
  if (field.target === null || cell.value === null) return null;
  const isMonthlySum = field.type === 'number' && field.aggregation === 'sum';
  const goal = isMonthlySum ? field.target * cell.recordedMonths : field.target;
  return { goal, met: field.targetDirection === 'atMost' ? cell.value <= goal : cell.value >= goal };
}

export function describeTarget(field: DatasetField, goal: number): string {
  const text = `${field.targetDirection === 'atMost' ? '最多' : '至少'} ${formatFieldNumber(field, goal)}`;
  // 合計的目標是逐月累加出來的，寫明每個月多少才看得懂。
  return field.target !== null && goal !== field.target ? `${text}（每月 ${formatFieldNumber(field, field.target)}）` : text;
}

/** 增減的說法，例：`增加 3（25.0%）`、`減少 1.2 個百分點`、`相同`。 */
export function describeDifference(field: DatasetField, comparison: ReportComparison): string {
  const { difference, percent } = comparison;
  if (Math.abs(difference) < 1e-9) return '相同';
  const direction = difference > 0 ? '增加' : '減少';
  // 比率相減是「百分點」，再算百分比會讓人混淆。
  if (isPercentField(field)) return `${direction} ${Math.abs(difference).toFixed(1)} 個百分點`;
  const amount = formatFieldNumber(field, Math.abs(difference), !Number.isInteger(difference));
  return percent === null ? `${direction} ${amount}` : `${direction} ${amount}（${Math.abs(percent).toFixed(1)}%）`;
}

/** 摘要的每一列。@param records 不可先用期間篩掉，否則找不到去年的資料 */
export function buildSummary(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  range: PeriodRange,
): SummaryRow[] {
  const current = buildPeriodReport(fields, records, range, 'month');
  const previous = buildPeriodReport(fields, records, lastYearRange(range), 'month');
  if (!current || !previous) return [];
  return current.rows.map(({ field, cells, total }, rowIndex) => {
    const sourced = sourcedCells(fields, records, [field], range);
    return {
      field,
      total,
      missingNote: missingMonthsNote(fields, total, current.whole),
      comparison: compareWithLastYear(fields, records, range, field),
      target: evaluateTarget(field, total),
      series: current.columns.map((column, index) => ({
        key: column.key,
        label: column.label,
        value: cells[index].value,
        lastYear: previous.rows[rowIndex].cells[index]?.value ?? null,
      })),
      latest: sourced[sourced.length - 1] ?? null,
      provisionalMonths: sourced.filter((cell) => isProvisional(cell.month, cell.source)).map((cell) => cell.month),
    };
  });
}

/** 下載與複製共用的表格；格子怎麼寫由 `format` 決定（下載要真正的數字，複製要看得懂的文字）。 */
export function buildReportMatrix<Cell>(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  range: PeriodRange,
  unit: ReportUnit,
  format: (field: DatasetField, value: number | null) => Cell,
): (Cell | string)[][] {
  if (unit === 'total') {
    return [
      ['項目', '單位', formatRange(range), '有記幾個月', '去年同期', '跟去年同期比', '比較的月數', '目標', '達標'],
      ...buildSummary(fields, records, range).map(({ field, total, comparison, target }) => [
        field.name,
        field.unit,
        format(field, total.value),
        `${total.recordedMonths} 個月`,
        format(field, comparison?.previous ?? null),
        comparison ? describeDifference(field, comparison) : '去年沒有資料',
        comparison ? `${comparison.months.length} 個月` : '',
        target ? describeTarget(field, target.goal) : '',
        target ? (target.met ? '達標' : '未達標') : '',
      ]),
    ];
  }
  const report = buildPeriodReport(fields, records, range, unit);
  if (!report) return [];
  return [
    ['項目', '單位', ...report.columns.map((column) => column.label), report.whole.label],
    ...report.rows.map(({ field, cells, total }) => [
      field.name,
      field.unit,
      ...[...cells, total].map((cell) => format(field, cell.value)),
    ]),
  ];
}

/** 可以直接貼進公文、簡報的一段文字。 */
export function buildReportText(
  fields: readonly DatasetField[],
  records: readonly DatasetRecord[],
  range: PeriodRange,
): string {
  const lines = buildSummary(fields, records, range)
    .filter(({ total }) => total.value !== null)
    .map(({ field, total, missingNote, comparison, target }) => {
      const withUnit = (value: number) =>
        `${formatFieldNumber(field, value, field.aggregation === 'average')}${field.unit && !isPercentField(field) ? ` ${field.unit}` : ''}`;
      const notes = [
        missingNote && `只有 ${missingNote}有資料`,
        comparison && (comparison.isPartial
          ? `以兩年都有記的 ${comparison.months.length} 個月比，${withUnit(comparison.current)}對去年 ${withUnit(comparison.previous)}，${describeDifference(field, comparison)}`
          : `去年同樣月份 ${withUnit(comparison.previous)}，${describeDifference(field, comparison)}`),
        target && `目標${describeTarget(field, target.goal)}，${target.met ? '達標' : '未達標'}`,
      ].filter(Boolean);
      return `${field.name}：${withUnit(total.value as number)}${notes.length > 0 ? `（${notes.join('；')}）` : ''}`;
    });
  const sources = summarizeSources(sourcedCells(fields, records, reportFields(fields), range));
  return [
    formatRange(range),
    ...lines,
    ...(sources.length > 0 ? [`資料來源：${sources.map((each) => each.title).join('、')}`] : []),
  ].join('\n');
}

