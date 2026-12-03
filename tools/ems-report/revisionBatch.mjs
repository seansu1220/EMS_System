/**
 * 解鎖修改紀錄的**審核批次**（v1.61.0，使用者 2026-12-02 指定；v1.62.0 改成依申請時間）。
 *
 * 使用者每個月初做一次第二階段（決定哪些要附佐證資料），要求：
 *   - 這次篩選過的，下一次**不要再出現**（避免重複要求分隊提供佐證資料）
 *   - 要看得出「到底輸出到哪裡了」
 *   - v1.62.0（使用者 2026-12-02 補充）：期間依**使用者申請解鎖的時間**分，比較好分別；
 *     11 月申請、12 月才結案的，**還是列在 11 月那批**（重新匯出 11 月就補進來），不跑到下一批
 *
 * 做法：每一件依申請時間只屬於一個期間；第一次列進某一批報表時，在追蹤清單記下批次名稱（`reviewBatch`）。
 * 某一批（起日～迄日）要列的已結案＝申請日在起訖日之間（含），而且
 *   (a) 還沒列進任何一批，或 (b) 本來就是這一批的（同一批重新匯出，內容不變、只會多）。
 * 已列進別批的不列——兩次選的期間重疊時也不會重複。
 *
 * 申請時間是雲端工單的 `requestedAt`：追蹤清單原本沒存，匯出時從雲端補讀並記進清單（`withRequestTimes`）。
 * 本機手動解鎖沒有工單，申請時間就用解鎖時間。
 * 同一件結案後又申請解鎖修改，是新的一筆追蹤（新的申請時間），依新的申請時間列。
 *
 * 這一支只有 `markReviewBatch`、`fillRequestTimes` 碰檔案，其餘都是純函式。
 */
import { loadTracker, localDateKey, saveTracker } from './revisionTrack.mjs';

/**
 * 算未結案的追蹤狀態（`expired`、`gaveUp` 目前不會出現，見 TOOLS_SPEC 2.13，出現時照樣算）。
 * `missing`（v1.65.0，系統查不到這張紀錄表、可能已刪除）也算：沒比對到就是還沒了結，留在清單上讓人確認。
 */
export const OPEN_STATES = ['waiting', 'expired', 'gaveUp', 'missing'];

/**
 * @typedef {Object} BatchSelection 某一批要列的案件
 * @property {import('./revisionTrack.mjs').RevisionEntry[]} closed 要列的已結案（依申請時間排）
 * @property {import('./revisionTrack.mjs').RevisionEntry[]} open 這段期間申請、還沒結案的（只算件數；結案後再匯出這一批就補進來）
 */

/**
 * @typedef {Object} BatchCount 一批列了幾件（摘要的「各批紀錄」用）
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

/**
 * 申請時間（純函式）：線上工單的申請時間；本機手動解鎖、或還沒從雲端補讀到的，用解鎖時間。
 * @param {import('./revisionTrack.mjs').RevisionEntry} entry
 * @returns {string} ISO；都沒有回傳空字串
 */
export function applicationTime(entry) {
  return entry.requestedAt || entry.unlockedAt || '';
}

/** 申請日（本機時區的 `YYYY-MM-DD`）；沒有時間回傳 null。 */
function applicationDay(entry) {
  const iso = applicationTime(entry);
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : localDateKey(date);
}

/**
 * 挑出某一批要列的案件（純函式）：申請日在起訖日之間（含），依申請時間排。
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
      const day = applicationDay(entry);
      return day !== null && day >= range.start && day <= range.end;
    })
    .sort((left, right) => applicationTime(left).localeCompare(applicationTime(right)));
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

/**
 * 哪幾張線上工單的申請時間，追蹤清單還沒記（純函式）：要從雲端補讀。
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} entries
 * @returns {string[]} 工單文件 ID（不重複）
 */
export function requestIdsMissingTime(entries) {
  return [...new Set(entries.filter((entry) => entry.requestId && !entry.requestedAt).map((entry) => entry.requestId))];
}

/**
 * 把從雲端補讀到的申請時間記進清單（純函式，回傳新的清單）；已經有的不動。
 * @param {import('./revisionTrack.mjs').Tracker} tracker
 * @param {Map<string, string>} times 工單文件 ID → 申請時間（ISO）
 * @returns {import('./revisionTrack.mjs').Tracker}
 */
export function withRequestTimes(tracker, times) {
  return {
    ...tracker,
    entries: tracker.entries.map((entry) => (entry.requestId && !entry.requestedAt && times.get(entry.requestId)
      ? { ...entry, requestedAt: times.get(entry.requestId) }
      : entry)),
  };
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
 * 讀 → 改 → 寫一次完成（用最新的清單，不蓋掉監看剛寫的）。
 * @param {string} filePath
 * @param {(tracker: import('./revisionTrack.mjs').Tracker) => import('./revisionTrack.mjs').Tracker} change
 * @param {string} where 錯誤訊息的發生位置
 * @param {string} what 錯誤訊息寫「什麼記不進去」
 */
async function updateTracker(filePath, change, where, what) {
  try {
    const updated = change(await loadTracker(filePath));
    await saveTracker(filePath, updated);
    return updated;
  } catch (error) {
    throw new Error(`${what}記不進追蹤清單（${where}）：${error instanceof Error ? error.message : error}`);
  }
}

/**
 * 把這一批列到的記進追蹤清單並存檔。
 *
 * @param {string} filePath 追蹤清單
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} listed
 * @param {string} name 批次名稱
 * @param {Date} [now]
 * @returns {Promise<import('./revisionTrack.mjs').Tracker>} 存檔後的清單
 * @throws 讀不到或寫不進追蹤清單時（訊息註明發生位置）
 */
export function markReviewBatch(filePath, listed, name, now = new Date()) {
  return updateTracker(
    filePath, (tracker) => withReviewBatch(tracker, listed, name, now), 'revisionBatch.markReviewBatch', '審核批次',
  );
}

/**
 * 把從雲端補讀到的申請時間記進追蹤清單並存檔。
 *
 * @param {string} filePath 追蹤清單
 * @param {Map<string, string>} times 工單文件 ID → 申請時間（ISO）
 * @returns {Promise<import('./revisionTrack.mjs').Tracker>} 存檔後的清單
 * @throws 讀不到或寫不進追蹤清單時（訊息註明發生位置）
 */
export function fillRequestTimes(filePath, times) {
  return updateTracker(filePath, (tracker) => withRequestTimes(tracker, times), 'revisionBatch.fillRequestTimes', '申請時間');
}
