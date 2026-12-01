/**
 * 解鎖修改紀錄（v1.56.0，使用者 2026-11-03 指定）：每月初匯出一段期間內解鎖過的案件。
 *
 * v1.60.0 起是兩階段的**第二階段**（使用者 2026-12-01 指定）：
 *   第一階段＝網頁直接下載未結案清單（雲端工單就有，不含病患資料，用來催分隊結案）；
 *   第二階段＝這份，只列**已結案**的，使用者依修改內容決定哪些要附佐證資料、哪些不用。
 *
 * 報表三個分頁：
 *   1. 摘要：期間、解鎖件數、已結案（有改動／沒有改動）、未結案件數（這份不列，只寫件數）、怎麼審核
 *   2. 佐證審核：已結案一件一列——申請人、事由、修改處數、修改的欄位，
 *      加上使用者要填的「需附佐證資料」（下拉選單：需附／不需附）與「審核備註」，可篩選
 *   3. 已結案-修改內容：已結案的每一件改了哪裡（**原內容 → 修改後的內容**，一處一列；
 *      v1.59.0 起再加「改了哪裡」逐字差異，例如 `在「車禍後」後面：「左」改成「右」`）
 *
 * 同一期間重新匯出（例如未結案的後來結案了）時，先讀上次的總表，把已填的「需附佐證資料」「審核備註」
 * 依 TEMSIS＋解鎖時間對回新的一份，免得重新匯出就把審核結果蓋掉。上次的總表讀不到（壞掉）就不產出。
 *
 * 期間以**解鎖時間**（追蹤清單的 `unlockedAt`，本機時區）判斷，起訖日都含。
 * 結案前又解鎖一次的（`superseded`）不列，以最後一次解鎖為準，免得同一件出現兩次。
 *
 * 修改內容是拿本機存著的「解鎖前備份」與「結案後」兩份 PDF 重新比對出來的（同 `revisionCheck.mjs`），
 * 所以**不必登入救護系統**；申請事由不在追蹤清單裡，從雲端工單補讀（讀不到就註明）。
 *
 * 輸出（v1.57.0，使用者 2026-11-03：要用資料夾分類，看總表時才好對照原表）：每個期間一個資料夾
 *   `out/internal/解鎖修改紀錄/{起日}至{迄日}/`
 *     解鎖修改紀錄_{起日}至{迄日}.xlsx   ← 總表；第一欄「編號」點下去就開那一件的原表資料夾
 *     已結案/{編號}_{TEMSIS}/解鎖前.pdf、結案後.pdf、差異說明.txt
 * 原表是從 `解鎖前後比對/` 複製過來的，整個期間資料夾搬走或交給別人看時，連結照樣點得開。
 *
 * ⚠ 個資：修改內容含病患姓名、身分證等**完整內容**，因此只寫在 `out/internal/解鎖修改紀錄/`，
 *   **不上雲**（使用者選定只做電腦端完整版）；終端機一律只印末 4 碼與件數，
 *   回寫網頁的也只有檔名（只含日期）與件數。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { PATHS, UNLOCK } from './config.mjs';
import { buildCustomRange } from './dateRange.mjs';
import { buildListSheet } from './ekgLists.mjs';
import { log } from './logger.mjs';
import { readLocalSheetItems } from './revisionCheck.mjs';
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

/** 「佐證審核」分頁要使用者填的兩欄（重新匯出時靠這兩個欄名把上次填的讀回來）。 */
export const EVIDENCE_COLUMN = '需附佐證資料';
export const REVIEW_NOTE_COLUMN = '審核備註';

/**
 * 各分頁的欄位（順序即輸出順序）。
 * 佐證審核：要填的兩欄放在修改的欄位後面，看完修改內容順手就填；解鎖、比對時間是參考用，放最後。
 */
export const REVIEW_COLUMNS = [
  '編號', 'TEMSIS', '案件日期', '出勤車輛', '分隊', '申請人', '申請事由', '修改處數', '修改的欄位',
  EVIDENCE_COLUMN, REVIEW_NOTE_COLUMN, '解鎖時間', '比對時間',
];
export const CHANGE_COLUMNS = ['編號', 'TEMSIS', '案件日期', '出勤車輛', '項次', '欄位', '原內容', '修改後內容', '改了哪裡'];

