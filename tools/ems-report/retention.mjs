/**
 * 產出檔的保留期限：只留最近幾個月，更舊的掃到就刪。
 *
 * 使用者 2026-08-10 要求「月報至少存三個月，超過就可以刪」。
 * 不做的話 `out/report/` 會一路累積，幾個月後光是分辨「哪份才是這次的」就很花時間
 * ——先前就發生過舊檔留著被誤認成本次結果的情形（見 `ekgLists.mjs` 的舊檔處理）。
 *
 * ⚠ 保留哪幾個月是**依檔名裡最新的月份**往回算，不是依今天的日期：
 *   補跑舊月份時（`--month=2026-05`）不該把比它新的檔案掃掉。
 *
 * ⚠ 「最新的月份」是 `out/report/`、`out/internal/`、月報表資料夾**三處合起來**算的
 *   （2026-10-13 修正）。原本各算各的，而 2026-10 起產出改成搬進月報表資料夾，
 *   `out/report/` 不再有新月份的檔案進來——裡面的 7、8 月舊檔就永遠是
 *   「這個資料夾最新的三個月」，永遠不會被清掉。
 *
 * ⚠ 2026-12-02 起月報表資料夾在 `捷徑/月度報表/`、二級交通事故的來文格式在 `捷徑/二級以上因交通事故救護案件/`
 *   （一個功能一個資料夾，見 `config.mjs` 的 `resolveFeatureRoot`），這兩處也一起算、一起清。
 *   那兩個資料夾裡還有捷徑（.bat）和使用者自己放的範本，靠下面這條「只刪認得出來的」保護。
 *
 * ⚠ 只刪**認得出來的產出檔**（見 `fileNames.mjs` 的 `monthOfOutputFile`）。
 *   2026-09-05 起年月改放在檔名最前面，而「2026-08-分隊回覆.xlsx」正是使用者
 *   自己也會取的名字，因此新寫法**要對得上產出檔名單**才算數；舊寫法（年月在後）
 *   照樣認得，資料夾裡先前產的檔案才清得掉。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { PATHS, REPORT_RETENTION_MONTHS } from './config.mjs';
import {
  MONTHLY_OUTPUT_NAMES,
  legacyMonthlyFileName,
  monthlyFileName,
  monthOfOutputFile,
} from './fileNames.mjs';
import { log } from './logger.mjs';

/**
 * 從一批檔名裡挑出「該刪的」。純函式，方便測試各種邊界。
 *
 * @param {string[]} fileNames 同一個資料夾裡的檔名（不含路徑）
 * @param {number} [keepMonths] 保留幾個月份
 * @param {string[]} [referenceNames] 拿來決定「最近幾個月是哪幾個月」的檔名，
 *   預設就是 `fileNames` 自己。清理時傳入**所有存放位置合起來**的檔名（見檔頭說明）
 * @returns {{expired: string[], keptMonths: string[]}}
 *   `expired` 是該刪的檔名；`keptMonths` 是保留下來的月份標籤（新到舊）
 */
export function selectExpiredFiles(fileNames, keepMonths = REPORT_RETENTION_MONTHS, referenceNames = fileNames) {
  const months = [...new Set(referenceNames.map(monthOfOutputFile).filter(Boolean))].sort().reverse();
  const keptMonths = months.slice(0, Math.max(0, keepMonths));
  const kept = new Set(keptMonths);

  return {
    keptMonths,
    // 認不出月份的檔案一律不動——那不是我們產的。
    expired: fileNames.filter((fileName) => {
      const month = monthOfOutputFile(fileName);
      return month !== null && !kept.has(month);
    }),
  };
}

/** 讀一個資料夾的檔名；資料夾還不存在屬正常（第一次跑），回傳空陣列。 */
async function listFileNames(directory) {
  return (await fs.readdir(directory).catch(() => null)) ?? [];
}

/** 月報表資料夾的名字借用檔名規則時，後面接的副檔名（見 `pruneBundleFolders`）。 */
const BUNDLE_AS_FILE_SUFFIX = '.xlsx';

/** 列出月報表資料夾（`捷徑/月度報表/` 底下），並轉成「借用檔名規則」的樣子（`2026-09-月報表.xlsx`）。 */
async function listBundleFoldersAsFileNames() {
  const entries = await fs.readdir(PATHS.monthlyDir, { withFileTypes: true }).catch(() => null);
  if (entries === null) return [];
  return entries
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-月報表$/.test(entry.name))
    .map((entry) => `${entry.name}${BUNDLE_AS_FILE_SUFFIX}`);
}

/** 刪掉一個資料夾裡的過期檔；回傳刪掉的檔名。 */
async function pruneDirectory(directory, fileNames, keepMonths, referenceNames) {
  const { expired } = selectExpiredFiles(fileNames, keepMonths, referenceNames);
  const removed = [];
  for (const fileName of expired) {
    try {
      await fs.rm(path.join(directory, fileName), { force: true });
      removed.push(fileName);
    } catch (error) {
      // 刪不掉（多半是被 Excel 開著）不該讓整個流程失敗——報表都已經產好了。
      log.warn(`舊檔 ${fileName} 刪不掉（${error instanceof Error ? error.message : String(error)}），略過。`);
    }
  }
  return removed;
}

