/**
 * 結案後比對（v1.54.0，使用者 2026-11-03 指定）。
 *
 * 每次開啟線上解鎖工具（以及監看跨日時）做兩件事：
 *   1. 追蹤清單裡每一件，以 TEMSIS 到「救護紀錄表查詢」看**救護狀態**變回「已結案」了沒
 *   2. 已結案的，點開「救護紀錄PDF(桃)」，跟解鎖前備份的那份比對，條列出哪裡不同
 *
 * 結果：
 *   - **本機**：結案後的 PDF ＋ 差異報告（含病患資料）放在 `out/internal/解鎖前後比對/`
 *   - **雲端**（線上工單才有）：工單的 `revision` 欄位寫「改了哪些欄位」，
 *     身分證、姓名這類只寫欄位名、不寫內容（`sheetDiff.toCloudItems`）
 *   - **終端機／紀錄檔**：只印雲端版的摘要與報告檔名，不印病患資料
 *
 * 這一支只讀不寫系統資料（不按任何會改動案件的按鈕），所以不分試跑／正式。
 * `checkRevisionsSafely` **絕不丟例外**：它是「順便做」的事，不能拖垮解鎖或監看。
 */
import fs from 'node:fs/promises';
import {
  applyDateRange,
  applyTextCondition,
  content,
  findClickablesWithRetry,
  pickFirstValue,
  submitQuery,
} from './caseFlow.mjs';
import { SITE, UNLOCK } from './config.mjs';
import { getRecentRange } from './dateRange.mjs';
import { log } from './logger.mjs';
import { gotoRecordQuery } from './navigation.mjs';
import { groupByRow, readRowFields } from './pageFinder.mjs';
import { extractPdfItems } from './pdfText.mjs';
import { openRecordSheet } from './recordSheet.mjs';
import {
  buildRevisionQueryRange,
  isClosedStatus,
  loadTracker,
  NOT_FOUND_MESSAGE_PREFIX,
  pickSheetButton,
  pickStaleComparisons,
  planNotFound,
  planRevisionWork,
  revisionFileNames,
  toCloudRevision,
  updateTrackedEntry,
} from './revisionTrack.mjs';
import { TRACKER_FILE, organizeRevisionFiles, revisionFilePath, writeRevisionFile } from './revisionFiles.mjs';
import { describeChanges, formatLocalReport, toCloudItems } from './sheetDiff.mjs';
import { extractLabeledCode, isSameCode, maskCode } from './sheetFields.mjs';
import { saveRevision } from './unlockQueue.mjs';

/** 一件的鍵（追蹤清單以 TEMSIS＋版號認一筆）。 */
const keyOf = (entry) => ({ temsis: entry.temsis, version: entry.version });

/**
 * 以 TEMSIS 查不到案件（查詢結果 0 列）。跟其他失敗分開：連續查不到夠多次就認定紀錄表已不存在（v1.65.0）。
 */
class CaseNotFoundError extends Error {
  /** @param {import('./dateRange.mjs').MonthRange} range */
  constructor(range) {
    super(`${NOT_FOUND_MESSAGE_PREFIX}（查詢期間 ${range.start} ~ ${range.end}）`);
    this.name = 'CaseNotFoundError';
  }
}

/** 查到或別種失敗時，把「連續查不到」歸零。 */
const NOT_FOUND_RESET = { notFoundCount: 0, notFoundDays: [] };

/**
 * 讀本機的 PDF 並取出「文字＋座標」（比對依座標，見 `sheetDiff.mjs`）。
 * @returns {Promise<import('./pdfText.mjs').PdfTextItem[]>}
 */
export async function readLocalSheetItems(fileName) {
  const filePath = revisionFilePath(fileName);
  let bytes;
  try {
    bytes = await fs.readFile(filePath);
  } catch (error) {
    throw new Error(`讀不到本機的備份檔（${fileName}）：${error instanceof Error ? error.message : error}`);
  }
  return extractPdfItems(bytes, { maxPages: UNLOCK.revision.maxPdfPages });
}

