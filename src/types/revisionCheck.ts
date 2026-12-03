/**
 * 管理員給救護科電腦監看程式的請求（**只有管理員能按**，使用者 2026-11-03 指定）。
 * 對應 Firestore `unlockControl/{請求種類}`，每種只有一份文件：
 * - `revisionCheck`（v1.37）：立即比對——確認解鎖過的案件結案了沒、結案就比對
 * - `revisionReport`（v1.38）：匯出解鎖修改紀錄——在救護科電腦產出一段期間的 Excel
 *
 * 管理員按按鈕 → 寫入請求時間；監看程式下一輪看到比上次處理過的還新的請求就去做，
 * 並把進度與件數寫回來（本機那一端見 `tools/ems-report/unlockQueue.mjs`）。
 */

/** 本機監看回寫的處理狀態；還沒處理過任何請求為空字串。 */
export type ControlStatus = 'running' | 'done' | 'failed' | '';

/** 兩種請求共同的欄位（時間一律轉成 ISO 字串，沒有值為空字串）。 */
export interface ControlBase {
  /** 最近一次按下的時間。 */
  requestedAt: string;
  /** 最近一次按下的人。 */
  requestedByName: string;
  /** 監看程式最近認領的是哪一次請求（等於某次的 requestedAt）。 */
  handledRequestAt: string;
  status: ControlStatus;
  /** 開始處理的時間。 */
  startedAt: string;
  /** 處理完成的時間；還在處理為空字串。 */
  finishedAt: string;
}

/** 「立即比對」請求文件。 */
export interface RevisionCheckControl extends ControlBase {
  /** 這一輪確認了幾件解鎖過的案件；還沒做完為 null。 */
  checkedCount: number | null;
  /** 其中幾件已結案並比對完成；還沒做完為 null。 */
  comparedCount: number | null;
}

/** 「匯出解鎖修改紀錄」請求文件（報表含病患資料，只存在救護科電腦，這裡只有檔名與件數）。 */
export interface RevisionReportControl extends ControlBase {
  /** 要匯出的期間（依解鎖時間，起訖日都含），`YYYY-MM-DD`。 */
  rangeStart: string;
  rangeEnd: string;
  /** 產出的檔名（只含期間）；還沒做完為空字串。 */
  fileName: string;
  openCount: number | null;
  closedCount: number | null;
  /** 已結案而且有改動的件數。 */
  changedCount: number | null;
  /** 這一批裡，這次匯出才新列進來的件數（v1.42）；舊版監看沒寫為 null。 */
  addedCount: number | null;
  /** 失敗時的說明（固定說法，不含病患資料）。 */
  errorMessage: string;
}

/** 日期區間（`YYYY-MM-DD`，起訖日都含）。 */
export interface DateRange {
  start: string;
  end: string;
}

/**
 * 第一階段「未結案清單」的一件（v1.41，使用者 2026-12-01 指定：先篩出還沒結案的匯出 Excel）。
 *
 * 全部取自雲端的解鎖工單（`unlockRequests`），**不含病患資料**，所以能在網頁直接下載；
 * 第二階段（已結案的修改內容）含病患資料，仍只在救護科電腦產出。
 * v1.42 起只留使用者要的欄（使用者 2026-12-02 給的格式：編號、TEMSIS、分隊、解鎖時間、申請事由、備註；
 * 期間改依申請時間後再加「申請時間」）。
 */
export interface OpenRevisionCase {
  temsis: string;
  /** 派遣分隊；讀不到為空字串。 */
  squad: string;
  /** 申請解鎖的時間（工單 `requestedAt`），ISO 字串；期間依它判斷。 */
  requestedAt: string;
  /** 解鎖（＝解鎖前備份）時間，ISO 字串。 */
  unlockedAt: string;
  /** 救護科電腦最近一次確認結案狀態的時間；還沒確認過為空字串。 */
  lastCheckedAt: string;
  reason: string;
  /**
   * 追蹤狀態：`waiting` 等結案；`expired`、`gaveUp` 目前不會出現（見 TOOLS_SPEC 2.13），出現時照樣列出；
   * `missing`＝系統查不到這張紀錄表（可能已刪除，v1.65.0），也列出來讓人確認。
   */
  state: 'waiting' | 'expired' | 'gaveUp' | 'missing';
}

/** 匯出過的一批（依申請時間的期間）目前的狀況（v1.42）。 */
export interface ReviewBatchProgress {
  /** 批次名稱 `{起日}至{迄日}`（＝救護科電腦上的期間資料夾名稱）。 */
  name: string;
  /** 期間（從批次名稱讀出；讀不出來為空字串）。 */
  start: string;
  end: string;
  /** 已列進這一批的件數。 */
  listed: number;
  /** 這段期間申請、已結案，但還沒列進來（再匯出這一批就會補進來）。 */
  pendingClosed: number;
  /** 這段期間申請、還沒結案。 */
  open: number;
}

/**
 * 第二階段審到哪裡（v1.42，使用者 2026-12-02：要看得出到底輸出到哪裡了）。
 * 依雲端工單上的 `revision.reviewBatch` 與申請時間算；不經網頁的本機手動解鎖沒有工單，不算在內。
 */
export interface ReviewProgress {
  /** 匯出過的各批，依批次名稱（＝起日）排。 */
  batches: ReviewBatchProgress[];
  /** 申請時間不在任何一批裡的（還沒匯出過的期間）。 */
  unexported: { closed: number; open: number };
}

/**
 * 畫面上要顯示的階段：
 * - idle：從沒按過
 * - waiting：按了，監看程式還沒接手
 * - running：監看程式處理中
 * - done：最近一次已經做完
 * - failed：最近一次失敗（只有匯出會有）
 */
export type ControlPhase = 'idle' | 'waiting' | 'running' | 'done' | 'failed';
