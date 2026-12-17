/**
 * 心電圖 STEMI 篩檢的**瀏覽器流程**（`stemi` 指令；使用者 2026-12-17 指定）。
 *
 * 整條路：
 *   1. 期間**逐月**切開（系統一次最多查 3 個月，一個月一次一定在限制內）
 *   2. 每個月照月報心電圖傳輸率的條件查三次、匯出：EKG檢查、12導程、處置勾 CPR（OHCA，要排除）
 *      → 兩份取聯集、扣掉 OHCA ＝ 這個月「執行心電圖」的案件
 *   3. 一件一件篩：
 *      a. 以 TEMSIS 查回 → 按「傳輸紀錄」→ 讀 AI 判讀狀態／AI 輔助判讀
 *      b. AI 寫 STEMI → STEMI；AI 有結果但不是 STEMI → 採用 AI（不再看上傳）
 *      c. 完全沒有 AI 結果 → 讀紀錄表的指派案號 → 案件內部「上傳」→ 把 12 導程／案件影音
 *         的檔案抓回來（PDF、JSON 抽文字；照片走 OCR），看上面有沒有 STEMI 標示
 *   4. 每完成一件就存進度（一個月一份），中途關掉重跑會接著跑
 *
 * 判讀規則全部在 `ekgStemi.mjs`（純函式），這裡只負責開畫面、讀欄位、抓檔案。
 *
 * ⚠ 個資原則（與月報心電圖查核相同）：
 *   - 系統匯出的原始明細**每個月處理完就刪**（`--keep-raw` 才留）
 *   - 進度檔含完整 TEMSIS 與判讀結果，只落在 `out/internal/STEMI篩檢進度/`（已 gitignore、不上雲）
 *   - 傳輸紀錄只取「量測時間、AI 判讀狀態、AI 輔助判讀」三欄，其餘生命徵象不帶出來
 *   - 檔案位元組只在記憶體；只有要人看的那幾張存進功能資料夾（檔名不沿用原始檔名）
 *   - 終端機與 log 上的 TEMSIS 一律只印末 4 碼，**檔案網址不印**
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { EKG, PATHS, SQUAD_COLUMN_CANDIDATES, STEMI, UNLOCK } from './config.mjs';
import { resolveColumnByNames, resolveSquadColumn } from './aggregate.mjs';
import { content, openCaseByDispatchNo } from './caseFlow.mjs';
import { splitRangeByMonth } from './dateRange.mjs';
import { excludeOhcaCases, temsisSetOf } from './ekgExclude.mjs';
import { buildDenominatorCases } from './ekgLedger.mjs';
import {
  MEDIA_KIND,
  bytesToText,
  classifyFileRows,
  fetchMediaBytes,
  fileExtension,
  looksLikeTwelveLead,
  mediaHandling,
  mimeTypeOf,
  normalizeOcrText,
} from './ekgMedia.mjs';
import { closeOcr, readImageText } from './ekgOcr.mjs';
import { exportEkgDatasets } from './ekgScrape.mjs';
import {
  CONCLUSION,
  FILE_KIND,
  SOURCE,
  TEXT_VERDICT,
  assessAiRows,
  classifyFileText,
  concludeFromFiles,
  detectStemi,
  reassessFromStoredAi,
} from './ekgStemi.mjs';
import { queryByTemsis, readSheetInfo, readUploadPanel, resolveEkgColumns } from './ekgVerify.mjs';
import { log } from './logger.mjs';
import { clickMatch, findClickables, findRowsWithColumnValue } from './pageFinder.mjs';
import { readTable } from './workbook.mjs';
import { maskCode } from './sheetFields.mjs';

/**
 * @typedef {Object} MonthPopulation 一個月的母體
 * @property {string} label `YYYY-MM`
 * @property {import('./dateRange.mjs').MonthRange} range 這個月實際的查詢期間（頭尾可能不滿一個月）
 * @property {number} total 執行心電圖總數（聯集，已排除 OHCA）
 * @property {number} excludedOhca 排除掉的 OHCA 件數
 * @property {import('./ekgStemi.mjs').StemiCase[]} cases
 * @property {string} [queryError] 這個月查詢或匯出失敗的原因（有值時 total 不可信）
 */