/**
 * 比對兩份文字，寫本機報告，回傳要更新進追蹤清單的欄位。
 *
 * @param {import('./revisionTrack.mjs').RevisionEntry} entry
 * @param {{beforeItems: import('./pdfText.mjs').PdfTextItem[],
 *   afterItems: import('./pdfText.mjs').PdfTextItem[], closedFile: string, comparedAt?: string}} sheets
 *   `comparedAt`：重新比對時沿用原本的比對時間（結案後那份是當時抓的）
 * @returns {Promise<Partial<import('./revisionTrack.mjs').RevisionEntry>>}
 */
async function compareAndReport(entry, sheets) {
  const config = UNLOCK.revision;
  const changes = describeChanges(sheets.beforeItems, sheets.afterItems, config);
  const comparedAt = sheets.comparedAt ?? new Date().toISOString();
  const names = revisionFileNames(entry.temsis, entry.version);
  const report = formatLocalReport(
    {
      temsis: entry.temsis,
      caseDate: entry.caseDate,
      vehicle: entry.vehicle,
      squad: entry.squad,
      remark: entry.remark,
      unlockedAt: entry.unlockedAt,
      comparedAt,
      backupFile: entry.backupFile,
      closedFile: sheets.closedFile,
    },
    changes,
    config,
  );
  try {
    await writeRevisionFile(names.report, report);
  } catch (error) {
    throw new Error(`差異報告寫不進本機：${error instanceof Error ? error.message : error}`);
  }
  const cloud = toCloudItems(changes, config);
  printComparison(entry, cloud, names.report);
  return {
    state: 'compared',
    comparedAt,
    closedFile: sheets.closedFile,
    reportFile: names.report,
    changeCount: cloud.changeCount,
    cloudItems: cloud.items,
    cloudSynced: !entry.requestId,
    failCount: 0,
    lastError: null,
    diffRuleVersion: config.diffRuleVersion,
  };
}

/**
 * 比對規則升版後，已比對過的案件拿本機兩份 PDF 重新比對（不必回系統），
 * 改寫差異說明並標成「雲端待更新」，網頁上的說法跟著換成新規則。
 * 一件失敗只記警告與 `refreshFailedVersion`（同一版規則不再重試），不影響其他件，也不動原本的比對結果。
 */
async function refreshStaleComparisons() {
  const stale = pickStaleComparisons(await loadTracker(TRACKER_FILE), UNLOCK.revision.diffRuleVersion);
  if (stale.length === 0) return;
  log.step(`比對規則更新了，用本機的兩份紀錄表重新比對 ${stale.length} 件`);
  for (const entry of stale) {
    try {
      const beforeItems = await readLocalSheetItems(entry.backupFile);
      const afterItems = await readLocalSheetItems(entry.closedFile);
      const patch = await compareAndReport(entry, {
        beforeItems, afterItems, closedFile: entry.closedFile, comparedAt: entry.comparedAt ?? undefined,
      });
      await updateTrackedEntry(TRACKER_FILE, keyOf(entry), patch);
    } catch (error) {
      log.warn(
        `　TEMSIS ${maskCode(entry.temsis)}：重新比對失敗，保留原本的結果，這一版規則不再重試`
          + `（${error instanceof Error ? error.message : error}）`,
      );
      await updateTrackedEntry(TRACKER_FILE, keyOf(entry), { refreshFailedVersion: UNLOCK.revision.diffRuleVersion })
        .catch((saveError) => log.warn(`　追蹤清單寫不進去：${saveError instanceof Error ? saveError.message : saveError}`));
    }
  }
}

/** 終端機只印雲端版摘要（不含病患資料），完整內容看報告檔。 */
function printComparison(entry, cloud, reportFile) {
  const vehicle = entry.vehicle ?? entry.squad ?? '車輛讀不到';
  if (cloud.changeCount === 0) {
    log.ok(`比對完成：${entry.caseDate ?? '日期讀不到'}　${vehicle}　TEMSIS ${maskCode(entry.temsis)}　解鎖後沒有改動任何內容`);
  } else {
    log.ok(
      `比對完成：${entry.caseDate ?? '日期讀不到'}　${vehicle}　TEMSIS ${maskCode(entry.temsis)}`
        + `　共 ${cloud.changeCount} 處不同`,
    );
    for (const item of cloud.items) log.info(`　・${item}`);
  }
  log.info(`　完整內容（含病患資料，勿外傳）：out/internal/解鎖前後比對/${reportFile}`);
}

