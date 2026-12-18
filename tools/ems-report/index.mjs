#!/usr/bin/env node
/**
 * 救護紀錄表查詢工具 CLI。
 *
 * 一般使用請雙擊專案的「捷徑\救護預警統計.bat」，不需要記這些指令。
 *
 * 用法：
 *   npm run tool:ems -- monthly              月度報表：預警比率 ＋ 心電圖傳輸率一次做完
 *   npm run tool:ems -- run                  只做到院前預警比率（預設查上個月）
 *   npm run tool:ems -- ekg                  只做 12 導程心電圖到院前傳輸率
 *   npm run tool:ems -- ekg --limit=5        只逐案查核前 5 件（先確認判斷正確再跑整月）
 *   npm run tool:ems -- ekg --squad=平鎮分隊 只查核某一分隊，逐件印出判定（分隊來對數字時用）
 *   npm run tool:ems -- ekg --no-verify      跳過逐案查核，只看原始件數（很快）
 *   npm run tool:ems -- traffic              二級以上因交通事故救護案件（填成來文格式的一覽表）
 *   npm run tool:ems -- <指令> --month=2026-06  指定月份
 *   npm run tool:ems -- <指令> --keep-raw    保留系統匯出的原始檔（含個資）
 *   npm run tool:ems -- probe                自動探測頁面結構（開發／改版時用）
 *   npm run tool:ems -- probe --manual       改為手動點選的探測模式
 *   npm run tool:ems -- check-sheet          檢查增減用的 Google 試算表能否讀取
 *   npm run tool:ems -- unlock               試跑：只找出該解哪一張，不會動到系統
 *   npm run tool:ems -- unlock --execute     真的按下「調整為未結案」
 *   npm run tool:ems -- unlock --temsis=A,B  直接指定 TEMSIS，不用互動輸入
 *   npm run tool:ems -- unlock-online        試跑：看網頁上有哪些待處理的解鎖工單
 *   npm run tool:ems -- unlock-online --execute  真的解鎖，並把結果回寫網頁
 *   npm run tool:ems -- unlock-watch         常駐監看：只維持登入不解鎖（可用來測登入能撐多久）
 *   npm run tool:ems -- unlock-watch --execute   常駐監看：有人送出申請就立刻處理
 *   npm run tool:ems -- device-reset         試跑：看裝置管理裡有哪些卡在「持續取得資料」
 *   npm run tool:ems -- device-reset --execute   真的把那些裝置先鎖定再啟用
 *   npm run tool:ems -- revision-check       解鎖過的案件結案了沒？結案就比對解鎖前後的紀錄表
 *   npm run tool:ems -- revision-report      解鎖修改紀錄（第二階段）：上個月這一批已結案的修改內容（最後兩欄填佐證審核；列過的下一批不重複）
 *   npm run tool:ems -- revision-report --from=2026-10-01 --to=2026-10-15   指定日期範圍（依解鎖時間）
 *   npm run tool:ems -- sheet-sample         取 3 張最近的紀錄表，寫出遮蔽過個資的版面結構（規劃比對用）
 *   npm run tool:ems -- open-cases           未結案案件統整（會問日期範圍）
 *   npm run tool:ems -- open-cases --from=2026-09-01 --to=2026-09-30   直接指定日期範圍
 *   npm run tool:ems -- guides               把篩選說明印成 PDF（放在 out/篩選說明/，不必登入）
 *   npm run tool:ems -- stemi                心電圖 STEMI 篩檢（會問期間，寫月份即可，例如 114/11 到 115/11）
 *   npm run tool:ems -- stemi --from=114/11 --to=115/11   直接指定期間（逐月查詢，每月與合計的總數與 STEMI 數）
 *   npm run tool:ems -- stemi --limit=5      試跑：只篩 5 件，看 AI 欄讀出什麼字
 *   npm run tool:ems -- stemi --ai-only --from=114/11 --to=115/11   只看傳輸紀錄的 AI 判讀（不看上傳，快很多）
 *   npm run tool:ems -- stemi --check        指定案件驗證：貼幾個 TEMSIS，傳輸紀錄與上傳的心電圖兩邊都看（不寫 Excel、不記進度）
 *   npm run tool:ems -- stemi --temsis=A,B   同上，直接指定 TEMSIS，不用互動輸入
 *
 * 任何指令都可加 --fresh-login：捨棄上次保存的登入狀態，強制重新登入。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { runAutoProbe, runInteractiveProbe } from './probe.mjs';
import { startSession } from './session.mjs';
import {
  resolveMonthRange,
  getRecentRange,
  getPreviousMonthRange,
  buildCustomRange,
  buildMonthOrDateRange,
  countRangeDays,
  splitRangeByMonth,
} from './dateRange.mjs';
import { runUnlockFlow, promptTemsisList, printUnlockSummary } from './unlock.mjs';
import { runUnlockWatch } from './unlockWatch.mjs';
import { resetStuckDevicesSafely } from './deviceReset.mjs';
import { checkRevisionsSafely } from './revisionCheck.mjs';
import { writeRevisionReport } from './revisionMonthly.mjs';
import { countDueToday, loadTracker, shouldBackupRequest } from './revisionTrack.mjs';
import { TRACKER_FILE } from './sheetBackup.mjs';
import { runSheetSample } from './sheetSample.mjs';
import { runOpenCaseFlow, removeProgress } from './openCasesFlow.mjs';
import { printOpenCaseSummary, writeOpenCaseReport } from './openCasesReport.mjs';
import {
  closeQueue,
  connectQueue,
  fetchPendingRequests,
  markRunning,
  saveResult,
} from './unlockQueue.mjs';
import { exportBothDatasets } from './scrape.mjs';
import { runStemiCheck, runStemiScreening } from './ekgStemiFlow.mjs';
import { CONCLUSION, prepareReportOutcomes, summarizeByMonth } from './ekgStemi.mjs';
import {
  buildStemiWorkbook,
  printStemiSummary,
  readStemiDecisions,
  stemiReportPath,
  writeStemiReport,
} from './ekgStemiReport.mjs';
import { readTable, describeWorkbook } from './workbook.mjs';
import {
  resolveSquadColumn,
  resolveColumnByNames,
  countBySquad,
  countUnionBySquad,
  rowsNotIn,
  buildComparison,
  includeAllSquads,
  groupByBrigade,
  sortByRatioDesc,
  applyAdjustments,
} from './aggregate.mjs';
import { printReport, writeReport } from './report.mjs';
import { exportEkgDatasets } from './ekgScrape.mjs';
import { exportTrafficCaseDatasets } from './trafficScrape.mjs';
import {
  mergeSheetPairs,
  buildDocumentTable,
  countIncompleteIdentities,
} from './trafficCases.mjs';
import { writeTrafficCaseReport } from './trafficReport.mjs';
import { runEkgDiagnose } from './ekgDiagnose.mjs';
import { diagnoseOhca } from './ekgOhca.mjs';
import {
  resolveEkgColumns,
  buildCaseList,
  verifyEkgCases,
  countsAsNumerator,
  countVerifiedBySquad,
  progressFilePath,
  VERDICT,
} from './ekgVerify.mjs';
import { writeMissingProcedureList, writeRemarkList } from './ekgLists.mjs';
import {
  readDecisions,
  applyDecisions,
  buildReviewRows,
  mergeReviewRows,
  writeReviewList,
  DECISION,
  REVIEW_COLUMN,
} from './ekgReview.mjs';
import {
  buildUnalertedCases,
  collectTemsis,
  indexUnalertedSquads,
  markDeducted,
  writeUnalertedList,
} from './alertLedger.mjs';
import {
  auditAdjustments,
  buildAuditRows,
  countApprovedBySquad,
  printAuditReport,
} from './adjustAudit.mjs';
import { buildDenominatorCases, writeLedger } from './ekgLedger.mjs';
import {
  applyAppealSheet,
  appealedCaseTemsis,
  fetchAppealSheet,
  resolveAppealColumns,
  parseAppeals,
} from './ekgAppeal.mjs';
import { writeRunSummary } from './ekgSummary.mjs';
import { bundleMonthlyOutputs } from './bundle.mjs';
import { writeGuidePdfs } from './guidePdf.mjs';
import { pruneOldOutputs, removeLegacyTwins } from './retention.mjs';
import { assertMigrated, migrateLegacyOutputs } from './outputMigration.mjs';
import { monthlyFileName } from './fileNames.mjs';
import {
  SQUAD_COLUMN_CANDIDATES,
  TEMSIS_CODE_LENGTH,
  EKG,
  PATHS,
  BRIGADES,
  REPORT_FORMAT,
  REPORT_PROFILES,
  TRAFFIC_CASE_REPORT,
  UNLOCK,
  OPEN_CASES,
  GUIDES,
  STEMI,
} from './config.mjs';
import { excludeOhcaCases, temsisSetOf, EXCLUDED_REASON } from './ekgExclude.mjs';
import {
  resolveSheetSource,
  fetchSheetRows,
  describeSheet,
  resolveAdjustColumns,
  countAdjustmentsBySquad,
  collectAdjustRows,
} from './adjustSheet.mjs';
import { log, closePrompt, enableLiveLog, prompt, writeLogFile } from './logger.mjs';
import { maskCode } from './sheetFields.mjs';

/** 操作備忘的檔名（原始檔在 `tools/ems-report/`，執行時複製到 `捷徑/月度報表/`）。 */
const HOW_TO_FILE_NAME = '月度報表怎麼跑.md';

/**
 * 月度報表系列的指令：會複製操作備忘、讀回或寫進 `捷徑/月度報表/` 底下的月報表資料夾。
 * （二級交通事故 `traffic` 有自己的資料夾，不在這裡。）
 */
const MONTHLY_COMMANDS = ['run', 'ekg', 'monthly'];

/** 可用的指令。 */
const COMMANDS = [
  'run', 'ekg', 'ekg-diag', 'ekg-ohca', 'traffic', 'monthly', 'probe',
  'check-sheet', 'check-ekg-sheet',
  'unlock', 'unlock-online', 'unlock-watch', 'device-reset', 'revision-check', 'revision-report', 'sheet-sample',
  'open-cases', 'guides', 'stemi',
];

/**
 * @typedef {Object} CliOptions
 * @property {'probe'|'run'|'ekg'|'ekg-diag'|'ekg-ohca'|'traffic'|'monthly'|'check-sheet'
 *   |'check-ekg-sheet'|'unlock'
 *   |'unlock-online'|'unlock-watch'|'device-reset'|'revision-check'|'revision-report'|'sheet-sample'|'open-cases'
 *   |'guides'|'stemi'} command
 * @property {string|undefined} month
 * @property {boolean} keepRaw
 * @property {boolean} manual
 * @property {string[]} temsis
 * @property {boolean} dryRun
 * @property {boolean} freshLogin
 * @property {number|undefined} limit 心電圖逐案查核只跑前幾件
 * @property {string|undefined} squad 心電圖逐案查核只跑某一分隊（診斷用，不產生正式報表）
 * @property {boolean} verify 心電圖是否逐案查核上傳時間
 * @property {string|undefined} from 未結案案件統整的起日（`--from=`）
 * @property {string|undefined} to 未結案案件統整的迄日（`--to=`）
 * @property {boolean} check STEMI 篩檢改跑指定案件驗證（`--check`；給了 `--temsis=` 也算）
 * @property {boolean} aiOnly STEMI 篩檢只看傳輸紀錄的 AI 判讀、不看上傳（`--ai-only`；TOOLS_SPEC 10.12）
 */