/**
 * @typedef {Object} StemiRunResult
 * @property {MonthPopulation[]} months 有查到的月份（`--limit` 試跑時後面的月份可能沒查）
 * @property {import('./dateRange.mjs').MonthRange[]} plannedMonths 整段期間切出來的每個月
 * @property {Map<string, import('./ekgStemi.mjs').StemiOutcome>} outcomes TEMSIS → 結果（含以前跑過的）
 * @property {boolean} aborted 連續出錯而中止
 * @property {boolean} limited 依 `--limit` 沒跑完
 * @property {number} screenedThisRun 這次實際開系統篩了幾件
 */

/** 進度檔路徑（一個月一份）。 */
export function stemiProgressPath(monthLabel) {
  return path.join(PATHS.stemiProgressDir, `${monthLabel}.json`);
}

/**
 * 讀回一個月的進度；不存在或壞掉都當成沒有（續跑是加分功能，不該讓整個流程掛掉）。
 * @returns {Promise<import('./ekgStemi.mjs').StemiOutcome[]>}
 */
export async function loadMonthProgress(monthLabel) {
  try {
    const parsed = JSON.parse(await fs.readFile(stemiProgressPath(monthLabel), 'utf8'));
    return Array.isArray(parsed) ? parsed.filter((item) => item?.temsis) : [];
  } catch {
    return [];
  }
}

/** 把一個月的結果寫回進度檔。 */
export async function saveMonthProgress(monthLabel, outcomes) {
  const filePath = stemiProgressPath(monthLabel);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const mine = [...outcomes.values()].filter((item) => item.month === monthLabel);
  await fs.writeFile(filePath, JSON.stringify(mine, null, 2), 'utf8');
}

/**
 * 整段期間的篩檢。
 *
 * @param {import('./session.mjs').EmsSession} session
 * @param {import('./dateRange.mjs').MonthRange} range
 * @param {{limit?: number, keepRaw?: boolean,
 *   decisions?: Map<string, string|null>}} options
 *   `decisions`＝使用者在「要你看的」分頁填的判定（TEMSIS → 判定；null＝清掉了）
 * @returns {Promise<StemiRunResult>}
 */
export async function runStemiScreening(session, range, options = {}) {
  const plannedMonths = splitRangeByMonth(range);
  const outcomes = new Map();
  for (const month of plannedMonths) {
    for (const item of await loadMonthProgress(month.label)) outcomes.set(item.temsis, item);
  }
  const applied = applyManualDecisions(outcomes, options.decisions ?? new Map());
  if (applied > 0) {
    // 馬上存：這次若在輪到那個月之前就中斷，填過的判定也不能掉。
    for (const month of plannedMonths) await saveMonthProgress(month.label, outcomes).catch(() => {});
    log.ok(`讀回你在「要你看的」分頁填的判定 ${applied} 筆，已記進進度`);
  }
  if (outcomes.size > 0) log.ok(`接續上次的進度：已篩過 ${outcomes.size} 件，這次只跑沒做過的`);

  const result = { months: [], plannedMonths, outcomes, aborted: false, limited: false, screenedThisRun: 0 };
  const state = { consecutiveFailures: 0 };
  try {
    for (const [position, monthRange] of plannedMonths.entries()) {
      if (isLimitReached(result, options)) { result.limited = true; break; }
      log.step(`第 ${position + 1} / ${plannedMonths.length} 個月：${monthRange.label}（${monthRange.start} ~ ${monthRange.end}）`);
      const population = await buildMonthPopulation(session, monthRange, options);
      result.months.push(population);
      if (population.queryError) continue;
      if (reassessStale(population, outcomes) > 0) {
        await saveMonthProgress(population.label, outcomes).catch(() => {});
      }
      await screenMonth(session, population, result, state, options);
      if (result.aborted) break;
    }
  } finally {
    // ⚠ 一定要收掉照片辨識的背景執行緒，否則程式跑完不會結束（見 `ekgOcr.mjs`）。
    await closeOcr();
  }
  return result;
}

/** 這次是不是已經篩滿 `--limit` 件。 */
function isLimitReached(result, options) {
  return typeof options.limit === 'number' && result.screenedThisRun >= options.limit;
}