/**
 * 以 TEMSIS 查回那一列，讀救護狀態。
 * @returns {Promise<{status: string, row: import('./pageFinder.mjs').ClickableMatch[]}>}
 */
async function readRescueStatus(page, temsis, probe) {
  const range = buildRevisionQueryRange(
    temsis,
    new Date(),
    (now) => getRecentRange(UNLOCK.lookbackMonths, now),
    SITE.queryLimit,
  );
  await gotoRecordQuery(page);
  await applyDateRange(page, range);
  await applyTextCondition(page, UNLOCK.fieldLabels.temsis, temsis, 'TEMSIS');
  await submitQuery(page);
  const rows = groupByRow(await findClickablesWithRetry(page, UNLOCK.buttonTexts.openRecordSheet));
  if (rows.length === 0) throw new CaseNotFoundError(range);
  // 查得到東西＝這一輪的查詢頁是好的；「查不到」的那幾件才能放心認定是紀錄表不見了。
  probe.found = true;
  const fields = await readRowFields(
    content(page),
    UNLOCK.buttonTexts.openRecordSheet,
    rows[0][0].index,
    UNLOCK.revision.statusColumns,
  ).catch(() => null);
  const status = pickFirstValue(fields, UNLOCK.revision.statusColumns);
  if (!status) {
    throw new Error(
      `查詢結果讀不到「${UNLOCK.revision.statusColumns[0]}」欄`
        + `（這一列的欄位：${fields?.headers?.join('｜') || '讀不到表格'}）`,
    );
  }
  return { status, row: rows[0] };
}

/**
 * 查一件：沒結案就記下狀態；結案了就抓結案後的 PDF 比對。
 *
 * @param {import('./session.mjs').EmsSession} session
 * @param {import('./revisionTrack.mjs').RevisionEntry} entry
 * @param {{found: boolean}} probe 這一輪有沒有哪一件查得到（查到就設成 true）
 * @returns {Promise<Partial<import('./revisionTrack.mjs').RevisionEntry>>} 要更新的欄位
 */
async function checkOne(session, entry, probe) {
  const { context, page } = session;
  const { status, row } = await readRescueStatus(page, entry.temsis, probe);
  const checked = {
    lastCheckedAt: new Date().toISOString(),
    lastStatus: status,
    failCount: 0,
    lastError: null,
    ...NOT_FOUND_RESET,
  };
  if (!isClosedStatus(status, UNLOCK.revision.closedStatus)) {
    log.info(`　TEMSIS ${maskCode(entry.temsis)}：案件未結案（救護狀態「${status}」），下次再看`);
    // 還沒結案也要寫回工單：網頁要顯示「案件未結案」與最後確認時間（使用者 2026-11-03 要求）。
    return { ...checked, cloudSynced: !entry.requestId };
  }

  log.info(`　TEMSIS ${maskCode(entry.temsis)}：已結案，開「救護紀錄PDF(桃)」跟解鎖前的 ${entry.remark} 比對`);
  const button = pickSheetButton(row, UNLOCK.backup.sheetButtonMarker);
  const sheet = await openRecordSheet(context, content(page), UNLOCK.buttonTexts.openRecordSheet, button.index, {
    keepBytes: true,
    maxPages: UNLOCK.revision.maxPdfPages,
  });
  if (!sheet.bytes) throw new Error('結案後的紀錄表不是 PDF 檔，無法存檔比對');
  // 防呆：紀錄表上的 TEMSIS 要跟追的這件一樣，不一樣代表查詢條件沒生效、開到別件。
  const sheetTemsis = extractLabeledCode(sheet.text, UNLOCK.sheetLabels.temsis)?.value ?? null;
  if (sheetTemsis && !isSameCode(sheetTemsis, entry.temsis)) {
    throw new Error(`開到的紀錄表 TEMSIS（${maskCode(sheetTemsis)}）跟要比對的不一樣，這次不比`);
  }

  const closedFile = revisionFileNames(entry.temsis, entry.version).closed;
  try {
    await writeRevisionFile(closedFile, sheet.bytes);
  } catch (error) {
    throw new Error(`結案後的紀錄表存不進本機：${error instanceof Error ? error.message : error}`);
  }
  const beforeItems = await readLocalSheetItems(entry.backupFile);
  const afterItems = await extractPdfItems(sheet.bytes, { maxPages: UNLOCK.revision.maxPdfPages });
  return { ...checked, ...(await compareAndReport(entry, { beforeItems, afterItems, closedFile })) };
}