/**
 * 清掉過期的**月報表包裝資料夾**（`捷徑/月度報表/{YYYY-MM}-月報表`，見 `bundle.mjs`）。
 *
 * 不清的話每個月多一個資料夾，一年之後底下躺著十幾包。
 *
 * 判定月份用的是同一套 `selectExpiredFiles`：把資料夾名字後面接上 `.xlsx`
 * 來借用檔名規則。這樣「保留幾個月」只有一套邏輯，不會兩邊各算各的。
 *
 * @param {string[]} folderFileNames {@link listBundleFoldersAsFileNames} 的結果
 * @param {number} keepMonths
 * @param {string[]} referenceNames 三處合起來的檔名
 * @returns {Promise<string[]>} 刪掉的資料夾名
 */
async function pruneBundleFolders(folderFileNames, keepMonths, referenceNames) {
  const { expired } = selectExpiredFiles(folderFileNames, keepMonths, referenceNames);
  const removed = [];
  for (const fileName of expired) {
    const folderName = fileName.slice(0, -BUNDLE_AS_FILE_SUFFIX.length);
    try {
      await fs.rm(path.join(PATHS.monthlyDir, folderName), { recursive: true, force: true });
      removed.push(`${folderName}（整個資料夾）`);
    } catch (error) {
      log.warn(`舊資料夾 ${folderName} 刪不掉（${error instanceof Error ? error.message : String(error)}），略過。`);
    }
  }
  return removed;
}

/**
 * 清掉 `out/report/`、`out/internal/`、二級交通事故資料夾裡過期的月份產出，以及過期的月報表資料夾。
 *
 * @param {number} [keepMonths]
 * @returns {Promise<string[]>} 刪掉的檔名
 */
export async function pruneOldOutputs(keepMonths = REPORT_RETENTION_MONTHS) {
  const reportFiles = await listFileNames(PATHS.reportDir);
  const internalFiles = await listFileNames(PATHS.internalDir);
  const trafficFiles = await listFileNames(PATHS.trafficDir);
  const bundleFolders = await listBundleFoldersAsFileNames();
  // 各處合起來決定「最近幾個月」：只看單一資料夾的話，不再有新檔進來的那一處永遠清不掉。
  const referenceNames = [...reportFiles, ...internalFiles, ...trafficFiles, ...bundleFolders];

  const removed = [
    ...await pruneDirectory(PATHS.reportDir, reportFiles, keepMonths, referenceNames),
    ...await pruneDirectory(PATHS.internalDir, internalFiles, keepMonths, referenceNames),
    ...await pruneDirectory(PATHS.trafficDir, trafficFiles, keepMonths, referenceNames),
    ...await pruneBundleFolders(bundleFolders, keepMonths, referenceNames),
  ];

  if (removed.length === 0) return removed;
  log.step('清掉過期的舊月份產出');
  log.info(`只保留最近 ${keepMonths} 個月，已刪 ${removed.length} 個檔案：`);
  for (const fileName of removed) log.info(`　${fileName}`);
  return removed;
}

/**
 * 重跑一個**以前跑過的月份**時，把舊檔名（年月在後）那幾份刪掉。
 *
 * 2026-09-05 把年月改到檔名最前面。不刪舊的話，同一個月會躺著兩份名字不同、
 * 內容也不同的報表（舊那份是上次跑的結果），遲早有人拿錯。
 *
 * ⚠ **只有新檔確實產出來了才刪舊的**。流程中途失敗、這次什麼都沒寫出來時，
 *   刪掉舊檔會讓使用者連上次的結果都沒有。
 *
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @returns {Promise<string[]>} 刪掉的檔名
 */
export async function removeLegacyTwins(monthRange) {
  const removed = [];
  for (const directory of [PATHS.reportDir, PATHS.internalDir]) {
    const fileNames = await fs.readdir(directory).catch(() => null);
    if (fileNames === null) continue;
    const present = new Set(fileNames);
    for (const name of MONTHLY_OUTPUT_NAMES) {
      for (const extension of ['xlsx', 'md']) {
        const legacy = legacyMonthlyFileName(monthRange, name, extension);
        const current = monthlyFileName(monthRange, name, extension);
        if (!present.has(legacy) || !present.has(current)) continue;
        try {
          await fs.rm(path.join(directory, legacy), { force: true });
          removed.push(legacy);
        } catch (error) {
          log.warn(`舊檔名的 ${legacy} 刪不掉（${error instanceof Error ? error.message : String(error)}），略過。`);
        }
      }
    }
  }
  if (removed.length === 0) return removed;
  log.step('清掉舊檔名的同月產出');
  log.info('年月已改放在檔名最前面，同一個月的舊檔名版本刪掉，免得拿錯：');
  for (const fileName of removed) log.info(`　${fileName}`);
  return removed;
}