/**
 * 把使用者填的判定記進進度（就地改寫 `outcomes`）。
 * 記進進度的好處：換一段期間跑（例如只跑某一季），填過的判定照樣有效。
 * @returns {number} 有變動的筆數
 */
function applyManualDecisions(outcomes, decisions) {
  let changed = 0;
  for (const [temsis, decision] of decisions) {
    const outcome = outcomes.get(temsis);
    if (!outcome) continue;
    const current = outcome.manual?.decision ?? null;
    if (current === decision) continue;
    outcomes.set(temsis, { ...outcome, manual: decision ? { decision } : null });
    changed += 1;
  }
  return changed;
}

/**
 * 判讀規則改版過的舊結論：AI 那一步用存下來的字樣直接重算（不必開系統）；
 * 要看上傳心電圖的那些從進度裡拿掉，等一下重查。
 * @returns {number} 有變動的件數（大於 0 時呼叫端要存進度）
 */
function reassessStale(population, outcomes) {
  let recalculated = 0;
  let requeued = 0;
  for (const item of population.cases) {
    const outcome = outcomes.get(item.temsis);
    if (!outcome || (outcome.logicVersion ?? 0) >= STEMI.logicVersion) continue;
    const updated = reassessFromStoredAi(outcome);
    if (updated) { outcomes.set(item.temsis, updated); recalculated += 1; continue; }
    if (outcome.manual) continue;
    outcomes.delete(item.temsis);
    requeued += 1;
  }
  if (recalculated + requeued > 0) {
    log.info(`判讀規則已改版（第 ${STEMI.logicVersion} 版）：${recalculated} 件用存下來的 AI 字樣直接重算，${requeued} 件要重新看上傳的心電圖`);
  }
  return recalculated + requeued;
}

/**
 * 查出一個月的母體：三次查詢＋匯出 → 排除 OHCA → 取聯集。
 * 查詢失敗不中止整段：記下原因、繼續下一個月（重跑時會再查）。
 *
 * @returns {Promise<MonthPopulation>}
 */
async function buildMonthPopulation(session, monthRange, options) {
  let rawFiles = null;
  try {
    rawFiles = await exportEkgDatasets(session.context, session.page, monthRange);
    const population = parseMonthExports(rawFiles, monthRange);
    log.ok(
      `${monthRange.label} 執行心電圖：${population.total} 件`
        + `${population.excludedOhca ? `（已排除處置勾 CPR 的 OHCA ${population.excludedOhca} 件）` : ''}`,
    );
    return population;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.warn(`${monthRange.label} 查詢或匯出失敗，這個月先跳過（重跑時會再查）`);
    log.info(`　（失敗原因：${message}）`);
    return { label: monthRange.label, range: monthRange, total: 0, excludedOhca: 0, cases: [], queryError: '查詢失敗，請重跑' };
  } finally {
    if (rawFiles && !options.keepRaw) await removeRawExports(rawFiles);
  }
}

/** 刪掉這個月的原始匯出檔（含個資）。 */
async function removeRawExports(rawFiles) {
  for (const filePath of [rawFiles.denominator, rawFiles.numerator, rawFiles.cpr]) {
    if (filePath) await fs.rm(filePath, { force: true }).catch(() => {});
  }
}

/**
 * 解析一個月的三份匯出檔，組出母體（只讀檔，不碰瀏覽器）。
 * @returns {MonthPopulation}
 */
function parseMonthExports(rawFiles, monthRange) {
  const ekgChecked = parseExport(rawFiles.denominator, '有勾EKG檢查');
  const twelveLead = parseExport(rawFiles.numerator, '有12導程');

  let excludedOhca = 0;
  if (rawFiles.cpr) {
    const cprTable = readTable(rawFiles.cpr, SQUAD_COLUMN_CANDIDATES);
    const cprColumn = resolveColumnByNames(cprTable.headers, EKG.verify.temsisColumns)?.column;
    if (!cprColumn) throw new Error(`處置勾CPR的匯出檔找不到 TEMSIS 欄，無法排除 OHCA（實際欄名：${cprTable.headers.join('、')}）`);
    const excluded = excludeOhcaCases([ekgChecked, twelveLead], temsisSetOf(cprTable.rows, cprColumn));
    ekgChecked.rows = excluded.kept[0];
    twelveLead.rows = excluded.kept[1];
    excludedOhca = excluded.cases.length;
  }

  const cases = buildDenominatorCases(ekgChecked, twelveLead, []).map((item) => ({
    temsis: item.temsis,
    squad: item.squad,
    caseDate: item.caseDate,
    month: monthRange.label,
    hasProcedure: item.hasProcedure,
    hasTwelveLead: item.hasTwelveLead,
  }));
  return { label: monthRange.label, range: monthRange, total: cases.length, excludedOhca, cases };
}

