/**
 * 數據紀錄相關型別（v1.48 起）。
 * 對應 Firestore `datasets/{id}`（一張數據表的定義）與 `datasets/{id}/records/{id}`（一筆一筆的資料）。
 *
 * 設計重點：欄位是**資料**而不是程式——每張數據表自己記有哪些欄位，新增一種數據不必改程式。
 * 每筆資料以「欄位 ID → 值」存放，所以欄位改名、排序、移除都不會動到已經記下的資料。
 */

/**
 * 欄位種類。
 * - number 數字、text 文字、date 日期、month 月份、year 年度、select 選項、boolean 是／否
 * - computed 自動計算：由同一筆的兩個數字欄位算出來，不存進資料庫
 */
export type DatasetFieldType = 'number' | 'text' | 'date' | 'month' | 'year' | 'select' | 'boolean' | 'computed';

/** 自動計算的算法：百分比（A÷B×100%）、相除、相加、相減。 */
export type ComputedOperation = 'percent' | 'divide' | 'add' | 'subtract';

export interface ComputedFormula {
  operation: ComputedOperation;
  /** 前面那個數字欄位的 ID（百分比＝分子）；還沒選為空字串。 */
  leftFieldId: string;
  /** 後面那個數字欄位的 ID（百分比＝分母）；還沒選為空字串。 */
  rightFieldId: string;
}

/** 目標是「至少要到」還是「最多不超過」。 */
export type TargetDirection = 'atLeast' | 'atMost';

export interface DatasetField {
  /** 欄位 ID，同一張表內不重複；建立後不變，資料靠它對應。 */
  id: string;
  name: string;
  type: DatasetFieldType;
  /** 單位（例：件、%、分鐘），只有數字與自動計算會用到，沒有為空字串。 */
  unit: string;
  /** 選項清單，只有 select 會用到。 */
  options: string[];
  /** 算法，只有 computed 有值，其他為 null。 */
  formula: ComputedFormula | null;
  /** 好幾個月合成一季、一年時怎麼算；只有數字會用到（自動計算的比率固定先合計再相除）。 */
  aggregation: StatsAggregation;
  /** 目標值；沒設定為 null。合計的項目是「每個月」的目標。 */
  target: number | null;
  targetDirection: TargetDirection;
  /** 已移除：畫面不顯示，但資料還在，可以恢復。 */
  hidden: boolean;
}

/**
 * 一格的內容。年度存 `YYYY`、月份存 `YYYY-MM`、日期存 `YYYY-MM-DD`（西元），畫面再換成民國。
 * 看不懂的內容（例如數字欄貼進「約 30」）照原文字存，畫面標色、統計略過。
 */
export type CellValue = string | number | boolean | null;

/** 一筆資料的內容：欄位 ID → 值。 */
export type RecordValues = Record<string, CellValue>;

/** 一個數字的來源。 */
export interface CellSource {
  /** 哪一天從原本的系統輸出，`YYYY-MM-DD`；沒註明為空字串。 */
  asOf: string;
  /** 當初的用途，例：7 月局務會報。 */
  purpose: string;
  /** 誰、什麼時候登錄的（ISO 時間）。 */
  byName: string;
  at: string;
}

/** 改掉之前的數字。 */
export interface CellVersion {
  value: CellValue;
  source: CellSource | null;
}

export interface DatasetRecord {
  id: string;
  values: RecordValues;
  /** 欄位 ID → 目前這個數字的來源；沒有註明的沒有那個鍵。 */
  sources: Record<string, CellSource>;
  /** 欄位 ID → 之前的數字，舊到新。 */
  history: Record<string, CellVersion[]>;
  /** 同一次貼上的第幾列（0 起），用來維持原本的順序；手動新增為 0。 */
  rowOrder: number;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedByName: string;
  updatedAt: string;
}

export type StatsAggregation = 'sum' | 'average' | 'max' | 'min';
export type StatsTimeUnit = 'month' | 'quarter' | 'year';

/**
 * 呈現方式，決定打開時先看哪個分頁、首頁怎麼顯示：
 * - report 總表：一列一個指標、一欄一期，適合每月登錄的數字
 * - list 清單：一筆一列，適合標案、活動這類各自獨立的資料
 */
export type DatasetLayout = 'report' | 'list';

/** 統計方式：看什麼、怎麼算、依什麼分。 */
export interface StatsConfig {
  /** 要統計的欄位 ID；`count`（見 STATS_COUNT_MEASURE）＝資料筆數。 */
  measure: string;
  aggregation: StatsAggregation;
  /** 依哪個欄位分組。 */
  groupBy: string;
  /** groupBy 是日期或月份時，每月／每季／每年一組。 */
  timeUnit: StatsTimeUnit;
  /** 再依哪個欄位橫向展開；不展開為 null。 */
  splitBy: string | null;
}

export interface Dataset {
  id: string;
  name: string;
  /** 分類（自由填寫，總覽頁依此分組）；沒有為空字串。 */
  group: string;
  description: string;
  layout: DatasetLayout;
  /** 是否顯示在首頁。 */
  pinned: boolean;
  fields: DatasetField[];
  /** 封存：總覽頁預設不顯示，資料都還在。 */
  archived: boolean;
  /** 打開統計時預設的統計方式；沒設定過為 null。 */
  defaultStats: StatsConfig | null;
  ownerUid: string;
  createdAt: string;
  updatedAt: string;
  /** 最近一次新增或修改資料的時間與人；還沒有資料為空字串。 */
  lastRecordAt: string;
  lastRecordByName: string;
}

