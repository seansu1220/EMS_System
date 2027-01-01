/**
 * 鎖定後自動產出未結案清單（v1.70.0，使用者 2027-01-01 指定）。
 *
 * 每月 1 日中午 12 點自動鎖定上個月之後，監看程式先到救護系統確認一輪結案，
 * 再把「上個月申請解鎖、到現在還沒結案」的直接產成 Excel，不必有人去網頁按「立即比對」再下載。
 *
 * - 篩選口徑、欄位與檔名跟網頁「下載未結案清單」一致（`src/lib/openRevisionLogic.ts`），兩邊改一邊就要改兩邊；
 *   這裡多一個「各分隊件數」分頁（哪一隊幾件、是誰申請的），催結案時直接看得到要找誰
 * - 已改成測試案件的另外放「測試案件」分頁，不算未結案（v1.71.1）
 * - 一個月只產一次，做過哪個月記在 `PATHS.openListStateFile`；12 點時監看沒開或掉線，之後開啟／重新登入時補產
 * - 已經有同名的檔案（例如自己先從網頁下載、寫過註記）**不覆蓋**，另存一份帶時間的
 *
 * 清單取自雲端工單，不含病患資料；終端機只印件數與分隊。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { PATHS, UNLOCK } from './config.mjs';
import { getMonthRange } from './dateRange.mjs';
import { buildListSheet } from './ekgLists.mjs';
import { log } from './logger.mjs';
import { localDateKey } from './revisionTrack.mjs';
import { autoLockedThroughMonth, fetchOpenRevisionRequests } from './unlockQueue.mjs';

/**
 * @typedef {Object} OpenRevisionRequest 還沒結案的雲端工單（只留清單要用的欄位）
 * @property {string} temsis
 * @property {string} squad 派遣分隊；讀不到為空字串
 * @property {string} applicant 申請人姓名；舊工單沒填時為帳號名稱
 * @property {string} reason
 * @property {string} requestedAt 申請時間（ISO）
 * @property {string} unlockedAt 解鎖時間（ISO）
 * @property {string} lastCheckedAt 最近一次確認結案狀態的時間（ISO）；沒確認過為空字串
 * @property {string} lookup 最近一次怎麼找到、或為什麼找不到（`revisionLookup.LookupResult`）；舊資料為空字串
 * @property {string} checkNote 確認結案時寫下的備註；沒有為空字串
 * @property {string} state `waiting`／`expired`／`gaveUp`／`missing`
 */

/** 欄位（順序即輸出順序）：與網頁 `OPEN_REVISION_COLUMNS` 相同。 */
export const OPEN_LIST_COLUMNS = ['編號', 'TEMSIS', '分隊', '申請人', '申請時間', '解鎖時間', '申請事由', '備註'];
const SQUAD_COLUMNS = ['分隊', '未結案件數', '申請人'];
const UNKNOWN_SQUAD = '分隊不明';
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (value) => String(value).padStart(2, '0');