/** 編號欄的超連結樣式（跟 Excel 內建的超連結一樣藍色底線）。 */
const LINK_FONT = { color: { argb: 'FF0563C1' }, underline: true };

/** 算未結案的追蹤狀態（`expired`、`gaveUp` 目前不會出現，見 TOOLS_SPEC 2.13，出現時照樣算進件數）。 */
const OPEN_STATES = ['waiting', 'expired', 'gaveUp'];

/** 第 1 列是大標、第 2 列是欄名，資料從第 3 列開始（`buildListSheet` 的版面）。 */
const HEADER_ROW = 2;
const FIRST_DATA_ROW = 3;

/**
 * @typedef {Object} RequestDetail 雲端工單上補讀的申請資料
 * @property {string} reason 申請事由
 * @property {string} requestedByName 申請人
 */

/**
 * @typedef {Object} ReviewDecision 使用者在「佐證審核」分頁填的（重新匯出時保留）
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
 * @typedef {Object} ReportResult 回寫網頁用（**不含病患資料**）
 * @property {string} fileName 總表檔名（只含期間；放在同名期間資料夾裡）
 * @property {string} filePath 總表完整路徑（只在本機用）
 * @property {number} openCount 未結案件數（這份不列，只回報件數；清單在網頁第一階段下載）
 * @property {number} closedCount 已結案件數
 * @property {number} changedCount 已結案而且有改動的件數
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
 * 挑出期間內解鎖的追蹤項目（純函式）：依解鎖時間（本機時區）判斷，起訖日都含；
 * 結案前又解鎖一次的舊版本不列；依解鎖時間排序。
 *
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} entries
 * @param {{start: string, end: string}} range `YYYY-MM-DD`
 * @returns {import('./revisionTrack.mjs').RevisionEntry[]}
 */
export function selectEntriesInRange(entries, range) {
  return entries
    .filter((entry) => entry.state !== 'superseded' && entry.unlockedAt)
    .filter((entry) => {
      const day = localDateKey(new Date(entry.unlockedAt));
      return day >= range.start && day <= range.end;
    })
    .sort((left, right) => left.unlockedAt.localeCompare(right.unlockedAt));
}

/**
 * 分成未結案與已結案（純函式）。
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} entries
 */