/** 解析 `--limit=N`；給了不是正整數的值就直接報錯，不默默忽略。 */
function parseLimit(args) {
  const raw = args.find((arg) => arg.startsWith('--limit='))?.split('=')[1];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--limit 必須是 1 以上的整數，收到：${raw}`);
  }
  return value;
}

/** 解析命令列參數。 */
function parseArgs(argv) {
  const args = argv.slice(2);
  const command = args.find((arg) => !arg.startsWith('--')) ?? 'run';
  if (!COMMANDS.includes(command)) {
    throw new Error(`未知的指令：${command}（可用：${COMMANDS.join('、')}）`);
  }
  const temsisArg = args.find((arg) => arg.startsWith('--temsis='))?.split('=')[1] ?? '';
  return {
    command,
    month: args.find((arg) => arg.startsWith('--month='))?.split('=')[1],
    keepRaw: args.includes('--keep-raw'),
    limit: parseLimit(args),
    /**
     * 只查核某一分隊。分隊拿著自己的數字來對時，重跑整月要一兩個小時，
     * 而真正要看的往往只有那幾件（2026-08-10 平鎮分隊來問時發現）。
     */
    squad: args.find((arg) => arg.startsWith('--squad='))?.split('=')[1]?.trim() || undefined,
    /**
     * 心電圖的逐案查核很花時間（每件要開好幾個畫面）。
     * `--no-verify` 可以先看原始件數，確認查詢條件抓對了再跑完整流程。
     */
    verify: !args.includes('--no-verify'),
    /** probe 預設全自動；自動導航失敗時可用 --manual 改回手動點選。 */
    manual: args.includes('--manual'),
    temsis: temsisArg.split(/[\s,，;；]+/).filter(Boolean),
    /**
     * unlock **預設是試跑**（只定位不動手），要真的解鎖必須明確加 `--execute`。
     * 解鎖不可復原，預設值就該是安全的那一邊；`--dry-run` 寫不寫都一樣是試跑。
     */
    dryRun: !args.includes('--execute'),
    /** 保存的登入狀態怪怪的時候，用這個強制重新登入。 */
    freshLogin: args.includes('--fresh-login'),
    /** 未結案案件統整的日期範圍（兩個都給才算數，只給一個會在用到時報錯）。 */
    from: args.find((arg) => arg.startsWith('--from='))?.split('=')[1]?.trim() || undefined,
    to: args.find((arg) => arg.startsWith('--to='))?.split('=')[1]?.trim() || undefined,
    /** STEMI 篩檢的指定案件驗證：只看貼上的幾件，兩條路都看（見 TOOLS_SPEC 10.11）。 */
    check: args.includes('--check'),
    /**
     * STEMI 篩檢只看傳輸紀錄的 AI 判讀、不看上傳（使用者 2026-12-18：完整篩檢每件約 30 秒、
     * 整段要跑二十多個小時，先單純算 AI 判讀有 STEMI 的就好；見 TOOLS_SPEC 10.12）。
     */
    aiOnly: args.includes('--ai-only'),
  };
}

/**
 * 讀取一份匯出檔並依分隊計數。
 * 欄名屬於檔案結構（非個人資料），完整記錄下來，日後欄位變動時可直接對照。
 *
 * @returns {{table: import('./workbook.mjs').TableData, column: string, counts: Map<string, number>}}
 *   心電圖流程還要用同一份 `table` 取出 TEMSIS 與到院時間，故一併回傳，不重讀檔案。
 */
function countFile(filePath, label) {
  const table = readTable(filePath, SQUAD_COLUMN_CANDIDATES);
  log.info(`${label}：${table.rows.length} 筆、${table.headers.length} 欄`);

  const { column, reason } = resolveSquadColumn(table.headers, table.rows, SQUAD_COLUMN_CANDIDATES);
  const counts = countBySquad(table.rows, column);
  log.info(`  分隊欄位判定為「${column}」（${reason}），共 ${counts.size} 個分隊`);

  // 匯出檔有 200 多欄，全列會把紀錄檔灌爆；只有在判定沒把握時才列出完整欄名供排查。
  if (!reason.startsWith('內容')) {
    log.info(`  完整欄名：${table.headers.join(' ｜ ')}`);
  }

  // 全市分隊數量約 40 個，只算出 1~2 個幾乎必然是選錯欄位，早點擋下來免得產出錯誤報表。
  if (counts.size < 3 && table.rows.length > 100) {
    throw new Error(
      `分隊欄位判定可能有誤：${table.rows.length} 筆資料只分出 ${counts.size} 個分隊。` +
        `目前選中「${column}」。實際欄位有：${table.headers.join('、')}`,
    );
  }
  return { table, column, counts };
}

/** 刪除含個案明細的原始匯出檔。 */
async function removeRawFiles(rawFiles) {
  for (const filePath of Object.values(rawFiles)) {
    await fs.rm(filePath, { force: true });
  }
  log.ok('已刪除系統匯出的原始明細檔（只留下不含個資的統計報表）');
}

/** 匯出檔解析失敗時，印出「只有結構、沒有資料」的診斷資訊。 */
function reportParseFailure(rawFiles) {
  log.warn('原始匯出檔已保留，供比對格式使用（含個案明細，處理完請自行刪除）：');
  for (const [key, filePath] of Object.entries(rawFiles)) {
    log.info(`  ${key}：${filePath}`);
    try {
      const info = describeWorkbook(filePath);
      log.info(`    工作表=${info.sheetName} 列數=${info.rowCount} 欄數=${info.columnCount}`);
      log.info(`    第一列：${info.firstRowTexts.filter(Boolean).join(' | ')}`);
    } catch (error) {
      log.info(`    無法解析：${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/**
 * 把 `countFile()` 的結果轉成未預警清冊要的來源格式。
 * @param {{table: {headers: string[], rows: Record<string, unknown>[]}, column: string}} parsed
 */
function toAlertSource({ table, column }) {
  return { headers: table.headers, rows: table.rows, squadColumn: column };
}

/**
 * 產出未預警逐案清冊；失敗時只警告，不讓正式報表跟著做不出來。
 *
 * 這份是附帶產物（給分隊對數字、給使用者查扣除用），比率報表才是主要目的。
 * 為了一份清冊寫不出來就讓整個月的報表作廢並不划算——原始匯出檔刪掉後
 * 要重跑得再登入查一次。
 *
 * @param {import('./alertLedger.mjs').UnalertedCase[]} cases 已標記扣除狀態的案件
 * @param {unknown[][]} auditRows 增減試算表的逐列對帳結果
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 */
async function writeUnalertedCases(cases, auditRows, monthRange) {
  try {
    await writeUnalertedList(cases, auditRows, monthRange);
  } catch (error) {
    log.warn(
      `未預警逐案清冊產出失敗（不影響比率報表）：${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * 把操作備忘複製到報表資料夾。
 *
 * 使用者 2026-09-08 要求：想不起來月度報表怎麼跑時，要能**直接在放報表的資料夾裡點開**，
 * 不必先想起專案在哪。原始檔留在 `tools/ems-report/`（進版控、多台電腦同步得到），
 * 每次執行覆蓋一份到月度報表資料夾（2026-12-02 起是 `捷徑/月度報表/`，跟捷徑放一起），兩邊內容一定一致。
 *
 * 複製失敗只警告：這只是備忘，不值得讓整個月的報表因此做不出來。
 */
async function copyHowToFile() {
  const source = path.join(PATHS.toolDir, HOW_TO_FILE_NAME);
  const target = path.join(PATHS.monthlyDir, HOW_TO_FILE_NAME);
  try {
    await fs.mkdir(PATHS.monthlyDir, { recursive: true });
    await fs.copyFile(source, target);
  } catch (error) {
    log.warn(`操作備忘複製失敗（不影響報表）：${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * 完整流程：查詢 → 匯出兩份 → 依分隊彙總 → 產出報表 → 刪除原始明細。
 * @param {import('./session.mjs').EmsSession} session
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @param {boolean} keepRaw
 */
async function runReportFlow(session, monthRange, keepRaw) {
  const rawFiles = await exportBothDatasets(session.context, session.page, monthRange);

  log.step('解析匯出檔並依分隊彙總');
  let stats;
  /** 送醫但沒有到院前預警的每一件；同時是增減試算表對帳的名單。 */
  let unalertedCases = [];
  /** 當月全部送醫案件的 TEMSIS，對帳要用它分辨「有預警」與「查無此案」。 */
  let transportedTemsis = new Set();
  try {
    const total = countFile(rawFiles.total, '總案件');
    const alert = countFile(rawFiles.alert, '到院前預警案件');
    stats = buildComparison(total.counts, alert.counts);
    unalertedCases = buildUnalertedCases(toAlertSource(total), toAlertSource(alert));
    transportedTemsis = collectTemsis(toAlertSource(total));
    log.info(`送醫但沒有到院前預警：${unalertedCases.length} 件（增減試算表只能扣這些案件）`);
  } catch (error) {
    log.fail('解析匯出檔', error);
    reportParseFailure(rawFiles);
    throw error;
  }

  const adjusted = await adjustStats(stats, monthRange, unalertedCases, transportedTemsis);
  stats = adjusted.stats;

  // 未預警逐案清冊：報表只有比率，分隊來問「沒預警的是哪幾件」時要答得出來。
  // ⚠ 一定要在刪掉原始匯出檔之前做完——那兩份檔案是唯一的資料來源。
  await writeUnalertedCases(
    markDeducted(unalertedCases, adjusted.deductedTemsis),
    adjusted.auditRows,
    monthRange,
  );

  if (stats.length === 0) {
    log.warn('查詢結果沒有任何案件，請確認查詢期間是否正確。');
  }

  // 0 件的分隊也列出來（使用者 2026-11-13 要求），讓大家知道不是漏掉。
  const listedStats = includeAllSquads(stats, BRIGADES);
  const { rows: groupedRows, unmapped } = groupByBrigade(listedStats, BRIGADES, REPORT_FORMAT.unmappedGroupName);
  if (unmapped.length > 0) {
    log.warn(
      `有 ${unmapped.length} 個單位不在大隊對應表內，已歸入「${REPORT_FORMAT.unmappedGroupName}」：` +
        `${unmapped.join('、')}。若是新設或改隸分隊，請更新 config.mjs 的 BRIGADES。`,
    );
  }
  const sortedStats = sortByRatioDesc(listedStats);

  printReport(groupedRows, sortedStats, monthRange);
  await writeReport(groupedRows, sortedStats, monthRange);

  if (keepRaw) {
    log.warn(`依 --keep-raw 保留原始明細檔於 ${path.dirname(rawFiles.total)}（含個資，請自行妥善處理）`);
  } else {
    await removeRawFiles(rawFiles);
  }
}

/**
 * 二級以上因交通事故救護案件：兩次查詢與匯出 → 合併兩張工作表 → 填成來文格式。
 *
 * 「第二級以上」＝到院後檢傷分級第 1、2 級，系統的下拉只能單選，故分兩次查。
 * 兩份匯出檔各含兩張工作表，來文要的欄位分散在裡面，靠救護紀錄表單號串起來。
 *
 * @param {import('./session.mjs').EmsSession} session
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @param {CliOptions} options
 */
async function runTrafficCaseFlow(session, monthRange, options) {
  const levelExports = await exportTrafficCaseDatasets(session.context, session.page, monthRange);

  log.step('合併兩張工作表並整理成來文格式');
  const { cases, problems: mergeProblems } = mergeSheetPairs(
    levelExports.map((item) => ({
      levelLabel: item.levelLabel,
      mainRows: item.mainRows,
      patientRows: item.patientRows,
    })),
    TRAFFIC_CASE_REPORT.joinKeyColumn,
  );
  const table = buildDocumentTable(
    cases,
    TRAFFIC_CASE_REPORT.columnMap,
    TRAFFIC_CASE_REPORT.dateColumn,
  );

  for (const level of levelExports) {
    log.info(`${level.levelLabel}：${level.mainRows.length} 件`);
  }
  log.info(`合併後共 ${table.rows.length} 件`);
  for (const problem of [...mergeProblems, ...table.problems]) log.warn(problem);

  if (table.rows.length === 0) {
    log.warn('這個月沒有符合條件的案件，仍會產出一份只有標題的來文格式檔。');
  }

  const { unknownName, missingId } = countIncompleteIdentities(
    table,
    TRAFFIC_CASE_REPORT.identityCheck,
  );
  if (unknownName > 0 || missingId > 0) {
    // 使用者 2026-09-01 表示「不詳就填不詳，沒關係」，因此照系統的值原樣填，
    // 這裡只是把件數講出來讓人心裡有數，不是要人去補。
    log.info(
      `其中姓名為「不詳」或空白的有 ${unknownName} 件、沒有身分證字號的有 ${missingId} 件，` +
        '已照系統的值原樣填入（無主病患或外籍人士本來就會這樣）。',
    );
  }

  await writeTrafficCaseReport(table, monthRange);

  const rawFiles = Object.fromEntries(
    levelExports.filter((item) => item.filePath).map((item) => [item.levelLabel, item.filePath]),
  );
  if (options.keepRaw) {
    log.warn(`依 --keep-raw 保留原始明細檔於 ${PATHS.rawDir}（含個資，請自行妥善處理）`);
  } else if (Object.keys(rawFiles).length > 0) {
    await removeRawFiles(rawFiles);
  }
}

/**
 * 把申訴表的調整加到原本的分隊件數上。
 *
 * **回傳新的 Map，不改動輸入**：`union.counts` 之後還會被拿去對照，
 * 就地改掉的話「調整前是多少」就永遠問不出來了。
 *
 * @param {Map<string, number>} base
 * @param {Map<string, number>|undefined|null} extra 沒有申訴表時為 null
 * @returns {Map<string, number>}
 */
function mergeCounts(base, extra) {
  if (!extra || extra.size === 0) return base;
  const merged = new Map(base);
  for (const [squad, count] of extra) {
    merged.set(squad, (merged.get(squad) ?? 0) + count);
  }
  return merged;
}

/**
 * 分子必定是分母的子集合，超過就是**程式算錯了**。
 *
 * 分母是「有勾 EKG檢查 ∪ 有 12 導程」的聯集，分子是後者中查核通過的那些，
 * 因此數學上不可能超過。真的超過只有一個解釋：**聯集去重失敗**
 * （最可能是某份匯出檔的 TEMSIS 欄抓錯，導致同一件案子被算成兩件、或根本沒被納入分母）。
 *
 * 這種錯誤產出的報表看起來完全正常，不主動檢查就會一路錯下去。
 *
 * @param {Map<string, number>} denominatorCounts 聯集後的分母
 * @param {Map<string, number>} numeratorCounts 查核通過的分子
 */
function warnIfNumeratorExceedsDenominator(denominatorCounts, numeratorCounts) {
  const sum = (counts) => [...counts.values()].reduce((total, count) => total + count, 0);
  const denominatorTotal = sum(denominatorCounts);
  const numeratorTotal = sum(numeratorCounts);

  const broken = [...numeratorCounts]
    .filter(([squad, count]) => count > (denominatorCounts.get(squad) ?? 0))
    .map(([squad, count]) => `${squad}（${count}>${denominatorCounts.get(squad) ?? 0}）`);
  if (numeratorTotal <= denominatorTotal && broken.length === 0) return;

  log.warn('⚠⚠ 分子比分母還多，這在數學上不可能，報表數字不可採用 ⚠⚠');
  log.warn(`　全局：分子 ${numeratorTotal} 件 > 分母 ${denominatorTotal} 件`);
  if (broken.length > 0) {
    log.warn(`　分隊：${broken.slice(0, 10).join('、')}${broken.length > 10 ? ` 等 ${broken.length} 隊` : ''}`);
  }
  log.warn('　分子是分母的子集合，超過代表聯集去重失敗——最可能是某份匯出檔的 TEMSIS 欄抓錯。');
  log.warn('　請看上方「TEMSIS 欄判定為…」那兩行，確認兩份檔案都抓到正確的欄位。');
}

/**
 * 把排除掉的 OHCA 案件**逐件印在終端機上**（使用者 2026-09-03 要求）。
 *
 * 只印件數是不夠的：分隊拿自己的數字來對時，第一句話一定是「少的是哪幾件」。
 * 當場印出來，就不必為了看三、四件案子去翻執行報告。
 *
 * TEMSIS 只印末 4 碼——終端機的每一行都會寫進執行紀錄檔，標準與執行報告一致；
 * 要完整編號請開逐案判定表（`out/internal/`，不對外）。
 *
 * @param {ReturnType<typeof excludeOhcaCases>} result
 */
function printExcludedCases(result) {
  const listed = [...result.countsBySquad]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'zh-Hant'))
    .map(([squad, count]) => `${squad} ${count} 件`);
  log.warn(`已排除 ${result.cases.length} 件 OHCA 案件（處置勾CPR），分母與分子都不計入。`);
  log.info(`　原因：${EXCLUDED_REASON}`);
  log.info(`　各分隊：${listed.join('、')}`);
  log.info('　逐件如下（TEMSIS 只印末 4 碼，完整編號見逐案判定表）：');
  const shown = result.cases.slice(0, EKG.excludedCaseListLimit);
  for (const [position, item] of shown.entries()) {
    log.info(
      `　${position + 1}. ${item.squad}　${item.caseDate}　${maskCode(item.temsis)}`
        + `　（原本出現在：${item.from}）`,
    );
  }
  const hidden = result.cases.length - shown.length;
  if (hidden > 0) log.info(`　…另有 ${hidden} 件沒印出來，完整清單見執行報告。`);
  log.info('　這幾件不是默默消失：執行報告與逐案判定表上都有，判定寫「排除：處置勾CPR」。');
}

/**
 * 把「處置勾了 CPR」的案件從兩份匯出檔裡拿掉（**就地改寫 `table.rows`**）。
 *
 * 就地改寫是刻意的：後面每一段（聯集、差集清冊、逐案查核、逐案判定表）都直接讀
 * `table.rows`，在這裡一次排乾淨，就不必在十幾個地方各記得過濾一次——
 * 漏掉任何一處都會產出「分母排除了、分子沒排除」這種對不起來的報表。
 *
 * @param {string|null} cprFilePath 處置勾 CPR 的匯出檔；沒開啟排除時為 null
 * @returns {{cases: import('./ekgExclude.mjs').ExcludedCase[],
 *   countsBySquad: Map<string, number>, total: number}}
 */
function applyCprExclusion(cprFilePath, ekgChecked, numerator) {
  const empty = { cases: [], countsBySquad: new Map(), total: 0 };
  if (!cprFilePath) {
    log.info('未開啟「排除處置勾CPR的案件」（config 的 EKG.excludeCprCases）。');
    return empty;
  }

  const cprTable = readTable(cprFilePath, SQUAD_COLUMN_CANDIDATES);
  const cprTemsisColumn = resolveColumnByNames(cprTable.headers, EKG.verify.temsisColumns)?.column;
  if (!cprTemsisColumn) {
    throw new Error(
      `處置勾CPR的匯出檔找不到 TEMSIS 欄，無法排除 OHCA 案件。`
        + `實際欄名有：${cprTable.headers.join('、')}`,
    );
  }
  const excluded = temsisSetOf(cprTable.rows, cprTemsisColumn);
  log.info(`整月處置勾了 CPR 的案件：${excluded.size} 件（依規則視為 OHCA）`);

  const sourceOf = (parsed, label) => ({
    rows: parsed.table.rows,
    temsisColumn: resolveColumnByNames(parsed.table.headers, EKG.verify.temsisColumns)?.column ?? '',
    squadColumn: parsed.column,
    caseDateColumn: resolveColumnByNames(parsed.table.headers, UNLOCK.listColumns.caseDate)?.column ?? null,
    label,
  });
  const sources = [
    sourceOf(ekgChecked, '有勾EKG檢查'),
    sourceOf(numerator, '有12導程'),
  ];
  const result = excludeOhcaCases(sources, excluded);

  // 就地換掉資料列，後面所有統計自動跟著變。
  // ⚠ 拿掉的那些列要留著給申訴表比對用（見下方 removedRows）。
  ekgChecked.table.rows = result.kept[0];
  numerator.table.rows = result.kept[1];
  const removedRows = { ekgChecked: result.removed[0], twelveLead: result.removed[1] };

  if (result.cases.length === 0) {
    log.ok('這個月的分母裡沒有處置勾 CPR 的案件，不需要排除。');
    return empty;
  }
  printExcludedCases(result);
  return {
    cases: result.cases,
    countsBySquad: result.countsBySquad,
    total: result.cases.length,
    removedRows,
  };
}

/**
 * 跑完之後在終端機上印一段**執行結果**（使用者 2026-09-03 要求）。
 *
 * 跑一次要一兩個小時，回來時螢幕上是幾千行查核紀錄。最後這一段的用意，
 * 是讓人不必往回捲、也不必開檔案，就看得到「這個月到底是多少、扣掉了幾件」。
 *
 * 分子不完整時（`incomplete`）**先講不能用**再講數字：這種情況下的比率一定偏低，
 * 印得跟正式結果一樣會被誤當成真的。
 *
 * @param {Object} input
 * @param {import('./dateRange.mjs').MonthRange} input.monthRange
 * @param {Map<string, number>} input.denominatorCounts 已含申訴調整
 * @param {Map<string, number>} input.numeratorCounts 已含申訴調整
 * @param {{cases: import('./ekgExclude.mjs').ExcludedCase[]}} input.excluded
 * @param {import('./ekgVerify.mjs').VerifyOutcome[]} input.outcomes
 * @param {Object|null} input.appeals `applyAppealSheet()` 的回傳
 * @param {string} input.incomplete 非空字串代表這份數字不能當正式報表
 * @param {unknown[][]} [input.remarkRows] 到院後補述理由清冊的資料列（使用者要求直接列在畫面上）
 * @param {string|null} [input.reviewListPath] 人工判定清單的路徑
 * @param {number} [input.reviewPending] 人工判定清單上還沒填的件數
 */
function printRunResult(input) {
  const sum = (counts) => [...(counts?.values() ?? [])].reduce((total, count) => total + count, 0);
  const denominator = sum(input.denominatorCounts);
  const numerator = sum(input.numeratorCounts);
  const ratio = denominator === 0 ? '—' : `${((numerator / denominator) * 100).toFixed(1)}%`;
  // 判定不出來、但你已經填了人工判定或分隊有申訴的，最後算不算已經定了，不必再提醒（2026-12-02 改）。
  const appealedTemsis = appealedCaseTemsis(input.appeals?.results);
  const pending = input.outcomes.filter((item) => item.verdict === VERDICT.unknown
    && !item.manual && !appealedTemsis.has(item.temsis)).length;
  const appealed = sum(input.appeals?.numerator);

  log.step(`執行結果（${input.monthRange.label}）`);
  if (input.incomplete) {
    log.warn(`⚠ 因為${input.incomplete}，下面的數字**不是正式結果**，只能拿來核對欄位。`);
  }
  log.info(`　分母（EKG或12導程）：${denominator} 件`);
  log.info(`　分子（到院前傳出）：${numerator} 件`);
  log.info(`　全局傳輸率：${ratio}`);
  log.info(`　已排除（處置勾CPR＝OHCA）：${input.excluded?.cases.length ?? 0} 件，分母分子都沒算`);
  if (pending > 0) log.warn(`　判定不出來、也還沒有人工判定或申訴：${pending} 件（不計入分子，比率會略低於實際）`);
  if (appealed > 0) log.info(`　申訴補回分子：${appealed} 件`);
  printRemarkReasons(input.remarkRows ?? []);
  if (input.reviewPending > 0 && input.reviewListPath) {
    log.warn(`　還有 ${input.reviewPending} 件要你自己看：${path.basename(input.reviewListPath)}`);
    log.info(`　　在「${REVIEW_COLUMN}」欄填「${DECISION.count}」或「${DECISION.skip}」，存檔後再跑一次這個月，`);
    log.info('　　程式就會照你的判定重算，產出最終版本的統計數字。');
  }
  if (!input.incomplete) log.ok('　細節與待確認事項請看「心電圖執行報告」那份 .md。');
}

/**
 * 報告「這次套用了使用者的哪些人工判定」。
 *
 * **非印不可**：人工判定會直接改動報表數字，而它來自一個使用者上次填的檔案。
 * 不講的話，數字為什麼和上次不一樣就完全查不出來。
 *
 * @param {ReturnType<typeof applyDecisions>} manual
 * @param {string[]} unreadable 填了但程式看不懂的那幾件
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 */
function printManualDecisions(manual, unreadable, monthRange) {
  if (manual.applied === 0 && unreadable.length === 0 && manual.missing.length === 0) return;

  log.step('人工判定（你上次在人工判定清單上填的）');
  if (manual.counted > 0) log.ok(`　填「${DECISION.count}」：${manual.counted} 件，已計入分子`);
  if (manual.skipped > 0) log.info(`　填「${DECISION.skip}」：${manual.skipped} 件，不計入分子`);

  // ⚠ 看不懂的寫法**一定要講**。默默忽略的話，使用者辛苦看完填了一整份卻完全沒生效，
  //   而畫面上一切正常——那是最難發現的一種錯。
  if (unreadable.length > 0) {
    log.warn(
      `　有 ${unreadable.length} 件的「${REVIEW_COLUMN}」看不懂寫法，這次沒有生效：`
        + unreadable.map(maskCode).join('、'),
    );
    log.warn(`　　請改成「${DECISION.count}」或「${DECISION.skip}」（欄位有下拉選單可以點）。`);
  }
  if (manual.missing.length > 0) {
    log.warn(
      `　有 ${manual.missing.length} 件填了判定，但這次的查核結果裡沒有這件案子`
        + `（${manual.missing.map(maskCode).join('、')}）。`,
    );
    log.info(`　　多半是查詢期間換了，或那件案子已不在 ${monthRange.label} 的母體內。`);
  }
}

/**
 * 你填了「不算」、但分隊有申訴而**仍然算進分子**的案件，要當場講出來（2026-12-02 加）。
 *
 * 申訴在人工判定之後才套，使用者決定維持「申訴優先」。不講的話，
 * 前面「填『不算』：N 件，不計入分子」那一行就是錯的，而他無從得知（2026-11 實際發生）。
 *
 * @param {import('./ekgVerify.mjs').VerifyOutcome[]} outcomes 已套用人工判定
 * @param {Set<string>} appealedTemsis `appealedCaseTemsis()` 的輸出
 */
function printAppealOverrides(outcomes, appealedTemsis) {
  const overridden = outcomes.filter((item) => item.manual?.decision === DECISION.skip
    && appealedTemsis.has(item.temsis));
  if (overridden.length === 0) return;
  log.warn(
    `有 ${overridden.length} 件你在人工判定清單填「${DECISION.skip}」，但分隊有提報申訴，`
      + '依「申訴優先」仍算進分子：'
      + overridden.map((item) => `${item.squad} ${maskCode(item.temsis)}`).join('、'),
  );
}

/**
 * 把「到院後才傳、但備註有補述原因」的理由**直接印在畫面上**
 * （使用者 2026-09-21 要求：篩完把理由列出來看）。
 *
 * 寫檔還不夠：這幾件是靠一句人寫的話才補進分子的，使用者要能當場掃一眼
 * 判斷合不合理，而不是跑完兩個小時還要再去開一個檔案。
 *
 * ⚠ 個資：理由是同仁自己打的字，可能夾帶編號，因此**印之前先遮蔽 5 碼以上的數字**；
 *   TEMSIS 一律只印末 4 碼（與全流程同一個標準）。完整內容請開 out/internal/ 那份。
 *
 * @param {unknown[][]} rows `buildRemarkRows()` 的輸出
 */
function printRemarkReasons(rows) {
  if (rows.length === 0) return;
  const maskDigits = (text) => String(text ?? '').replace(/\d{5,}/g, '#####');
  log.step(`到院後才傳、但備註有補述原因的案件（${rows.length} 件，依規則已計入分子）`);
  log.info('請掃一眼這些理由合不合理；覺得不該算的，把那一件從申訴表拿掉或回系統改備註。');
  for (const [squad, caseDate, temsis, , , source, reason] of rows) {
    log.info(`　${squad}　${caseDate}　${maskCode(String(temsis))}`);
    log.info(`　　理由（${maskDigits(source)}）：${maskDigits(reason)}`);
  }
}

/**
 * 心電圖流程：兩次查詢與匯出 → 逐案查核 → 產出報表。
 *
 * 分母＝做過 EKG 檢查的案件；
 * 分子＝做了 12 導程、**且查核確認在到院前就傳出去**的案件。
 *
 * @param {import('./session.mjs').EmsSession} session
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @param {CliOptions} options
 */
async function runEkgFlow(session, monthRange, options) {
  const profile = REPORT_PROFILES.ekg;
  const rawFiles = await exportEkgDatasets(session.context, session.page, monthRange);

  log.step('解析匯出檔並依分隊彙總');
  const ekgChecked = countFile(rawFiles.denominator, '有勾EKG檢查的案件');
  const numerator = countFile(rawFiles.numerator, '有12導程心電圖的案件（分子母體，未查核）');

  // ---- 排除 OHCA 案件（處置勾了 CPR）----
  // 使用者 2026-08-13 決定：這些案件分母分子都不算。**必須在做任何統計之前**排掉，
  // 後面的聯集、差集清冊、逐案查核才會全部一致。
  const excludedOhca = applyCprExclusion(rawFiles.cpr, ekgChecked, numerator);

  // 分母＝兩者的**聯集**（使用者 2026-08-04 決定）：實測兩邊互有出入
  // （EKG檢查 243、12導程 285、交集只有 202），用任一邊當分母都會把另一邊
  // 獨有的案件排除在評比之外。分子是 12 導程的子集合，因此比率必定 ≤ 100%。
  const denominatorColumns = {
    ekg: resolveEkgColumns(ekgChecked.table, resolveColumnByNames),
    twelveLead: resolveEkgColumns(numerator.table, resolveColumnByNames),
  };
  const union = countUnionBySquad([
    { rows: ekgChecked.table.rows, temsisColumn: denominatorColumns.ekg.temsis, squadColumn: ekgChecked.column },
    { rows: numerator.table.rows, temsisColumn: denominatorColumns.twelveLead.temsis, squadColumn: numerator.column },
  ]);
  log.ok(
    `分母（聯集）：${union.total} 件`
      + `＝有勾EKG檢查 ${ekgChecked.table.rows.length} 件 ∪ 有12導程 ${numerator.table.rows.length} 件`,
  );
  if (union.conflicts.length > 0) {
    log.warn(
      `有 ${union.conflicts.length} 件案子在兩份匯出檔裡的分隊不一致，已以先出現的為準：`
        + union.conflicts.slice(0, 5).map(maskCode).join('、'),
    );
  }

  // 「有上傳 12 導程、卻沒勾 EKG檢查」的清單（使用者 2026-08-05 要求併入正式流程，
  // 用途是提醒同仁記得點處置）。兩份匯出檔都已經在手上，取差集不必再查一次系統。
  //
  // ⚠ 差集現在算出來、清冊**等申訴表比對完才寫**：申訴表可能補進系統查不到的案件，
  //   那些也要列進這份清冊提醒補勾（使用者 2026-08-10 指定）。
  const missingProcedure = rowsNotIn(
    numerator.table.rows,
    denominatorColumns.twelveLead.temsis,
    ekgChecked.table.rows,
    denominatorColumns.ekg.temsis,
  );

  let verifiedCounts = numerator.counts;
  /** 上一輪使用者填的人工判定（沒跑查核時為空）。 */
  let reviewDecisions = { decisions: new Map(), rows: new Map(), unreadable: [] };
  /** 逐案查核結果，逐案判定表要用（沒查核時為空陣列）。 */
  let verifyOutcomes = [];
  /** 分子不完整的原因；非空字串代表這份數字不能當正式報表。 */
  let incomplete = '';
  if (options.verify) {
    const columns = denominatorColumns.twelveLead;
    for (const note of columns.notes) log.info(note);

    const twelveLeadCases = buildCaseList(numerator.table.rows, {
      temsis: columns.temsis,
      squad: numerator.column,
      arrival: columns.arrival,
    });
    log.info(`可逐案查核的案件：${twelveLeadCases.length} 件（匯出檔共 ${numerator.table.rows.length} 列）`);

    /**
     * ---- 有勾 EKG 檢查、但紀錄表上沒選 12 導程的案件，也要進去看（2026-09-22）----
     *
     * 用「案件影音」傳心電圖的，多半就是這一群：當下系統或設備出問題沒照正常流程走，
     * 紀錄表上也就沒選 12 導程。不查它們的話，案件影音判讀這個功能根本碰不到
     * 最需要它的案件（2026-08 就有 31 件）。
     *
     * 它們只認上傳清單裡的檔案，**不走傳輸紀錄**（見 `verifyOneCase`）。
     */
    const ekgOnlyCases = EKG.verify.media.checkEkgOnlyCases
      ? buildCaseList(
        rowsNotIn(
          ekgChecked.table.rows,
          denominatorColumns.ekg.temsis,
          numerator.table.rows,
          denominatorColumns.twelveLead.temsis,
        ),
        { temsis: denominatorColumns.ekg.temsis, squad: ekgChecked.column, arrival: denominatorColumns.ekg.arrival },
      ).map((item) => ({ ...item, mediaOnly: true }))
      : [];
    if (ekgOnlyCases.length > 0) {
      log.info(`另有 ${ekgOnlyCases.length} 件勾了 EKG 檢查但紀錄表沒選 12 導程，也進去看有沒有 12 導程檔案`);
    }
    const allCases = [...twelveLeadCases, ...ekgOnlyCases];
    const cases = options.squad ? onlySquad(allCases, options.squad) : allCases;

    const result = await verifyEkgCases(session, cases, monthRange, { limit: options.limit });

    /**
     * ---- 套用使用者上次填的人工判定（使用者 2026-09-21 要求）----
     *
     * 一定要在**這裡**做，早於後面每一段：分隊彙總、申訴比對、逐案判定表
     * 都要看得到最終的「這件算不算」。晚一步做的話，申訴比對會把已經人工算進去的
     * 案件當成「還沒算進去」而重複處理。
     */
    reviewDecisions = await readDecisions(monthRange);
    const manual = applyDecisions(result.outcomes, reviewDecisions.decisions);
    verifyOutcomes = manual.outcomes;
    printManualDecisions(manual, reviewDecisions.unreadable, monthRange);

    verifiedCounts = countVerifiedBySquad(verifyOutcomes);
    printVerifySummary(verifyOutcomes, cases.length);
    if (options.squad) {
      // 只查一個分隊時，重點就是「哪一件被判成什麼」，逐件印出來比寫檔有用。
      printSquadOutcomes(verifyOutcomes, options.squad);
      incomplete = `只查核了「${options.squad}」的 ${cases.length} 件`;
    }
    if (result.aborted) {
      incomplete = '查核中途被中止（連續多件判定不出來）';
      log.warn('查核中途已中止，這份報表的分子並不完整，請修正問題後重跑（會接續進度）。');
    } else if (result.skipped > 0) {
      incomplete = `依 --limit 只查核了 ${result.outcomes.length} / ${cases.length} 件`;
    }
  } else {
    incomplete = '加了 --no-verify、沒有逐案查核';
    log.warn('依 --no-verify 跳過逐案查核：分子是「有做 12 導程」的原始件數，');
    log.warn('  **沒有**排除掉到院後才上傳的案件，數字會偏高，不可當成正式報表。');
  }

  // ---- 分隊申訴表：把「因非個人因素沒能順利上傳」的案件補回分子 ----
  //
  // 一定要在逐案查核**之後**才做：要先知道每一件算不算進分子，才判斷得出
  // 這筆申訴是「本來就算進去了」還是「要補」。
  const ledgerSourceOf = (counted, columns) => ({
    headers: counted.table.headers,
    rows: counted.table.rows,
    temsisColumn: columns.temsis,
    squadColumn: counted.column,
    arrivalColumn: columns.arrival,
  });
  const ledgerSources = [
    ledgerSourceOf(ekgChecked, denominatorColumns.ekg),
    ledgerSourceOf(numerator, denominatorColumns.twelveLead),
  ];
  const denominatorCases = buildDenominatorCases(...ledgerSources, verifyOutcomes);

  /**
   * 已排除的 OHCA 案件，整理成跟分母案件同樣的形狀。
   *
   * ⚠ 這個非給申訴比對不可。那些案件已經不在 `denominatorCases` 裡，
   * 申訴表若指到它們，會被判成「新增案件」而**把分母分子各補 1 回去**，
   * 排除等於白做（2026-08-13 實跑，平鎮 7/19 與龍岡 7/17 兩件都這樣）。
   * 用原始資料列建，才帶得到發生地點與時間——17 碼那種 TEMSIS 只能靠它們配對。
   */
  const excludedCases = excludedOhca.removedRows
    ? buildDenominatorCases(
      { ...ledgerSources[0], rows: excludedOhca.removedRows.ekgChecked },
      { ...ledgerSources[1], rows: excludedOhca.removedRows.twelveLead },
      [],
    )
    : [];

  // 查核不完整時不套用申訴：那時多數案件還沒有查核結果，會把「還沒查」誤當成
  // 「查了沒過」而全部補進分子，數字會憑空變好看。
  const appeals = incomplete
    ? null
    : await applyAppealSheet(denominatorCases, monthRange, excludedCases);
  /** 分隊有申訴、不論人工判定填什麼都會算進分子的案件（人工判定清單要標出來）。 */
  const appealedTemsis = appealedCaseTemsis(appeals?.results);
  printAppealOverrides(verifyOutcomes, appealedTemsis);

  // 申訴補進來、系統查不到的那些案件，也要列進「有處置未勾選清冊」提醒補勾。
  const appealRows = (appeals?.results ?? [])
    .filter((result) => result.outcome === '新增案件')
    // 分隊用實際要調整的那一個（見 ekgAppeal 的 AppealResult.squad）。
    .map((result) => [result.squad || result.appeal.squad, result.appeal.caseDate, result.appeal.temsis || '(沒填)']);
  const missingProcedurePath = await writeMissingProcedureList(missingProcedure, {
    headers: numerator.table.headers,
    squadColumn: numerator.column,
    temsisColumn: denominatorColumns.twelveLead.temsis,
  }, monthRange, appealRows);

  /**
   * 2026-09-21 新增的兩份內部清單。
   *
   * ⚠ 只在「有跑查核、而且跑的是整個月」時才寫。兩份都是整月份的檔案，
   *   `--no-verify`（沒有查核結果）或 `--squad`（只查一隊）時寫出去，
   *   會把上一次完整跑出來的那份**蓋成殘缺版本，或因為這次沒有資料而整份刪掉**
   *   ——與待人工確認清單同一個理由。
   */
  let remarkListPath = null;
  let reviewListPath = null;
  let reviewPending = 0;
  let remarkRows = [];
  if (options.verify && !options.squad) {
    const remarkList = await writeRemarkList(verifyOutcomes, appeals?.results ?? [], monthRange);
    remarkListPath = remarkList.filePath;
    remarkRows = remarkList.rows;

    // 人工判定清單要**合併**上一輪填過的判定再寫回去，不能直接覆蓋——
    // 覆蓋等於把使用者填的東西丟了。
    const reviewList = await writeReviewList(
      mergeReviewRows(
        buildReviewRows(verifyOutcomes, VERDICT.unknown, countsAsNumerator),
        reviewDecisions.rows,
        reviewDecisions.decisions,
        appealedTemsis,
      ),
      monthRange,
    );
    reviewListPath = reviewList.filePath;
    reviewPending = reviewList.pending;
  }

  const denominatorCounts = mergeCounts(union.counts, appeals?.denominator);
  verifiedCounts = mergeCounts(verifiedCounts, appeals?.numerator);

  const stats = buildComparison(denominatorCounts, verifiedCounts);
  // 分子是分母的子集合，超過就代表聯集算錯了（例如 TEMSIS 欄抓錯而去重失敗）。
  warnIfNumeratorExceedsDenominator(denominatorCounts, verifiedCounts);
  if (stats.length === 0) log.warn('查詢結果沒有任何案件，請確認查詢期間是否正確。');

  // 0 件的分隊也列出來（使用者 2026-11-13 要求），讓大家知道不是漏掉。
  const listedStats = includeAllSquads(stats, BRIGADES);
  const { rows: groupedRows, unmapped } = groupByBrigade(listedStats, BRIGADES, REPORT_FORMAT.unmappedGroupName);
  if (unmapped.length > 0) {
    log.warn(
      `有 ${unmapped.length} 個單位不在大隊對應表內，已歸入「${REPORT_FORMAT.unmappedGroupName}」：`
        + `${unmapped.join('、')}。若是新設或改隸分隊，請更新 config.mjs 的 BRIGADES。`,
    );
  }

  const sortedStats = sortByRatioDesc(listedStats);
  printReport(groupedRows, sortedStats, monthRange, profile);
  // 分子不完整時**不寫檔**：一份每個分隊都是 0.0% 的 xlsx 看起來跟正式報表一模一樣，
  // 擺在 out/report/ 裡遲早會被誤當成真的寄出去。終端機上的表格照印，
  // 因為那正是拿來核對「欄位有沒有抓對」用的（2026-08-04 實跑後補上）。
  // 逐案判定表與正式報表**同進退**：查核不完整時它會把整批案件標成「未查核」，
  // 擺在 out/report/ 裡看起來像是真的沒查到，比沒有這份檔案更糟。
  let ledgerPath = null;
  if (incomplete) {
    log.warn(`因為${incomplete}，這次**不會**寫出 ${profile.fileNamePrefix} 的 Excel 檔。`);
    log.info('上面的表格只能拿來核對欄位判定是否正確，數字不可當成正式結果。');
  } else {
    await writeReport(groupedRows, sortedStats, monthRange, profile);
    ledgerPath = await writeLedger(
      ...ledgerSources,
      verifyOutcomes,
      monthRange,
      appeals?.results ?? [],
      excludedOhca.cases,
    );
  }
  const produced = [];
  if (!incomplete) {
    produced.push(`${monthlyFileName(monthRange, profile.fileNamePrefix, 'xlsx')}（正式報表）`);
  }
  if (ledgerPath) {
    produced.push(`out/internal/${path.basename(ledgerPath)}（每一件算在哪。**內部用，不要發給分隊**）`);
  }
  if (missingProcedurePath) {
    produced.push(`${path.basename(missingProcedurePath)}（**提醒同仁記得點處置**用）`);
  }
  if (remarkListPath) {
    produced.push(`out/internal/${path.basename(remarkListPath)}（到院後補述的理由，**請你覆核**）`);
  }
  if (reviewListPath) {
    produced.push(
      `${path.relative(process.cwd(), reviewListPath)}`
        + `（**程式判不出來的，要你看完在「${REVIEW_COLUMN}」欄填「${DECISION.count}」或「${DECISION.skip}」**，`
        + '填完存檔再跑一次這個月就會照你的判定算）',
    );
  }

  // 執行報告放最後寫：它要把上面所有產出與待確認事項整理成一份給人看的摘要。
  if (!incomplete) {
    const summaryPath = await writeRunSummary({
      monthRange,
      denominatorCounts,
      numeratorCounts: verifiedCounts,
      sourceCounts: {
        ekgChecked: ekgChecked.table.rows.length,
        twelveLead: numerator.table.rows.length,
        union: union.total,
      },
      outcomes: verifyOutcomes,
      appeals,
      excluded: excludedOhca,
      files: produced,
    });
    produced.push(`out/internal/${path.basename(summaryPath)}（**先看這份**：狀況摘要與待確認事項）`);
  }

  log.step('這次產出的檔案');
  for (const file of produced) log.info(`　${file}`);

  printRunResult({
    monthRange,
    denominatorCounts,
    numeratorCounts: verifiedCounts,
    excluded: excludedOhca,
    outcomes: verifyOutcomes,
    appeals,
    incomplete,
    remarkRows,
    reviewListPath,
    reviewPending,
  });

  if (options.keepRaw) {
    log.warn(`依 --keep-raw 保留原始明細檔於 ${path.dirname(rawFiles.denominator)}（含個資，請自行妥善處理）`);
  } else {
    // ⚠ 進度檔**不再跟著刪**（2026-08-10 改）：刪掉的話任何一點調整
    // ——補一筆申訴、修好一個讀取問題——都要重跑一兩個小時。
    // 它已搬到 out/internal/，與逐案判定表一起用三個月的保留期限清掉，
    // 而那份本來就留著同樣的 TEMSIS 與時間，刪這一份並沒有多保護到什麼。
    await removeRawFiles({
      denominator: rawFiles.denominator,
      numerator: rawFiles.numerator,
    });
  }
}

/**
 * 篩出某一分隊的待查核案件。
 *
 * 打錯分隊名稱就**直接中止**：不擋的話會安安靜靜地查核 0 件，
 * 跑完只說「到院前傳出 0 件」，看起來像是那個分隊真的一件都沒有。
 * 分隊名稱屬單位名稱、不是個人資料，可以列進錯誤訊息供比對。
 *
 * @param {import('./ekgVerify.mjs').EkgCase[]} cases
 * @param {string} squad
 * @returns {import('./ekgVerify.mjs').EkgCase[]}
 */
function onlySquad(cases, squad) {
  const wanted = squad.replace(/\s/g, '');
  const matched = cases.filter((item) => item.squad.replace(/\s/g, '') === wanted);
  if (matched.length === 0) {
    const available = [...new Set(cases.map((item) => item.squad))].sort();
    throw new Error(
      `--squad=${squad} 在這個月的 12 導程案件裡一件都沒有。`
        + `實際有的分隊：${available.join('、') || '(一個都沒有)'}`,
    );
  }
  log.warn(
    `依 --squad 只查核「${squad}」的 ${matched.length} 件（其餘 ${cases.length - matched.length} 件不查）。`
      + '這是診斷用途，**不會**產出正式報表，也不會動到整月的清單。',
  );
  return matched;
}

/**
 * 只查一個分隊時，把每一件的判定逐件印出來。
 *
 * ⚠ 個資：TEMSIS 只印末 4 碼（與其他終端機輸出同一個標準）；
 *   到院與上傳時間是判定依據，不印就看不出為什麼判成這樣。
 *
 * @param {import('./ekgVerify.mjs').VerifyOutcome[]} outcomes
 * @param {string} squad
 */
function printSquadOutcomes(outcomes, squad) {
  log.step(`${squad}　逐件判定`);
  const order = { [VERDICT.after]: 0, [VERDICT.unknown]: 1, [VERDICT.before]: 2 };
  // 到院後與判不出來的排前面：會來對數字，要看的就是這些沒進分子的案件。
  const sorted = [...outcomes].sort(
    (left, right) => (order[left.verdict] ?? 9) - (order[right.verdict] ?? 9)
      || String(left.caseDate ?? '').localeCompare(String(right.caseDate ?? '')),
  );
  for (const [position, item] of sorted.entries()) {
    const counted = countsAsNumerator(item);
    log[counted ? 'ok' : 'warn'](
      `${position + 1}. ${item.caseDate ?? '(讀不到日期)'}　${maskCode(item.temsis)}　${item.verdict}`
        + `${counted ? '（計入分子）' : '（不計入分子）'}`,
    );
    log.info(`　　到院 ${item.arrival ?? '(讀不到)'}　上傳 ${item.upload ?? '(讀不到)'}`);
    log.info(`　　${item.reason}`);
  }
}

/** 逐案查核的結果摘要（只有件數，不列個案）。 */
function printVerifySummary(outcomes, totalCases) {
  const countOf = (verdict) => outcomes.filter((item) => item.verdict === verdict).length;
  // 到院後要拆成兩排：備註有補述的也計入分子（使用者 2026-09-21 定的規則）。
  // 合成一排寫「不計入」的話，這裡的數字與正式報表對不起來。
  const afterCounted = outcomes.filter((item) => item.verdict === VERDICT.after && countsAsNumerator(item));
  // 事後回電腦新增（有「刪除」鍵）而計入的，與「備註有補述」分開列（使用者 2026-11-13 定的規則）。
  const afterManualAdd = afterCounted.filter((item) => !item.remark && item.manualAdd).length;
  const afterWithRemark = afterCounted.length - afterManualAdd;
  const mediaToReview = outcomes.reduce((total, item) => total + (item.mediaReviews?.length ?? 0), 0);
  log.step('逐案查核結果');
  log.info(`到院前傳出：${countOf(VERDICT.before)} 件（這些才計入分子）`);
  if (afterWithRemark > 0) {
    log.info(`到院後才傳但備註有補述：${afterWithRemark} 件（依規則計入分子）`);
  }
  if (afterManualAdd > 0) {
    log.info(`到院後才傳但是事後回電腦新增的（有刪除鍵）：${afterManualAdd} 件（依規則計入分子）`);
  }
  log.info(`到院後才傳、沒有補述、也不是事後新增：${countOf(VERDICT.after) - afterCounted.length} 件（不計入）`);
  log.info(`判定不出來：${countOf(VERDICT.unknown)} 件（不計入，另外列清單）`);
  const ekgOnly = outcomes.filter((item) => item.mediaOnly);
  if (ekgOnly.length > 0) {
    const found = ekgOnly.filter((item) => countsAsNumerator(item)).length;
    log.info(
      `　（其中 ${ekgOnly.length} 件是紀錄表沒選 12 導程的：${found} 件在上傳清單找到 12 導程而計入，`
        + `${countOf(VERDICT.none)} 件確實沒有 12 導程檔案）`,
    );
  }
  if (mediaToReview > 0) {
    log.warn(`另有 ${mediaToReview} 個「案件影音」檔程式判不出內容，已另外列清單請你點開看。`);
  }
  if (outcomes.length < totalCases) {
    log.warn(`本次只查核了 ${outcomes.length} / ${totalCases} 件，其餘未查核的一律不計入分子。`);
  }
}

/**
 * 檢查增減用的 Google 試算表能不能讀到，並印出結構供核對欄位。
 * 不需要開瀏覽器，也不需要登入救護系統。
 */
async function checkEkgAppealSheet(monthRange) {
  const rows = await fetchAppealSheet().catch((error) => {
    log.warn(`申訴表讀取失敗：${error instanceof Error ? error.message : String(error)}`);
    return null;
  });
  if (rows === null) {
    log.warn(`尚未設定 ${EKG.appeal.urlEnvKey}（位於 tools/ems-report/.env），或讀取失敗。`);
    return;
  }

  const info = describeSheet(rows);
  log.ok(`讀取成功：${info.rowCount} 列（含標題）、${info.columnCount} 欄`);
  log.info('各欄結構（只顯示欄名與型態推測，不顯示任何內容）：');
  for (const column of info.columns) {
    const kinds = column.kinds.length > 0 ? `｜推測：${column.kinds.join('＋')}` : '';
    log.info(`  [${column.index}] ${column.header || '(無標題)'} → ${column.filled} 筆有值、${column.distinct} 種${kinds}`);
  }

  let columns;
  try {
    columns = resolveAppealColumns(rows);
  } catch (error) {
    log.warn(error instanceof Error ? error.message : String(error));
    log.warn('⚠ 這樣跑心電圖報表會在最後一步（套用申訴）整份失敗，請先補上那一欄。');
    return;
  }
  log.ok(`TEMSIS 欄判定為第 [${columns.temsis}] 欄（**唯一必填**，認出案件就靠它）`);
  const optional = { 案件日期: columns.caseDate, 救護車編號: columns.carNumber, 發生地點: columns.place, 備註: columns.remark };
  for (const [name, index] of Object.entries(optional)) {
    if (index >= 0) log.info(`　${name} → 第 [${index}] 欄`);
    else log.info(`　${name} → 沒有（${EKG_OPTIONAL_EFFECT[name]}）`);
  }

  // TEMSIS 長度是現在最關鍵的資料品質問題：沒有案件日期與發生地點之後，
  // 長度不對的那幾列完全無法處理，而使用者以為填了就會算。
  const codes = rows.slice(1).map((row) => String(row[columns.temsis] ?? '').trim());
  const wrong = [];
  codes.forEach((code, index) => {
    if (code && code.length !== EKG.appeal.temsisLength) wrong.push(`第 ${index + 2} 列（${code.length} 碼）`);
    if (!code) wrong.push(`第 ${index + 2} 列（空白）`);
  });
  if (wrong.length === 0) {
    log.ok(`TEMSIS 全部都是 ${EKG.appeal.temsisLength} 碼`);
  } else {
    log.warn(`有 ${wrong.length} / ${codes.length} 列的 TEMSIS 不是 ${EKG.appeal.temsisLength} 碼：${wrong.join('、')}`);
    // 用語與正式流程一致（使用者 2026-10-09 決定：填不完整的視為沒有提報）。
    log.info('　這幾列無從認出是哪一件案子，一律**視為沒有提報**（不補分母也不補分子）。');
    if (columns.caseDate < 0 || columns.place < 0) {
      log.info('　表上沒有案件日期與發生地點欄，所以連「分隊＋地點＋時間相近」那條後備配對也用不了。');
    }
    log.info(`　要讓它們算進去，就把 TEMSIS 補成完整的 ${EKG.appeal.temsisLength} 碼，下次跑就會處理。`);
  }

  const { appeals, skipped } = parseAppeals(rows, monthRange);
  log.step(`試算：${monthRange.start} ~ ${monthRange.end} 期間內可處理的申訴件數`);
  log.info(`期間內 ${appeals.length} 件、期間外 ${skipped.outOfRange} 件、範例列 ${skipped.example} 件`);
  if (skipped.noDate.length > 0) {
    log.info(`日期與 TEMSIS 都讀不出來，視為沒有提報：第 ${skipped.noDate.join('、')} 列`);
  }
  log.info('正式執行還要逐件比對系統案件，對不上的不會被補，實際件數只會更少。');
}

/** 選填欄位少了會怎樣（講後果，不只講「沒有」）。 */
const EKG_OPTIONAL_EFFECT = {
  案件日期: '改從 TEMSIS 前 8 碼推算',
  救護車編號: '分隊改用系統登記的；只有系統查不到的案件才需要它',
  發生地點: '「分隊＋發生地點＋時間相近」那條後備配對用不了',
  備註: '補述理由列不出來（純顯示用）',
};

async function checkAdjustSheet(monthRange) {
  const source = resolveSheetSource();
  if (!source) {
    log.warn('尚未設定 EMS_ADJUST_SHEET_URL（位於 tools/ems-report/.env）。');
    log.info('把 Google 試算表的整串網址貼在該參數後面存檔，再執行一次即可。');
    return;
  }
  log.info(
    `試算表 ID 長度 ${source.spreadsheetId.length}、分頁 ${source.gid ?? '（未指定，取第一個）'}（不顯示網址）`,
  );

  const rows = await fetchSheetRows(source);
  const info = describeSheet(rows);
  log.ok(`讀取成功：${info.rowCount} 列（含標題）、${info.columnCount} 欄`);
  log.info('各欄結構（只顯示欄名與型態推測，不顯示任何內容）：');
  for (const column of info.columns) {
    const kinds = column.kinds.length > 0 ? `｜推測：${column.kinds.join('＋')}` : '';
    log.info(`  [${column.index}] ${column.header || '(無標題)'} → ${column.filled} 筆有值、${column.distinct} 種${kinds}`);
  }

  const columns = resolveAdjustColumns(rows);
  log.ok(
    `日期欄判定為第 [${columns.dateColumn}] 欄、分隊欄${
      columns.squadColumn >= 0
        ? `判定為第 [${columns.squadColumn}] 欄`
        : '沒有（不影響計算：要扣哪一隊是用 TEMSIS 回查系統決定的）'
    }`,
  );
  if (columns.temsisColumn < 0) {
    log.warn(
      'TEMSIS 欄判定不出來（沒有任何一欄的內容大多是 15 碼以上的數字）。'
        + '正式執行時會因為無法逐列對帳而**不套用任何扣除**，請確認案號(TEMSIS ID)那一欄有填。',
    );
  } else {
    log.ok(`TEMSIS 欄判定為第 [${columns.temsisColumn}] 欄（對帳的鍵）`);
    const values = rows.slice(1).map((row) => String(row[columns.temsisColumn] ?? '').trim()).filter(Boolean);
    const wrongLength = values.filter((value) => value.length !== TEMSIS_CODE_LENGTH);
    if (wrongLength.length > 0) {
      log.warn(
        `這一欄有 ${wrongLength.length} / ${values.length} 筆不是 ${TEMSIS_CODE_LENGTH} 碼。`
          + '這些列對不到案件，正式執行時不會被扣除，屆時會逐件列出來。',
      );
    }
  }

  const { counts, inRange, outOfRange, unparsable } = countAdjustmentsBySquad(rows, columns, monthRange);
  log.step(`試算：${monthRange.start} ~ ${monthRange.end} 期間內**最多**會扣除的件數`);
  log.info('（這裡只算日期與分隊；正式執行還要逐列對帳，對不上的不會扣，實際件數只會更少）');
  log.info(`期間內 ${inRange} 件、期間外 ${outOfRange} 件、日期或分隊讀不出來 ${unparsable} 件`);
  // 使用者確認：試算表中日期空白屬正常情形，不需處理，故以一般訊息呈現而非警告，
  // 避免每次執行都跳警示而讓真正該注意的訊息被淹沒。
  if (unparsable > 0) {
    log.info(`（其中 ${unparsable} 列的日期或分隊為空白，無法判斷期間，未列入扣除）`);
  }
  for (const [squad, count] of [...counts].sort((left, right) => right[1] - left[1])) {
    log.info(`  ${squad}　-${count}`);
  }
  if (counts.size === 0) log.warn('這個期間沒有任何要扣除的案件。');
}

/** 沒有增減試算表可套用時的回傳值（統計原樣送回，對帳結果為空）。 */
function noAdjustment(stats) {
  return { stats, deductedTemsis: new Set(), auditRows: [] };
}

/**
 * 讀取增減試算表，**逐列對帳後**才套用扣除；未設定或讀取失敗時不中斷主流程。
 *
 * 對帳規則見 `adjustAudit.mjs`：一列要能扣，它的 TEMSIS 必須出現在
 * 「送醫但沒有到院前預警」的清單裡。查不到、或那件本來就有預警，一律不扣。
 *
 * @param {import('./aggregate.mjs').SquadStat[]} stats
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @param {import('./alertLedger.mjs').UnalertedCase[]} unalertedCases 對帳名單
 * @param {Set<string>} transportedTemsis 當月全部送醫案件的 TEMSIS
 * @returns {Promise<{stats: import('./aggregate.mjs').SquadStat[],
 *   deductedTemsis: Set<string>, auditRows: unknown[][]}>}
 */
async function adjustStats(stats, monthRange, unalertedCases, transportedTemsis) {
  const source = resolveSheetSource();
  if (!source) {
    log.info('未設定增減試算表（EMS_ADJUST_SHEET_URL），略過扣除。');
    return noAdjustment(stats);
  }
  log.step('增減試算表：逐列對帳後套用扣除');
  const rows = await fetchSheetRows(source);
  const columns = resolveAdjustColumns(rows);

  // 沒有 TEMSIS 欄就完全對不了帳。這時候**寧可一件都不扣**也不要照舊全扣：
  // 舊做法只看日期與分隊，等於誰填誰有分（使用者 2026-09-10 要求改掉的正是這件事）。
  if (columns.temsisColumn < 0) {
    log.warn(
      '增減試算表找不到 TEMSIS 欄（沒有任何一欄的內容大多是長數字），無法逐列對帳，'
        + '本次**不套用任何扣除**。請確認表上有填案號(TEMSIS ID)那一欄。',
    );
    return noAdjustment(stats);
  }

  if (columns.squadColumn < 0) {
    log.info('試算表沒有分隊欄；要扣哪一隊一律以系統登記為準，不影響計算（見 1.13）。');
  }
  const { inRange, outOfRange, unparsable } = collectAdjustRows(rows, columns, monthRange);
  log.info(
    `試算表 ${rows.length - 1} 列：期間內 ${inRange.length} 件、期間外 ${outOfRange} 件、`
      + `無法判讀 ${unparsable} 件`,
  );

  const results = auditAdjustments(inRange, indexUnalertedSquads(unalertedCases), transportedTemsis);
  printAuditReport(results);

  const counts = countApprovedBySquad(results);
  const result = applyAdjustments(stats, counts);
  log.ok(`已自送醫案件數（分母）扣除 ${result.applied} 件，預警案件數不變`);
  if (result.unmatched.length > 0) {
    log.warn(`有 ${result.unmatched.length} 個分隊在統計結果裡找不到，未扣除：${result.unmatched.join('、')}`);
  }
  // 對帳過後理論上扣不到分母小於分子（扣的每一件都來自該隊的未預警案件），
  // 這道檢查留著當最後一層保險：真的叫了就代表對帳邏輯有洞，要查。
  if (result.overflow.length > 0) {
    log.warn(`以下分隊扣除後分母小於分子，對帳邏輯可能有問題，請通報：${result.overflow.join('、')}`);
  }

  const deductedTemsis = new Set(
    results.filter((item) => item.squad).map((item) => item.row.temsis),
  );
  return { stats: result.stats, deductedTemsis, auditRows: buildAuditRows(results) };
}

/**
 * 開瀏覽器、登入，然後執行指定動作。
 * 失敗時把當下的 frame 狀態一併記進紀錄檔，方便判斷卡在哪一頁。
 * @param {(session: import('./session.mjs').EmsSession) => Promise<void>} action
 * @param {{ freshLogin?: boolean }} [sessionOptions]
 */
async function withSession(action, sessionOptions = {}) {
  const session = await startSession(sessionOptions);
  try {
    await action(session);
  } catch (error) {
    log.info('失敗當下的頁面狀態：');
    for (const frame of session.page.frames()) {
      log.info(`  frame ${frame.name() || '(主文件)'} → ${frame.url()}`);
    }
    throw error;
  } finally {
    await session.close();
    closePrompt();
    log.info('瀏覽器已關閉');
  }
}

/**
 * 解鎖救護紀錄表。
 *
 * ⚠ **預設是試跑**（只定位不動手）。要真的解鎖必須明確加 `--execute`：
 *   解鎖無法復原，預設值就該站在安全的那一邊。
 *   實際解鎖時也只有明確定位到目標的案件才會動手，其餘一律略過。
 */
async function runUnlockCommand(options) {
  const range = getRecentRange(UNLOCK.lookbackMonths);
  const temsisList = options.temsis.length > 0 ? options.temsis : await promptTemsisList();
  if (temsisList.length === 0) {
    log.warn('沒有輸入任何 TEMSIS，結束。');
    return;
  }
  await withSession(async (session) => {
    const outcomes = await runUnlockFlow(session, { temsisList, range, dryRun: options.dryRun });
    printUnlockSummary(outcomes, { dryRun: options.dryRun });
    // 正式模式順便確認之前解鎖過的案件結案了沒（沒有雲端連線，工單上的結果由線上工具補寫）。
    if (!options.dryRun) await checkRevisionsSafely(session, { queue: null });
  }, { freshLogin: options.freshLogin });
}

/**
 * 單獨跑一輪結案後比對（`revision-check`）。
 *
 * 平常不需要單獨跑——線上解鎖工具每次開啟時（監看則是每天）都會自動做。
 * 這支給「想現在就看結果」與第一次確認畫面判讀對不對用。
 * 只讀不改系統資料，所以不分試跑／正式；連得上雲端就順便把結果寫回工單。
 */
async function runRevisionCheckCommand(options) {
  let queue = null;
  try {
    queue = await connectQueue();
  } catch (error) {
    log.warn(`連不上網頁的工單（只做本機比對，工單上的結果下次補寫）：${error instanceof Error ? error.message : error}`);
  }
  try {
    await withSession(async (session) => {
      const summary = await checkRevisionsSafely(session, { queue });
      if (summary.checked === 0 && summary.compared === 0) log.ok('追蹤清單裡沒有要確認的案件。');
    }, { freshLogin: options.freshLogin });
  } finally {
    if (queue) await closeQueue(queue);
  }
}

/**
 * 解鎖修改紀錄的期間：`--from`/`--to` 優先（可調到日），其次 `--month`，都沒有就是上個月。
 * @param {CliOptions} options
 * @returns {import('./dateRange.mjs').MonthRange}
 */
function resolveRevisionReportRange(options) {
  if (options.from || options.to) {
    if (!options.from || !options.to) throw new Error('--from 與 --to 要一起給（起日與迄日）');
    return buildCustomRange(options.from, options.to);
  }
  if (options.month) return resolveMonthRange(options.month);
  return getPreviousMonthRange();
}

/**
 * 解鎖修改紀錄（`revision-report`，v1.56.0）：匯出一段期間內解鎖過、已結案的案件——
 * 每一件改了什麼（原內容 → 修改後）、申請事由，最後兩欄讓使用者填「需附佐證資料」「審核備註」。
 * v1.60.0 起是兩階段的第二階段：未結案清單改在網頁直接下載，這份只寫未結案件數。
 * v1.61.0 起是**審核批次**：列過的記在追蹤清單，下一批不重複；之前沒結案、後來才結案的補列進下一批。
 *
 * 只讀本機的追蹤清單與 PDF，**不必登入救護系統**；連得上雲端才補得到申請事由。
 * 平常也可以在網頁「比對與匯出」分頁按匯出，由監看程式產出（見 `revisionMonthly.mjs`）。
 */
async function runRevisionReportCommand(options) {
  const range = resolveRevisionReportRange(options);
  let queue = null;
  try {
    queue = await connectQueue();
  } catch (error) {
    log.warn(`連不上網頁的工單（報表照樣產出，只是申請事由讀不到）：${error instanceof Error ? error.message : error}`);
  }
  try {
    await writeRevisionReport(range, { queue });
  } finally {
    if (queue) await closeQueue(queue);
  }
}

/**
 * 線上解鎖工單：把網頁上待處理的申請跑完，結果回寫網頁。
 *
 * 與 `unlock` 的差別只在「TEMSIS 從哪來、結果往哪去」——
 * 中間實際解鎖的那一段是同一支 `runUnlockFlow`，沒有另一套邏輯。
 *
 * ⚠ **預設是試跑**：只列出有哪些待處理工單，不解鎖也不回寫，
 *   要真的做必須明確加 `--execute`（與 `unlock` 同一套安全預設）。
 *
 * 順序刻意是「先拿工單、再開瀏覽器」：沒有待處理工單時就不必白登入一次救護系統。
 */
async function runUnlockOnlineCommand(options) {
  const queue = await connectQueue();
  // Firebase 的連線會撐著 Node 的事件迴圈：不關的話事情都做完了、訊息也印完了，
  // 黑色視窗卻一直不會結束，看起來就像當掉（2026-08-06 實測踩到）。
  try {
    await processUnlockQueue(queue, options);
  } finally {
    await closeQueue(queue);
  }
}

/**
 * 追蹤清單裡今天還沒確認結案的件數（讀不到清單就當 0，不擋工單）。
 * @returns {Promise<number>}
 */
async function countRevisionsDueToday() {
  try {
    return countDueToday(await loadTracker(TRACKER_FILE), new Date(), UNLOCK.revision);
  } catch (error) {
    log.warn(`讀不到結案後比對的追蹤清單（不影響解鎖）：${error instanceof Error ? error.message : error}`);
    return 0;
  }
}

/** 線上工單的實際內容（與雲端連線的開關由呼叫端負責）。 */
async function processUnlockQueue(queue, options) {
  const requests = await fetchPendingRequests(queue);
  // 使用者 2026-11-03 指定「每天或每次開啟時」確認解鎖過的案件結案了沒。
  // 沒有工單、但今天還沒確認過的話，仍要登入一次——否則一天都沒有工單時就永遠不會比對。
  const revisionsDue = await countRevisionsDueToday();
  if (requests.length === 0 && revisionsDue === 0) {
    log.ok('目前沒有待處理的解鎖工單，不需要登入救護系統。');
    return;
  }
  if (requests.length === 0) {
    log.step(`沒有待處理的工單，但有 ${revisionsDue} 件解鎖過的案件今天還沒確認結案，仍要登入一次`);
  } else {
    log.step(`待處理的解鎖工單：${requests.length} 筆`);
  }
  for (const [position, request] of requests.entries()) {
    log.info(
      `  ${position + 1}. ${maskCode(request.temsis)}　${request.requestedByName || '（未記錄申請人）'}`
        + `　${request.reason || '（沒填事由）'}`,
    );
  }

  if (options.dryRun) {
    log.warn('本次為試跑：沒有解鎖，也沒有回寫任何工單。');
    log.info('要真的處理請執行「捷徑\\線上解鎖工單.bat」（或加上 --execute）。');
    return;
  }

  const range = getRecentRange(UNLOCK.lookbackMonths);
  await withSession(async (session) => {
    if (requests.length > 0) {
      const outcomes = await runUnlockFlow(session, {
        temsisList: requests.map((request) => request.temsis),
        // 結案後比對的結果要寫回同一張工單。
        requestIds: requests.map((request) => request.id),
        // 功能上線（2026-11-03 13:40）以前送出的申請不備份、不追蹤（使用者指定）。
        skipBackup: requests.map((request) => !shouldBackupRequest(request.requestedAt, UNLOCK.backup.trackRequestsFrom)),
        range,
        dryRun: false,
        // 逐筆回寫，不等整批跑完：中途關掉視窗時，前面做完的幾筆在網頁上才不會停在「待處理」。
        onCaseStart: (_temsis, index) => markRunning(queue, requests[index].id),
        onCaseDone: (outcome, index) => saveResult(queue, requests[index].id, outcome),
      });
      printUnlockSummary(outcomes, { dryRun: false });
      log.info('以上結果已回寫網頁，申請人自己看得到，不需要另外通知。');
    }
    // 確認解鎖過的案件結案了沒，結案就比對（只讀不改，一件十幾秒）。放在工單之後、裝置重置之前。
    await checkRevisionsSafely(session, { queue });
    // 登入後順便重置裝置管理裡卡住的裝置。放在工單**之後**：台數多時要近一小時，
    // 不能讓申請人等它（失敗也不影響已回寫的工單）。
    await resetStuckDevicesSafely(session, { dryRun: false });
  }, { freshLogin: options.freshLogin });
}

/**
 * 單獨跑一輪裝置管理重置（`device-reset`）。
 *
 * 平常不需要單獨跑——線上解鎖工具每次剛登入後都會自動做一輪。
 * 這個指令是給「第一次確認畫面判讀對不對」與臨時手動處理用的。
 *
 * ⚠ **預設是試跑**（只列出會處理哪幾台），要真的鎖定再啟用必須加 `--execute`。
 */
async function runDeviceResetCommand(options) {
  await withSession(async (session) => {
    await resetStuckDevicesSafely(session, { dryRun: options.dryRun });
    if (options.dryRun) {
      log.warn('本次為試跑：沒有鎖定也沒有啟用任何裝置。要真的處理請加上 --execute。');
    }
  }, { freshLogin: options.freshLogin });
}

/**
 * 常駐監看線上工單：登入一次之後就一直開著，有人送出申請就立刻處理。
 *
 * 與 `unlock-online` 的差別只有「不結束」。能一直不用重打驗證碼的關鍵是
 * **定期戳一下系統維持登入**（見 `unlockWatch.mjs`）；真的被踢掉時會停下來
 * 請本人再輸入一次，絕不自動辨識。
 *
 * ⚠ **預設是試跑**（只監看與維持登入、不解鎖），要真的處理必須加 `--execute`。
 *   試跑本身就是個有用的工具：放著跑就能看出登入到底能撐多久。
 */
async function runUnlockWatchCommand(options) {
  // 監看會跑很久，而且多半是被直接關掉視窗而結束——結束時才落檔等於沒有紀錄。
  // 改成邊跑邊寫，事後才查得出「半夜到底發生什麼事」。
  await enableLiveLog(PATHS.watchLogFile);
  log.info(`即時紀錄：${path.relative(process.cwd(), PATHS.watchLogFile)}（邊跑邊寫，關掉視窗也留得住）`);
  const queue = await connectQueue();
  /** 關掉視窗或按 Ctrl+C 時，讓迴圈跑完這一輪就收工。 */
  let stopping = false;
  const requestStop = () => {
    if (stopping) return;
    stopping = true;
    log.warn('收到結束指示，正在收尾（不會中斷正在處理的那一筆）…');
  };
  process.on('SIGINT', requestStop);
  process.on('SIGTERM', requestStop);

  let session = null;
  try {
    session = await startSession({ freshLogin: options.freshLogin });
    // 查詢期間刻意不在這裡算好：監看會整天甚至跨夜開著，先算好的迄日過了午夜就變成昨天，
    // 當天的案件會全被判成「查無案件」。改由 runUnlockWatch 每批工單現算。
    await runUnlockWatch(session, queue, {
      dryRun: options.dryRun,
      shouldStop: () => stopping,
    });
  } finally {
    process.off('SIGINT', requestStop);
    process.off('SIGTERM', requestStop);
    await session?.close();
    await closeQueue(queue);
    closePrompt();
    log.info('瀏覽器已關閉');
  }
}

/**
 * 在終端機問日期範圍；寫錯就說哪裡錯、再問一次，不必重開視窗。
 *
 * 提示字串維持**短且純 ASCII**（見 TOOLS_SPEC 0.7：全形提示會讓剛輸入的字被抹掉），
 * 中文說明另外印在前面。
 *
 * @returns {Promise<import('./dateRange.mjs').MonthRange>}
 */
async function promptOpenCaseRange() {
  log.step('請輸入要查的日期範圍（救護紀錄表的案件日期）');
  log.info('寫法：2026-09-01，也可以寫 2026/9/1 或民國 115/09/01；每輸入一個按一次 Enter。');
  for (;;) {
    const from = await prompt('  [from] ');
    const to = from ? await prompt('  [to]   ') : null;
    if (!from || !to) throw new Error('沒有輸入日期範圍，結束。');
    try {
      return buildCustomRange(from, to);
    } catch (error) {
      log.warn(`${error instanceof Error ? error.message : error}，請重新輸入`);
    }
  }
}

/**
 * 決定未結案案件統整的期間：`--from`/`--to` 優先，其次 `--month`，都沒有就當場問。
 * @param {CliOptions} options
 * @returns {Promise<import('./dateRange.mjs').MonthRange>}
 */
async function resolveOpenCaseRange(options) {
  if (options.from || options.to) {
    if (!options.from || !options.to) throw new Error('--from 與 --to 要一起給（起日與迄日）');
    return buildCustomRange(options.from, options.to);
  }
  if (options.month) return resolveMonthRange(options.month);
  return promptOpenCaseRange();
}

/**
 * 未結案案件統整：撈出期間內未結案的紀錄表，逐件統整所屬案件的紀錄表狀態，
 * 報出「整件未結案的案件」有幾件。**只讀不寫**，不動系統任何資料。
 */
async function runOpenCasesCommand(options) {
  const range = await resolveOpenCaseRange(options);
  const days = countRangeDays(range);
  log.info(`查詢期間：${range.start} ~ ${range.end}（${days} 天）`);
  if (days > OPEN_CASES.longRangeWarnDays) {
    log.warn(`期間有 ${days} 天，未結案的紀錄表一張要跑十幾秒，可能會跑很久；中途關掉 12 小時內重跑會接著跑。`);
  }
  /** @type {import('./openCasesFlow.mjs').OpenCaseResult|null} */
  let result = null;
  await withSession(async (session) => {
    result = await runOpenCaseFlow(session, range, { limit: options.limit, keepRaw: options.keepRaw });
  }, { freshLogin: options.freshLogin });

  printOpenCaseSummary(result);
  await writeOpenCaseReport(result, range);
  // 整份跑完才刪進度檔：留著的話，下次同一期間重跑會沿用今天讀到的狀態。
  if (!result.aborted && result.skipped === 0) await removeProgress(range);
}

/**
 * 單獨產出篩選說明 PDF（不必登入、不必跑報表）。
 *
 * 放在固定的 `out/篩選說明/`，不進月報表資料夾：那個資料夾的「請先看我.txt」
 * 是依實際搬進去的檔案寫的，單獨補檔案進去會跟說明對不起來。
 */
async function runGuidesCommand() {
  const written = await writeGuidePdfs(GUIDES.standaloneDir);
  if (written.length === 0) {
    throw new Error('篩選說明一份都沒有印出來（原因見上方警告）');
  }
  log.info(`位置：${path.relative(process.cwd(), GUIDES.standaloneDir)}`);
  // 批次檔只能寫 ASCII，中文路徑寫不進去，因此由這裡開資料夾。
  if (process.platform === 'win32') {
    spawn('explorer', [GUIDES.standaloneDir], { detached: true, stdio: 'ignore' }).unref();
  }
}

/**
 * 問使用者要篩哪一段期間（寫月份即可）。
 * @returns {Promise<import('./dateRange.mjs').MonthRange>}
 */
async function promptStemiRange() {
  log.step('請輸入要篩檢的期間（救護紀錄表的案件日期）');
  log.info('寫月份就好：114/11、114年11月 或 2025-11；也可以寫到日（115/09/01）。每輸入一個按一次 Enter。');
  for (;;) {
    const from = await prompt('  [from] ');
    const to = from ? await prompt('  [to]   ') : null;
    if (!from || !to) throw new Error('沒有輸入期間，結束。');
    try {
      return buildMonthOrDateRange(from, to);
    } catch (error) {
      log.warn(`${error instanceof Error ? error.message : error}，請重新輸入`);
    }
  }
}

/**
 * 決定 STEMI 篩檢的期間：`--from`/`--to` 優先，其次 `--month`，都沒有就當場問。
 * @param {CliOptions} options
 * @returns {Promise<import('./dateRange.mjs').MonthRange>}
 */
async function resolveStemiRange(options) {
  if (options.from || options.to) {
    if (!options.from || !options.to) throw new Error('--from 與 --to 要一起給（起與迄，寫月份即可）');
    return buildMonthOrDateRange(options.from, options.to);
  }
  if (options.month) return resolveMonthRange(options.month);
  return promptStemiRange();
}

/**
 * 心電圖 STEMI 篩檢（使用者 2026-12-17 指定，見 TOOLS_SPEC 第 10 章）。
 * 期間逐月查詢；每完成一件就存進度，中途關掉重跑同一段期間會接著跑。
 */
async function runStemiCommand(options) {
  if (options.check || options.temsis.length > 0) {
    await runStemiCheckCommand(options);
    return;
  }
  const range = await resolveStemiRange(options);
  const months = splitRangeByMonth(range);
  log.info(`篩檢期間：${range.start} ~ ${range.end}，共 ${months.length} 個月（一個月查一次，不會超過系統一次 3 個月的上限）`);
  if (options.aiOnly) {
    log.info('只看傳輸紀錄的 AI 判讀：不看上傳的心電圖，每件只要幾秒；先前完整篩過的案件直接沿用存下來的 AI 欄');
  } else if (months.length > 1 && !options.limit) {
    log.warn('期間很長：一個月兩三百件，每件約 20 秒到 1 分鐘，可能要跑很多個小時。隨時可以關掉，重跑同一段期間會接著跑。');
  }
  // 「你的判定」是針對上傳照片的，只看傳輸紀錄時不採用，也就不必讀。
  const decisions = options.aiOnly ? new Map() : await readStemiDecisions();

  /** @type {import('./ekgStemiFlow.mjs').StemiRunResult|null} */
  let result = null;
  await withSession(async (session) => {
    result = await runStemiScreening(session, range, {
      limit: options.limit, keepRaw: options.keepRaw, aiOnly: options.aiOnly, decisions,
    });
  }, { freshLogin: options.freshLogin });
  await writeStemiOutputs(range, result, options);
}

/**
 * STEMI 篩檢的指定案件驗證（`stemi --check` 或 `stemi --temsis=A,B`；TOOLS_SPEC 10.11）。
 * 只看這幾件、兩條路都看；不問期間、不讀「你的判定」、不寫 Excel、不記進度。
 * @param {CliOptions} options
 */
async function runStemiCheckCommand(options) {
  const temsisList = options.temsis.length > 0
    ? options.temsis
    : await promptTemsisList('請貼上要驗證的 TEMSIS 編號（例如一件已知是 STEMI 的案件）');
  if (temsisList.length === 0) {
    log.warn('沒有輸入任何 TEMSIS，結束。');
    return;
  }
  log.info('這是驗證用：只看這幾件，傳輸紀錄與上傳的心電圖兩邊都看；不寫 Excel、不記進度');
  await withSession(async (session) => {
    printStemiCheckSummary(await runStemiCheck(session, temsisList));
  }, { freshLogin: options.freshLogin });
}

/**
 * 指定案件驗證跑完的彙總：每件一行（TEMSIS 只印末 4 碼）。
 * @param {import('./ekgStemiFlow.mjs').StemiCheckResult[]} results
 */
function printStemiCheckSummary(results) {
  log.step(`驗證彙總（共 ${results.length} 件）`);
  for (const { temsis, invalid, outcome } of results) {
    const code = maskCode(temsis);
    if (invalid || !outcome) { log.warn(`${code}：TEMSIS 格式不對，沒有查`); continue; }
    if (outcome.failed || !outcome.aiVerdict || !outcome.fileVerdict) { log.warn(`${code}：執行出錯（${outcome.reason}）`); continue; }
    const text = `${code}：傳輸紀錄＝${outcome.aiVerdict.conclusion}；上傳心電圖＝${outcome.fileVerdict.conclusion}`;
    if ([outcome.aiVerdict.conclusion, outcome.fileVerdict.conclusion].includes(CONCLUSION.stemi)) log.ok(text);
    else log.info(text);
  }
}

/**
 * 把篩檢結果寫成 Excel、印每月統計。
 *
 * 進度裡存的是原始結果；產出前依模式整理（`prepareReportOutcomes`）：只看傳輸紀錄時每件換算成
 * 只看 AI 的版本，一般模式則把只看傳輸紀錄時沒看上傳的那些算成「還沒篩」。
 *
 * @param {import('./dateRange.mjs').MonthRange} range
 * @param {import('./ekgStemiFlow.mjs').StemiRunResult} result
 * @param {CliOptions} options
 */
async function writeStemiOutputs(range, result, options) {
  const queried = new Map(result.months.map((month) => [month.label, month]));
  const months = result.plannedMonths.map((planned) => queried.get(planned.label)
    ?? { label: planned.label, total: 0, cases: [], queryError: '這次沒查到' });
  const reportOutcomes = prepareReportOutcomes(result.outcomes, { aiOnly: options.aiOnly });
  const summary = summarizeByMonth(months, reportOutcomes);
  const inPopulation = new Set(months.flatMap((month) => month.cases.map((item) => item.temsis)));
  const outcomes = [...reportOutcomes.values()].filter((item) => inPopulation.has(item.temsis));

  const total = summary[summary.length - 1];
  const notes = [
    result.limited ? `依 --limit 只篩了 ${result.screenedThisRun} 件（試跑）` : '',
    result.aborted ? '連續出錯而中止' : '',
    months.some((month) => month.queryError) ? `有 ${months.filter((month) => month.queryError).length} 個月沒查成` : '',
    total.unscreened > 0 ? `還有 ${total.unscreened} 件沒篩` : '',
  ].filter(Boolean);
  const incompleteNote = notes.length ? `${notes.join('、')}；再跑一次同一段期間會接著跑。` : '';
  // 只看傳輸紀錄的版本一律寫明定義（Excel 統計表下方與「不完整」的說明並存；終端機另印一行，
  // 不混進 `printStemiSummary` 的「這不是完整結果」）。
  const note = [options.aiOnly ? STEMI.aiOnlyDefinition : '', incompleteNote].filter(Boolean).join(' ');

  if (options.aiOnly) log.info(`這一份是${STEMI.aiOnlyDefinition}`);
  printStemiSummary(summary, outcomes, incompleteNote);
  const filePath = await writeStemiReport(
    buildStemiWorkbook({ range, summary, outcomes, note, aiOnly: options.aiOnly }),
    stemiReportPath(range, options.limit !== undefined, options.aiOnly),
  );
  log.ok(`已寫出：${path.relative(process.cwd(), filePath)}`);
  if (options.aiOnly) return;
  if (total.suspect + total.unknown > 0) {
    log.info(`有 ${total.suspect + total.unknown} 件在「要你看的」分頁，看完填「你的判定」再跑一次，數字就會照你的判定算。`);
  }
}

async function main() {
  const options = parseArgs(process.argv);
  log.step(`救護紀錄表查詢工具｜指令：${options.command}`);

  // 舊位置（out/ 底下）的產出先搬進各功能資料夾（2026-12-02 起一個功能一個資料夾，見 outputMigration.mjs）。
  // 每台電腦的 out/ 各自不同，所以每次都檢查；沒東西要搬時只是讀幾個資料夾。
  const migration = await migrateLegacyOutputs();
  // 月報表會讀回上次的人工判定、也會把產出收進同一個月的資料夾：舊的沒搬成就先停，不然填過的會被當成沒填。
  if (MONTHLY_COMMANDS.includes(options.command)) assertMigrated(migration, ['monthly']);

  if (options.command === 'unlock') {
    await runUnlockCommand(options);
    return;
  }
  if (options.command === 'unlock-online') {
    await runUnlockOnlineCommand(options);
    return;
  }
  if (options.command === 'device-reset') {
    await runDeviceResetCommand(options);
    return;
  }
  if (options.command === 'revision-check') {
    await runRevisionCheckCommand(options);
    return;
  }
  if (options.command === 'revision-report') {
    await runRevisionReportCommand(options);
    return;
  }
  if (options.command === 'sheet-sample') {
    // 只讀不改：取最近 7 天的前 3 張紀錄表，寫出遮蔽後的版面結構（見 sheetSample.mjs）。
    await withSession((session) => runSheetSample(session), { freshLogin: options.freshLogin });
    return;
  }
  if (options.command === 'unlock-watch') {
    await runUnlockWatchCommand(options);
    return;
  }
  if (options.command === 'open-cases') {
    await runOpenCasesCommand(options);
    return;
  }
  if (options.command === 'guides') {
    await runGuidesCommand();
    return;
  }
  if (options.command === 'stemi') {
    await runStemiCommand(options);
    return;
  }

  const monthRange = resolveMonthRange(options.month);
  if (options.command === 'check-ekg-sheet') {
    await checkEkgAppealSheet(monthRange);
    return;
  }
  if (options.command === 'check-sheet') {
    log.info(`試算期間：${monthRange.start} ~ ${monthRange.end}（${monthRange.label}）`);
    await checkAdjustSheet(monthRange);
    return;
  }

  log.info(`查詢期間：${monthRange.start} ~ ${monthRange.end}（${monthRange.label}）`);
  // 先複製操作備忘：登入失敗或查詢中斷時，資料夾裡至少有一份看得到怎麼重跑。
  if (MONTHLY_COMMANDS.includes(options.command)) await copyHowToFile();
  await withSession(async (session) => {
    if (options.command === 'probe') {
      await (options.manual
        ? runInteractiveProbe(session.context)
        : runAutoProbe(session.context, session.page));
      return;
    }
    if (options.command === 'ekg') {
      await runEkgFlow(session, monthRange, options);
      return;
    }
    if (options.command === 'ekg-diag') {
      await runEkgDiagnose(session, monthRange);
      return;
    }
    if (options.command === 'ekg-ohca') {
      await diagnoseOhca(session.context, session.page, monthRange, { temsis: options.temsis });
      return;
    }
    if (options.command === 'traffic') {
      await runTrafficCaseFlow(session, monthRange, options);
      return;
    }
    if (options.command === 'monthly') {
      await runMonthlyFlow(session, monthRange, options);
      return;
    }
    await runReportFlow(session, monthRange, options.keepRaw);
  }, { freshLogin: options.freshLogin });

  // 只跑預警那份（救護預警統計.bat）也收進這個月的月報表資料夾，跟月度報表輸出放同一處（2026-12-02）。
  // 心電圖單跑（`ekg`）不收：那支多半是 `--limit=5` 試跑，不是正式報表，不該混進正式那一包。
  if (options.command === 'run') {
    await bundleMonthlyOutputs(monthRange).catch((error) => {
      log.warn(`收進月報表資料夾時出錯（原檔都還在 out/report 與 out/internal）：${error instanceof Error ? error.message : String(error)}`);
    });
  }

  // 報表都產好了才清舊檔。清理失敗不該影響已經完成的產出，因此不讓它往外拋。
  if (['run', 'ekg', 'traffic', 'monthly'].includes(options.command)) {
    // 先清同一個月的舊檔名版本（2026-09-05 年月改放最前面），再清過期的舊月份。
    await removeLegacyTwins(monthRange).catch((error) => {
      log.warn(`清理舊檔名的同月產出時出錯（不影響本次報表）：${error instanceof Error ? error.message : String(error)}`);
    });
    await pruneOldOutputs().catch((error) => {
      log.warn(`清理舊月份檔案時出錯（不影響本次報表）：${error instanceof Error ? error.message : String(error)}`);
    });
  }
}

/**
 * 月度報表：一次登入把兩份報表都做完。
 *
 * 兩份報表各自獨立輸出成一個檔（使用者 2026-08-03 選擇），既有的預警報表檔名與格式完全不變。
 *
 * **前面那份失敗不會讓後面那份也做不成**：兩份報表沒有依賴關係，
 * 心電圖流程要跑一兩個小時，不該因為預警報表的一個小問題就整晚白跑。
 * 失敗的那份會在最後統一報告，結束碼也會反映出來。
 */
async function runMonthlyFlow(session, monthRange, options) {
  /** @type {{name: string, error: unknown}[]} */
  const failures = [];
  const steps = [
    { name: '到院前預警比率', run: () => runReportFlow(session, monthRange, options.keepRaw) },
    { name: '12導程心電圖到院前傳輸率', run: () => runEkgFlow(session, monthRange, options) },
  ];

  for (const [position, step] of steps.entries()) {
    log.step(`月度報表 ${position + 1} / ${steps.length}：${step.name}`);
    try {
      await step.run();
      log.ok(`${step.name} 完成`);
    } catch (error) {
      failures.push({ name: step.name, error });
      log.fail(step.name, error);
      log.warn(`${step.name} 失敗，繼續做下一份報表（兩份互不相干）。`);
    }
  }

  log.step('月度報表輸出結果');
  for (const step of steps) {
    const failed = failures.find((item) => item.name === step.name);
    if (failed) log.warn(`${step.name}：失敗（${failed.error instanceof Error ? failed.error.message : failed.error}）`);
    else log.ok(`${step.name}：完成`);
  }

  // 篩選說明 PDF 跟著這個月的報表一起放進「可發給分隊」（使用者 2026-10-12 要求）。
  // 兩份都失敗就不印：只有說明的資料夾會讓人以為報表跑成功了。
  if (failures.length < steps.length) await writeGuidePdfs(PATHS.reportDir, monthRange);

  // 收成一個資料夾（使用者 2026-10-07 要求：一次月報表產出的檔案太多太散）。
  // ⚠ 放在**丟例外之前**：就算有一份報表失敗，另一份已經產好的也該收進去讓人拿得走。
  await bundleMonthlyOutputs(monthRange).catch((error) => {
    log.warn(`收進月報表資料夾時出錯（原檔都還在 out/report 與 out/internal）：${error instanceof Error ? error.message : String(error)}`);
  });

  if (failures.length > 0) {
    throw new Error(`${failures.length} 份報表沒有做成功（詳見上方說明）`);
  }
}

main()
  .catch((error) => {
    log.fail('主流程', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await writeLogFile(PATHS.logFile).catch(() => {});
    // 一定要關 readline，否則它會讓事件迴圈一直有事做，程序印完訊息卻不結束。
    // 正常路徑上 `withSession` 的 finally 已經關過，但**登入階段就失敗時它不會執行**
    // ——那正是最常發生的情況（等驗證碼逾時）。這裡是最後一道保險。
    closePrompt();
    console.log(`\n完整執行紀錄：${PATHS.logFile}`);
  });