/** ISO → 本機時間 `YYYY-MM-DD HH:mm`；空字串或不合法回傳空字串。 */
function formatDateTime(iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '';
  return `${localDateKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 現在該產哪個月的清單（純函式）；不必產回傳 null。
 *
 * 超過 `catchUpDays` 天就不補：否則程式第一次上線（或久沒開）時會去產早就處理完的月份。
 *
 * @param {Date} now
 * @param {string|null} lastDoneMonth 已經產過的最後一個月（`YYYY-MM`）
 * @param {number} [catchUpDays]
 * @param {{utcOffsetHours: number, hour: number}} [rule] 每月自動鎖定的時間
 * @returns {string|null} `YYYY-MM`
 */
export function dueListMonth(
  now,
  lastDoneMonth,
  catchUpDays = UNLOCK.revision.openList.catchUpDays,
  rule = UNLOCK.lock.autoLock,
) {
  const month = autoLockedThroughMonth(now, rule);
  if (lastDoneMonth !== null && month <= lastDoneMonth) return null;
  const [year, monthNumber] = month.split('-').map(Number);
  // `Date.UTC` 的月份從 0 起算，所以 monthNumber 剛好是「下個月」＝鎖定那一天所在的月份。
  const lockedAtMs = Date.UTC(year, monthNumber, 1, rule.hour - rule.utcOffsetHours);
  return now.getTime() - lockedAtMs <= catchUpDays * DAY_MS ? month : null;
}

/**
 * 挑出這段期間申請的，依申請時間由早到晚排（純函式；期間口徑同網頁：本機時區、起訖日都含）。
 *
 * @param {OpenRevisionRequest[]} requests
 * @param {{start: string, end: string}} range
 * @returns {OpenRevisionRequest[]}
 */
export function selectOpenListCases(requests, range) {
  return requests
    .filter((request) => {
      const requestedAt = new Date(request.requestedAt);
      if (!request.requestedAt || Number.isNaN(requestedAt.getTime())) return false;
      const day = localDateKey(requestedAt);
      return day >= range.start && day <= range.end;
    })
    .sort((left, right) => Date.parse(left.requestedAt) - Date.parse(right.requestedAt));
}

/** 查了但不知道結案了沒的幾種結果。 */
const UNCONFIRMED_LOOKUPS = ['empty', 'unknown', 'failed'];

/** 還在等結案、但鎖定後這一輪沒有確認成功（查詢失敗等）：可能其實已經結案，不能當成確定沒結案。 */
function isUnconfirmed(item, checkStartedAt) {
  return item.state === 'waiting'
    && (UNCONFIRMED_LOOKUPS.includes(item.lookup) || !item.lastCheckedAt || Date.parse(item.lastCheckedAt) < checkStartedAt.getTime());
}

/** 備註欄（除了最後一種，說法同網頁 `openRevisionNote`）。 */
function describeNote(item, checkStartedAt) {
  if (item.checkNote) return item.checkNote;
  if (item.state === 'testCase') return `${formatDateTime(item.lastCheckedAt)} 確認，目前是測試案件`;
  if (item.state === 'expired') return '解鎖太久沒結案，已停止追蹤';
  if (item.state === 'gaveUp') return '比對一直失敗，請到系統核對';
  if (item.state === 'missing') return '系統查不到這張紀錄表（可能已刪除），請到系統確認';
  if (!item.lastCheckedAt) return '剛解鎖，還沒輪到確認，請到系統看有沒有結案';
  if (!isUnconfirmed(item, checkStartedAt)) return '';
  return `鎖定後沒查成（上次查是 ${formatDateTime(item.lastCheckedAt)}），請到系統看有沒有結案`;
}

/**
 * 主清單的資料列（純函式），欄位順序同 {@link OPEN_LIST_COLUMNS}。
 *
 * @param {OpenRevisionRequest[]} cases
 * @param {Date} checkStartedAt 鎖定後那一輪確認的開始時間
 * @returns {string[][]}
 */
export function buildOpenListRows(cases, checkStartedAt) {
  const width = Math.max(2, String(cases.length).length);
  return cases.map((item, index) => [
    String(index + 1).padStart(width, '0'), item.temsis, item.squad, item.applicant, formatDateTime(item.requestedAt),
    formatDateTime(item.unlockedAt), item.reason, describeNote(item, checkStartedAt),
  ]);
}

/**
 * 各分隊幾件、是誰申請的（純函式），件數多的排前面。
 *
 * @param {OpenRevisionRequest[]} cases
 * @returns {[string, number, string][]}
 */
export function buildSquadRows(cases) {
  const squads = new Map();
  for (const item of cases) {
    const name = item.squad || UNKNOWN_SQUAD;
    const squad = squads.get(name) ?? { count: 0, applicants: new Set() };
    squad.count += 1;
    if (item.applicant) squad.applicants.add(item.applicant);
    squads.set(name, squad);
  }
  return [...squads.entries()]
    .map(([name, squad]) => [name, squad.count, [...squad.applicants].join('、')])
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'zh-Hant'));
}

/** 加一張案件清單分頁（欄位同 {@link OPEN_LIST_COLUMNS}，開篩選、凍結標題）。 */
function addCaseSheet(workbook, sheetName, title, cases, checkStartedAt) {
  const rows = buildOpenListRows(cases, checkStartedAt);
  const sheet = buildListSheet(workbook, sheetName, title, OPEN_LIST_COLUMNS, rows, { wideColumns: ['申請事由', '備註'] });
  sheet.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2 + rows.length, column: OPEN_LIST_COLUMNS.length } };
  sheet.views = [{ state: 'frozen', ySplit: 2 }];
}

/** 建立活頁簿：未結案、測試案件、各分隊件數（只算未結案）三個分頁。 */
function buildWorkbook(cases, testCases, range, checkStartedAt) {
  const { sheetName, testSheetName, squadSheetName } = UNLOCK.revision.openList;
  const workbook = new ExcelJS.Workbook();
  const title = `解鎖後未結案（${range.start} ~ ${range.end} 申請的，依申請時間；共 ${cases.length} 件）`
    + `　${formatDateTime(checkStartedAt.toISOString())} 鎖定後確認`;
  addCaseSheet(workbook, sheetName, title, cases, checkStartedAt);
  addCaseSheet(
    workbook, testSheetName, `已改成測試案件，不算未結案（${range.start} ~ ${range.end} 申請的；共 ${testCases.length} 件）`,
    testCases, checkStartedAt,
  );
  buildListSheet(workbook, squadSheetName, '各分隊未結案件數', SQUAD_COLUMNS, buildSquadRows(cases), { wideColumns: ['申請人'] });
  return workbook;
}

/**
 * 決定存檔位置：檔名同網頁下載的；已經有同名的就加上時間另存，不覆蓋。
 *
 * @param {string} outputDir
 * @param {{start: string, end: string}} range
 * @param {Date} now
 * @returns {Promise<string>}
 */
async function pickFilePath(outputDir, range, now) {
  const baseName = `${UNLOCK.revision.openList.fileNamePrefix}_${range.start}至${range.end}`;
  const plain = path.join(outputDir, `${baseName}.xlsx`);
  const exists = await fs.access(plain).then(() => true, () => false);
  if (!exists) return plain;
  const stamp = `${localDateKey(now).replaceAll('-', '')}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return path.join(outputDir, `${baseName}_${stamp}.xlsx`);
}