export function classifyEntries(entries) {
  return {
    open: entries.filter((entry) => OPEN_STATES.includes(entry.state)),
    closed: entries.filter((entry) => entry.state === 'compared'),
  };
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
 * 只用 TEMSIS 不夠——同一件結案後又解鎖一次、兩次都在期間內時會有兩列，審核結果要各自保留。
 *
 * @param {string} temsis
 * @param {string} unlockedText 報表上「解鎖時間」那一格的字
 * @returns {string}
 */
export function decisionKey(temsis, unlockedText) {
  return `${String(temsis).trim()}|${String(unlockedText).trim()}`;
}

/**
 * 「修改的欄位」那一格（純函式）：改到的欄位一行一個、重複的只列一次；沒改動、讀不到檔案寫明。
 * 完整的前後內容在「已結案-修改內容」分頁，這格只讓人一眼看出改了哪些地方。
 *
 * @param {ChangeRow[]|null} rows
 * @param {number} maxLength 一格最多幾個字
 * @returns {string}
 */
export function changedFieldsText(rows, maxLength) {
  if (!rows) return '（讀不到本機紀錄表，見「已結案-修改內容」分頁）';
  if (rows.length === 0) return '（解鎖後沒有改動任何內容）';
  return clipCell([...new Set(rows.map((row) => row.field))].join('\n'), maxLength);
}

/**
 * 佐證審核分頁的資料列（純函式）：已結案一件一列，上次填的審核結果依 TEMSIS＋解鎖時間對回來。
 *
 * @param {ClosedCase[]} closed
 * @param {Map<string, RequestDetail>|null} details
 * @param {Map<string, ReviewDecision>} [decisions] 上次匯出同一期間時填的
 * @param {number} [maxLength] 一格最多幾個字
 */
export function buildReviewRows(
  closed, details, decisions = new Map(), maxLength = UNLOCK.revision.monthlyReport.maxCellLength,
) {
  return closed.map(({ entry, rows }, index) => {
    const request = describeRequest(entry, details);
    const unlockedText = formatLocalDateTime(entry.unlockedAt);
    const decision = decisions.get(decisionKey(entry.temsis, unlockedText));
    return [
      caseNumber(index, closed.length), entry.temsis, entry.caseDate ?? '', entry.vehicle ?? '', entry.squad ?? '',
      request.requestedByName, request.reason, rows ? rows.length : (entry.changeCount ?? ''),
      // 沒填過的留真的空白（null，不是空字串），Excel 篩選「空格」才挑得到還沒審的。
      changedFieldsText(rows, maxLength), decision?.evidence || null, decision?.note || null,
      unlockedText, formatLocalDateTime(entry.comparedAt),
    ];
  });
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

/** 儲存格顯示的字（超連結、格式化文字都取看得到的那段）；空的回傳空字串。 */
function cellText(cell) {
  return String(cell?.text ?? '').trim();
}

/**
 * 從上次匯出的總表讀回使用者填的審核結果（純函式，只讀傳進來的活頁簿）。
 *
 * 靠分頁名稱與欄名找，不靠欄位位置：使用者在 Excel 裡排序、篩選過也對得回來。
 * 舊版（v1.59 以前）的總表沒有這個分頁，回傳空的。兩欄都空白的列不記。
 *
 * @param {ExcelJS.Workbook} workbook
 * @returns {Map<string, ReviewDecision>}
 */
export function extractDecisions(workbook) {
  const decisions = new Map();
  const sheet = workbook.getWorksheet(UNLOCK.revision.monthlyReport.review.sheetName);
  if (!sheet) return decisions;
  const columnOf = new Map();
  sheet.getRow(HEADER_ROW).eachCell((cell, column) => columnOf.set(cellText(cell), column));
  const [temsisColumn, unlockedColumn] = [columnOf.get('TEMSIS'), columnOf.get('解鎖時間')];
  const [evidenceColumn, noteColumn] = [columnOf.get(EVIDENCE_COLUMN), columnOf.get(REVIEW_NOTE_COLUMN)];
  if (!temsisColumn || !unlockedColumn || !evidenceColumn || !noteColumn) return decisions;
  for (let rowNumber = FIRST_DATA_ROW; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const temsis = cellText(row.getCell(temsisColumn));
    const evidence = cellText(row.getCell(evidenceColumn));
    const note = cellText(row.getCell(noteColumn));
    if (!temsis || (!evidence && !note)) continue;
    decisions.set(decisionKey(temsis, cellText(row.getCell(unlockedColumn))), { evidence, note });
  }
  return decisions;
}

/**
 * 已結案-修改內容分頁的資料列（純函式）：每一件至少一列，沒改動、讀不到檔案也寫明。
 * @param {ClosedCase[]} closed
 */
export function buildChangeRows(closed) {
  return closed.flatMap(({ entry, rows, error }, index) => {
    const head = [caseNumber(index, closed.length), entry.temsis, entry.caseDate ?? '', entry.vehicle ?? ''];
    if (!rows) return [[...head, '', '（讀不到本機的紀錄表檔案，無法列出）', error ?? '', '', '']];
    if (rows.length === 0) return [[...head, '', '（解鎖後沒有改動任何內容）', '', '', '']];
    return rows.map((row, index) => [...head, index + 1, row.field, row.before, row.after, row.detail ?? '']);
  });
}

/**
 * 摘要分頁的資料列（純函式）。
 * @param {{start: string, end: string}} range
 * @param {import('./revisionTrack.mjs').RevisionEntry[]} open 未結案（這份不列，只寫件數）
 * @param {ClosedCase[]} closed
 * @param {number} [keptCount] 從上次總表保留下來的審核結果件數
 */
export function buildSummaryRows(range, open, closed, keptCount = 0) {
  const changed = closed.filter((item) => item.rows === null || item.rows.length > 0).length;
  const { review } = UNLOCK.revision.monthlyReport;
  const options = `「${review.evidenceOptions.required}／${review.evidenceOptions.notRequired}」`;
  return [
    ['期間（依解鎖時間，含起訖日）', `${range.start} ~ ${range.end}`],
    ['解鎖件數', `${open.length + closed.length} 件`],
    ['已結案（這份列的）', `${closed.length} 件（有改動 ${changed} 件、沒有改動 ${closed.length - changed} 件）`],
    ['未結案（這份不列）', `${open.length} 件：清單請到網頁「解鎖工單 → 比對與匯出」第一階段下載；結案後再匯出一次這份就會列進來`],
    ['怎麼審核', `在「${review.sheetName}」分頁逐件看申請事由與修改的欄位（完整的原內容 → 修改後在「已結案-修改內容」分頁，點編號開原表），`
      + `「${EVIDENCE_COLUMN}」用下拉選${options}，需要時寫「${REVIEW_NOTE_COLUMN}」；用篩選挑出「${review.evidenceOptions.required}」的通知分隊`],
    ['重新匯出', `同一期間再匯出一次時，已填的「${EVIDENCE_COLUMN}」「${REVIEW_NOTE_COLUMN}」會保留（依 TEMSIS 與解鎖時間對回）；`
      + `匯出前請先存檔並關掉這份 Excel。這次保留了 ${keptCount} 件`],
    ['說明', '結案前又解鎖一次的，以最後一次解鎖為準；11/3 13:40 以前送出的申請不追蹤，不會出現在這裡'],
    ['原表', '每一件的原表放在這份總表旁邊的「已結案」資料夾，資料夾名稱開頭就是編號；各分頁點「編號」可直接開啟'],
    ['⚠ 個資', '本檔含病患資料，只供救護科內部核對，請勿外傳'],
  ];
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
 * 第二欄是 TEMSIS（各分頁的欄位順序都是「編號、TEMSIS、…」）。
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
 * 同一件改了好幾處時，前面重複的案件欄（編號～出勤車輛）上下合併成一格（使用者 2026-11-03 指定），
 * 一眼看出哪幾列是同一件；欄位、原內容、修改後內容仍然一處一列。
 * 合併後篩選只認得第一列，所以這個分頁不開篩選。
 *
 * @param {ExcelJS.Worksheet} sheet
 * @param {number} lastColumn 合併到第幾欄（含）
 */
function mergeCaseCells(sheet, lastColumn) {
  // 第 1 列是大標、第 2 列是欄名，資料從第 3 列開始；同一件的列一定相鄰（buildChangeRows 依件展開）。
  const numberAt = (rowNumber) => {
    const value = sheet.getRow(rowNumber).getCell(1).value;
    return typeof value === 'object' && value ? value.text : String(value ?? '');
  };
  let start = 3;
  while (start <= sheet.rowCount) {
    let end = start;
    while (end + 1 <= sheet.rowCount && numberAt(end + 1) === numberAt(start)) end += 1;
    for (let column = 1; column <= lastColumn; column += 1) {
      if (end > start) sheet.mergeCells(start, column, end, column);
      sheet.getRow(start).getCell(column).alignment = { vertical: 'middle' };
    }
    start = end + 1;
  }
}

/**
 * 佐證審核分頁的格式：要填的兩欄欄名塗淡黃、「需附佐證資料」給下拉選單、選了「需附」塗淡紅、
 * 長文字自動換行、欄名列開篩選（一件一列、沒有合併，篩選才正常）。
 *
 * @param {ExcelJS.Worksheet} sheet
 * @param {number} dataRowCount 資料列數
 */
function formatReviewSheet(sheet, dataRowCount) {
  const { review } = UNLOCK.revision.monthlyReport;
  const columnNumber = (name) => REVIEW_COLUMNS.indexOf(name) + 1;
  const evidenceColumn = columnNumber(EVIDENCE_COLUMN);
  const lastRow = FIRST_DATA_ROW + dataRowCount - 1;
  for (const name of [EVIDENCE_COLUMN, REVIEW_NOTE_COLUMN]) {
    sheet.getRow(HEADER_ROW).getCell(columnNumber(name)).fill = {
      type: 'pattern', pattern: 'solid', fgColor: { argb: review.inputHeaderFill },
    };
  }
  for (const name of ['申請事由', '修改的欄位', REVIEW_NOTE_COLUMN]) {
    sheet.getColumn(columnNumber(name)).alignment = { wrapText: true, vertical: 'top' };
  }
  // 審核備註一開始是空的，依內容算會只有欄名那麼寬，給個好填的寬度。
  sheet.getColumn(columnNumber(REVIEW_NOTE_COLUMN)).width = review.noteColumnWidth;
  // 往右、往下捲時，欄名與編號、TEMSIS 都留在畫面上。
  sheet.views = [{ state: 'frozen', xSplit: 2, ySplit: HEADER_ROW }];
  const options = [review.evidenceOptions.required, review.evidenceOptions.notRequired];
  for (let rowNumber = FIRST_DATA_ROW; rowNumber <= lastRow; rowNumber += 1) {
    sheet.getRow(rowNumber).getCell(evidenceColumn).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`"${options.join(',')}"`],
      showErrorMessage: true,
      errorTitle: '請用下拉選單',
      error: `只能選：${options.join('、')}`,
    };
  }
  if (dataRowCount === 0) return;
  const evidenceLetter = sheet.getColumn(evidenceColumn).letter;
  sheet.addConditionalFormatting({
    ref: `${evidenceLetter}${FIRST_DATA_ROW}:${evidenceLetter}${lastRow}`,
    rules: [{
      type: 'expression',
      formulae: [`$${evidenceLetter}${FIRST_DATA_ROW}="${review.evidenceOptions.required}"`],
      style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: review.requiredFill } } },
    }],
  });
  sheet.autoFilter = { from: { row: HEADER_ROW, column: 1 }, to: { row: HEADER_ROW, column: REVIEW_COLUMNS.length } };
}

