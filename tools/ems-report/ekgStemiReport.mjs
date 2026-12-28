/**
 * 心電圖 STEMI 篩檢的**產出**：一份 Excel ＋ 終端機上的每月統計。
 *
 * 檔案在 `捷徑/心電圖STEMI篩檢/{期間}-心電圖STEMI篩檢.xlsx`（一個功能一個資料夾，見 `config.mjs` 的 `resolveFeatureRoot`），
 * `--limit` 試跑的檔名多 `-試跑`，不會蓋掉正式那份；`--ai-only`（只看傳輸紀錄，v1.68.2）再多 `-只看傳輸紀錄`。分頁：
 *
 *   1. 每月統計　　　每月與合計的「執行心電圖總數」「判讀 STEMI」（使用者 2026-12-17 要的兩個數字）與細項
 *   2. STEMI 案件　　判成 STEMI 的每一件、從哪裡看到的
 *   3. 要你看的　　　疑似、無法判定、執行出錯的案件；**「你的判定」欄填 STEMI／不是，重跑就照你的算**
 *   4. 逐案結果　　　母體裡每一件
 *   5. AI 判讀字樣統計　AI 兩欄出現過哪些字、程式怎麼讀（試跑後拿來校正規則）
 *   6. 說明
 *
 * ⚠ 個資：含完整 TEMSIS 與判讀結果，比照月報的內部檔案——只在本機（`捷徑/` 已 gitignore），
 *   終端機只印件數與字樣統計，不印 TEMSIS。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { PATHS, STEMI } from './config.mjs';
import { rocMonthText } from './dateRange.mjs';
import { buildListSheet } from './ekgLists.mjs';
import {
  CONCLUSION,
  finalConclusion,
  needsReview,
  parseStemiDecision,
  tallyAiValues,
} from './ekgStemi.mjs';
import { log } from './logger.mjs';

/** 「要你看的」分頁名稱（讀回判定時要找同一個名字）。 */
const REVIEW_SHEET = '要你看的';

/** 處理狀態欄的兩種值。 */
const REVIEW_STATUS = { todo: '★ 還沒填', done: '已填' };

/** 每月統計的欄名（與 `summaryCells` 同順序）。 */
const SUMMARY_HEADER = [
  '月份', '執行心電圖總數', '判讀 STEMI', 'STEMI 比例',
  '其中：傳輸紀錄 AI', '其中：上傳的心電圖', '其中：人工判定',
  '疑似待確認', '無法判定', '查無判讀結果', '非 STEMI', '還沒篩檢',
];

/**
 * 產出檔路徑。
 * @param {import('./dateRange.mjs').MonthRange} range
 * @param {boolean} trial `--limit` 試跑
 * @param {boolean} [aiOnly] 只看傳輸紀錄（`--ai-only`）：檔名多 `STEMI.aiOnlySuffix`，不蓋掉完整篩檢那份
 */
export function stemiReportPath(range, trial, aiOnly = false) {
  return path.join(PATHS.stemiDir, `${range.label}-${STEMI.outputName}${trial ? '-試跑' : ''}${aiOnly ? STEMI.aiOnlySuffix : ''}.xlsx`);
}

/**
 * 讀回使用者在「要你看的」分頁填的判定。
 *
 * 功能資料夾裡**每一份** STEMI 篩檢檔都讀（舊到新，新的蓋舊的）：判定會記進進度檔，
 * 之後換一段期間跑也有效，所以不限定同一個期間的那一份。
 *
 * @returns {Promise<Map<string, string>>} TEMSIS → 判定（空白的不收，不會清掉先前填過的）
 */
