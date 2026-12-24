/** 標案的計算（純函式）：核銷進度、履約時間進度、時間軸位置、欄位檢查、舊清單轉換。 */
import { TENDER_LIMITS, TENDER_MILESTONES, TENDER_TIMELINE } from '../config/tenders';
import type { Dataset, DatasetRecord } from '../types/dataset';
import type {
  Tender,
  TenderMilestone,
  TenderMoney,
  TenderProgress,
  TenderTimeline,
  TenderYear,
  TenderYearDraft,
  TimelinePoint,
} from '../types/tender';
import { formatNumber, formatPeriod, readCell } from './datasetValue';

const MS_PER_DAY = 86_400_000;

/** `YYYY-MM-DD` → 連續的天數序號（不受時區與夏令時間影響）。 */
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY;

/** 本機時區的 `YYYY-MM-DD`。 */
export function dateKeyOf(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

export const formatMoney = (amount: number) => `${formatNumber(amount, 0)} 元`;

/** 一個日期離今天多遠的說法。 */
export function describeDays(days: number): string {
  if (days === 0) return '今天';
  return days > 0 ? `還有 ${days} 天` : `已過 ${-days} 天`;
}

export function moneyOf(year: Pick<TenderYear, 'budget' | 'expenses'>): TenderMoney {
  const spent = year.expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const { budget } = year;
  return {
    budget,
    spent,
    remaining: budget === null ? null : budget - spent,
    spentPercent: budget === null || budget === 0 ? null : (spent / budget) * 100,
  };
}

const dateOf = (year: TenderYearDraft, id: string) => year.milestones.find((milestone) => milestone.id === id)?.date ?? '';

/** 履約期走了多少；沒有填起訖為 null。 */
export function progressOf(year: TenderYearDraft, today: string): TenderProgress | null {
  const [start, end] = [dateOf(year, 'start'), dateOf(year, 'end')];
  if (!start || !end || end < start) return null;
  const totalDays = dayNumber(end) - dayNumber(start) + 1;
  const elapsedDays = Math.min(totalDays, Math.max(0, dayNumber(today) - dayNumber(start) + 1));
  return { totalDays, elapsedDays, percent: (elapsedDays / totalDays) * 100 };
}

/** 下一個還沒到的日期（含今天）；都過了為 null。 */
export function nextMilestone(year: TenderYearDraft, today: string): { milestone: TenderMilestone; days: number } | null {
  const [next] = year.milestones
    .filter((milestone) => milestone.date !== '' && milestone.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  return next ? { milestone: next, days: dayNumber(next.date) - dayNumber(today) } : null;
}

/** 後擴的說明；有履約期限時一併算出最晚可以到哪一天。還沒填為 null。 */
export function describeExtension(year: TenderYearDraft): string | null {
  const { extensionYears } = year;
  if (extensionYears === null) return null;
  if (extensionYears === 0) return '沒有後擴';
  const end = dateOf(year, 'end');
  if (!end) return `有後擴，最多 ${extensionYears} 年`;
  // 2 月 29 日加幾年後不一定存在，取當月最後一天。
  const [endYear, month, day] = end.split('-').map(Number);
  const lastDay = new Date(Date.UTC(endYear + extensionYears, month, 0)).getUTCDate();
  const latest = [endYear + extensionYears, month, Math.min(day, lastDay)].map((part) => String(part).padStart(2, '0')).join('-');
  return `有後擴，最多 ${extensionYears} 年，最晚可到 ${formatPeriod(latest)}`;
}

/** 把同一排的標籤排開：盡量對齊自己的點，太近的往右推，推到底再整串往左退。 */
function spreadLabels(positions: readonly number[], width: number): number[] {
  const spread: number[] = [];
  for (const position of positions) {
    spread.push(Math.max(position, width / 2, (spread[spread.length - 1] ?? -Infinity) + width));
  }
  let limit = 100 - width / 2;
  for (let index = spread.length - 1; index >= 0; index -= 1) {
    spread[index] = Math.min(spread[index], limit);
    limit = spread[index] - width;
  }
  return spread;
}

/** 算出時間軸：每個日期照實際間隔排位置，太近的標籤往旁邊挪。一個日期都沒填為 null。 */
export function buildTimeline(year: TenderYearDraft, today: string): TenderTimeline | null {
  const dated = year.milestones
    .filter((milestone) => milestone.date !== '')
    .sort((a, b) => a.date.localeCompare(b.date));
  if (dated.length === 0) return null;
  const todayDay = dayNumber(today);
  const first = dayNumber(dated[0].date);
  const last = dayNumber(dated[dated.length - 1].date);
  const { edgePercent, labelPercent, todayMarginDays } = TENDER_TIMELINE;
  const showsToday = todayDay >= first - todayMarginDays && todayDay <= last + todayMarginDays;
  const from = showsToday ? Math.min(first, todayDay) : first;
  const to = showsToday ? Math.max(last, todayDay) : last;
  const positionOf = (day: number) =>
    (from === to ? 50 : edgePercent + ((day - from) / (to - from)) * (100 - edgePercent * 2));

  const laneCount = Math.ceil((dated.length * labelPercent) / 100);
  const positions = dated.map((milestone) => positionOf(dayNumber(milestone.date)));
  const lanes = Array.from({ length: laneCount }, (_unused, lane) =>
    spreadLabels(positions.filter((_position, index) => index % laneCount === lane), labelPercent));
  const points: TimelinePoint[] = dated.map((milestone, index) => {
    const lane = index % laneCount;
    return {
      ...milestone,
      position: positions[index],
      labelPosition: lanes[lane][Math.floor(index / laneCount)],
      lane,
      daysFromToday: dayNumber(milestone.date) - todayDay,
    };
  });
  const [start, end] = [dateOf(year, 'start'), dateOf(year, 'end')];
  return {
    points,
    laneCount,
    todayPosition: showsToday ? positionOf(todayDay) : null,
    period: start && end && start <= end ? { from: positionOf(dayNumber(start)), to: positionOf(dayNumber(end)) } : null,
  };
}

/** 卡片先看哪一年：今年，沒有就看最近的一年。 */
export function defaultYearOf(tender: Tender, thisYear: string): TenderYear | null {
  return tender.years.find((year) => year.year === thisYear) ?? tender.years[tender.years.length - 1] ?? null;
}

/** 新年度的空白內容：日期名稱（含自己加的）沿用，日期留空。 */
export function createYearDraft(year: string, previous: TenderYearDraft | null = null): TenderYearDraft {
  const custom = previous?.milestones.filter(({ id }) => !TENDER_MILESTONES.some((each) => each.id === id)) ?? [];
  return {
    year,
    budget: null,
    extensionYears: null,
    milestones: [...TENDER_MILESTONES, ...custom].map(({ id, name }) => ({ id, name, date: '' })),
  };
}

/** 檢查要存的內容；沒問題回傳 null。 */
export function validateTender(name: string, draft: TenderYearDraft): string | null {
  const { maxNameLength, maxExtensionYears } = TENDER_LIMITS;
  if (!name.trim()) return '請輸入標案名稱。';
  if (name.trim().length > maxNameLength) return `標案名稱最多 ${maxNameLength} 個字。`;
  if (draft.budget !== null && draft.budget < 0) return '預算不能是負數。';
  const { extensionYears } = draft;
  if (extensionYears !== null && (!Number.isInteger(extensionYears) || extensionYears < 0 || extensionYears > maxExtensionYears)) {
    return `後擴請填 1 到 ${maxExtensionYears} 年。`;
  }
  if (draft.milestones.some((milestone) => milestone.date !== '' && !milestone.name.trim())) return '有一個日期還沒填名稱。';
  const [start, end] = [dateOf(draft, 'start'), dateOf(draft, 'end')];
  if (start && end && end < start) return '履約期限比履約開始還早，請檢查日期。';
  return null;
}

/** v1.49「標案」範本的欄位 ID；用來認出當時建的清單。 */
const LEGACY_FIELD_IDS = ['title', 'budget', 'startDate', 'endDate'] as const;

export function isLegacyTenderList(dataset: Dataset): boolean {
  return LEGACY_FIELD_IDS.every((id) => dataset.fields.some((field) => field.id === id));
}

/** 舊的標案清單 → 標案；同名的合成一案、依年度分開。沒有對應位置的內容（進度、廠商、備註）併入備註。 */
export function convertLegacyTenders(
  dataset: Dataset,
  records: readonly DatasetRecord[],
  thisYear: string,
): { name: string; note: string; years: TenderYearDraft[] }[] {
  const converted = new Map<string, { name: string; notes: string[]; years: Map<string, TenderYearDraft> }>();
  for (const record of records) {
    const cellOf = (id: string) => {
      const field = dataset.fields.find((each) => each.id === id);
      return field ? readCell(field, dataset.fields, record.values) : { value: null, invalid: false, text: '' };
    };
    const textOf = (id: string) => {
      const { value } = cellOf(id);
      return typeof value === 'string' ? value : '';
    };
    const budget = cellOf('budget').value;
    const year = textOf('year') || textOf('startDate').slice(0, 4) || thisYear;
    const name = (cellOf('title').text || '未命名標案').slice(0, TENDER_LIMITS.maxNameLength);
    const entry = converted.get(name) ?? { name, notes: [], years: new Map<string, TenderYearDraft>() };
    converted.set(name, entry);
    const leftovers = dataset.fields
      .filter((field) => !['title', 'year'].includes(field.id))
      .map((field) => ({ field, cell: cellOf(field.id) }))
      // 已經有位置放的不重複寫；看不懂的（例如金額填「約 30 萬」）照原文留在備註。
      .filter(({ field, cell }) => cell.text !== '' && (cell.invalid || !LEGACY_FIELD_IDS.some((id) => id === field.id)))
      .map(({ field, cell }) => `${field.name}：${cell.text}`);
    const draft = createYearDraft(year);
    if (entry.years.has(year)) {
      // 同名同年度有第二筆：不猜哪一筆對，整筆寫進備註。
      leftovers.unshift(`另一筆：${['budget', 'startDate', 'endDate'].map((id) => cellOf(id).text).filter(Boolean).join('、')}`);
    } else {
      entry.years.set(year, {
        ...draft,
        budget: typeof budget === 'number' ? budget : null,
        milestones: draft.milestones.map((milestone) => {
          if (milestone.id === 'start') return { ...milestone, date: textOf('startDate') };
          return milestone.id === 'end' ? { ...milestone, date: textOf('endDate') } : milestone;
        }),
      });
    }
    if (leftovers.length > 0) entry.notes.push(`${formatPeriod(year)}度　${leftovers.join('；')}`);
  }
  return [...converted.values()].map(({ name, notes, years }) => ({ name, note: notes.join('\n'), years: [...years.values()] }));
}