/**
 * 組出報表活頁簿（不寫檔）。
 * @param {{start: string, end: string}} range
 * @param {{open: import('./revisionTrack.mjs').RevisionEntry[], closed: ClosedCase[]}} cases
 *   open 只算件數寫進摘要（v1.60.0 起未結案清單在網頁第一階段下載）
 * @param {Map<string, RequestDetail>|null} details
 * @param {Map<string, ReviewDecision>} [decisions] 上次匯出同一期間時填的審核結果
 * @returns {ExcelJS.Workbook}
 */
export function buildRevisionReportWorkbook(range, cases, details, decisions = new Map()) {
  const workbook = new ExcelJS.Workbook();
  const period = `${range.start} ~ ${range.end}`;
  const { caseFolders, review } = UNLOCK.revision.monthlyReport;
  const reviewRows = buildReviewRows(cases.closed, details, decisions);
  buildListSheet(
    workbook, '摘要', `解鎖修改紀錄（${period}）`, ['項目', '內容'],
    buildSummaryRows(range, cases.open, cases.closed, countKeptDecisions(cases.closed, decisions)),
  );
  // 不放寬欄（放寬是 60 字寬）：申請事由、修改的欄位依內容算到上限就好，要填的欄才不會被擠到螢幕外。
  const reviewSheet = buildListSheet(
    workbook, review.sheetName, `已結案：決定要不要附佐證資料（${cases.closed.length} 件）`, REVIEW_COLUMNS, reviewRows,
  );
  formatReviewSheet(reviewSheet, reviewRows.length);
  linkCaseNumbers(reviewSheet, caseFolders.closed);
  const changeSheet = buildListSheet(
    workbook, '已結案-修改內容', '已結案的修改內容（原內容 → 修改後的內容）',
    CHANGE_COLUMNS, buildChangeRows(cases.closed), { wideColumns: ['原內容', '修改後內容', '改了哪裡'] },
  );
  // 原內容可能很長、改了哪裡一處一行，開自動換行才看得到全部。
  for (const column of ['原內容', '修改後內容', '改了哪裡']) {
    changeSheet.getColumn(CHANGE_COLUMNS.indexOf(column) + 1).alignment = { wrapText: true, vertical: 'top' };
  }
  linkCaseNumbers(changeSheet, caseFolders.closed);
  mergeCaseCells(changeSheet, CHANGE_COLUMNS.indexOf('出勤車輛') + 1);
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
 * 先清掉上次匯出同一期間留下的「已結案」資料夾：後來才結案的會插進來，編號跟著變，舊的留著會對不上。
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
 * 讀回上次匯出同一期間時填的審核結果（「需附佐證資料」「審核備註」）。
 *
 * 沒有上次的總表就回傳空的；**有檔案卻讀不到就丟例外、不產出**——
 * 照樣產出的話會用空白的審核欄把使用者填好的蓋掉。
 *
 * @param {string} filePath 這次要寫的總表路徑（同一期間＝同一個檔）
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
 * 產出解鎖修改紀錄並寫檔（總表＋原表資料夾）。
 *
 * @param {{start: string, end: string}} range
 * @param {{queue?: import('./unlockQueue.mjs').QueueSession|null}} [options] 連得上雲端才補得到申請事由
 * @returns {Promise<ReportResult>}
 * @throws 追蹤清單讀不到、檔案寫不進去（例如正被 Excel 開著）時
 */
export async function writeRevisionReport(range, options = {}) {
  const config = UNLOCK.revision.monthlyReport;
  await organizeRevisionFiles();
  const tracker = await loadTracker(TRACKER_FILE);
  const { open, closed } = classifyEntries(selectEntriesInRange(tracker.entries, range));
  log.step(`解鎖修改紀錄（第二階段，只列已結案）：${range.start} ~ ${range.end}`
    + `（已結案 ${closed.length} 件；未結案 ${open.length} 件不列，清單在網頁第一階段下載）`);

  const periodName = `${range.start}至${range.end}`;
  const fileName = `${config.fileNamePrefix}_${periodName}.xlsx`;
  const outputDir = path.join(PATHS.internalDir, config.dirName, periodName);
  const filePath = path.join(outputDir, fileName);
  // 先讀上次填的審核結果，再做其他事：讀不到就整個不產出，不會白跑一輪比對。
  const decisions = await readPreviousDecisions(filePath);

  const queue = options.queue ?? null;
  const requestIds = closed.map((entry) => entry.requestId).filter(Boolean);
  const details = queue ? await fetchRequestDetails(queue, requestIds) : null;
  const closedCases = [];
  for (const entry of closed) closedCases.push(await loadClosedCase(entry));

  try {
    await fs.mkdir(outputDir, { recursive: true });
    // 先寫總表：被 Excel 開著時在這裡就停，不會先把上次的原表資料夾清掉。
    await buildRevisionReportWorkbook(range, { open, closed: closedCases }, details, decisions).xlsx.writeFile(filePath);
  } catch (error) {
    if (error?.code === 'EBUSY' || error?.code === 'EPERM') {
      throw new Error(`${fileName} 正被其他程式開啟（通常是 Excel），無法覆寫。請關閉後再匯出一次。`);
    }
    throw new Error(`解鎖修改紀錄寫不進本機（revisionMonthly.writeRevisionReport）：${error instanceof Error ? error.message : error}`);
  }
  const missing = await exportCaseFiles(outputDir, closed).catch((error) => {
    throw new Error(`原表資料夾整理失敗（revisionMonthly.exportCaseFiles）：${error instanceof Error ? error.message : error}`);
  });
  log.ok(`已產出：${path.relative(process.cwd(), outputDir)}（總表＋已結案原表資料夾）`);
  const kept = countKeptDecisions(closedCases, decisions);
  if (kept > 0) log.info(`上次填的審核結果保留了 ${kept} 件`);
  if (decisions.size > kept) {
    // 正常不會發生（同一期間、已比對的那一筆不會再變）；追蹤清單被手動改過才可能。舊檔已被覆寫，只能提醒去核對。
    log.warn(`上次填的審核結果有 ${decisions.size - kept} 件對不回這次的案件（TEMSIS 或解鎖時間對不上），請到「${config.review.sheetName}」分頁核對`);
  }
  if (missing > 0) log.warn(`有 ${missing} 個原表檔在本機找不到，沒有複製到資料夾`);
  log.info('（含病患資料，只供救護科內部核對，請勿外傳）');
  const changedCount = closedCases.filter((item) => item.rows === null || item.rows.length > 0).length;
  return { fileName, filePath, openCount: open.length, closedCount: closed.length, changedCount };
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
    await saveRevisionReportResult(queue, {
      ok: false,
      errorMessage: busy
        ? '同一個期間的報表正被 Excel 開著，請在救護科電腦關掉後再匯出一次'
        : '產出失敗，原因請看救護科電腦的監看視窗',
    });
  }
  return true;
}
