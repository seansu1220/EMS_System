/**
 * 把舊位置（`out/` 底下）的產出**搬進各功能資料夾**（v1.63.0，使用者 2026-12-02 要求）。
 *
 * 2026-12-02 起每個功能一個資料夾（捷徑和產出放一起，見 `config.mjs` 的 `resolveFeatureRoot`）。
 * 換位置之前產的東西還躺在 `tools/ems-report/out/`，不搬的話：
 *   - 使用者要找舊月份還是得去 out/ 翻，等於沒改
 *   - **已經填過的東西會讀不到**：心電圖人工判定、解鎖修改紀錄的審核欄都是「重跑時讀回上次那份」，
 *     新程式只看新位置的話，使用者填的會被當成沒填
 *
 * 每台電腦的 `out/` 各自不同（不進版控），所以不能只在這台手動搬一次——
 * 每次執行開頭都跑一遍（沒東西要搬時只是讀幾個資料夾，幾毫秒）。
 *
 * | 舊位置 | 新位置 |
 * | --- | --- |
 * | `out/{YYYY-MM}-月報表/`（整個資料夾） | `捷徑/月度報表/` |
 * | `out/report/月度報表怎麼跑.md` | `捷徑/月度報表/` |
 * | `out/internal/{YYYY-MM}-二級以上因交通事故救護案件.xlsx` | `捷徑/二級以上因交通事故救護案件/` |
 * | `out/internal/{起日}至{迄日}-未結案案件統整.xlsx` | `捷徑/未結案案件統整/` |
 * | `out/internal/解鎖修改紀錄/{期間}/`（整個資料夾） | `捷徑/確認同仁修改救護紀錄表/` |
 *
 * 不搬的：進度檔、追蹤清單、解鎖前後比對（程式自己要讀回去的中間檔，使用者不必碰）。
 *
 * ## 安全規則
 *
 * - **新位置已經有同名的就不搬、不覆蓋**：兩邊各有一份時不知道哪份是使用者填過的，只提醒
 * - 用 `rename` 整個搬（同一顆硬碟、連資料夾一起，幾毫秒）；跨磁碟才改成複製後刪除
 * - 搬不動（多半是 Excel 開著裡面的檔案）只記下來，由呼叫端決定要不要停：
 *   會讀回舊產出的指令（月報表、解鎖修改紀錄）要停，其他的提醒就好
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { OPEN_CASES, PATHS, TRAFFIC_CASE_REPORT, UNLOCK } from './config.mjs';
import { log } from './logger.mjs';

/**
 * @typedef {'monthly'|'traffic'|'openCases'|'revisionReport'} FeatureKey
 *
 * @typedef {Object} LegacyMove 一筆要搬的東西
 * @property {FeatureKey} feature 屬於哪個功能（呼叫端據此決定搬不動時要不要停）
 * @property {string} from 舊位置（完整路徑）
 * @property {string} to 新位置（完整路徑）
 * @property {boolean} [disposable] 舊的只是副本（每次執行都會重新複製一份），新位置已經有就直接刪掉舊的
 *
 * @typedef {Object} LegacyListing 舊位置各資料夾裡的名字（資料夾不存在就是空陣列）
 * @property {string[]} outFolders `out/` 底下的子資料夾
 * @property {string[]} reportFiles `out/report/` 底下的檔案
 * @property {string[]} internalFiles `out/internal/` 底下的檔案
 * @property {string[]} revisionFolders `out/internal/解鎖修改紀錄/` 底下的子資料夾
 *
 * @typedef {Object} MigrationResult
 * @property {LegacyMove[]} moved 搬好的
 * @property {{move: LegacyMove, reason: string}[]} failed 沒搬的（新位置已有同名、或搬不動）
 */

/** 月報表包裝資料夾的名字（與 `bundle.mjs` 的 `bundleFolderName` 同一套）。 */
const BUNDLE_FOLDER_PATTERN = /^\d{4}-\d{2}-月報表$/;