/**
 * 讀一份匯出檔，整理成 OHCA 排除與聯集都吃得下的形狀。
 * @returns {{label: string, headers: string[], rows: Record<string, unknown>[], temsisColumn: string,
 *   squadColumn: string, caseDateColumn: string|null, arrivalColumn: string|null}}
 */
function parseExport(filePath, label) {
  const table = readTable(filePath, SQUAD_COLUMN_CANDIDATES);
  const columns = resolveEkgColumns(table, resolveColumnByNames);
  const squadColumn = resolveSquadColumn(table.headers, table.rows, SQUAD_COLUMN_CANDIDATES).column;
  log.info(`${label}：${table.rows.length} 筆（分隊欄「${squadColumn}」）`);
  return {
    label,
    headers: table.headers,
    rows: table.rows,
    temsisColumn: columns.temsis,
    squadColumn,
    caseDateColumn: resolveColumnByNames(table.headers, UNLOCK.listColumns.caseDate)?.column ?? null,
    arrivalColumn: columns.arrival,
  };
}

/** 篩一個月裡還沒做過的案件。 */
async function screenMonth(session, population, result, state, options) {
  const pending = population.cases.filter((item) => !isSettled(result.outcomes.get(item.temsis)));
  if (pending.length === 0) {
    log.ok(`${population.label} 全部 ${population.total} 件都篩過了`);
    return;
  }
  log.info(`${population.label} 要篩 ${pending.length} 件（其餘 ${population.total - pending.length} 件上次已篩過）`);

  for (const [position, target] of pending.entries()) {
    if (isLimitReached(result, options)) { result.limited = true; return; }
    log.step(`${population.label} 第 ${position + 1} / ${pending.length} 件：${target.squad}　${maskCode(target.temsis)}`);
    const previous = result.outcomes.get(target.temsis);
    const outcome = await screenWithRetry(session, target, population.range);
    // 使用者填過的判定不能因為重查而消失。
    result.outcomes.set(target.temsis, { ...outcome, manual: previous?.manual ?? null });
    result.screenedThisRun += 1;
    logOutcome(outcome);
    await saveMonthProgress(population.label, result.outcomes).catch((error) => {
      log.warn(`進度存檔失敗（不影響本次結果）：${error instanceof Error ? error.message : String(error)}`);
    });

    state.consecutiveFailures = outcome.failed ? state.consecutiveFailures + 1 : 0;
    if (state.consecutiveFailures >= STEMI.abortAfterConsecutiveFailures) {
      log.warn(`連續 ${state.consecutiveFailures} 件都出錯，先停下來讓你看錯誤訊息（可能登入逾時或畫面改版）。進度都留著，再跑一次會接著跑。`);
      result.aborted = true;
      return;
    }
    await session.page.waitForTimeout(STEMI.settleMs);
  }
}

/** 已經有結論、不必再開系統的（執行出錯的會再試；使用者填過判定的一律不重查）。 */
function isSettled(outcome) {
  if (!outcome) return false;
  if (outcome.manual) return true;
  return !outcome.failed && (outcome.logicVersion ?? 0) >= STEMI.logicVersion;
}

/** 終端機上印一件的結論（不印網址、TEMSIS 已在標題遮過）。 */
function logOutcome(outcome) {
  const text = `${outcome.conclusion}${outcome.source ? `（${outcome.source}）` : ''}：${outcome.reason}`;
  if (outcome.conclusion === CONCLUSION.stemi) log.ok(text);
  else if (outcome.failed || outcome.conclusion === CONCLUSION.suspect || outcome.conclusion === CONCLUSION.unknown) log.warn(text);
  else log.info(text);
}

