/**
 * 數據紀錄的設定（配置驅動）：欄位種類、範本、上限、統計選項、圖表尺寸。
 * 要多一個範本，在 DATASET_TEMPLATES 加一筆即可，不必改程式。
 */
import type {
  ComputedOperation,
  DatasetField,
  DatasetFieldType,
  DatasetLayout,
  DatasetTemplate,
  ReportUnit,
  StatsAggregation,
  StatsTimeUnit,
} from '../types/dataset';
import { TRIAGE_TAG_UNITS } from './triageTag';

/** 各種上限。⚠️ maxFields、maxNameLength 須與 `firebase/firestore.rules` 的 datasetShapeValid() 一致。 */
export const DATASET_LIMITS = {
  /** 一張表最多幾個欄位（含已移除的）。 */
  maxFields: 60,
  maxNameLength: 60,
  /** 一張表最多載入幾筆（最新的優先）；超過時畫面會說明統計不完整。 */
  maxLoadedRecords: 3000,
  /** 一次最多貼上幾列。 */
  maxPasteRows: 1000,
  /** 一次批次寫入幾筆（Firestore 上限 500，留一筆給數據表本身）。 */
  writeBatchSize: 400,
  /** 表格一次顯示幾列，其餘按「再顯示」。 */
  tablePageSize: 100,
  /** 圖表最多畫幾項（排行），表格一律列全部。 */
  chartMaxCategories: 30,
  /** 時間軸最多補幾格空白期（避免打錯年份時補出幾百格）。 */
  timelineMaxGaps: 240,
  /** 總表最多幾欄（自訂範圍打錯年份時避免畫出上千欄）。 */
  reportMaxColumns: 240,
  /** 首頁的清單顯示幾筆、幾個欄位。 */
  homeListRows: 6,
  homeListFields: 7,
  /** 貼上建表時，超過這個筆數就不預設放到首頁（首頁每次打開都要讀一遍）。 */
  homePinMaxRows: 300,
} as const;

/** 欄位種類選單（順序即顯示順序）。 */
export const FIELD_TYPE_OPTIONS: readonly { value: DatasetFieldType; label: string; hint: string }[] = [
  { value: 'number', label: '數字', hint: '件數、人數、金額、分鐘數…' },
  { value: 'month', label: '月份', hint: '每月一筆的數據用這個' },
  { value: 'year', label: '年度', hint: '例如標案年度' },
  { value: 'date', label: '日期', hint: '記到哪一天' },
  { value: 'select', label: '選項', hint: '固定幾種，例如分隊、類別' },
  { value: 'text', label: '文字', hint: '備註、說明、編號' },
  { value: 'boolean', label: '是／否', hint: '例如是否完成' },
  { value: 'computed', label: '自動計算', hint: '用兩個數字欄位算，例如達成率' },
];

export const COMPUTED_OPERATIONS: readonly { value: ComputedOperation; label: string; symbol: string }[] = [
  { value: 'percent', label: '百分比（前 ÷ 後）', symbol: '÷' },
  { value: 'divide', label: '相除', symbol: '÷' },
  { value: 'add', label: '相加', symbol: '＋' },
  { value: 'subtract', label: '相減', symbol: '－' },
];

export const STATS_AGGREGATIONS: readonly { value: StatsAggregation; label: string }[] = [
  { value: 'sum', label: '合計' },
  { value: 'average', label: '平均' },
  { value: 'max', label: '最大值' },
  { value: 'min', label: '最小值' },
];

export const STATS_TIME_UNITS: readonly { value: StatsTimeUnit; label: string }[] = [
  { value: 'month', label: '每月' },
  { value: 'quarter', label: '每季' },
  { value: 'year', label: '每年' },
];

/** 呈現方式選單。 */
export const DATASET_LAYOUTS: readonly { value: DatasetLayout; label: string; hint: string }[] = [
  { value: 'report', label: '總表', hint: '每月登錄的數字：一列一個項目、一欄一個月' },
  { value: 'list', label: '清單', hint: '標案、活動：一筆一列' },
];

/** 總表的期別選單。 */
export const REPORT_UNITS: readonly { value: ReportUnit; label: string }[] = [
  { value: 'month', label: '月' },
  { value: 'quarter', label: '季' },
  { value: 'year', label: '年' },
  { value: 'total', label: '整段' },
];

/** 首頁與總表打開時預設的期間：近 12 個月。 */
export const DEFAULT_REPORT_RANGE_PRESET = 'last12';
/** 「近 N 個月」的 N。 */
export const RECENT_MONTHS = 12;

/** 「看什麼」選單裡代表資料筆數的值。 */
export const STATS_COUNT_MEASURE = 'count';

/** 沒填的那一組。 */
export const BLANK_GROUP = { key: '__blank__', label: '（沒填）' } as const;

/** 百分比單位；數字欄位的單位是這個時，預設算平均而不是合計。 */
export const PERCENT_UNIT = '%';

/** 小數位數：原始數字、算出來的數字、百分比。 */
export const NUMBER_DIGITS = { raw: 6, derived: 2, percent: 1 } as const;