/** 操作備忘的檔名（與 `index.mjs` 的 `HOW_TO_FILE_NAME` 一致）。 */
const HOW_TO_FILE_NAME = '月度報表怎麼跑.md';

/** `out/internal/` 底下的解鎖修改紀錄資料夾（舊位置）。 */
const legacyRevisionReportDir = () => path.join(PATHS.internalDir, UNLOCK.revision.monthlyReport.dirName);

/**
 * 依舊位置的內容列出要搬哪些（純函式，方便測試）。
 *
 * @param {LegacyListing} listing
 * @param {Pick<typeof PATHS, 'outDir'|'reportDir'|'internalDir'|'monthlyDir'|'trafficDir'|'openCasesDir'|'revisionReportDir'>} paths
 * @param {string} legacyRevisionDir 舊的解鎖修改紀錄資料夾
 * @returns {LegacyMove[]}
 */
export function planLegacyMoves(listing, paths, legacyRevisionDir) {
  const trafficPattern = new RegExp(`^\\d{4}-\\d{2}-${escapeRegExp(TRAFFIC_CASE_REPORT.fileNamePrefix)}\\.xlsx$`);
  // 報表是 `{期間}-未結案案件統整.xlsx`；進度檔 `{期間}-未結案案件統整進度.json` 不搬（續跑要用）。
  const openCasesSuffix = `-${OPEN_CASES.reportName}.xlsx`;

  /** @type {LegacyMove[]} */
  const moves = [
    ...listing.outFolders
      .filter((name) => BUNDLE_FOLDER_PATTERN.test(name))
      .map((name) => ({ feature: 'monthly', from: path.join(paths.outDir, name), to: path.join(paths.monthlyDir, name) })),
    // 操作備忘是 `tools/ems-report/月度報表怎麼跑.md` 的副本，每次跑月報表都會重新複製，新位置有了就不必留舊的。
    ...listing.reportFiles
      .filter((name) => name === HOW_TO_FILE_NAME)
      .map((name) => ({
        feature: 'monthly', from: path.join(paths.reportDir, name), to: path.join(paths.monthlyDir, name), disposable: true,
      })),
    ...listing.internalFiles
      .filter((name) => trafficPattern.test(name))
      .map((name) => ({ feature: 'traffic', from: path.join(paths.internalDir, name), to: path.join(paths.trafficDir, name) })),
    ...listing.internalFiles
      .filter((name) => name.endsWith(openCasesSuffix))
      .map((name) => ({ feature: 'openCases', from: path.join(paths.internalDir, name), to: path.join(paths.openCasesDir, name) })),
    ...listing.revisionFolders
      .map((name) => ({ feature: 'revisionReport', from: path.join(legacyRevisionDir, name), to: path.join(paths.revisionReportDir, name) })),
  ];
  // 可攜版以外不會發生；保險起見，新舊同一處的不算要搬。
  return moves.filter((move) => path.resolve(move.from) !== path.resolve(move.to));
}

/** 正規表示式的特殊字元跳脫（檔名前綴裡有括號之類的也不會出錯）。 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 讀一個資料夾裡的檔案或子資料夾名；資料夾不存在（第一次跑、或已經搬完）就是空的。 */
async function listNames(directory, kind) {
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => (kind === 'folder' ? entry.isDirectory() : entry.isFile()))
    .map((entry) => entry.name);
}

/** @returns {Promise<LegacyListing>} */
async function readLegacyListing() {
  return {
    outFolders: await listNames(PATHS.outDir, 'folder'),
    reportFiles: await listNames(PATHS.reportDir, 'file'),
    internalFiles: await listNames(PATHS.internalDir, 'file'),
    revisionFolders: await listNames(legacyRevisionReportDir(), 'folder'),
  };
}

const exists = (target) => fs.access(target).then(() => true).catch(() => false);

/**
 * 搬一筆。失敗回傳原因（給人看的說法），成功回傳 null。
 *
 * @param {LegacyMove} move
 * @returns {Promise<string|null>}
 */