/**
 * 篩一件，出錯就重試；重試完還是錯就記成「執行出錯」（下次重跑會再試）。
 * @returns {Promise<import('./ekgStemi.mjs').StemiOutcome>}
 */
async function screenWithRetry(session, target, monthRange) {
  let lastError = '';
  for (let attempt = 1; attempt <= STEMI.maxAttemptsPerCase; attempt += 1) {
    try {
      return await screenOneCase(session, target, monthRange);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      if (attempt < STEMI.maxAttemptsPerCase) {
        log.warn(`第 ${attempt} 次出錯（${lastError}），重試`);
        await session.page.waitForTimeout(EKG.verify.settleMs);
      }
    }
  }
  return {
    ...baseOutcome(target),
    conclusion: CONCLUSION.unknown,
    source: SOURCE.none,
    matched: '',
    reason: `執行出錯（已重試 ${STEMI.maxAttemptsPerCase} 次，重跑會再試）：${lastError}`,
    ai: { rows: [], note: '' },
    files: [],
    failed: true,
  };
}

/** 每一筆結果共同的欄位。 */
function baseOutcome(target) {
  return {
    temsis: target.temsis,
    squad: target.squad,
    caseDate: target.caseDate,
    month: target.month,
    hasProcedure: target.hasProcedure,
    hasTwelveLead: target.hasTwelveLead,
    logicVersion: STEMI.logicVersion,
    failed: false,
  };
}

/**
 * 篩一件。
 * @returns {Promise<import('./ekgStemi.mjs').StemiOutcome>}
 */
async function screenOneCase(session, target, monthRange) {
  const { context, page } = session;
  // TEMSIS 來自同一次匯出，系統裡一定有；查不到是畫面沒就緒，丟出去讓上層重試。
  if (await queryByTemsis(page, target.temsis, monthRange) < 0) {
    throw new Error('以 TEMSIS 查不到案件（查詢頁可能還沒就緒，稍後重試）');
  }

  // ---- 1. 傳輸紀錄的 AI 判讀 ----
  const ai = await readAiRows(page);
  const aiVerdict = assessAiRows(ai.rows);
  if (aiVerdict.conclusion !== CONCLUSION.noResult) {
    return { ...baseOutcome(target), ...aiVerdict, source: SOURCE.ai, ai, files: [] };
  }

  // ---- 2. 沒有 AI 判讀結果 → 看同仁上傳的心電圖 ----
  log.info(`${aiVerdict.reason}，改看案件內部的「上傳」`);
  const files = await inspectUploads(session, target, monthRange);
  if (files.problem) {
    return {
      ...baseOutcome(target),
      conclusion: CONCLUSION.unknown,
      source: SOURCE.upload,
      matched: '',
      reason: `${aiVerdict.reason}；${files.problem}`,
      ai,
      files: [],
    };
  }
  const fileVerdict = concludeFromFiles(files.results);
  return {
    ...baseOutcome(target),
    ...fileVerdict,
    reason: `${aiVerdict.reason}；${fileVerdict.reason}`,
    source: fileVerdict.conclusion === CONCLUSION.noResult ? SOURCE.none : SOURCE.upload,
    ai,
    files: files.results,
  };
}

/**
 * 按查詢結果那一列的「傳輸紀錄」，讀 AI 那兩欄（就地換頁，不是彈出視窗）。
 *
 * 找不到按鈕、表格沒出來都**不算錯**：沒有傳輸資料的案件本來就沒有，回空陣列、改看上傳。
 *
 * @param {import('playwright-core').Page} page
 * @returns {Promise<{rows: import('./ekgStemi.mjs').AiRow[], note: string}>}
 */
