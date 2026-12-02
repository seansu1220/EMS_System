/**
 * 解鎖修改紀錄（v1.56.0，使用者 2026-11-03 指定）：每月初匯出解鎖過、已結案的案件改了什麼。
 *
 * v1.60.0 起是兩階段的**第二階段**（使用者 2026-12-01 指定）：
 *   第一階段＝網頁直接下載未結案清單（雲端工單就有，不含病患資料，用來催分隊結案）；
 *   第二階段＝這份，只列**已結案**的，使用者依修改內容決定哪些要附佐證資料、哪些不用。
 *
 * v1.61.0 起（使用者 2026-12-02 指定）：
 *   - 要填的「需附佐證資料」「審核備註」接在**「已結案-修改內容」分頁的最後兩欄**（看著詳細修改內容直接填），
 *     不再另開「佐證審核」分頁
 *   - 改成**審核批次**（見 `revisionBatch.mjs`）：每一件第一次列進哪一批就記在追蹤清單，
 *     之後匯出別批不會再出現（避免重複要求分隊附佐證）
 * v1.62.0 起（使用者 2026-12-02 補充）：期間依**使用者申請解鎖的時間**分；
 *   這段期間申請、後來才結案的，**還是列在這一批**（同一批再匯出一次就補進來），不跑到下一批
 *
 * 報表兩個分頁：
 *   1. 摘要：這一批、已結案、這次新列進來幾件、還沒結案幾件（這份不列）、
 *      怎麼審核、審核進度（Excel 公式即時算）、各批紀錄
 *   2. 已結案-修改內容：每一件改了哪裡（**原內容 → 修改後的內容**，一處一列；
 *      v1.59.0 起再加「改了哪裡」逐字差異），最後兩欄填審核結果；同一件的案件欄與審核欄上下合併成一格
 *
 * 同一批重新匯出（例如未結案的後來結案了）時，先讀上次的總表，把已填的「需附佐證資料」「審核備註」
 * 依 TEMSIS＋解鎖時間對回新的一份，免得重新匯出就把審核結果蓋掉。上次的總表讀不到（壞掉）就不產出。
 *
 * 期間以**申請時間**（雲端工單的 `requestedAt`，本機時區；本機手動解鎖用解鎖時間）判斷，起訖日都含。
 * 結案前又解鎖一次的（`superseded`）不列，以最後一次解鎖為準，免得同一件出現兩次。
 *
 * 修改內容是拿本機存著的「解鎖前備份」與「結案後」兩份 PDF 重新比對出來的（同 `revisionCheck.mjs`），
 * 所以**不必登入救護系統**；申請事由不在追蹤清單裡，從雲端工單補讀（讀不到就註明）。
 *
 * 輸出（v1.57.0，使用者 2026-11-03：要用資料夾分類，看總表時才好對照原表）：每一批一個資料夾
 *   `捷徑/確認同仁修改救護紀錄表/{起日}至{迄日}/`（2026-12-02 起；以前在 `out/internal/解鎖修改紀錄/`，
 *   由 `outputMigration.mjs` 搬過來——使用者要捷徑和產出放在同一個資料夾）
 *     解鎖修改紀錄_{起日}至{迄日}.xlsx   ← 總表；第一欄「編號」點下去就開那一件的原表資料夾
 *     已結案/{編號}_{TEMSIS}/解鎖前.pdf、結案後.pdf、差異說明.txt
 * 原表是從 `解鎖前後比對/` 複製過來的，整個資料夾搬走或交給別人看時，連結照樣點得開。
 *
 * ⚠ 個資：修改內容含病患姓名、身分證等**完整內容**，因此只寫在本機（已 gitignore），
 *   **不上雲**（使用者選定只做電腦端完整版）；終端機一律只印末 4 碼與件數，
 *   回寫網頁的也只有檔名（只含日期）、批次名稱（只含日期）與件數。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { PATHS, UNLOCK } from './config.mjs';
import { buildCustomRange } from './dateRange.mjs';
import { buildListSheet } from './ekgLists.mjs';
import { log } from './logger.mjs';
import { assertMigrated, migrateLegacyOutputs } from './outputMigration.mjs';
import {
  batchName,
  countNewlyListed,
  fillRequestTimes,
  markReviewBatch,
  requestIdsMissingTime,
  selectBatchEntries,
  summarizeBatches,
  withReviewBatch,
} from './revisionBatch.mjs';
import { readLocalSheetItems, syncCloud } from './revisionCheck.mjs';
import { loadTracker, localDateKey } from './revisionTrack.mjs';
import { TRACKER_FILE, organizeRevisionFiles, revisionFilePath } from './revisionFiles.mjs';
import { checkActionText, describeChanges } from './sheetDiff.mjs';
import { describeTextDiff, diffText } from './textDiff.mjs';
import { maskCode } from './sheetFields.mjs';
import {
  fetchRequestDetails,
  fetchRevisionReportRequest,
  markRevisionReportRunning,
  saveRevisionReportResult,
} from './unlockQueue.mjs';

/** 要使用者填的兩欄（重新匯出時靠這兩個欄名把上次填的讀回來）。 */
export const EVIDENCE_COLUMN = '需附佐證資料';
export const REVIEW_NOTE_COLUMN = '審核備註';

/** 案件層級的欄：同一件改了好幾處時上下合併成一格。 */
const CASE_COLUMNS = ['編號', 'TEMSIS', '案件日期', '出勤車輛', '分隊', '申請時間', '解鎖時間', '申請事由'];
/** 一處修改一列的欄。 */
const DETAIL_COLUMNS = ['項次', '欄位', '原內容', '修改後內容', '改了哪裡'];
/** 審核欄（v1.61.0，使用者 2026-12-02：在詳細修改內容後面填）：跟案件欄一樣同一件合併成一格。 */
const DECISION_COLUMNS = [EVIDENCE_COLUMN, REVIEW_NOTE_COLUMN];