export async function readStemiDecisions() {
  const decisions = new Map();
  let names = [];
  try {
    names = (await fs.readdir(PATHS.stemiDir)).filter((name) => name.includes(STEMI.outputName) && name.endsWith('.xlsx') && !name.startsWith('~$'));
  } catch {
    return decisions;
  }
  const files = [];
  for (const name of names) {
    const fullPath = path.join(PATHS.stemiDir, name);
    const stat = await fs.stat(fullPath).catch(() => null);
    if (stat) files.push({ fullPath, name, mtimeMs: stat.mtimeMs });
  }
  files.sort((left, right) => left.mtimeMs - right.mtimeMs);

  for (const file of files) {
    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(file.fullPath);
      readDecisionSheet(workbook.getWorksheet(REVIEW_SHEET), file.name, decisions);
    } catch (error) {
      log.warn(`讀不到 ${file.name} 裡填的判定（檔案可能正被 Excel 開著）：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return decisions;
}

/** 讀一個「要你看的」分頁，寫進 `decisions`（就地；匯出給測試用）。 */
export function readDecisionSheet(sheet, fileName, decisions) {
  if (!sheet) return;
  let temsisColumn = 0;
  let decisionColumn = 0;
  let headerRowNumber = 0;
  for (let rowNumber = 1; rowNumber <= 3 && !headerRowNumber; rowNumber += 1) {
    sheet.getRow(rowNumber).eachCell((cell, column) => {
      const text = cellText(cell.value);
      if (text === 'TEMSIS') temsisColumn = column;
      if (text === STEMI.decisionColumn) decisionColumn = column;
    });
    if (temsisColumn && decisionColumn) headerRowNumber = rowNumber;
  }
  if (!headerRowNumber) return;

  const unreadable = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;
    const temsis = cellText(row.getCell(temsisColumn).value);
    if (!temsis) return;
    const decision = parseStemiDecision(cellText(row.getCell(decisionColumn).value));
    if (decision === 'unreadable') { unreadable.push(temsis.slice(-4)); return; }
    // 空白不動原本的判定：資料夾裡有好幾份檔（試跑、別的期間），比較新的那份同一件若是空白，
    // 不能把舊檔填過的判定清掉。要改判定就填另一個值。
    if (decision === null) return;
    decisions.set(temsis, decision);
  });
  if (unreadable.length > 0) {
    log.warn(`${fileName}「${STEMI.decisionColumn}」有 ${unreadable.length} 格看不懂（請填 ${STEMI.decisions.stemi} 或 ${STEMI.decisions.notStemi}），先不採用：末 4 碼 ${unreadable.join('、')}`);
  }
}

/** 儲存格的值轉成字串（超連結、公式、富文字都取顯示文字）。 */
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if ('text' in value) return String(value.text ?? '').trim();
    if ('result' in value) return String(value.result ?? '').trim();
    if ('richText' in value) return value.richText.map((part) => part.text).join('').trim();
  }
  return String(value).trim();
}

/** 每月統計一列的儲存格。 */
function summaryCells(row) {
  const ratio = row.total > 0 && !row.queryError ? `${((row.stemi / row.total) * 100).toFixed(1)}%` : '—';
  return [
    row.queryError ? `${row.monthText}（${row.queryError}）` : row.monthText,
    row.total, row.stemi, ratio,
    row.stemiAi, row.stemiUpload, row.stemiManual,
    row.suspect, row.unknown, row.noResult, row.notStemi, row.unscreened,
  ];
}

/** 把相對路徑做成 Excel 超連結（點了直接開那張心電圖）。 */
function photoLink(relativePath) {
  if (!relativePath) return '';
  return { text: path.basename(relativePath), hyperlink: relativePath.replace(/\\/g, '/') };
}

/** 一件看過的檔案裡，要給人點開的那一張。 */
function savedPhotoOf(outcome) {
  return (outcome.files ?? []).find((file) => file.savedAs)?.savedAs ?? '';
}

/** AI 兩欄讀到的字（逐案結果用，同一件多列時去重）。 */
function aiValuesOf(outcome, key) {
  return [...new Set((outcome.ai?.rows ?? []).map((row) => String(row[key] ?? '').trim()).filter(Boolean))].join('／');
}

/** 上傳心電圖看了什麼（逐案結果用）。 */
function filesSummaryOf(outcome) {
  const files = outcome.files ?? [];
  if (files.length === 0) return '';
  return files.map((file) => `${file.fileType || '檔案'}：${file.kind}`).join('；');
}

/**
 * 組出整本活頁簿（不寫檔，測試可以直接檢查內容）。
 *
 * @param {Object} input
 * @param {import('./dateRange.mjs').MonthRange} input.range
 * @param {import('./ekgStemi.mjs').MonthSummary[]} input.summary 每月統計（最後一列是合計）
 * @param {import('./ekgStemi.mjs').StemiOutcome[]} input.outcomes 母體裡的每一件（已篩過的）
 * @param {string} input.note 非空字串＝這份不完整（試跑、中止、有月份沒查），寫在統計表下方
 * @param {boolean} [input.aiOnly] 只看傳輸紀錄的版本（`--ai-only`）：說明分頁最前面多寫這一版的定義
 * @returns {ExcelJS.Workbook}
 */
export function buildStemiWorkbook(input) {
  const workbook = new ExcelJS.Workbook();
  const period = `${rocMonthText(input.range.start.slice(0, 7))}～${rocMonthText(input.range.end.slice(0, 7))}`;

  const summarySheet = buildListSheet(workbook, '每月統計', `${period}　心電圖 STEMI 篩檢`, SUMMARY_HEADER, input.summary.map(summaryCells));
  const totalRow = summarySheet.getRow(summarySheet.rowCount);
  totalRow.font = { bold: true };
  if (input.note) {
    summarySheet.addRow([]);
    summarySheet.addRow([`⚠ ${input.note}`]).font = { bold: true, color: { argb: 'FFC00000' } };
  }

  const sorted = [...input.outcomes].sort((left, right) => left.month.localeCompare(right.month)
    || String(left.caseDate).localeCompare(String(right.caseDate)));

  const stemiRows = sorted
    .filter((item) => finalConclusion(item).conclusion === CONCLUSION.stemi)
    .map((item) => [rocMonthText(item.month), item.squad, item.caseDate, item.temsis, finalConclusion(item).source, item.matched, item.reason, photoLink(savedPhotoOf(item))]);
  buildListSheet(workbook, 'STEMI案件', `${period}　判讀 STEMI 的案件`, ['月份', '分隊', '案件日期', 'TEMSIS', '判讀來源', '判讀字樣', '依據', '心電圖'], stemiRows, { wideColumns: ['依據'] });

  buildReviewSheet(workbook, period, sorted);

  const ledgerRows = sorted.map((item) => {
    const final = finalConclusion(item);
    return [
      rocMonthText(item.month), item.squad, item.caseDate, item.temsis,
      item.hasProcedure ? '是' : '否', item.hasTwelveLead ? '是' : '否',
      aiValuesOf(item, 'status'), aiValuesOf(item, 'result'), filesSummaryOf(item),
      final.conclusion, final.source, item.reason,
    ];
  });
  buildListSheet(workbook, '逐案結果', `${period}　逐案結果`, ['月份', '分隊', '案件日期', 'TEMSIS', '勾EKG檢查', '有12導程', 'AI 判讀狀態', 'AI 輔助判讀', '上傳的心電圖', '結論', '來源', '依據'], ledgerRows, { wideColumns: ['依據', 'AI 輔助判讀', '上傳的心電圖'] });

  const tallyRows = tallyAiValues(input.outcomes).map((item) => [item.column, item.value, item.rows, item.cases, item.reading]);
  buildListSheet(workbook, 'AI判讀字樣統計', 'AI 欄出現過的字樣（看看程式讀得對不對）', ['欄位', '字樣', '出現列數', '件數', '程式怎麼讀'], tallyRows);

  buildGuideSheet(workbook, Boolean(input.aiOnly));
  return workbook;
}

/** 「要你看的」分頁：可填「你的判定」，有下拉選單。 */
function buildReviewSheet(workbook, period, sorted) {
  const header = ['處理狀態', '月份', '分隊', '案件日期', 'TEMSIS', '程式判斷', '原因', '要看的心電圖', STEMI.decisionColumn];
  const reviewItems = sorted.filter((item) => needsReview(item) || item.manual);
  const rows = reviewItems.map((item) => [
    item.manual ? REVIEW_STATUS.done : REVIEW_STATUS.todo,
    rocMonthText(item.month), item.squad, item.caseDate, item.temsis,
    item.failed ? '執行出錯' : item.conclusion, item.reason,
    photoLink(savedPhotoOf(item)),
    item.manual?.decision ?? '',
  ]);
  // 還沒填的排前面。
  rows.sort((left, right) => (left[0] === right[0] ? 0 : left[0] === REVIEW_STATUS.todo ? -1 : 1));
  const sheet = buildListSheet(workbook, REVIEW_SHEET, `${period}　要你看的（在「${STEMI.decisionColumn}」填 ${STEMI.decisions.stemi} 或 ${STEMI.decisions.notStemi}，存檔後重跑）`, header, rows, { wideColumns: ['原因'] });
  const decisionColumn = header.length;
  for (let rowNumber = 3; rowNumber < 3 + rows.length; rowNumber += 1) {
    sheet.getCell(rowNumber, decisionColumn).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`"${STEMI.decisions.stemi},${STEMI.decisions.notStemi}"`],
    };
  }
  sheet.getColumn(decisionColumn).width = Math.max(sheet.getColumn(decisionColumn).width ?? 0, 12);
}

/**
 * 說明分頁：規則與怎麼用（給以後打開這份檔的人看）。
 * @param {ExcelJS.Workbook} workbook
 * @param {boolean} aiOnly 只看傳輸紀錄的版本：最前面先寫這一版的定義（下面完整篩檢的步驟 3 這份沒有做）
 */
function buildGuideSheet(workbook, aiOnly) {
  const aiOnlyLines = aiOnly
    ? [`【這一份是「只看傳輸紀錄」的版本】${STEMI.aiOnlyDefinition}`, '下面寫的是完整篩檢的規則；這一份只做了第 1、2 步，「你的判定」也不採用。', '']
    : [];
  const lines = [
    '心電圖 STEMI 篩檢：怎麼算的',
    '',
    ...aiOnlyLines,
    '【執行心電圖總數】與月報的 12 導程心電圖傳輸率同一個母體：已結案＋送醫，有勾 EKG檢查或心電圖選 12 導程（同一件只算一次），排除處置勾 CPR 的 OHCA 案件。',
    '系統一次最多查 3 個月，所以一個月查一次。',
    '',
    '【判讀 STEMI】每一件依序看：',
    '　1. 查詢結果那一列的「傳輸紀錄」：AI 輔助判讀寫著 STEMI → 算 STEMI。',
    '　2. 有 AI 判讀結果、但不是 STEMI → 採用 AI 的結果（非 STEMI），不再看上傳。',
    '　3. 完全沒有 AI 判讀結果 → 進案件內部「上傳」，把同仁上傳的心電圖抓回來看有沒有 STEMI 標示（照片用文字辨識）。',
    '　Non-STEMI、NSTEMI、STEMI: No、無 STEMI 這類寫法不算 STEMI。',
    '　「ACUTE MI」「急性心肌梗塞」「ST 段上升」字面上不是 STEMI，列為「疑似待確認」，不直接算進 STEMI。',
    '',
    '【要你看的】疑似、照片讀不清楚、執行出錯的案件。看完在「你的判定」填 STEMI 或 不是，存檔後再跑一次同一段期間，數字就會照你的判定重算（執行出錯的重跑時會自動再查）。',
    '要看的心電圖存在這個資料夾的「心電圖照片」裡，點連結就能開。',
    '',
    '【AI 判讀字樣統計】AI 兩欄實際出現過哪些字、程式怎麼讀。發現讀錯（例如某個字樣其實是 STEMI 卻沒認出來），請告訴維護的人調整規則。',
  ];
  const sheet = workbook.addWorksheet('說明');
  for (const line of lines) sheet.addRow([line]);
  sheet.getRow(1).font = { bold: true, size: 14 };
  sheet.getColumn(1).width = 120;
  sheet.getColumn(1).alignment = { wrapText: true, vertical: 'top' };
}

/**
 * 寫檔；檔案正被 Excel 開著時講清楚，不讓人以為跑失敗了。
 * @returns {Promise<string>} 檔案路徑
 */
export async function writeStemiReport(workbook, filePath) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    await workbook.xlsx.writeFile(filePath);
  } catch (error) {
    if (error?.code === 'EBUSY' || error?.code === 'EPERM') {
      throw new Error(`${path.basename(filePath)} 正被 Excel 開著，寫不進去。關掉之後再跑一次（篩過的進度都留著，很快就會跑完）。`);
    }
    throw error;
  }
  return filePath;
}

/**
 * 終端機上印每月統計與 AI 字樣統計（只有件數與字樣，不印 TEMSIS）。
 *
 * @param {import('./ekgStemi.mjs').MonthSummary[]} summary
 * @param {import('./ekgStemi.mjs').StemiOutcome[]} outcomes
 * @param {string} note 非空＝這份不完整
 */
export function printStemiSummary(summary, outcomes, note) {
  log.step('STEMI 篩檢結果');
  if (note) log.warn(`這不是完整結果：${note}`);
  for (const row of summary) {
    const ratio = row.total > 0 ? `${((row.stemi / row.total) * 100).toFixed(1)}%` : '—';
    const extra = [
      row.suspect ? `疑似 ${row.suspect}` : '',
      row.unknown ? `無法判定 ${row.unknown}` : '',
      row.unscreened ? `還沒篩 ${row.unscreened}` : '',
      row.queryError ?? '',
    ].filter(Boolean).join('、');
    const line = `${row.monthText.padEnd(9, '　')} 執行心電圖 ${String(row.total).padStart(5)} 件　STEMI ${String(row.stemi).padStart(4)} 件（${ratio}）${extra ? `　${extra}` : ''}`;
    if (row.month === '合計') log.ok(line);
    else log.info(line);
  }

  const tally = tallyAiValues(outcomes);
  if (tally.length === 0) return;
  log.info('AI 欄出現過的字樣（前幾名；完整的在 Excel「AI判讀字樣統計」分頁）：');
  for (const item of tally.slice(0, STEMI.aiValuePrintLimit)) {
    log.info(`　${item.column}「${item.value}」${item.rows} 列／${item.cases} 件 → ${item.reading}`);
  }
}