/** 合理的民國年範圍，用來分辨「115/3」是年月還是別的東西。 */
export const ROC_YEAR_RANGE = { min: 80, max: 200 } as const;
/** 月份選單往前列幾年（資料裡有更早的會自動補上）。 */
export const MONTH_INPUT_YEARS_BACK = 10;

/** 貼上時整列視為合計而略過的第一格文字（合計列當資料存會讓統計變兩倍）。 */
export const TOTAL_ROW_LABELS: readonly string[] = ['合計', '總計', '小計', '總和', '總數'];

/** 貼上建表時，至少這個比例的內容符合，就認定是數字／日期／月份（少數「約 30」不該讓整欄變成文字）。 */
export const TYPE_INFERENCE_MIN_RATIO = 0.9;

/** 貼上建表時，不同內容在這個數量以內、而且有重複，就猜是「選項」。 */
export const SELECT_INFERENCE = { maxDistinct: 60, maxDistinctRatio: 0.5 } as const;

/** 圖表尺寸（像素）與顏色（單一數列，不需要圖例）。 */
export const DATASET_CHART = {
  height: 240,
  padding: { top: 24, right: 20, bottom: 28, left: 56 },
  maxBarWidth: 24,
  /** 每一期至少留多寬；放不下時左右捲動。 */
  minBandWidth: 14,
  /** 橫軸標籤至少隔多寬才放得下。 */
  minLabelSpacing: 56,
  /** 期數在這以內時，每根柱子都標數字。 */
  labelAllMaxPoints: 12,
  tickCount: 4,
  color: '#257de0',
  gridColor: '#e2e8f0',
} as const;

const field = (
  id: string,
  name: string,
  type: DatasetFieldType,
  extra: Partial<DatasetField> = {},
): DatasetField => ({ id, name, type, unit: '', options: [], formula: null, aggregation: 'sum', hidden: false, ...extra });

/** 內建範本：套用後欄位都還能改。 */
export const DATASET_TEMPLATES: readonly DatasetTemplate[] = [
  {
    id: 'ems-indicators',
    title: '救護數據（每月）',
    usage: 'OHCA、STEMI、各種處置件數放在同一張總表，每月填一欄，項目隨時可加。',
    defaultName: '救護數據',
    layout: 'report',
    fields: [
      field('month', '月份', 'month'),
      field('ohcaSurvival', 'OHCA 康復出院', 'number', { unit: '人' }),
      field('stemi', 'STEMI 人數', 'number', { unit: '人' }),
      field('ekg', '12 導程心電圖', 'number', { unit: '件' }),
    ],
  },
  {
    id: 'tender',
    title: '標案',
    usage: '一案一列，記年度、經費、期程、廠商和進度。',
    defaultName: '標案',
    layout: 'list',
    fields: [
      field('year', '年度', 'year'),
      field('title', '標案名稱', 'text'),
      field('budget', '經費', 'number', { unit: '元' }),
      field('startDate', '開始日', 'date'),
      field('endDate', '結束日', 'date'),
      field('status', '進度', 'select', { options: ['規劃中', '招標中', '履約中', '驗收中', '已結案'] }),
      field('vendor', '廠商', 'text'),
      field('note', '備註', 'text'),
    ],
  },
  {
    id: 'monthly-rate',
    title: '每月達成率',
    usage: '填符合件數和總件數，百分比自動算。',
    defaultName: '',
    layout: 'report',
    fields: [
      field('month', '月份', 'month'),
      field('matched', '符合件數', 'number', { unit: '件' }),
      field('total', '總件數', 'number', { unit: '件' }),
      field('rate', '達成率', 'computed', {
        unit: PERCENT_UNIT,
        formula: { operation: 'percent', leftFieldId: 'matched', rightFieldId: 'total' },
      }),
      field('note', '備註', 'text'),
    ],
  },
  {
    id: 'squad-monthly',
    title: '各分隊每月數據',
    usage: '每月每個分隊一筆，可看排行和分隊 × 月份對照。',
    defaultName: '',
    layout: 'list',
    fields: [
      field('month', '月份', 'month'),
      field('squad', '分隊', 'select', { options: [...TRIAGE_TAG_UNITS] }),
      field('count', '件數', 'number', { unit: '件' }),
      field('note', '備註', 'text'),
    ],
  },
  {
    id: 'event-log',
    title: '事件／活動紀錄',
    usage: '訓練、會議這類一次一筆的紀錄。',
    defaultName: '',
    layout: 'list',
    fields: [
      field('date', '日期', 'date'),
      field('category', '類別', 'select', { options: ['訓練', '會議', '其他'] }),
      field('title', '事項', 'text'),
      field('amount', '數量', 'number'),
      field('note', '備註', 'text'),
    ],
  },
  {
    id: 'blank',
    title: '自己設定欄位',
    usage: '從兩個欄位開始，要什麼自己加。',
    defaultName: '',
    layout: 'report',
    fields: [field('month', '月份', 'month'), field('value', '數值', 'number')],
  },
];
