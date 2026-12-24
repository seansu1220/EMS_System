/**
 * 標案相關型別（v1.50 起）。對應 Firestore `tenders/{id}`。
 *
 * 一個標案一份文件，底下依年度分：每年度有自己的預算、重大日期、後擴與核銷。
 * 年度、日期、核銷在資料庫裡都是「ID → 內容」的對照表而不是陣列，
 * 兩個人同時改不同的地方（一個記核銷、一個補日期）才不會互相蓋掉。
 */

/** 一個重大日期。固定的四個 ID 見 config/tenders 的 TENDER_MILESTONES，其他是使用者自己加的。 */
export interface TenderMilestone {
  id: string;
  name: string;
  /** `YYYY-MM-DD`；還不知道為空字串。 */
  date: string;
}

/** 一次核銷。 */
export interface TenderExpense {
  id: string;
  /** `YYYY-MM-DD`。 */
  date: string;
  /** 元。 */
  amount: number;
  note: string;
  createdByName: string;
}

/** 後擴：null＝還沒填、0＝沒有、1 以上＝最多可以再擴幾年。 */
export type TenderExtensionYears = number | null;

/** 一個年度裡要填的內容（不含核銷，核銷是一筆一筆記的）。 */
export interface TenderYearDraft {
  /** 西元 `YYYY`。 */
  year: string;
  /** 預算額度（元）；還不知道為 null。 */
  budget: number | null;
  extensionYears: TenderExtensionYears;
  milestones: TenderMilestone[];
}

export interface TenderYear extends TenderYearDraft {
  /** 依日期舊到新。 */
  expenses: TenderExpense[];
}

export interface Tender {
  id: string;
  name: string;
  note: string;
  archived: boolean;
  /** 依年度舊到新。 */
  years: TenderYear[];
  ownerUid: string;
  updatedAt: string;
  updatedByName: string;
}

/** 一個年度的金額狀況。 */
export interface TenderMoney {
  budget: number | null;
  spent: number;
  /** 預算 − 已核銷，負的就是超支；沒有預算為 null。 */
  remaining: number | null;
  /** 已核銷占預算的百分比；沒有預算為 null。 */
  spentPercent: number | null;
}

/** 履約期走到哪裡。 */
export interface TenderProgress {
  /** 履約期總共幾天、今天是第幾天（含頭尾，還沒開始為 0）。 */
  totalDays: number;
  elapsedDays: number;
  percent: number;
}

/** 時間軸上的一點。 */
export interface TimelinePoint extends TenderMilestone {
  /** 在軸上的位置，0～100。 */
  position: number;
  /** 標籤中心的位置，0～100；日期太近時往旁邊挪開，用線連回原本的點。 */
  labelPosition: number;
  /** 標籤放第幾排（0 起）；一排放不下時才會有第二排。 */
  lane: number;
  /** 離今天幾天；負的是已經過了。 */
  daysFromToday: number;
}

export interface TenderTimeline {
  /** 依日期舊到新。 */
  points: TimelinePoint[];
  laneCount: number;
  /** 今天的位置；離這個年度太遠、畫進來會把其他日期擠在一起時為 null。 */
  todayPosition: number | null;
  /** 履約期間那一段；起訖缺一個就是 null。 */
  period: { from: number; to: number } | null;
}
