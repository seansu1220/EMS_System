/**
 * 解鎖修改紀錄的**審核批次**（v1.61.0，使用者 2026-12-02 指定）。
 *
 * 使用者每個月初做一次第二階段（決定哪些要附佐證資料），要求：
 *   - 這次篩選過的，下一次**不要再出現**（避免重複要求分隊提供佐證資料）
 *   - 但這次還沒結案、之後才結案的（例如 11 月解鎖、12 月才結案），下一次**要列進來**
 *   - 要看得出「到底輸出到哪裡了」
 *
 * 做法：每一件第一次被列進某一批的第二階段報表時，就在追蹤清單記下批次名稱（`reviewBatch`）。
 * 某一批（起日～迄日）要列的已結案＝解鎖時間在迄日（含）以前，而且
 *   (a) 還沒列進任何一批，或 (b) 本來就是這一批的（同一批重新匯出，內容不變、只會多）。
 * 起日以前解鎖的就是「之前留下的」：上一批匯出時還沒結案，這一批才補列。
 *
 * 同一件結案後又被解鎖修改，是新的一筆追蹤（新的解鎖時間），照樣會列進下一批——那是新的修改。
 *
 * 這一支只有 `markReviewBatch` 碰檔案，其餘都是純函式。
 */
import { loadTracker, localDateKey, saveTracker } from './revisionTrack.mjs';

/** 算未結案的追蹤狀態（`expired`、`gaveUp` 目前不會出現，見 TOOLS_SPEC 2.13，出現時照樣算）。 */
export const OPEN_STATES = ['waiting', 'expired', 'gaveUp'];

/**
 * @typedef {Object} BatchSelection 某一批要列的案件
 * @property {import('./revisionTrack.mjs').RevisionEntry[]} closed 要列的已結案（依解鎖時間排）
 * @property {import('./revisionTrack.mjs').RevisionEntry[]} open 迄日（含）以前解鎖、還沒結案的（只算件數）
 */

/**
 * @typedef {Object} BatchCount 一批列了幾件（摘要與網頁的「審到哪裡」用）
 * @property {string} name 批次名稱（`{起日}至{迄日}`）
 * @property {number} count 件數
 */

/**
 * 批次名稱（純函式）：`{起日}至{迄日}`，跟報表的期間資料夾同名，一看就對得上。
 * @param {{start: string, end: string}} range
 * @returns {string}
 */
export function batchName(range) {
  return `${range.start}至${range.end}`;
}

/** 解鎖日（本機時區的 `YYYY-MM-DD`）；沒有解鎖時間回傳 null。 */
function unlockDay(entry) {
  if (!entry.unlockedAt) return null;
  const date = new Date(entry.unlockedAt);
  return Number.isNaN(date.getTime()) ? null : localDateKey(date);
}

/**
 * 這一件是不是「之前留下的」（純函式）：起日以前就解鎖，上一批匯出時還沒結案、這一批才補列。
 * @param {import('./revisionTrack.mjs').RevisionEntry} entry
 * @param {{start: string, end: string}} range
 * @returns {boolean}
 */
export function isCarriedOver(entry, range) {
  const day = unlockDay(entry);
  return day !== null && day < range.start;
}

/**
 * 挑出某一批要列的案件（純函式）。
 *
 * 結案前又解鎖一次的舊版（`superseded`）不列，以最後一次為準。
 * 已列進**別批**的不列——這就是「篩過的下一次不會再出現」。
 *
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} entries
 * @param {{start: string, end: string}} range
 * @returns {BatchSelection}
 */
export function selectBatchEntries(entries, range) {
  const name = batchName(range);
  const candidates = entries
    .filter((entry) => entry.state !== 'superseded')
    .filter((entry) => {
      const day = unlockDay(entry);
      return day !== null && day <= range.end;
    })
    .sort((left, right) => left.unlockedAt.localeCompare(right.unlockedAt));
  return {
    closed: candidates.filter((entry) => entry.state === 'compared' && (!entry.reviewBatch || entry.reviewBatch === name)),
    open: candidates.filter((entry) => OPEN_STATES.includes(entry.state)),
  };
}

/**
 * 這一批裡有幾件是這次才新列進來的（純函式）：還沒記批次的就是新的。
 * 同一批重新匯出時，摘要寫出來，使用者才知道要補看哪幾件。
 *
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} closed
 * @returns {number}
 */
export function countNewlyListed(closed) {
  return closed.filter((entry) => !entry.reviewBatch).length;
}

/** 同一筆追蹤的鍵（TEMSIS＋第幾版，跟 `updateTrackedEntry` 同一套）。 */
function entryKey(entry) {
  return `${entry.temsis}|${entry.version}`;
}

/**
 * 把這一批列到的、還沒記批次的記上批次（純函式，回傳新的清單）。
 *
 * 已經記過的不動（第一次列進哪一批就算哪一批）。線上工單的雲端欄位要跟著更新
 * （網頁靠它顯示「審到哪裡」），所以標成還沒同步，下次補寫雲端時一起寫上去。
 *
 * @param {import('./revisionTrack.mjs').Tracker} tracker
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} listed 這一批列到的
 * @param {string} name 批次名稱
 * @param {Date} now
 * @returns {import('./revisionTrack.mjs').Tracker}
 */
export function withReviewBatch(tracker, listed, name, now) {
  const keys = new Set(listed.map(entryKey));
  return {
    ...tracker,
    entries: tracker.entries.map((entry) => (keys.has(entryKey(entry)) && !entry.reviewBatch
      ? { ...entry, reviewBatch: name, reviewListedAt: now.toISOString(), cloudSynced: !entry.requestId }
      : entry)),
  };
}

/**
 * 各批列了幾件（純函式），依批次名稱（＝起日）排。只算已結案、沒被取代的。
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} entries
 * @returns {BatchCount[]}
 */
export function summarizeBatches(entries) {
  const counts = new Map();
  for (const entry of entries) {
    if (entry.state !== 'compared' || !entry.reviewBatch) continue;
    counts.set(entry.reviewBatch, (counts.get(entry.reviewBatch) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * 把這一批列到的記進追蹤清單並存檔（讀 → 改 → 寫一次完成，用最新的清單，不蓋掉監看剛寫的）。
 *
 * @param {string} filePath 追蹤清單
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} listed
 * @param {string} name 批次名稱
 * @param {Date} [now]
 * @returns {Promise<import('./revisionTrack.mjs').Tracker>} 存檔後的清單
 * @throws 讀不到或寫不進追蹤清單時（訊息註明發生位置）
 */
export async function markReviewBatch(filePath, listed, name, now = new Date()) {
  try {
    const updated = withReviewBatch(await loadTracker(filePath), listed, name, now);
    await saveTracker(filePath, updated);
    return updated;
  } catch (error) {
    throw new Error(`審核批次記不進追蹤清單（revisionBatch.markReviewBatch）：${error instanceof Error ? error.message : error}`);
  }
}