/** 建立數據表時要填的內容。 */
export interface DatasetDraft {
  name: string;
  group: string;
  description: string;
  layout: DatasetLayout;
  pinned: boolean;
  fields: DatasetField[];
}

/** 內建範本。 */
export interface DatasetTemplate {
  id: string;
  title: string;
  /** 什麼情況用這個範本（給人看的一句話）。 */
  usage: string;
  /** 帶入的表名；空字串＝請使用者自己取。 */
  defaultName: string;
  layout: DatasetLayout;
  fields: DatasetField[];
}

/** 一段期間，起訖都含，西元 `YYYY-MM`。 */
export interface PeriodRange {
  start: string;
  end: string;
}

/** 期間選單選到的項目：`all`、`last12`、`thisYear`、`lastYear`、`year:YYYY` 或 `custom`。 */
export interface RangeChoice {
  preset: string;
  /** preset 為 custom 時的起訖月。 */
  custom: PeriodRange;
}

/** 總表一欄的長度；total＝不分期，顯示摘要。 */
export type ReportUnit = StatsTimeUnit | 'total';

export interface ReportColumn {
  key: string;
  label: string;
  /** 這一欄實際涵蓋的月份（已經切掉範圍外的）。 */
  range: PeriodRange;
  /** 涵蓋幾個月。 */
  monthCount: number;
}

export interface ReportCell {
  value: number | null;
  /** 涵蓋的月份裡有幾個月真的有記這個指標。 */
  recordedMonths: number;
}

export interface ReportRow {
  field: DatasetField;
  cells: ReportCell[];
  total: ReportCell;
}

export interface PeriodReport {
  columns: ReportColumn[];
  /** 整段期間（合計那一欄）。 */
  whole: ReportColumn;
  rows: ReportRow[];
}

/** 跟去年同期的比較。 */
export interface ReportComparison {
  current: number;
  previous: number;
  difference: number;
  /** 增減百分比；去年是 0 時算不出來，為 null。 */
  percent: number | null;
  /** 拿來比的月份（今年的）。 */
  months: string[];
  /** 今年有些月份去年沒記，沒有列入比較。 */
  isPartial: boolean;
}

export interface TargetResult {
  goal: number;
  met: boolean;
}

/** 走勢的一點。 */
export interface SeriesPoint {
  key: string;
  label: string;
  value: number | null;
  lastYear: number | null;
}

/** 摘要的一列。 */
export interface SummaryRow {
  field: DatasetField;
  total: ReportCell;
  /** 只有部分月份有記時的說明，例：`7/12 個月`。 */
  missingNote: string | null;
  comparison: ReportComparison | null;
  target: TargetResult | null;
  series: SeriesPoint[];
  /** 最近有記的那個月與它的來源；整段都沒記為 null。 */
  latest: { month: string; source: CellSource | null } | null;
  /** 當月還沒過完就輸出的月份。 */
  provisionalMonths: string[];
}

/** 總表裡改了哪一格。 */
export interface ReportEdit {
  /** `YYYY-MM`。 */
  month: string;
  fieldId: string;
  value: CellValue;
}

/** 一個月份要寫進資料庫的內容。 */
export interface MonthWrite {
  /** 要寫的文件 ID；新月份的 ID 由月份決定。 */
  recordId: string;
  /** 畫面上還沒有這個月。寫入當下仍要確認一次，可能剛被別人（或上一格）建好。 */
  isNew: boolean;
  /** values 裡哪一個是月份（其他都是填的數字）。 */
  timeFieldId: string;
  values: RecordValues;
}

/** 資料篩選條件（表格、統計、下載共用）。 */
export interface RecordFilter {
  searchText: string;
  range: RangeChoice;
  /** 欄位 ID → 選定的內容；空字串或沒有＝全部。 */
  choices: Record<string, string>;
}

/** 讀出一格的結果。 */
export interface CellReading {
  /** 依欄位種類解讀後的值；空白或看不懂為 null。 */
  value: CellValue;
  /** 有內容但不符合欄位種類。 */
  invalid: boolean;
  /** 給人看的文字；空白為空字串。 */
  text: string;
}

export interface StatsColumn {
  key: string;
  label: string;
}

export interface StatsRow {
  key: string;
  label: string;
  /** 圖表座標軸用的短標籤。 */
  shortLabel: string;
  recordCount: number;
  total: number | null;
  /** 依 columns 順序；沒有橫向展開時為空陣列。 */
  cells: (number | null)[];
}

export interface StatsResult {
  /** 是否依時間分組（決定圖表畫成時間軸還是排行）。 */
  isTimeline: boolean;
  columns: StatsColumn[];
  rows: StatsRow[];
  columnTotals: (number | null)[];
  grandTotal: number | null;
}

/** 從剪貼簿讀到的表格。 */
export interface PastedTable {
  headers: string[];
  rows: string[][];
  /** 標題列之前略過的列數（例如大標題）。 */
  skippedTitleRows: number;
  /** 略過的合計列數。 */
  skippedTotalRows: number;
}
