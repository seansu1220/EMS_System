/** 標案的設定（配置驅動）：固定的重大日期、上限、時間軸與提醒門檻。 */

/** 每個標案都會列出來的日期。ID 存進資料庫，不要改；start 與 end 用來畫履約期間。 */
export const TENDER_MILESTONES = [
  { id: 'notice', name: '招標公告' },
  { id: 'award', name: '決標' },
  { id: 'start', name: '履約開始' },
  { id: 'end', name: '履約期限' },
] as const;

/** ⚠️ maxNameLength、maxYears 須與 `firebase/firestore.rules` 的 tenderShapeValid() 一致。 */
export const TENDER_LIMITS = {
  maxNameLength: 80,
  maxYears: 40,
  maxExtensionYears: 10,
  /** 年度選單往前、往後各列幾年。 */
  yearsBack: 10,
  yearsAhead: 5,
} as const;

export const TENDER_TIMELINE = {
  /** 頭尾各留多少空白（%），標籤才不會貼邊。 */
  edgePercent: 4,
  /** 一個標籤占多寬（%）；兩點比這更近時把標籤挪開。 */
  labelPercent: 13,
  /** 今天離第一個或最後一個日期在幾天內，才把今天畫進來。 */
  todayMarginDays: 120,
} as const;

/** 核銷百分比落後履約時間多少（百分點）以上時提醒。 */
export const TENDER_LAG_PERCENT = 20;
/** 下一個日期在幾天內時，用醒目的顏色。 */
export const TENDER_SOON_DAYS = 30;

export const TENDER_COLORS = { spent: '#257de0', over: '#dc2626' } as const;
