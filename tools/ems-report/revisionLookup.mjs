/**
 * 解鎖過的那張紀錄表**現在在哪裡、什麼狀態**（v1.71.0，使用者 2027-01-01 指定；結案確認用）。
 *
 * 以前只用 TEMSIS 查一次，查不到就說「可能已刪除」。但「查不到」有好幾種，要分清楚才知道要不要催：
 *   1. 一般案件：以 TEMSIS 查詢
 *   2. 測試案件：同仁把案件改成測試案件後，要勾「是否為測試資料」才查得到
 *   3. 都查不到：拿備份檔上的派遣案號進案件裡，逐張開紀錄表比對 TEMSIS，確認是不是真的不在了
 *
 * 只讀不寫系統資料。狀態文字與備註不含病患資料（會寫上雲端）。
 */
import fs from 'node:fs/promises';
import {
  applyDateRange,
  applyTextCondition,
  content,
  findClickablesWithRetry,
  openCaseByDispatchNo,
  pickFirstValue,
  submitQuery,
} from './caseFlow.mjs';
import { SITE, UNLOCK } from './config.mjs';
import { getRecentRange } from './dateRange.mjs';
import { setCheckbox } from './formFill.mjs';
import { log } from './logger.mjs';
import { gotoRecordQuery } from './navigation.mjs';
import { findPairedRows, groupByRow, readRowFields } from './pageFinder.mjs';
import { extractPdfText } from './pdfText.mjs';
import { openRecordSheet } from './recordSheet.mjs';
import { revisionFilePath } from './revisionFiles.mjs';
import { buildRevisionQueryRange, NOT_FOUND_MESSAGE_PREFIX, pickSheetButton } from './revisionTrack.mjs';
import { extractLabeledCode, isSameCode, maskCode } from './sheetFields.mjs';

/**
 * @typedef {'normal'|'test'|'case'|'gone'|'empty'|'unknown'|'failed'} LookupResult
 *   `normal`＝一般查詢就查得到；`test`＝已改成測試案件；`case`＝TEMSIS 查不到、但案件裡還在；
 *   `gone`＝案件裡每一張都看過，沒有這張；`empty`＝案件裡一張紀錄表都沒有；
 *   `unknown`＝查不到、也沒辦法進案件核對完；`failed`＝查詢過程出錯
 */

/**
 * @typedef {Object} LocatedSheet
 * @property {'normal'|'test'|'case'} lookup
 * @property {string} status 救護狀態
 * @property {() => Promise<{text: string, bytes?: Buffer}>} openSheet 開紀錄表（結案後比對用，連原檔一起取回）
 */

/** 沒結案時清單上的備註（寫給催結案的人看；一般查得到的不必備註）。 */
const LOOKUP_NOTES = {
  normal: null,
  // 測試案件另外列一張，不在未結案清單上（見 `isTestCase`）。
  test: null,
  case: '用 TEMSIS 查不到，但案件裡還有這張，還沒結案',
  gone: '不用催：一般案件、測試案件、案件裡面都查過，已經沒有這張紀錄表，應該是同仁刪掉了',
  empty: '案件裡一張紀錄表都沒有，應該已刪除，請到系統看一眼',
  unknown: '一般案件、測試案件都查不到，也沒辦法進案件核對，請到系統確認',
  failed: '這次查詢出錯，還不知道有沒有結案，請到系統確認',
};

/**
 * @param {LookupResult} lookup
 * @returns {string|null} 備註；不必備註為 null
 */
export function lookupNote(lookup) {
  return LOOKUP_NOTES[lookup] ?? null;
}

/**
 * 是不是已改成測試案件（純函式）：要勾「是否為測試資料」才查得到，或救護狀態帶「(測)」。
 *
 * @param {LookupResult} lookup
 * @param {string} status
 * @returns {boolean}
 */
export function isTestCase(lookup, status) {
  return lookup === 'test' || status.replace(/（/g, '(').replace(/）/g, ')').includes(UNLOCK.revision.testStatusMarker);
}

/** 每一種方式都查過，還是沒有這張紀錄表。 */
export class SheetNotFoundError extends Error {
  /**
   * @param {'gone'|'empty'|'unknown'} lookup
   * @param {{start: string, end: string}} range
   * @param {string} detail 在案件裡核對的結果
   */
  constructor(lookup, range, detail) {
    super(`${NOT_FOUND_MESSAGE_PREFIX}（查詢期間 ${range.start} ~ ${range.end}，含測試案件；${detail}）`);
    this.name = 'SheetNotFoundError';
    this.lookup = lookup;
  }
}

/**
 * 把「是否為測試資料」設成要的樣子。一般查詢只在它被勾著時才取消，平常不動它。
 * 找不到這一格時：一般查詢照舊，測試案件查詢則報錯（沒勾到就等於又查了一次一般案件）。
 */
async function applyTestDataFilter(page, testData) {
  const selector = SITE.queryFields.testData;
  const checked = await content(page).locator(selector).isChecked({ timeout: 5000 }).catch(() => null);
  if (checked === testData || (checked === null && !testData)) return;
  await setCheckbox(content(page), selector, testData, '是否為測試資料');
}