/**
 * 這一版還沒等到結案就又被解鎖了（有下一版）：下一版的備份就是那次結案時的內容，
 * 直接拿兩份本機檔比，不必回系統。
 */
async function compareOffline(entry, next) {
  log.info(
    `　TEMSIS ${maskCode(entry.temsis)}：${entry.remark} 之後又被解鎖過（${next.remark}），`
      + '直接拿兩份備份比對',
  );
  const beforeItems = await readLocalSheetItems(entry.backupFile);
  const afterItems = await readLocalSheetItems(next.backupFile);
  return compareAndReport(entry, { beforeItems, afterItems, closedFile: next.backupFile });
}

/**
 * 失敗一次：累計次數。設了 `maxFailures` 才會放棄；目前不設（使用者 2026-11-03：一直追到結案），
 * 連續失敗太多次只提醒，請人看一下原因。
 */
function failurePatch(entry, error) {
  const reason = error instanceof Error ? error.message : String(error);
  const failCount = (entry.failCount ?? 0) + 1;
  const { maxFailures, warnAfterFailures } = UNLOCK.revision;
  const gaveUp = Number.isFinite(maxFailures) && failCount >= maxFailures;
  const tail = gaveUp
    ? `。已連續失敗 ${failCount} 次，先不追了，請自行到系統比對`
    : failCount >= warnAfterFailures
      ? `。已連續失敗 ${failCount} 次（仍會繼續追），請看一下原因`
      : '，下次再試';
  log.warn(`　TEMSIS ${maskCode(entry.temsis)}：這次沒比成（${reason}）${tail}`);
  return {
    lastCheckedAt: new Date().toISOString(),
    failCount,
    lastError: reason,
    ...NOT_FOUND_RESET,
    ...(gaveUp ? { state: 'gaveUp', cloudSynced: !entry.requestId } : {}),
  };
}

/**
 * 「以 TEMSIS 查不到案件」的那一次：累計連續次數，夠多次、跨夠多天、而且同一輪有別件查得到，
 * 就標成 `missing`（紀錄表已不存在）不再追；否則照一般失敗累計與提醒。
 *
 * @param {import('./revisionTrack.mjs').RevisionEntry} entry
 * @param {CaseNotFoundError} error
 * @param {boolean} queryProven 同一輪是否有別件查得到
 */
function notFoundPatch(entry, error, queryProven) {
  const now = new Date();
  const counted = planNotFound(entry, now, UNLOCK.revision, queryProven);
  const tracked = { notFoundCount: counted.notFoundCount, notFoundDays: counted.notFoundDays };
  if (!counted.missing) return { ...failurePatch(entry, error), ...tracked };
  log.warn(
    `　TEMSIS ${maskCode(entry.temsis)}：連續 ${counted.notFoundCount} 次、跨 ${counted.notFoundDays.length} 天`
      + '都查不到這張紀錄表（同一輪別件查得到，查詢本身沒壞），多半已被刪除，停止追蹤。'
      + '網頁上會標成「系統查不到這張紀錄表」；如果其實還在，重新解鎖一次就會重新追蹤。',
  );
  return {
    ...tracked,
    lastCheckedAt: now.toISOString(),
    failCount: (entry.failCount ?? 0) + 1,
    lastError: error.message,
    state: 'missing',
    cloudSynced: !entry.requestId,
  };
}