async function readAiRows(page) {
  const buttons = await findClickables(content(page), EKG.verify.transmissionButtons).catch(() => []);
  if (buttons.length === 0) return { rows: [], note: `查詢結果這一列沒有「${EKG.verify.transmissionButtons[0]}」` };
  if (!await clickMatch(content(page), EKG.verify.transmissionButtons, buttons[0].index)) {
    return { rows: [], note: '傳輸紀錄按鈕在點擊當下消失了' };
  }
  await page.waitForLoadState('load', { timeout: 30000 }).catch(() => {});

  const wanted = [STEMI.aiTimeColumns[0], STEMI.aiStatusColumns[0], STEMI.aiResultColumns[0]];
  const read = (columns) => findRowsWithColumnValue(content(page), columns, wanted, {
    maxRows: STEMI.aiMaxRows,
    maxValueLength: STEMI.aiMaxValueLength,
  }).catch(() => ({ headers: [], matched: [] }));

  // 等那張有 AI 欄的表出現（沒有傳輸資料的案件可能根本不會出現，所以不等太久）。
  const deadline = Date.now() + STEMI.aiTableWaitMs;
  let found = await read(STEMI.aiResultColumns);
  while (found.headers.length === 0 && Date.now() < deadline) {
    await page.waitForTimeout(500);
    found = await read(STEMI.aiResultColumns);
  }
  if (found.headers.length === 0) return { rows: [], note: '傳輸紀錄裡沒有 AI 判讀那張表' };
  // AI 輔助判讀整欄空白時，改讀判讀狀態有值的列：狀態寫「判讀中」「失敗」也是線索（統計用）。
  if (found.matched.length === 0) found = await read(STEMI.aiStatusColumns);

  const rows = found.matched.map((item) => ({
    time: item.values[wanted[0]] ?? '',
    status: item.values[wanted[1]] ?? '',
    result: item.values[wanted[2]] ?? '',
  }));
  return { rows, note: rows.length === 0 ? '傳輸紀錄的 AI 欄都是空白' : '' };
}

/**
 * 進案件內部的「上傳」，把可能是心電圖的檔案抓回來看有沒有 STEMI 標示。
 *
 * @returns {Promise<{results: import('./ekgStemi.mjs').FileResult[], problem?: string}>}
 */
async function inspectUploads(session, target, monthRange) {
  const { context, page } = session;
  const rowIndex = await queryByTemsis(page, target.temsis, monthRange);
  if (rowIndex < 0) throw new Error('回到查詢結果時查不到案件（稍後重試）');
  const sheet = await readSheetInfo(context, page, rowIndex);
  if (!sheet.dispatchNo) return { results: [], problem: '紀錄表上讀不到指派案號，進不了案件內部' };

  const reenter = () => openCaseByDispatchNo(context, page, sheet.dispatchNo, monthRange).then(() => {});
  await reenter();
  const panel = await readUploadPanel(context, page, target.temsis, reenter);
  if (panel?.problem) return { results: [], problem: panel.problem };

  const candidates = orderCandidates(panel?.rows ?? []);
  if (candidates.length === 0) return { results: [] };
  log.info(`上傳清單有 ${candidates.length} 個可能是心電圖的檔案（12 導程／案件影音），抓回來看`);

  const results = [];
  for (const [index, row] of candidates.slice(0, STEMI.maxFilesPerCase).entries()) {
    const fileResult = await inspectOneFile(context, row, target, index + 1);
    results.push(fileResult);
    log.info(`　${fileResult.fileType || '檔案'}（${fileExtension(fileResult.fileName) || '無副檔名'}）：${fileResult.kind}`);
    // 找到一張寫著 STEMI 就夠了，後面不必再看。
    if (fileResult.kind === FILE_KIND.stemi) break;
  }
  return { results };
}

/**
 * 要看的檔案排順序：文字檔（PDF、JSON）先看、照片後看（照片要 OCR，慢）；
 * 同一種裡**同仁上傳的**（案件影音、有刪除鍵的 12 導程）排前面——使用者說要看的是「同仁上傳的那張」。
 *
 * @param {import('./pageFinder.mjs').FileRow[]} rows
 */
function orderCandidates(rows) {
  const { twelveLead, media } = classifyFileRows(rows);
  const rank = (row) => {
    const name = row.links?.[0]?.text || row.links?.[0]?.href || '';
    const handling = mediaHandling(name);
    const byHand = row.manualAdded || media.includes(row);
    return (handling === 'skip' ? 4 : handling === 'image' ? 2 : 0) + (byHand ? 0 : 1);
  };
  return [...twelveLead, ...media]
    .filter((row) => row.links?.length > 0)
    .sort((left, right) => rank(left) - rank(right));
}