/**
 * 產出某個月的未結案清單。
 *
 * @param {OpenRevisionRequest[]} requests 雲端上所有還沒結案、與已改成測試案件的工單
 * @param {string} month `YYYY-MM`
 * @param {Date} checkStartedAt 鎖定後那一輪確認的開始時間
 * @param {{outputDir?: string, now?: Date}} [options]
 * @returns {Promise<{filePath: string, count: number, testCount: number, unconfirmed: number, squadRows: [string, number, string][]}>}
 */
export async function writeOpenRevisionList(requests, month, checkStartedAt, options = {}) {
  const outputDir = options.outputDir ?? PATHS.revisionReportDir;
  const [year, monthNumber] = month.split('-').map(Number);
  const range = getMonthRange(year, monthNumber);
  const { testStates } = UNLOCK.revision.openList;
  const inRange = selectOpenListCases(requests, range);
  const cases = inRange.filter((item) => !testStates.includes(item.state));
  const testCases = inRange.filter((item) => testStates.includes(item.state));
  try {
    await fs.mkdir(outputDir, { recursive: true });
    const filePath = await pickFilePath(outputDir, range, options.now ?? new Date());
    await buildWorkbook(cases, testCases, range, checkStartedAt).xlsx.writeFile(filePath);
    return {
      filePath,
      count: cases.length,
      testCount: testCases.length,
      unconfirmed: cases.filter((item) => isUnconfirmed(item, checkStartedAt)).length,
      squadRows: buildSquadRows(cases),
    };
  } catch (error) {
    throw new Error(`未結案清單寫不進本機（openRevisionList.writeOpenRevisionList）：${error instanceof Error ? error.message : error}`);
  }
}