/**
 * 「已結案-修改內容」分頁的欄位（順序即輸出順序）：案件欄 → 每一處修改 → 最後兩欄填審核結果。
 * 解鎖時間是審核結果對回同一件的鍵（同一件解鎖兩次要分得開），一定要有。
 */
export const CHANGE_COLUMNS = [...CASE_COLUMNS, ...DETAIL_COLUMNS, ...DECISION_COLUMNS];

/** 編號欄的超連結樣式（跟 Excel 內建的超連結一樣藍色底線）。 */
const LINK_FONT = { color: { argb: 'FF0563C1' }, underline: true };

/** 第 1 列是大標、第 2 列是欄名，資料從第 3 列開始（`buildListSheet` 的版面）。 */
const HEADER_ROW = 2;
const FIRST_DATA_ROW = 3;

/**
 * @typedef {Object} RequestDetail 雲端工單上補讀的申請資料
 * @property {string} reason 申請事由
 * @property {string} requestedByName 申請人
 * @property {string} [requestedAt] 申請時間（ISO；讀不到為空字串）
 */

/**
 * @typedef {Object} ReviewDecision 使用者在審核欄填的（重新匯出時保留）
 * @property {string} evidence 需附佐證資料（需附／不需附／空白）
 * @property {string} note 審核備註
 */

/**
 * @typedef {Object} ChangeRow 修改內容的一列
 * @property {string} field 欄位（判斷不出時寫明）
 * @property {string} before 原內容
 * @property {string} after 修改後內容
 * @property {string} detail 改了哪裡（逐字差異，v1.59.0）；勾選框、短到一眼看得出的寫空字串
 */

/**
 * @typedef {Object} ClosedCase 已結案的一件
 * @property {import('./revisionTrack.mjs').RevisionEntry} entry
 * @property {ChangeRow[]|null} rows 修改內容；讀不到本機檔案時為 null
 * @property {string|null} error 讀不到本機檔案的原因
 */

/**
 * @typedef {Object} BatchInfo 這一批的批次資訊（摘要用）
 * @property {number} kept 從上次總表保留下來的審核結果件數
 * @property {number} added 這次新列進這一批的件數
 * @property {import('./revisionBatch.mjs').BatchCount[]} batches 各批列了幾件（含這一批）
 */

/**
 * @typedef {Object} ReportResult 回寫網頁用（**不含病患資料**）
 * @property {string} fileName 總表檔名（只含期間；放在同名期間資料夾裡）
 * @property {string} filePath 總表完整路徑（只在本機用）
 * @property {number} openCount 這段期間申請、還沒結案的件數（這份不列，只回報件數；清單在網頁第一階段下載）
 * @property {number} closedCount 這一批列的已結案件數
 * @property {number} changedCount 其中有改動的件數
 * @property {number} addedCount 其中這次才新列進這一批的件數（v1.61.0）
 */