/** 以 TEMSIS 查詢；查不到回傳 null。 */
async function queryByTemsis(session, temsis, range, testData) {
  const { context, page } = session;
  await gotoRecordQuery(page);
  await applyDateRange(page, range);
  await applyTextCondition(page, UNLOCK.fieldLabels.temsis, temsis, 'TEMSIS');
  await applyTestDataFilter(page, testData);
  await submitQuery(page);
  const rows = groupByRow(await findClickablesWithRetry(page, UNLOCK.buttonTexts.openRecordSheet));
  if (rows.length === 0) return null;
  const { statusColumns } = UNLOCK.revision;
  const fields = await readRowFields(content(page), UNLOCK.buttonTexts.openRecordSheet, rows[0][0].index, statusColumns)
    .catch(() => null);
  const status = pickFirstValue(fields, statusColumns);
  if (!status) {
    throw new Error(
      `查詢結果讀不到「${statusColumns[0]}」欄（這一列的欄位：${fields?.headers?.join('｜') || '讀不到表格'}）`,
    );
  }
  const button = pickSheetButton(rows[0], UNLOCK.backup.sheetButtonMarker);
  return {
    status,
    openSheet: () => openRecordSheet(context, content(page), UNLOCK.buttonTexts.openRecordSheet, button.index, {
      keepBytes: true,
      maxPages: UNLOCK.revision.maxPdfPages,
    }),
  };
}

/** 從解鎖前的備份檔讀派遣案號（追蹤清單沒有存案號）。 */
async function readBackupDispatchNo(entry) {
  const text = await extractPdfText(await fs.readFile(revisionFilePath(entry.backupFile)));
  const dispatchNo = extractLabeledCode(text, UNLOCK.sheetLabels.dispatchNo)?.value;
  if (!dispatchNo) throw new Error('備份檔上讀不到派遣案號');
  return dispatchNo;
}

/**
 * 進案件裡逐張開紀錄表，找 TEMSIS 相符的那一張。
 *
 * 有任何一張開不了或讀不到編號，就不能說「沒有這張」，只能是 `unknown`。
 *
 * @returns {Promise<{status: string, openSheet: Function}|{missing: 'gone'|'empty'|'unknown', detail: string}>}
 */
async function findInCase(session, entry, range) {
  const { context, page } = session;
  const buttonTexts = UNLOCK.buttonTexts.openRecordInCase;
  await openCaseByDispatchNo(context, page, await readBackupDispatchNo(entry), range);
  const { recordCount } = await findPairedRows(content(page), buttonTexts, UNLOCK.buttonTexts.unlock, { recordExact: false });
  if (recordCount === 0) return { missing: 'empty', detail: '案件裡沒有任何紀錄表' };

  let unread = 0;
  for (let index = 0; index < recordCount; index += 1) {
    const { caseStatusColumns } = UNLOCK.revision;
    const fields = await readRowFields(content(page), buttonTexts, index, caseStatusColumns).catch(() => null);
    const sheet = await openRecordSheet(context, content(page), buttonTexts, index, {
      exact: false, keepBytes: true, maxPages: UNLOCK.revision.maxPdfPages,
    }).catch(() => null);
    const temsis = sheet ? extractLabeledCode(sheet.text, UNLOCK.sheetLabels.temsis)?.value : null;
    if (!temsis) {
      unread += 1;
    } else if (isSameCode(temsis, entry.temsis)) {
      const status = pickFirstValue(fields, caseStatusColumns);
      if (!status) throw new Error(`案件裡找到這張紀錄表，但讀不到「${caseStatusColumns[0]}」`);
      return { status, openSheet: async () => sheet };
    }
  }
  return unread > 0
    ? { missing: 'unknown', detail: `案件裡 ${recordCount} 張紀錄表有 ${unread} 張讀不到編號` }
    : { missing: 'gone', detail: `案件裡 ${recordCount} 張紀錄表都不是這張` };
}

/**
 * 依序用三種方式找這張紀錄表。
 *
 * @param {import('./session.mjs').EmsSession} session
 * @param {import('./revisionTrack.mjs').RevisionEntry} entry
 * @param {{query?: typeof queryByTemsis, inCase?: typeof findInCase}} [deps] 測試用
 * @returns {Promise<LocatedSheet>}
 * @throws {SheetNotFoundError} 三種方式都找不到
 */
export async function locateSheet(session, entry, deps = {}) {
  const query = deps.query ?? queryByTemsis;
  const inCase = deps.inCase ?? findInCase;
  const range = buildRevisionQueryRange(
    entry.temsis, new Date(), (now) => getRecentRange(UNLOCK.lookbackMonths, now), SITE.queryLimit,
  );
  const normal = await query(session, entry.temsis, range, false);
  if (normal) return { lookup: 'normal', ...normal };

  log.info(`　TEMSIS ${maskCode(entry.temsis)}：一般案件查不到，改勾「是否為測試資料」再查`);
  const test = await query(session, entry.temsis, range, true);
  if (test) return { lookup: 'test', ...test };

  log.info(`　TEMSIS ${maskCode(entry.temsis)}：測試案件也查不到，改用派遣案號進案件核對`);
  const found = await inCase(session, entry, range).catch((error) => ({
    missing: /** @type {const} */ ('unknown'),
    detail: `沒辦法進案件核對：${error instanceof Error ? error.message : error}`,
  }));
  if ('missing' in found) throw new SheetNotFoundError(found.missing, range, found.detail);
  return { lookup: 'case', ...found };
}