/**
 * 抓一個檔案回來判讀。位元組只在這個函式裡，要人看的才存檔。
 * @returns {Promise<import('./ekgStemi.mjs').FileResult>}
 */
async function inspectOneFile(context, row, target, index) {
  const link = row.links[0];
  const fileName = link.text || link.href || '';
  const base = {
    fileName: fileName.replace(/^.*[\\/]/, '').slice(0, 80),
    fileType: row.fileType,
    uploadTime: row.uploadTime,
    manualAdded: Boolean(row.manualAdded),
  };
  const handling = mediaHandling(fileName);
  if (handling === 'skip') return { ...base, kind: FILE_KIND.skipped, why: '影音或壓縮檔，不判讀' };

  const fetched = await fetchMediaBytes(context.request, link.href, EKG.verify.media);
  if (fetched.result) {
    return { ...base, kind: fetched.result.kind === MEDIA_KIND.failed ? FILE_KIND.failed : FILE_KIND.notEcg, why: fetched.result.why };
  }
  const { bytes, response } = fetched;

  let verdict;
  try {
    if (handling === 'image') {
      const mimeType = mimeTypeOf(fileName, response.headers()['content-type']);
      // 讀到 STEMI 就停；沒讀到就把每一輪都跑完（STEMI 字樣可能只在某一輪讀得出來）。
      const shouldStop = (soFar) => detectStemi(soFar, { ocr: true }).verdict === TEXT_VERDICT.stemi;
      const { text } = await readImageText(context, bytes, mimeType, shouldStop);
      verdict = classifyFileText(text, { ocr: true, looksLikeEcg: looksLikeTwelveLead(normalizeOcrText(text)).is });
    } else {
      const text = await bytesToText(bytes, fileName);
      verdict = classifyFileText(text, { ocr: false, looksLikeEcg: looksLikeTwelveLead(text).is });
      // 掃描成 PDF 的心電圖抽不到字：不能當成「不是心電圖」默默略過，要列給人看。
      if (fileExtension(fileName) === 'pdf' && !text.trim()) {
        verdict = { kind: FILE_KIND.unclear, matched: '', why: 'PDF 裡抽不到文字（可能是掃描檔），請自己看' };
      }
    }
  } catch (error) {
    verdict = { kind: FILE_KIND.failed, matched: '', why: `檔案抓回來了但解析不了：${error instanceof Error ? error.message : String(error)}` };
  }

  const result = { ...base, ...verdict };
  const worthSaving = [FILE_KIND.stemi, FILE_KIND.weak, FILE_KIND.unclear, FILE_KIND.failed].includes(verdict.kind);
  if (worthSaving && (handling === 'image' || fileExtension(fileName) === 'pdf')) {
    const savedAs = await saveForReview(target, index, fileName, bytes);
    if (savedAs) result.savedAs = savedAs;
  }
  return result;
}

/**
 * 把要人看的檔案存進功能資料夾的 `心電圖照片/{YYYY-MM}/`。
 *
 * 檔名只用分隊／日期／TEMSIS 末 4 碼（同仁會拿患者姓名當原始檔名，不沿用）；
 * 同一件同一個序號永遠同名，重跑直接覆蓋。
 *
 * @returns {Promise<string|null>} 相對於功能資料夾的路徑（寫進 Excel 的超連結用）
 */
async function saveForReview(target, index, originalName, bytes) {
  if (!bytes || bytes.length === 0) return null;
  const extension = (fileExtension(originalName) || 'bin').replace(/[^a-z0-9]/g, '').slice(0, 8);
  const day = String(target.caseDate ?? '').replace(/\D/g, '').slice(4, 8) || '0000';
  const tail = String(target.temsis ?? '').slice(-4) || '0000';
  const relative = path.join(STEMI.photoFolder, target.month, `${target.squad || '未知分隊'}-${day}-${tail}-${index}.${extension}`);
  try {
    const fullPath = path.join(PATHS.stemiDir, relative);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, bytes);
    return relative;
  } catch (error) {
    log.warn(`要你看的心電圖存不下來：${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