/** ISO 時間 → 本機時區的「YYYY-MM-DD HH:mm」；空值回傳空字串。 */
export function formatLocalDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value) => String(value).padStart(2, '0');
  return `${localDateKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 第幾件的編號（純函式）：補零到至少 2 位，件數破百就補到 3 位，資料夾才排得整齊。
 * @param {number} index 從 0 起算
 * @param {number} total 這一組總件數
 * @returns {string}
 */
export function caseNumber(index, total) {
  return String(index + 1).padStart(Math.max(2, String(total).length), '0');
}

/**
 * 這一件的原表資料夾，相對於總表所在的期間資料夾（純函式）：`已結案/01_{TEMSIS}`。
 * @param {string} group `UNLOCK.revision.monthlyReport.caseFolders` 的 open 或 closed
 * @param {string} number
 * @param {string} temsis
 * @returns {string}
 */
export function caseFolderPath(group, number, temsis) {
  return `${group}/${number}_${String(temsis).replace(/[^0-9A-Za-z]/g, '')}`;
}

/** 一格太長就截斷（Excel 一格有上限，PDF 有時整頁擠在一行）。 */
function clipCell(text, maxLength) {
  return text.length > maxLength ? `${text.slice(0, maxLength)}…（後面省略）` : text;
}

/**
 * 「改了哪裡」那一格（純函式，v1.59.0）：逐字差異一處一行，整段改寫、太長各一句；不必說明時空白。
 * 用完整內容比（不是截斷過的那一格），原內容太長被截掉時，後面改的地方照樣列得出來。
 *
 * @param {string} beforeText
 * @param {string} afterText
 * @param {import('./textDiff.mjs').TextDiffConfig} textDiffConfig
 * @param {number} maxLength 一格最多幾個字
 * @returns {string}
 */
function describeDetail(beforeText, afterText, textDiffConfig, maxLength) {
  const result = diffText(beforeText, afterText, textDiffConfig);
  const sentences = describeTextDiff(result, textDiffConfig);
  const text = result.kind === 'edits' ? sentences.map((sentence) => `‧ ${sentence}`).join('\n') : sentences[0] ?? '';
  return clipCell(text, maxLength);
}

/**
 * 一處不同 → 報表上的列（純函式）。
 *
 * 判斷得出欄位（`inline`）而且有逐欄的改前改後時，一個欄位一列，最好讀；
 * 否則整段原文照列，欄位寫「附近」或「未能判斷欄位」，交給人判斷。
 * 填值的列另外寫「改了哪裡」（逐字差異）；勾選框不寫（改的是勾沒勾）。
 *
 * @param {import('./sheetDiff.mjs').SheetChange} change
 * @param {number} maxLength 一格最多幾個字
 * @param {import('./textDiff.mjs').TextDiffConfig} [textDiffConfig] 預設 `UNLOCK.revision.textDiff`
 * @returns {ChangeRow[]}
 */
export function toChangeRows(change, maxLength, textDiffConfig = UNLOCK.revision.textDiff) {
  const joined = (parts) => parts.filter(Boolean).join(' ').trim();
  const show = (parts) => clipCell(joined(parts), maxLength) || '（空白）';
  if (change.kind === 'checkbox') {
    // 區塊（非創傷、生命徵象（送醫途中）意識狀況…）判斷得出就寫在前面；看得出有沒有勾就寫「已勾選／未勾選」。
    const block = change.fields.length > 0 ? `${change.fields.join('、')}：` : '';
    const option = change.option ? `「${change.option}」` : '（認不出是哪一項）';
    const state = (checked, raw) => (checked === true ? '已勾選' : checked === false ? '未勾選' : show(raw));
    return [{
      field: `${block}${checkActionText(change.checkAction)}${option}`,
      before: state(change.checkedBefore, change.before),
      after: state(change.checkedAfter, change.after),
      detail: '',
    }];
  }
  if (change.fieldSource === 'inline' && change.segments.length > 0) {
    return change.segments.map((segment) => ({
      field: segment.label,
      before: show([segment.before]),
      after: show([segment.after]),
      detail: describeDetail(segment.before, segment.after, textDiffConfig, maxLength),
    }));
  }
  const field = change.fieldSource === 'unknown' || change.fields.length === 0
    ? '未能判斷欄位'
    : `${change.fields.join('、')}${change.fieldSource === 'nearby' ? '（附近）' : ''}`;
  return [{
    field,
    before: show(change.before),
    after: show(change.after),
    detail: describeDetail(joined(change.before), joined(change.after), textDiffConfig, maxLength),
  }];
}

/** 申請人與事由（純函式）：線上工單從雲端補讀，本機手動解鎖的沒有事由。 */
function describeRequest(entry, details) {
  if (!entry.requestId) return { requestedByName: '（本機手動解鎖）', reason: '（本機手動解鎖，沒有線上申請事由）' };
  if (!details) return { requestedByName: '', reason: '（沒連上雲端，讀不到事由）' };
  return details.get(entry.requestId) ?? { requestedByName: '', reason: '（雲端讀不到這張工單）' };
}

/**
 * 審核結果對回同一件的鍵（純函式）：TEMSIS＋解鎖時間（`YYYY-MM-DD HH:mm`）。
 * 只用 TEMSIS 不夠——同一件結案後又解鎖一次、兩次都在同一批時會有兩件，審核結果要各自保留。
 *
 * @param {string} temsis
 * @param {string} unlockedText 報表上「解鎖時間」那一格的字
 * @returns {string}
 */
export function decisionKey(temsis, unlockedText) {
  return `${String(temsis).trim()}|${String(unlockedText).trim()}`;
}

/**
 * 這次有幾件對回了上次填的審核結果（純函式）。
 * @param {ClosedCase[]} closed
 * @param {Map<string, ReviewDecision>} decisions
 * @returns {number}
 */
export function countKeptDecisions(closed, decisions) {
  return closed.filter(({ entry }) => decisions.has(decisionKey(entry.temsis, formatLocalDateTime(entry.unlockedAt)))).length;
}

/**
 * 儲存格顯示的字（超連結、格式化文字都取看得到的那段）；空的回傳空字串。
 * 合併的儲存格讀第一格（ExcelJS 讀空白合併格的 `text` 會丟錯）。
 */
function cellText(cell) {
  const target = cell?.isMerged ? cell.master : cell;
  if (target?.value === null || target?.value === undefined) return '';
  return String(target.text ?? '').trim();
}

/**
 * 從一個分頁讀回審核結果，放進 `decisions`（找不到要的欄就不讀）。
 * 合併的儲存格每一列讀到的都是同一件的值，同一個鍵寫幾次都一樣。
 *
 * @param {ExcelJS.Worksheet} sheet
 * @param {Map<string, ReviewDecision>} decisions
 */
function readDecisionsFromSheet(sheet, decisions) {
  const columnOf = new Map();
  sheet.getRow(HEADER_ROW).eachCell((cell, column) => columnOf.set(cellText(cell), column));
  const [temsisColumn, unlockedColumn] = [columnOf.get('TEMSIS'), columnOf.get('解鎖時間')];
  const [evidenceColumn, noteColumn] = [columnOf.get(EVIDENCE_COLUMN), columnOf.get(REVIEW_NOTE_COLUMN)];
  if (!temsisColumn || !unlockedColumn || !evidenceColumn || !noteColumn) return;
  for (let rowNumber = FIRST_DATA_ROW; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const temsis = cellText(row.getCell(temsisColumn));
    const evidence = cellText(row.getCell(evidenceColumn));
    const note = cellText(row.getCell(noteColumn));
    if (!temsis || (!evidence && !note)) continue;
    decisions.set(decisionKey(temsis, cellText(row.getCell(unlockedColumn))), { evidence, note });
  }
}

/**
 * 從上次匯出的總表讀回使用者填的審核結果（純函式，只讀傳進來的活頁簿）。
 *
 * 靠分頁名稱與欄名找，不靠欄位位置。v1.61.0 起填在「已結案-修改內容」最後兩欄；
 * v1.60.0 的總表填在另一頁「佐證審核」，一樣讀得回來；更舊的沒有審核欄，回傳空的。兩欄都空白的不記。
 *
 * @param {ExcelJS.Workbook} workbook
 * @returns {Map<string, ReviewDecision>}
 */
export function extractDecisions(workbook) {
  const { review } = UNLOCK.revision.monthlyReport;
  const decisions = new Map();
  for (const sheetName of [...review.legacySheetNames, review.sheetName]) {
    const sheet = workbook.getWorksheet(sheetName);
    if (sheet) readDecisionsFromSheet(sheet, decisions);
  }
  return decisions;
}

/** 一件的修改明細（項次～改了哪裡）：沒改動、讀不到檔案也寫一列說明。 */
function detailCells(rows, error) {
  if (!rows) return [['', '（讀不到本機的紀錄表檔案，無法列出）', error ?? '', '', '']];
  if (rows.length === 0) return [['', '（解鎖後沒有改動任何內容）', '', '', '']];
  return rows.map((row, index) => [index + 1, row.field, row.before, row.after, row.detail ?? '']);
}

/**
 * 已結案-修改內容分頁的資料列（純函式）：每一件至少一列，欄位順序同 `CHANGE_COLUMNS`。
 * 案件欄與審核欄每一列都寫同一件的值（之後上下合併成一格）；上次填的審核結果依 TEMSIS＋解鎖時間對回來。
 *
 * @param {ClosedCase[]} closed
 * @param {Map<string, RequestDetail>|null} [details] 雲端補讀的申請事由
 * @param {Map<string, ReviewDecision>} [decisions] 上次匯出同一批時填的
 */
export function buildChangeRows(closed, details = null, decisions = new Map()) {
  return closed.flatMap(({ entry, rows, error }, index) => {
    const unlockedText = formatLocalDateTime(entry.unlockedAt);
    const decision = decisions.get(decisionKey(entry.temsis, unlockedText));
    const caseCells = [
      caseNumber(index, closed.length), entry.temsis, entry.caseDate ?? '', entry.vehicle ?? '', entry.squad ?? '',
      formatLocalDateTime(entry.requestedAt), unlockedText, describeRequest(entry, details).reason,
    ];
    // 沒填過的留真的空白（null，不是空字串）。
    const decisionCells = [decision?.evidence || null, decision?.note || null];
    return detailCells(rows, error).map((detail) => [...caseCells, ...detail, ...decisionCells]);
  });
}

/** 摘要上「審核進度」那一列的項目名稱（之後換成 Excel 公式，填了就即時更新）。 */
const PROGRESS_LABEL = '審核進度';

/** 各批紀錄（純函式）：一批一行，這一批註明。 */
function describeBatches(batches, currentName) {
  if (batches.length === 0) return '（還沒有）';
  return batches.map(({ name, count }) => `${name}：${count} 件${name === currentName ? '（這一批）' : ''}`).join('\n');
}

/**
 * 摘要分頁的資料列（純函式）。
 * @param {{start: string, end: string}} range
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} open 這段期間申請、還沒結案的（這份不列，只寫件數）
 * @param {ClosedCase[]} closed
 * @param {BatchInfo} [batchInfo]
 */
export function buildSummaryRows(range, open, closed, batchInfo = { kept: 0, added: closed.length, batches: [] }) {
  const changed = closed.filter((item) => item.rows === null || item.rows.length > 0).length;
  const { review } = UNLOCK.revision.monthlyReport;
  const options = `「${review.evidenceOptions.required}／${review.evidenceOptions.notRequired}」`;
  return [
    ['這一批', `${range.start} ~ ${range.end} 申請解鎖的（依申請時間，起訖日都含；本機手動解鎖沒有申請時間，依解鎖時間）`],
    ['已結案（這份列的）', `${closed.length} 件（有改動 ${changed} 件、沒有改動 ${closed.length - changed} 件）`],
    ['這次新列進來', `${batchInfo.added} 件`
      + (batchInfo.added < closed.length ? `（其餘 ${closed.length - batchInfo.added} 件之前匯出這一批時就列過了）` : '')],
    ['還沒結案（這份不列）', `${open.length} 件：結案後再匯出這一批（同樣的起訖日）就會補進來；`
      + '清單請到網頁「解鎖工單 → 比對與匯出」第一階段下載'],
    ['怎麼審核', `在「${review.sheetName}」分頁看每一件的原內容 → 修改後（點編號開原表），`
      + `最後兩欄「${EVIDENCE_COLUMN}」用下拉選${options}，需要時寫「${REVIEW_NOTE_COLUMN}」`],
    [PROGRESS_LABEL, ''],
    ['不會重複', '每一件依申請時間只屬於一批；列進這一批的，匯出別批不會再出現（兩次選的期間重疊也一樣）；'
      + '同一件結案後又申請解鎖修改，是新的一次，依新的申請時間列'],
    ['重新匯出', `同一批（同樣的起訖日）再匯出一次時，已填的「${EVIDENCE_COLUMN}」「${REVIEW_NOTE_COLUMN}」會保留，`
      + `後來才結案的會補進來（兩欄空白的就是還沒審的）；匯出前請先存檔並關掉這份 Excel。這次保留了 ${batchInfo.kept} 件`],
    ['各批紀錄', describeBatches(batchInfo.batches, batchName(range))],
    ['說明', '結案前又解鎖一次的，以最後一次解鎖為準；11/3 13:40 以前送出的申請不追蹤，不會出現在這裡'],
    ['原表', '每一件的原表放在這份總表旁邊的「已結案」資料夾，資料夾名稱開頭就是編號；點「編號」可直接開啟'],
    ['⚠ 個資', '本檔含病患資料，只供救護科內部核對，請勿外傳'],
  ];
}

/**
 * 「審核進度」的 Excel 公式（純函式）：數修改內容分頁審核欄裡「需附」「不需附」各幾件，其餘算還沒填。
 * 合併的儲存格只有第一格有值，所以數到的是件數。
 *
 * @param {string} columnLetter 「需附佐證資料」那一欄的欄名字母
 * @param {number} lastRow 最後一列資料
 * @param {number} caseCount 件數
 * @returns {string} 不含開頭的 `=`
 */
export function progressFormula(columnLetter, lastRow, caseCount) {
  const { review } = UNLOCK.revision.monthlyReport;
  const { required, notRequired } = review.evidenceOptions;
  const range = `'${review.sheetName}'!$${columnLetter}$${FIRST_DATA_ROW}:$${columnLetter}$${lastRow}`;
  const count = (option) => `COUNTIF(${range},"${option}")`;
  return `"${required} "&${count(required)}&" 件、${notRequired} "&${count(notRequired)}&" 件、還沒填 "`
    + `&(${caseCount}-${count(required)}-${count(notRequired)})&" 件"`;
}

/** 「審核進度」公式第一次打開前的顯示值（依目前已填的算）。 */
function progressText(closed, decisions) {
  const { required, notRequired } = UNLOCK.revision.monthlyReport.review.evidenceOptions;
  const evidences = closed.map(({ entry }) => decisions.get(decisionKey(entry.temsis, formatLocalDateTime(entry.unlockedAt)))?.evidence);
  const requiredCount = evidences.filter((value) => value === required).length;
  const notRequiredCount = evidences.filter((value) => value === notRequired).length;
  return `${required} ${requiredCount} 件、${notRequired} ${notRequiredCount} 件、還沒填 ${closed.length - requiredCount - notRequiredCount} 件`;
}

/**
 * 重新比對一件已結案的（讀本機的兩份 PDF）。讀不到檔案不丟例外，回傳原因。
 * @param {import('./revisionTrack.mjs').RevisionEntry} entry
 * @returns {Promise<ClosedCase>}
 */
async function loadClosedCase(entry) {
  const config = UNLOCK.revision;
  try {
    if (!entry.closedFile) throw new Error('追蹤清單沒有記錄結案後的檔案');
    const [beforeItems, afterItems] = await Promise.all([
      readLocalSheetItems(entry.backupFile),
      readLocalSheetItems(entry.closedFile),
    ]);
    const changes = describeChanges(beforeItems, afterItems, config);
    const rows = changes.flatMap((change) => toChangeRows(change, config.monthlyReport.maxCellLength));
    return { entry, rows, error: null };
  } catch (error) {
    log.warn(`　TEMSIS ${maskCode(entry.temsis)}：讀不到本機紀錄表，報表上會註明`);
    return { entry, rows: null, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * 把第一欄的編號變成超連結，點下去開這一件的原表資料夾（相對路徑，整個期間資料夾搬走也點得開）。
 * 第二欄是 TEMSIS（欄位順序是「編號、TEMSIS、…」）。
 *
 * @param {ExcelJS.Worksheet} sheet
 * @param {string} group
 */
function linkCaseNumbers(sheet, group) {
  // 第 1 列是大標、第 2 列是欄名，資料從第 3 列開始。
  for (let rowNumber = 3; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const number = String(row.getCell(1).value ?? '');
    const temsis = String(row.getCell(2).value ?? '');
    if (!number || !temsis) continue;
    row.getCell(1).value = { text: number, hyperlink: caseFolderPath(group, number, temsis) };
    row.getCell(1).font = LINK_FONT;
  }
}

/**
 * 每一件佔哪幾列（依第一欄編號分組；同一件的列一定相鄰，`buildChangeRows` 依件展開）。
 * @param {ExcelJS.Worksheet} sheet
 * @returns {{start: number, end: number}[]}
 */
function caseRowGroups(sheet) {
  const numberAt = (rowNumber) => {
    const value = sheet.getRow(rowNumber).getCell(1).value;
    return typeof value === 'object' && value ? value.text : String(value ?? '');
  };
  const groups = [];
  let start = FIRST_DATA_ROW;
  while (start <= sheet.rowCount) {
    let end = start;
    while (end + 1 <= sheet.rowCount && numberAt(end + 1) === numberAt(start)) end += 1;
    groups.push({ start, end });
    start = end + 1;
  }
  return groups;
}

/**
 * 同一件改了好幾處時，案件欄（編號～申請事由）與審核欄上下合併成一格（使用者 2026-11-03 指定），
 * 一眼看出哪幾列是同一件、審核結果一件填一格；欄位、原內容、修改後內容仍然一處一列。
 * 合併後篩選只認得第一列，所以這個分頁不開篩選（摘要的「審核進度」改用公式數）。
 *
 * @param {ExcelJS.Worksheet} sheet
 * @param {{start: number, end: number}[]} groups
 * @param {number[]} columns 要合併的欄號
 */
function mergeCaseCells(sheet, groups, columns) {
  for (const { start, end } of groups) {
    for (const column of columns) {
      if (end > start) sheet.mergeCells(start, column, end, column);
      const cell = sheet.getRow(start).getCell(column);
      cell.alignment = { ...cell.alignment, vertical: 'middle' };
    }
  }
}

/**
 * 審核欄的格式：欄名塗淡黃、「需附佐證資料」每一件一個下拉選單、選了「需附」塗淡紅、
 * 審核備註給個好填的寬度並自動換行。
 *
 * @param {ExcelJS.Worksheet} sheet
 * @param {{start: number, end: number}[]} groups
 */
function formatDecisionColumns(sheet, groups) {
  const { review } = UNLOCK.revision.monthlyReport;
  const columnNumber = (name) => CHANGE_COLUMNS.indexOf(name) + 1;
  const evidenceColumn = columnNumber(EVIDENCE_COLUMN);
  for (const name of DECISION_COLUMNS) {
    sheet.getRow(HEADER_ROW).getCell(columnNumber(name)).fill = {
      type: 'pattern', pattern: 'solid', fgColor: { argb: review.inputHeaderFill },
    };
  }
  // 審核備註一開始是空的，依內容算會只有欄名那麼寬。
  sheet.getColumn(columnNumber(REVIEW_NOTE_COLUMN)).width = review.noteColumnWidth;
  const options = [review.evidenceOptions.required, review.evidenceOptions.notRequired];
  for (const { start } of groups) {
    sheet.getRow(start).getCell(evidenceColumn).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`"${options.join(',')}"`],
      showErrorMessage: true,
      errorTitle: '請用下拉選單',
      error: `只能選：${options.join('、')}`,
    };
  }
  if (groups.length === 0) return;
  const evidenceLetter = sheet.getColumn(evidenceColumn).letter;
  sheet.addConditionalFormatting({
    ref: `${evidenceLetter}${FIRST_DATA_ROW}:${evidenceLetter}${groups.at(-1).end}`,
    rules: [{
      type: 'expression',
      formulae: [`$${evidenceLetter}${FIRST_DATA_ROW}="${review.evidenceOptions.required}"`],
      style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: review.requiredFill } } },
    }],
  });
}

/**
 * 組出「已結案-修改內容」分頁（含審核欄）。
 * @param {ExcelJS.Workbook} workbook
 * @param {ClosedCase[]} closed
 * @param {Map<string, RequestDetail>|null} details
 * @param {Map<string, ReviewDecision>} decisions
 * @returns {{sheet: ExcelJS.Worksheet, lastRow: number}}
 */
function buildChangeSheet(workbook, closed, details, decisions) {
  const { caseFolders, review } = UNLOCK.revision.monthlyReport;
  const sheet = buildListSheet(
    workbook, review.sheetName,
    `已結案的修改內容（原內容 → 修改後的內容，${closed.length} 件）；最後兩欄填要不要附佐證資料`,
    CHANGE_COLUMNS, buildChangeRows(closed, details, decisions), { wideColumns: ['原內容', '修改後內容', '改了哪裡'] },
  );
  // 原內容可能很長、改了哪裡一處一行，開自動換行才看得到全部。
  for (const column of ['申請事由', '原內容', '修改後內容', '改了哪裡', REVIEW_NOTE_COLUMN]) {
    sheet.getColumn(CHANGE_COLUMNS.indexOf(column) + 1).alignment = { wrapText: true, vertical: 'top' };
  }
  // 往右捲到審核欄時，欄名與編號、TEMSIS 都留在畫面上。
  sheet.views = [{ state: 'frozen', xSplit: 2, ySplit: HEADER_ROW }];
  linkCaseNumbers(sheet, caseFolders.closed);
  const groups = caseRowGroups(sheet);
  formatDecisionColumns(sheet, groups);
  const mergedColumns = [...CASE_COLUMNS, ...DECISION_COLUMNS].map((name) => CHANGE_COLUMNS.indexOf(name) + 1);
  mergeCaseCells(sheet, groups, mergedColumns);
  return { sheet, lastRow: groups.at(-1)?.end ?? HEADER_ROW };
}

/**
 * 摘要的「審核進度」換成公式（打開 Excel 時重算，填了就跟著變）；沒有案件就寫明。
 * @param {ExcelJS.Worksheet} summarySheet
 * @param {ExcelJS.Worksheet} changeSheet
 * @param {number} lastRow 修改內容分頁最後一列資料
 * @param {ClosedCase[]} closed
 * @param {Map<string, ReviewDecision>} decisions
 */
function fillProgressFormula(summarySheet, changeSheet, lastRow, closed, decisions) {
  const row = summarySheet.getColumn(1).values.findIndex((value) => value === PROGRESS_LABEL);
  if (row < 0) return;
  const cell = summarySheet.getRow(row).getCell(2);
  if (closed.length === 0) {
    cell.value = '這一批沒有要審的案件';
    return;
  }
  const letter = changeSheet.getColumn(CHANGE_COLUMNS.indexOf(EVIDENCE_COLUMN) + 1).letter;
  cell.value = { formula: progressFormula(letter, lastRow, closed.length), result: progressText(closed, decisions) };
}

/**
 * 組出報表活頁簿（不寫檔）。
 * @param {{start: string, end: string}} range
 * @param {{open: import('./revisionTrack.mjs').RevisionEntry[], closed: ClosedCase[]}} cases
 *   open 只算件數寫進摘要（v1.60.0 起未結案清單在網頁第一階段下載）
 * @param {Map<string, RequestDetail>|null} details
 * @param {Map<string, ReviewDecision>} [decisions] 上次匯出同一批時填的審核結果
 * @param {Omit<BatchInfo, 'kept'>} [batch] 這次新列進來幾件、各批紀錄
 * @returns {ExcelJS.Workbook}
 */
export function buildRevisionReportWorkbook(
  range, cases, details, decisions = new Map(), batch = { added: cases.closed.length, batches: [] },
) {
  const workbook = new ExcelJS.Workbook();
  // 「審核進度」是公式：打開時重算一次，顯示的才是目前填的。
  workbook.calcProperties.fullCalcOnLoad = true;
  const batchInfo = { ...batch, kept: countKeptDecisions(cases.closed, decisions) };
  const summarySheet = buildListSheet(
    workbook, '摘要', `解鎖修改紀錄（${range.start} ~ ${range.end} 這一批）`, ['項目', '內容'],
    buildSummaryRows(range, cases.open, cases.closed, batchInfo),
  );
  // 各批紀錄一批一行，要開自動換行才看得到。
  summarySheet.getColumn(2).alignment = { wrapText: true, vertical: 'top' };
  const { sheet: changeSheet, lastRow } = buildChangeSheet(workbook, cases.closed, details, decisions);
  fillProgressFormula(summarySheet, changeSheet, lastRow, cases.closed, decisions);
  return workbook;
}

/**
 * 這一件已結案的要複製哪些原表（純函式）：解鎖前、結案後與差異說明，沒有的檔不列。
 * @param {import('./revisionTrack.mjs').RevisionEntry} entry
 * @returns {{source: string, name: string}[]} source＝相對 `解鎖前後比對/` 的路徑
 */
export function caseFilesToCopy(entry) {
  const { caseFiles } = UNLOCK.revision.monthlyReport;
  return [
    { source: entry.backupFile, name: caseFiles.backup },
    { source: entry.closedFile, name: caseFiles.closed },
    { source: entry.reportFile, name: caseFiles.report },
  ].filter((file) => file.source);
}

/**
 * 把已結案的原表複製到期間資料夾的「已結案」底下（每件一個資料夾，開頭是編號）。
 *
 * 先清掉上次匯出同一批留下的「已結案」資料夾：後來才結案的會插進來，編號跟著變，舊的留著會對不上。
 * 舊版（v1.59 以前）匯出的「未結案」資料夾也一併清掉——v1.60.0 起這份只列已結案，留著會被當成還有效。
 * 某個檔複製不了（例如本機已被刪掉）只記件數，不擋整份報表。
 *
 * @param {string} outputDir 期間資料夾
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} closed
 * @returns {Promise<number>} 複製不了的檔數
 */
async function exportCaseFiles(outputDir, closed) {
  const { caseFolders } = UNLOCK.revision.monthlyReport;
  await fs.rm(path.join(outputDir, caseFolders.open), { recursive: true, force: true });
  await fs.rm(path.join(outputDir, caseFolders.closed), { recursive: true, force: true });
  let missing = 0;
  for (const [index, entry] of closed.entries()) {
    const relative = caseFolderPath(caseFolders.closed, caseNumber(index, closed.length), entry.temsis);
    const caseDir = path.join(outputDir, ...relative.split('/'));
    await fs.mkdir(caseDir, { recursive: true });
    for (const file of caseFilesToCopy(entry)) {
      await fs.copyFile(revisionFilePath(file.source), path.join(caseDir, file.name)).catch(() => {
        missing += 1;
      });
    }
  }
  return missing;
}

/**
 * 讀回上次匯出同一批時填的審核結果（「需附佐證資料」「審核備註」）。
 *
 * 沒有上次的總表就回傳空的；**有檔案卻讀不到就丟例外、不產出**——
 * 照樣產出的話會用空白的審核欄把使用者填好的蓋掉。
 *
 * @param {string} filePath 這次要寫的總表路徑（同一批＝同一個檔）
 * @returns {Promise<Map<string, ReviewDecision>>}
 */
async function readPreviousDecisions(filePath) {
  try {
    await fs.access(filePath);
  } catch {
    return new Map();
  }
  try {
    const previous = new ExcelJS.Workbook();
    await previous.xlsx.readFile(filePath);
    return extractDecisions(previous);
  } catch (error) {
    throw new Error(
      `讀不到上次的總表，為免蓋掉已填的審核結果，這次先不產出（revisionMonthly.readPreviousDecisions）：`
      + `${error instanceof Error ? error.message : error}`,
    );
  }
}

/**
 * 把這一批記進追蹤清單，並把批次寫上雲端工單（網頁靠它顯示審到哪裡）。
 * 雲端寫不上只提醒（下次比對時會補寫）；追蹤清單寫不進去才丟例外——不記的話下一批會重複列。
 *
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} closed
 * @param {string} name 批次名稱
 * @param {import('./unlockQueue.mjs').QueueSession|null} queue
 */
async function recordBatch(closed, name, queue) {
  await markReviewBatch(TRACKER_FILE, closed, name);
  try {
    await syncCloud(queue);
  } catch (error) {
    log.warn(`批次寫回網頁失敗，下次比對時會補寫（revisionMonthly.recordBatch）：${error instanceof Error ? error.message : error}`);
  }
}

/**
 * 追蹤清單還沒記申請時間的線上工單，從雲端補讀並記進清單（v1.62.0：批次依申請時間分）。
 * 連不上雲端、工單被刪掉的，這次先用解鎖時間判斷並提醒；補讀到的記下來，下次不必再讀。
 *
 * @param {import('./revisionTrack.mjs').Tracker} tracker
 * @param {import('./unlockQueue.mjs').QueueSession|null} queue
 * @returns {Promise<import('./revisionTrack.mjs').Tracker>}
 */
async function ensureRequestTimes(tracker, queue) {
  const missing = requestIdsMissingTime(tracker.entries);
  if (missing.length === 0) return tracker;
  const fetched = queue ? await fetchRequestDetails(queue, missing) : new Map();
  const times = new Map([...fetched].filter(([, detail]) => detail.requestedAt).map(([id, detail]) => [id, detail.requestedAt]));
  const updated = times.size > 0 ? await fillRequestTimes(TRACKER_FILE, times) : tracker;
  const stillMissing = requestIdsMissingTime(updated.entries).length;
  if (times.size > 0) log.info(`從網頁工單補記了 ${times.size} 件的申請時間`);
  if (stillMissing > 0) {
    log.warn(`有 ${stillMissing} 件讀不到申請時間（${queue ? '雲端讀不到這張工單' : '沒連上雲端'}），這次先用解鎖時間判斷是哪一批`);
  }
  return updated;
}

/** 匯出完的訊息：保留幾件、對不回的、找不到的原表、新列進幾件。 */
function logReportOutcome({ kept, decisionCount, missing, added, name }) {
  const config = UNLOCK.revision.monthlyReport;
  if (added > 0) log.info(`這次新列進「${name}」這一批 ${added} 件；之後匯出別批不會再出現`);
  if (kept > 0) log.info(`上次填的審核結果保留了 ${kept} 件`);
  if (decisionCount > kept) {
    // 正常不會發生（同一批、已比對的那一筆不會再變）；追蹤清單被手動改過才可能。舊檔已被覆寫，只能提醒去核對。
    log.warn(`上次填的審核結果有 ${decisionCount - kept} 件對不回這次的案件（TEMSIS 或解鎖時間對不上），請到「${config.review.sheetName}」分頁核對`);
  }
  if (missing > 0) log.warn(`有 ${missing} 個原表檔在本機找不到，沒有複製到資料夾`);
  log.info('（含病患資料，只供救護科內部核對，請勿外傳）');
}

/**
 * 產出一批解鎖修改紀錄並寫檔（總表＋原表資料夾），再把這一批記進追蹤清單。
 *
 * @param {{start: string, end: string}} range
 * @param {{queue?: import('./unlockQueue.mjs').QueueSession|null}} [options] 連得上雲端才補得到申請事由與申請時間、寫得上批次
 * @returns {Promise<ReportResult>}
 * @throws 追蹤清單讀不到或寫不進去、檔案寫不進去（例如正被 Excel 開著）時
 */
export async function writeRevisionReport(range, options = {}) {
  const config = UNLOCK.revision.monthlyReport;
  // 舊位置（out/internal/解鎖修改紀錄/）的先搬過來：上次填的審核結果要從那份讀回來，搬不成就不產出。
  // 監看（unlock-watch、值班監看）也走這裡，所以不能只靠 index.mjs 開頭那一次。
  assertMigrated(await migrateLegacyOutputs({ features: ['revisionReport'] }), ['revisionReport']);
  await organizeRevisionFiles();
  const queue = options.queue ?? null;
  const tracker = await ensureRequestTimes(await loadTracker(TRACKER_FILE), queue);
  const { open, closed } = selectBatchEntries(tracker.entries, range);
  const name = batchName(range);
  const added = countNewlyListed(closed);
  log.step(`解鎖修改紀錄（第二階段，只列已結案）：${range.start} ~ ${range.end} 申請的這一批`
    + `（已結案 ${closed.length} 件，其中這次新列進 ${added} 件；`
    + `還沒結案 ${open.length} 件不列，結案後再匯出這一批就補進來）`);

  const fileName = `${config.fileNamePrefix}_${name}.xlsx`;
  const outputDir = path.join(PATHS.revisionReportDir, name);
  const filePath = path.join(outputDir, fileName);
  // 先讀上次填的審核結果，再做其他事：讀不到就整個不產出，不會白跑一輪比對。
  const decisions = await readPreviousDecisions(filePath);

  const requestIds = closed.map((entry) => entry.requestId).filter(Boolean);
  const details = queue ? await fetchRequestDetails(queue, requestIds) : null;
  const closedCases = [];
  for (const entry of closed) closedCases.push(await loadClosedCase(entry));
  // 各批紀錄要含這一批記上之後的樣子（還沒寫進清單，先在記憶體算）。
  const batches = summarizeBatches(withReviewBatch(tracker, closed, name, new Date()).entries);

  try {
    await fs.mkdir(outputDir, { recursive: true });
    // 先寫總表：被 Excel 開著時在這裡就停，不會先把上次的原表資料夾清掉，也不會記批次。
    const workbook = buildRevisionReportWorkbook(range, { open, closed: closedCases }, details, decisions, { added, batches });
    await workbook.xlsx.writeFile(filePath);
  } catch (error) {
    if (error?.code === 'EBUSY' || error?.code === 'EPERM') {
      throw new Error(`${fileName} 正被其他程式開啟（通常是 Excel），無法覆寫。請關閉後再匯出一次。`);
    }
    throw new Error(`解鎖修改紀錄寫不進本機（revisionMonthly.writeRevisionReport）：${error instanceof Error ? error.message : error}`);
  }
  const missing = await exportCaseFiles(outputDir, closed).catch((error) => {
    throw new Error(`原表資料夾整理失敗（revisionMonthly.exportCaseFiles）：${error instanceof Error ? error.message : error}`);
  });
  await recordBatch(closed, name, queue);
  log.ok(`已產出：${path.relative(process.cwd(), outputDir)}（總表＋已結案原表資料夾）`);
  logReportOutcome({ kept: countKeptDecisions(closedCases, decisions), decisionCount: decisions.size, missing, added, name });
  const changedCount = closedCases.filter((item) => item.rows === null || item.rows.length > 0).length;
  return { fileName, filePath, openCount: open.length, closedCount: closed.length, changedCount, addedCount: added };
}

/**
 * 網頁上管理員按了「匯出」就產出一份（監看每一輪呼叫；**絕不丟例外**）。
 *
 * 不需要登入救護系統（只讀本機檔案＋雲端工單）。回寫網頁的只有檔名、件數，
 * 失敗時也只寫固定說法——錯誤原文可能含檔名裡的 TEMSIS，不上雲。
 *
 * @param {import('./unlockQueue.mjs').QueueSession} queue
 * @returns {Promise<boolean>} 這一輪有沒有處理請求
 */
export async function handleRevisionReportRequest(queue) {
  const request = await fetchRevisionReportRequest(queue);
  if (!request) return false;
  log.step('管理員在網頁上要求匯出解鎖修改紀錄');
  await markRevisionReportRunning(queue, request.requestedAt);
  try {
    const range = buildCustomRange(request.rangeStart, request.rangeEnd);
    const result = await writeRevisionReport(range, { queue });
    await saveRevisionReportResult(queue, { ok: true, ...result, errorMessage: null });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.warn(`解鎖修改紀錄沒有產出：${message}`);
    const busy = message.includes('正被其他程式開啟');
    const notMigrated = message.includes('outputMigration.assertMigrated');
    let errorMessage = '產出失敗，原因請看救護科電腦的監看視窗';
    if (busy) errorMessage = '同一批的報表正被 Excel 開著，請在救護科電腦關掉後再匯出一次';
    else if (notMigrated) errorMessage = '舊位置的報表搬不進新資料夾（可能正被 Excel 開著），請在救護科電腦關掉後再匯出一次';
    await saveRevisionReportResult(queue, { ok: false, errorMessage });
  }
  return true;
}