/**
 * 把狀態有變的幾件寫回雲端工單（沒有雲端連線就留到下一次）。
 * v1.61.0 起匯出解鎖修改紀錄後也呼叫（列進哪一批要寫上雲端，網頁才看得到審到哪裡）。
 * @param {import('./unlockQueue.mjs').QueueSession|null} queue
 */
export async function syncCloud(queue) {
  const tracker = await loadTracker(TRACKER_FILE);
  const pending = tracker.entries.filter((entry) => entry.requestId && !entry.cloudSynced);
  if (pending.length === 0) return;
  if (!queue) {
    log.info(`有 ${pending.length} 件的比對結果還沒寫回網頁，下次開線上解鎖工具時會補寫。`);
    return;
  }
  for (const entry of pending) {
    if (await saveRevision(queue, entry.requestId, toCloudRevision(entry))) {
      await updateTrackedEntry(TRACKER_FILE, keyOf(entry), { cloudSynced: true });
    }
  }
}

/**
 * 跑一輪結案確認與比對。
 *
 * @param {import('./session.mjs').EmsSession} session 已登入的救護系統
 * @param {{queue?: import('./unlockQueue.mjs').QueueSession|null}} [options]
 *   `queue`：雲端連線（線上工單的比對結果要寫回網頁）；沒有就只做本機，雲端下次補寫
 * @returns {Promise<{checked: number, compared: number}>} 絕不丟例外
 */
export async function checkRevisionsSafely(session, options = {}) {
  const summary = { checked: 0, compared: 0 };
  try {
    await organizeRevisionFiles();
    await refreshStaleComparisons();
    const now = new Date();
    const work = planRevisionWork(await loadTracker(TRACKER_FILE), now, UNLOCK.revision);
    const total = work.toCheck.length + work.toCompareOffline.length + work.toExpire.length;
    if (total > 0) {
      log.step(`確認解鎖過的案件結案了沒（追蹤中 ${work.toCheck.length} 件）`);
      await runWork(session, work, summary);
    }
    await syncCloud(options.queue ?? null);
  } catch (error) {
    log.warn(`結案後比對沒有跑完（不影響解鎖）：${error instanceof Error ? error.message : error}`);
  }
  return summary;
}

/** 依計畫逐件處理；每做完一件就存一次追蹤清單，中途被關掉也不會白做。 */
async function runWork(session, work, summary) {
  for (const entry of work.toExpire) {
    log.warn(
      `　TEMSIS ${maskCode(entry.temsis)}：解鎖超過 ${UNLOCK.revision.maxWaitDays} 天都沒結案，不再追蹤`
        + `（最後看到的救護狀態：${entry.lastStatus ?? '沒查到過'}）`,
    );
    await updateTrackedEntry(TRACKER_FILE, keyOf(entry), { state: 'expired', cloudSynced: !entry.requestId });
  }
  for (const { entry, next } of work.toCompareOffline) {
    const patch = await compareOffline(entry, next).catch((error) => failurePatch(entry, error));
    await updateTrackedEntry(TRACKER_FILE, keyOf(entry), patch);
    if (patch.state === 'compared') summary.compared += 1;
  }
  const probe = { found: false };
  /** 查不到的先擱著：等整輪跑完，才知道「同一輪有沒有別件查得到」。 */
  const notFound = [];
  for (const entry of work.toCheck) {
    summary.checked += 1;
    let patch;
    try {
      patch = await checkOne(session, entry, probe);
    } catch (error) {
      if (error instanceof CaseNotFoundError) {
        notFound.push({ entry, error });
        continue;
      }
      patch = failurePatch(entry, error);
    }
    await updateTrackedEntry(TRACKER_FILE, keyOf(entry), patch);
    if (patch.state === 'compared') summary.compared += 1;
  }
  for (const { entry, error } of notFound) {
    await updateTrackedEntry(TRACKER_FILE, keyOf(entry), notFoundPatch(entry, error, probe.found));
  }
  log.info(`結案確認完成：查了 ${summary.checked} 件，其中 ${summary.compared} 件已結案並比對完。`);
}