async function moveOne(move) {
  if (await exists(move.to)) {
    if (!move.disposable) return '新位置已經有同名的，沒有覆蓋（請自己比對後刪掉舊的那份）';
    await fs.rm(move.from, { force: true }).catch(() => {});
    return null;
  }
  try {
    await fs.mkdir(path.dirname(move.to), { recursive: true });
    await fs.rename(move.from, move.to);
    return null;
  } catch (error) {
    if (error?.code === 'EXDEV') {
      // 跨磁碟（例如 out/ 被改成另一顆硬碟的連結）：rename 不能跨，改成複製後刪除。
      try {
        await fs.cp(move.from, move.to, { recursive: true, errorOnExist: true, force: false });
        await fs.rm(move.from, { recursive: true, force: true });
        return null;
      } catch (copyError) {
        return `搬不過去（${copyError instanceof Error ? copyError.message : String(copyError)}）`;
      }
    }
    if (error?.code === 'EBUSY' || error?.code === 'EPERM' || error?.code === 'EACCES') {
      return '搬不動，多半是裡面的檔案正被 Excel 開著——關掉後再執行一次就會自動搬';
    }
    return `搬不過去（${error instanceof Error ? error.message : String(error)}）`;
  }
}

/**
 * 把舊位置的產出搬進各功能資料夾（每次執行開頭呼叫；**不丟例外**）。
 *
 * @param {{features?: FeatureKey[]}} [options] 只搬某幾個功能的（預設全部）
 * @returns {Promise<MigrationResult>}
 */
export async function migrateLegacyOutputs(options = {}) {
  /** @type {MigrationResult} */
  const result = { moved: [], failed: [] };
  let moves;
  try {
    moves = planLegacyMoves(await readLegacyListing(), PATHS, legacyRevisionReportDir());
  } catch (error) {
    log.warn(`檢查舊位置的產出時出錯，這次先不搬（outputMigration.migrateLegacyOutputs）：${error instanceof Error ? error.message : String(error)}`);
    return result;
  }
  const wanted = options.features ? moves.filter((move) => options.features.includes(move.feature)) : moves;

  for (const move of wanted) {
    const reason = await moveOne(move);
    if (reason === null) result.moved.push(move);
    else result.failed.push({ move, reason });
  }
  // 舊的解鎖修改紀錄資料夾搬空了就拿掉，免得以為裡面還有東西（不是空的 rmdir 會失敗，正好不動它）。
  if (result.moved.some((move) => move.feature === 'revisionReport')) {
    await fs.rmdir(legacyRevisionReportDir()).catch(() => {});
  }

  reportMigration(result);
  return result;
}

/** 把搬了什麼、哪些沒搬講出來（路徑用相對於專案的寫法，比較好找）。 */
function reportMigration(result) {
  if (result.moved.length === 0 && result.failed.length === 0) return;
  const show = (target) => path.relative(process.cwd(), target) || target;
  log.step('舊位置的產出搬進各功能資料夾（捷徑底下，跟捷徑放一起）');
  for (const move of result.moved) log.ok(`　${show(move.from)} → ${show(move.to)}`);
  for (const { move, reason } of result.failed) log.warn(`　${show(move.from)} 沒有搬：${reason}`);
}

/**
 * 會讀回舊產出的功能如果有東西沒搬成，就停下來（不然使用者填過的會被當成沒填）。
 *
 * @param {MigrationResult} result
 * @param {FeatureKey[]} features 這次要跑的功能會讀回哪幾個資料夾
 * @throws 有屬於這幾個功能的東西沒搬成時
 */
export function assertMigrated(result, features) {
  const blocking = result.failed.filter(({ move }) => features.includes(move.feature));
  if (blocking.length === 0) return;
  const lines = blocking.map(({ move, reason }) => `　${path.basename(move.from)}：${reason}`);
  throw new Error(
    '舊位置的產出還沒搬進功能資料夾，為免讀不到你上次填的內容，這次先不跑（outputMigration.assertMigrated）：\n'
      + lines.join('\n'),
  );
}