/** 讀「產過哪個月」；檔案不存在＝還沒產過。壞掉時只提醒（最多多產一份，不會覆蓋舊檔）。 */
async function readLastDoneMonth(stateFile) {
  try {
    const state = JSON.parse(await fs.readFile(stateFile, 'utf8'));
    return /^\d{4}-\d{2}$/.test(state.lastMonth) ? state.lastMonth : null;
  } catch (error) {
    if (error?.code !== 'ENOENT') log.warn(`未結案清單的紀錄檔讀不到，當作還沒產過（openRevisionList）：${error.message}`);
    return null;
  }
}

/** 在終端機回報結果（只印件數與分隊）。 */
function reportOutcome(result) {
  log.ok(`未結案清單已產出：${path.relative(process.cwd(), result.filePath)}`);
  if (result.testCount > 0) log.info(`另有 ${result.testCount} 件已改成測試案件，列在「測試案件」分頁，不算未結案。`);
  if (result.count === 0) {
    log.ok('上個月申請解鎖的都已經結案。');
    return;
  }
  log.warn(`還沒結案 ${result.count} 件：${result.squadRows.map(([squad, count]) => `${squad} ${count}`).join('、')}`);
  if (result.unconfirmed > 0) log.warn(`其中 ${result.unconfirmed} 件這次沒確認到，清單的備註欄有註明，請到系統核對。`);
}

/**
 * 「每月鎖定後產一份」的工作，給常駐監看用。
 *
 * 用法：確認結案**之前**先問 `dueMonth()`，有值的話確認完再呼叫 `run()`——
 * 順序反過來，就可能拿 12 點以前的確認結果去產鎖定後的清單。
 * `run()` **絕不丟例外**；失敗時隔 `retryMs` 才再試，免得每一輪都重查一次救護系統。
 *
 * @param {{now?: () => Date, stateFile?: string, fetchRequests?: Function, write?: Function}} [deps]
 * @returns {{dueMonth: () => Promise<string|null>,
 *   run: (queue: import('./unlockQueue.mjs').QueueSession, month: string, checkStartedAt: Date) => Promise<boolean>}}
 */
export function createMonthlyOpenList(deps = {}) {
  const now = deps.now ?? (() => new Date());
  const stateFile = deps.stateFile ?? PATHS.openListStateFile;
  const fetchRequests = deps.fetchRequests ?? fetchOpenRevisionRequests;
  const write = deps.write ?? writeOpenRevisionList;
  /** undefined＝還沒讀過紀錄檔。 */
  let lastDoneMonth;
  let retryAtMs = 0;

  return {
    async dueMonth() {
      if (now().getTime() < retryAtMs) return null;
      if (lastDoneMonth === undefined) lastDoneMonth = await readLastDoneMonth(stateFile);
      return dueListMonth(now(), lastDoneMonth);
    },
    async run(queue, month, checkStartedAt) {
      log.step(`${month} 已自動鎖定，產出未結案清單`);
      try {
        const { states, testStates } = UNLOCK.revision.openList;
        const result = await write(await fetchRequests(queue, [...states, ...testStates]), month, checkStartedAt);
        lastDoneMonth = month;
        reportOutcome(result);
      } catch (error) {
        const { retryMs } = UNLOCK.revision.openList;
        retryAtMs = now().getTime() + retryMs;
        log.warn(`未結案清單沒有產出，${retryMs / 60000} 分鐘後再試：${error instanceof Error ? error.message : error}`);
        return false;
      }
      await fs.mkdir(path.dirname(stateFile), { recursive: true })
        .then(() => fs.writeFile(stateFile, `${JSON.stringify({ lastMonth: month, finishedAt: now().toISOString() }, null, 2)}\n`, 'utf8'))
        .catch((error) => log.warn(`未結案清單的紀錄檔寫不進去，重開監看後會再產一份（openRevisionList）：${error.message}`));
      return true;
    },
  };
}
