/**
 * **人工判定清單**：程式判不出來的案件，交給使用者看完之後把結果填回來。
 *
 * 使用者 2026-09-21 要求：「就算你讀不出來，當我今天看完後，
 * 要怎麼請程式改為算進去或者不算進去？應該要有個我把審核結果丟回給程式
 * 去製作最終版本的統計數據才對。」
 *
 * ## 怎麼用（整個來回）
 *
 *   1. 跑一次月報表 → 在 `out/{YYYY-MM}-月報表/` 裡產出 `{YYYY-MM}-心電圖-人工判定.xlsx`
 *   2. 使用者開檔案，點「檔案連結」欄的網址看原始檔案，在**「你的判定」欄**填
 *      **`算`** 或 **`不算`**（有下拉選單，不必自己打字），存檔
 *   3. 再跑一次同一個月 → 程式讀回這個檔案，把判定套進統計，產出最終報表
 *
 * 第 3 步**不必加任何參數**：程式每次跑都會先讀這個檔案。
 *
 * ## 為什麼要獨立一個檔案，而不是在既有清單上加一欄
 *
 * 既有的「待人工確認」「案件影音待確認」都是**這次的結果**，沒有案件就整份刪掉。
 * 判定要是寫在那種檔案上，會發生：使用者填了「算」→ 下次跑那件算進分子了 →
 * 它不再是待確認 → 檔案被刪 → 判定跟著消失 → 再下一次跑又掉回去。
 * 因此判定要有自己的家：**有填過判定的列永遠保留**，即使程式後來自己判得出來了。
 *
 * ## 判定的效力
 *
 * 人工判定是**最高權威**（見 `ekgVerify.countsAsNumerator`）：
 * 填「算」就計入分子、填「不算」就不計入，不管程式自己判成什麼。
 * 這是刻意的——會走到這一步，就是因為程式判不準，人看過的結論不該被程式推翻。
 *
 * ⚠ 個資：這份含完整 TEMSIS 與**檔案下載網址**，只落在 `out/` 底下
 *   （已 gitignore、不上雲），終端機只印末 4 碼與件數，不印網址。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { EKG, PATHS } from './config.mjs';
import { bundleFolderName } from './bundle.mjs';
import { buildListSheet } from './ekgLists.mjs';
import { MEDIA_KIND } from './ekgMedia.mjs';
import { monthlyFileName } from './fileNames.mjs';
import { log } from './logger.mjs';

/** 檔名前綴與大標（改名時兩個一起改）。 */
const REVIEW = { prefix: '心電圖-人工判定', heading: '心電圖人工判定清單' };

/** 欄位順序即輸出順序。 */
export const REVIEW_COLUMNS = [
  '處理狀態', '分隊', '案件日期', 'TEMSIS', '為什麼要你看', '到院時間', '上傳時間',
  '要看的檔案（已下載）', '程式判讀', '判斷依據', '你的判定', '你的備註',
];

/**
 * 「處理狀態」欄的值。填過判定的就不必再看了。
 *
 * `appealed`（2026-12-02 加）：分隊有提報申訴、配對到這件案子——申訴在人工判定**之後**才套，
 * 不論這裡填什麼都會算進分子（使用者決定維持申訴優先），因此標成不用看。
 * 2026-11 實跑：使用者在一件空檔案子上填了「不算」，結果被申訴補回分子，他完全不知道。
 */
export const STATUS = { todo: '★ 還沒填', done: '已填，不用再看', appealed: '分隊有申訴，不用看' };

/** 排序：還要動手的排最前面，申訴的（看了也不影響結果）排最後。 */
const STATUS_ORDER = [STATUS.todo, STATUS.done, STATUS.appealed];

/** 有申訴的列，「為什麼要你看」欄最前面加這一句。 */
const APPEAL_NOTE = '分隊有提報申訴：這件會依申訴算進分子，你填什麼都不影響結果，不用看';

/** 使用者要填的那一欄，以及兩個合法的值。 */
export const REVIEW_COLUMN = '你的判定';
export const DECISION = { count: '算', skip: '不算' };

/**
 * 把使用者填的字轉成判定。
 *
 * **寫法放寬**是刻意的：這一欄是人手填的，要求只能填兩個特定字
 * 等於讓「填了但寫法不同」默默失效——而那是完全看不出來的錯。
 * 認不得的寫法會被列出來請人改，不會被當成沒填（見 `readDecisions`）。
 *
 * @param {unknown} text
 * @returns {'算'|'不算'|'看不懂'|null} 空白回傳 null
 */
export function parseDecision(text) {
  const value = String(text ?? '').replace(/[\s　]+/g, '').toUpperCase();
  if (!value) return null;
  if (['算', '計入', '要算', '是', 'Y', 'YES', 'V', '✓', 'O', '1'].includes(value)) return DECISION.count;
  if (['不算', '不計入', '否', 'N', 'NO', 'X', '✗', '0'].includes(value)) return DECISION.skip;
  return '看不懂';
}

/**
 * 人工判定清單的檔案路徑：**月報表資料夾的最上層**（2026-10-10 改）。
 *
 * 原本放 `out/internal/`，但那是「使用者不必理」的資料夾，
 * 而這一份偏偏是**唯一要使用者動手**的檔案——放在那裡他找不到
 * （實際發生過：使用者去開了名字很像的「心電圖待人工確認」，件數還不一樣）。
 *
 * 放在資料夾最上層、不放進 `可發給分隊/` 或 `內部用-不要外發/`：
 * 它既不是給分隊的產出，也不是靜態紀錄，而是要動手填的東西，
 * 混進任何一個子資料夾都會被忽略。
 */
export function reviewFilePath(monthRange) {
  // 2026-12-02 起月報表資料夾在「捷徑\月度報表\」底下（`PATHS.monthlyDir`，見 `bundle.mjs`）。
  return path.join(
    PATHS.monthlyDir,
    bundleFolderName(monthRange),
    monthlyFileName(monthRange, REVIEW.prefix, 'xlsx'),
  );
}

/**
 * 以前放過的位置（新到舊）：
 *   1. 2026-12-02 以前：`out/{YYYY-MM}-月報表/`（月報表資料夾還在 `out/` 底下時）
 *   2. 2026-10-10 以前：`out/internal/`
 *
 * ⚠ **非讀它不可**：使用者可能已經在舊位置那一份填好判定了，
 *   換了位置就直接當成沒填的話，他的工等於白做（而且畫面上看不出來）。
 *   讀到舊檔之後，下一次寫檔會寫到新位置、並把舊檔刪掉（自然搬家）。
 *   第 1 個平常由 `outputMigration.mjs` 整包搬走，這裡是搬不動時（例如 Excel 開著）的保險。
 */
function legacyReviewFilePaths(monthRange) {
  const fileName = monthlyFileName(monthRange, REVIEW.prefix, 'xlsx');
  return [
    path.join(PATHS.outDir, bundleFolderName(monthRange), fileName),
    path.join(PATHS.internalDir, fileName),
  ];
}

/**
 * 要人看的檔案**實際下載下來**放哪裡（2026-10-10 加）。
 *
 * 使用者原話：「人工判定的圖片部分，我希望直接幫我載下來，
 * 因為你給的那個網址點進去不會有圖片，而且也沒辦法直接點。」
 *
 * 兩個問題都是真的：
 *   1. 那串網址要**帶著登入 Cookie** 才下載得到，直接貼進瀏覽器是空的
 *   2. 它在 Excel 裡是純文字，不是超連結，點不動
 *
 * 既然程式查核當下本來就把檔案抓下來判讀過了，順手存一份最省事。
 *
 * ⚠ 個資：存下來的是**患者的心電圖影像**。因此：
 *   - 只存「要人看的」那幾個（判不出內容、讀取失敗），不是全部影音
 *   - 放在月報表資料夾裡（已 gitignore、不上雲），跟著資料夾一起受保留期限管
 *   - 檔名只用分隊／日期／TEMSIS 末 4 碼，**不沿用原始檔名**
 *     （實跑看過同仁拿患者姓名當檔名）
 */
export function reviewPhotoDir(monthRange) {
  return path.join(PATHS.monthlyDir, bundleFolderName(monthRange), PHOTO_FOLDER);
}

/** 放下載檔案的子資料夾名稱。 */
const PHOTO_FOLDER = '要你看的照片';

/**
 * 把一個要人看的檔案存下來。
 *
 * 檔名**固定可重現**（同一件案子的同一個序號永遠同名），重跑時直接覆蓋，
 * 不會每跑一次就多一份。
 *
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @param {{squad: string, temsis: string, caseDate?: string}} caseInfo
 * @param {number} index 這一件案子的第幾個檔案（1 起算）
 * @param {string} originalName 原始檔名（只拿副檔名用）
 * @param {Buffer|Uint8Array} bytes
 * @returns {Promise<string|null>} 存好的檔名；失敗時回傳 null
 */
export async function savePhotoForReview(monthRange, caseInfo, index, originalName, bytes) {
  const extension = (String(originalName).split(/[?#]/)[0].split('.').pop() || 'bin')
    .toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  // 日期取月日即可，檔名不必長；TEMSIS 只取末 4 碼（與畫面上同一個標準）。
  const day = String(caseInfo.caseDate ?? '').replace(/\D/g, '').slice(4, 8) || '0000';
  const tail = String(caseInfo.temsis ?? '').slice(-4) || '0000';
  const fileName = `${caseInfo.squad || '未知分隊'}-${day}-${tail}-${index}.${extension}`;

  // 空檔存下來使用者也打不開（2026-10 月報表踩到 5 張），不如不存、清單改放網址。
  if (!bytes || bytes.length === 0) {
    log.warn(`要你看的檔案是空檔（0 位元組），不存：${fileName}`);
    return null;
  }

  try {
    const directory = reviewPhotoDir(monthRange);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, fileName), bytes);
    return fileName;
  } catch (error) {
    log.warn(`要你看的檔案存不下來（清單上會改放網址）：${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/**
 * 「要你看的照片」資料夾裡的檔案**狀態**：檔名 → 位元組數（2026-11-13 加）。
 * 資料夾不存在就回空的 Map（等於每個檔案都不見了）。
 *
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @returns {Promise<Map<string, number>>}
 */
export async function listReviewPhotoSizes(monthRange) {
  const directory = reviewPhotoDir(monthRange);
  const sizes = new Map();
  let names = [];
  try {
    names = await fs.readdir(directory);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      log.warn(`讀不到「${PHOTO_FOLDER}」資料夾（當成照片都不見了）：${error instanceof Error ? error.message : String(error)}`);
    }
    return sizes;
  }
  for (const name of names) {
    try {
      sizes.set(name, (await fs.stat(path.join(directory, name))).size);
    } catch (error) {
      log.warn(`讀不到照片檔大小：${name}（${error instanceof Error ? error.message : String(error)}）`);
    }
  }
  return sizes;
}

/**
 * 這一件的「要你看」檔案是不是**壞了**，要重新查一次（純函式）。
 *
 * 壞了＝存下來的檔案不見了／是 0 位元組（舊版留下的空檔）。
 * 2026-10 月報表有 5 張存成空檔，舊版重跑會直接跳過那幾件，空檔永遠修不好。
 *
 * ⚠ 「讀取失敗」（`failed`）**不算**：沒有網址、HTTP 404、系統回空檔這些多半重抓也一樣，
 *   算的話每次重跑都要重查一遍、永遠收不了尾；那種本來就列在人工判定清單上給人看。
 *
 * @param {{mediaReviews?: Array<{kind: string, savedAs?: string}>}} outcome
 * @param {Map<string, number>} photoSizes {@link listReviewPhotoSizes} 的輸出
 * @returns {boolean}
 */
export function hasBrokenReviewFile(outcome, photoSizes) {
  return (outcome?.mediaReviews ?? []).some((item) => {
    if (!item.savedAs) return false;
    return !((photoSizes.get(item.savedAs) ?? 0) > 0);
  });
}

/**
 * 刪掉「要你看的照片」資料夾裡的空檔（0 位元組）。
 * 它們是舊版下載失敗留下來的，留著只會讓使用者以為照片壞了。
 *
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @param {Map<string, number>} photoSizes
 * @returns {Promise<number>} 刪掉幾個
 */
export async function removeEmptyReviewPhotos(monthRange, photoSizes) {
  let removed = 0;
  for (const [name, size] of photoSizes) {
    if (size > 0) continue;
    try {
      await fs.unlink(path.join(reviewPhotoDir(monthRange), name));
      removed += 1;
    } catch (error) {
      log.warn(`空檔刪不掉：${name}（${error instanceof Error ? error.message : String(error)}）`);
    }
  }
  return removed;
}

/** 實際讀得到的那一份：新位置優先，沒有才回舊位置。 */
async function existingReviewFilePath(monthRange) {
  for (const candidate of [reviewFilePath(monthRange), ...legacyReviewFilePaths(monthRange)]) {
    if (await fs.access(candidate).then(() => true).catch(() => false)) return candidate;
  }
  return null;
}

/**
 * 找出標題列（第 1 列是合併的大標，欄名在第 2 列）。
 * 不寫死列號：日後在上面多加一行說明也不會整份讀不到。
 *
 * @returns {{rowNumber: number, indexOf: (name: string) => number}|null}
 */
function findHeaderRow(sheet) {
  for (let rowNumber = 1; rowNumber <= Math.min(sheet.rowCount, 10); rowNumber += 1) {
    const cells = (sheet.getRow(rowNumber).values ?? []).map((value) => String(value ?? '').trim());
    if (cells.includes('TEMSIS') && cells.includes(REVIEW_COLUMN)) {
      return { rowNumber, indexOf: (name) => cells.indexOf(name) };
    }
  }
  return null;
}

/**
 * 讀回上一次使用者填的判定。
 *
 * 檔案不存在、被刪掉、或格式壞掉都當成「沒有判定」——
 * 這是加分功能，不該因此讓整個月報表跑不出來。但**格式壞掉會大聲講**：
 * 默默忽略的話，使用者辛苦填了一整份卻完全沒生效，而畫面上一切正常。
 *
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @returns {Promise<{decisions: Map<string, {decision: string, note: string}>,
 *   rows: Map<string, string[]>, unreadable: string[]}>}
 *   `rows`＝整列原值（重寫檔案時要沿用，不然使用者填過的列會消失）；
 *   `unreadable`＝填了但看不懂的那幾件（TEMSIS）
 */
export async function readDecisions(monthRange) {
  const empty = { decisions: new Map(), rows: new Map(), unreadable: [] };
  // 先自己確認檔案在不在：ExcelJS 對「檔案不存在」丟的是一般的 Error（沒有 ENOENT），
  // 靠 catch 分辨不出來，第一次跑就會冒出一句「讀不起來」的警告，看起來像出事了。
  const filePath = await existingReviewFilePath(monthRange);
  if (!filePath) return empty;

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(filePath);
  } catch (error) {
    // 檔案在、卻讀不起來（壞掉、被改成別的格式）——這個要講，不能默默忽略。
    log.warn(`人工判定清單讀不起來（這次先當成沒有判定）：${error instanceof Error ? error.message : String(error)}`);
    return empty;
  }

  const sheet = workbook.worksheets[0];
  const header = sheet && findHeaderRow(sheet);
  if (!header) {
    log.warn(
      `${path.basename(filePath)} 裡找不到「TEMSIS」與「${REVIEW_COLUMN}」這兩個欄名，`
        + '這次先當成沒有判定。請不要改動前兩列的欄名。',
    );
    return empty;
  }

  const temsisIndex = header.indexOf('TEMSIS');
  const decisionIndex = header.indexOf(REVIEW_COLUMN);
  const noteIndex = header.indexOf('你的備註');
  const decisions = new Map();
  const rows = new Map();
  const unreadable = [];

  for (let rowNumber = header.rowNumber + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const values = (sheet.getRow(rowNumber).values ?? []).map((value) => String(value ?? '').trim());
    const temsis = values[temsisIndex] ?? '';
    if (!temsis) continue;
    // 整列存起來：重寫檔案時，程式這次判得出來的案件仍要把使用者填過的那一列留著。
    rows.set(temsis, REVIEW_COLUMNS.map((name) => values[header.indexOf(name)] ?? ''));

    const decision = parseDecision(values[decisionIndex]);
    if (decision === '看不懂') {
      unreadable.push(temsis);
      continue;
    }
    if (decision) {
      decisions.set(temsis, { decision, note: values[noteIndex] ?? '' });
    }
  }
  return { decisions, rows, unreadable };
}

/**
 * 把使用者的判定套進查核結果。
 *
 * **不改 `verdict`**，只掛一個 `manual` 上去：判定欄要照實寫程式判成什麼，
 * 再由 `countsAsNumerator()` 決定算不算。把 verdict 直接改成「到院前」比較省事，
 * 但那樣逐案判定表就看不出「這件是人工決定的」，日後沒人說得清數字怎麼來的。
 *
 * @param {import('./ekgVerify.mjs').VerifyOutcome[]} outcomes
 * @param {Map<string, {decision: string, note: string}>} decisions
 * @returns {{outcomes: import('./ekgVerify.mjs').VerifyOutcome[],
 *   applied: number, counted: number, skipped: number, missing: string[]}}
 *   `missing`＝填了判定、但這次查核結果裡沒有這件案子
 */
export function applyDecisions(outcomes, decisions) {
  const seen = new Set();
  let counted = 0;
  let skipped = 0;

  const applied = (outcomes ?? []).map((outcome) => {
    const manual = decisions.get(outcome.temsis);
    if (!manual) return outcome;
    seen.add(outcome.temsis);
    if (manual.decision === DECISION.count) counted += 1;
    else skipped += 1;
    return { ...outcome, manual };
  });

  const missing = [...decisions.keys()].filter((temsis) => !seen.has(temsis));
  return { outcomes: applied, applied: counted + skipped, counted, skipped, missing };
}

/**
 * 這個影音檔是不是**到院後才傳**的（純函式，2026-11-13 加）。
 *
 * 使用者 2026-11-13 說明：案件影音本來就多半是到院後才傳——同仁在院前傳輸出了問題，
 * 事後才把當時做的心電圖補傳上來。因此到院後才傳的**照樣要列**，
 * 但要請使用者看的是「照片上那張心電圖是不是到院前做的」，不是「是不是 12 導程」。
 * 填「算」就計入分子（人工判定是最高權威，見 `ekgVerify.countsAsNumerator`）。
 *
 * @param {{timing?: string}} item
 * @returns {boolean}
 */
export function isUploadedAfterArrival(item) {
  return item?.timing === '到院後';
}

/**
 * 組出這次「要請使用者看」的列（純函式，不碰檔案）。
 *
 * 兩種案件會進來：
 *   1. **判定不出來**的（讀不到時間、進不了案件內部…）
 *   2. **案件影音判不出內容**的（照片 OCR 認不出來、檔案讀取失敗）
 *   3. **靠照片辨識判成 12 導程**的（2026-10-07 加）——那是程式從像素猜的，
 *      已經算進分子了，要讓人有機會說「猜錯了」
 *
 * 同一件案子只出一列：判定是對「這一件算不算」下的，一件出好幾列
 * 會讓使用者可以在同一件上填出互相矛盾的答案。
 *
 * @param {import('./ekgVerify.mjs').VerifyOutcome[]} outcomes
 * @param {string} unknownVerdict 代表「無法判定」的字串
 * @param {(outcome: import('./ekgVerify.mjs').VerifyOutcome) => boolean} [isCounted]
 *   這一件算不算進分子（傳 `ekgVerify.countsAsNumerator`）。
 *   本檔不直接 import 它，因為 `ekgVerify` 會 import 本檔取用 `DECISION`，直接相依會繞圈。
 * @returns {string[][]} 與 {@link REVIEW_COLUMNS} 同順序（最後兩欄留白給使用者填）
 */

export function buildReviewRows(outcomes, unknownVerdict, isCounted = () => false) {
  const rows = [];
  for (const outcome of outcomes ?? []) {
    const reviews = outcome.mediaReviews ?? [];
    const isUnknown = outcome.verdict === unknownVerdict;

    // 影音檔分兩種：判不出內容的（請他點開決定）、靠照片辨識判出來的（請他覆核）。
    // 兩種的「要你做什麼」不一樣，寫在同一句會讓人不知道該不該動手。
    /**
     * 靠照片辨識判成 12 導程的要覆核——但這一件若已經**因為備註有寫原因、或事後新增的 12 導程**算進去，
     * 那些照片跟算不算無關，列出來反而會讓人照著填「不算」而把它拉出分子（2026-11-13 獨立審查抓到）。
     */
    // ⚠ 補述若是寫在**案件影音**那一列（照片辨識猜出來的 12 導程），照片照樣要覆核：
    //   算不算完全取決於像素猜的結果（2026-09 有一件「APP人形圖受傷部位拍照」被誤判），不能藏起來（第二輪審查抓到）。
    const remarkOnMedia = (EKG.verify.mediaMarkers ?? []).some((marker) =>
      String(outcome.remark?.from ?? '').includes(marker));
    const countedRegardless = Boolean(outcome.manualAdd) || (Boolean(outcome.remark) && !remarkOnMedia);
    const recognized = countedRegardless ? [] : reviews.filter((item) => item.kind === MEDIA_KIND.twelveLead);

    /**
     * ⚠ **這一件已經算進分子了，判不出內容的那些檔案就不必再列**
     * （使用者 2026-10-10 指正：「只要有一個判讀得出來確定是 12 導程心電圖，
     * 那就可以上傳了」）。
     *
     * 理由：那些檔案唯一可能的影響，是讓這一件**被算進分子**——
     * 而它已經算進去了，看了也不會改變任何數字，只是白白佔掉清單篇幅。
     * 舊版不管算沒算進去一律列出來，於是清單裡混著一堆「看了也沒用」的列。
     *
     * 靠照片辨識判出來的那幾件**照樣要列**：那是程式從像素猜的，
     * 使用者有可能說「猜錯了」而把它改成不算。
     */
    const unreadable = isCounted(outcome)
      ? []
      : reviews.filter((item) => item.kind !== MEDIA_KIND.twelveLead);

    if (!isUnknown && unreadable.length === 0 && recognized.length === 0) continue;

    const reasons = [];
    if (isUnknown) reasons.push('程式判定不出來');
    if (unreadable.length > 0) reasons.push(`案件影音有 ${unreadable.length} 個檔案判不出內容`);
    if (recognized.length > 0) {
      reasons.push(`案件影音有 ${recognized.length} 個檔案靠照片辨識判成 12 導程，請覆核`);
    }
    // 已經算進去的不加這句：它叫人「到院後才做的填不算」，照做會把整件拉出分子。
    const lateCount = isCounted(outcome) ? 0 : [...unreadable, ...recognized].filter(isUploadedAfterArrival).length;
    if (lateCount > 0) {
      reasons.push(
        `其中 ${lateCount} 個是到院後才傳的：請看照片上心電圖的時間，`
          + '是到院前做的（院前傳不出去、事後補傳）就填「算」，到院後才做的填「不算」',
      );
    }

    /**
     * 「要看的檔案」寫**下載下來的檔名**，不寫網址（2026-10-10 改）。
     * 那串網址要帶著登入 Cookie 才下載得到、在 Excel 裡又是純文字點不動，
     * 使用者實際點過一次是空的。存不下來時才退回放網址。
     */
    const files = reviews.map((item) => item.savedAs || item.url || item.fileName);

    rows.push([
      STATUS.todo,
      outcome.squad,
      outcome.caseDate || '(讀不到)',
      outcome.temsis,
      reasons.join('；'),
      outcome.arrival || '(讀不到)',
      // 影音那幾列各有自己的上傳時間，逐案判定的上傳時間可能是別的來源，兩個都給。
      outcome.upload || reviews.map((item) => item.uploadTime).filter(Boolean).join('、') || '(讀不到)',
      files.join('\n') || '(沒有檔案)',
      reviews.map((item) => item.kind).join('\n') || outcome.verdict,
      reviews.map((item) => item.why).join('\n') || outcome.reason,
      '',
      '',
    ]);
  }
  return rows;
}

/**
 * 把這次要看的列，與上次填過判定的列合併。
 *
 * ⚠ **填過判定的列一定要留著**，即使程式這次自己判得出來了。
 *   刪掉的話下一次跑就會掉回程式的判定，數字會自己變來變去。
 *
 * @param {string[][]} freshRows {@link buildReviewRows} 的輸出
 * @param {Map<string, string[]>} previousRows 上次檔案裡的整列
 * @param {Map<string, {decision: string, note: string}>} decisions
 * @param {Set<string>} [appealedTemsis] 分隊有申訴、會依申訴算進分子的案件
 *   （`ekgAppeal.appealedCaseTemsis` 的輸出）；這幾列標成 {@link STATUS}.appealed
 * @returns {string[][]}
 */
export function mergeReviewRows(freshRows, previousRows, decisions, appealedTemsis = new Set()) {
  const temsisIndex = REVIEW_COLUMNS.indexOf('TEMSIS');
  const decisionIndex = REVIEW_COLUMNS.indexOf(REVIEW_COLUMN);
  const noteIndex = REVIEW_COLUMNS.indexOf('你的備註');
  const reasonIndex = REVIEW_COLUMNS.indexOf('為什麼要你看');

  const merged = freshRows.map((row) => {
    const previous = previousRows.get(row[temsisIndex]);
    if (!previous) return row;
    // 顯示欄用這次的最新結果，判定與備註沿用使用者填的。
    const copy = [...row];
    copy[decisionIndex] = previous[decisionIndex] ?? '';
    copy[noteIndex] = previous[noteIndex] ?? '';
    return copy;
  });

  const statusIndex = REVIEW_COLUMNS.indexOf('處理狀態');
  const kept = new Set(freshRows.map((row) => row[temsisIndex]));
  for (const [temsis, previous] of previousRows) {
    if (kept.has(temsis) || !decisions.has(temsis)) continue;
    const carried = [...previous];
    carried[reasonIndex] = '(這次程式已經判得出來了，保留你先前填的判定)';
    merged.push(carried);
  }

  /**
   * 填過判定的那幾列標成「已填」。
   *
   * ⚠ 2026-10-10 加。使用者填完五件、再跑一次之後問「為什麼還是有五個人工判定案件」
   * ——判定其實全部生效了，但那幾列還留在檔案裡（刻意的，判定要留著），
   * 而每一列的「為什麼要你看」仍寫著「程式判定不出來」，看起來像還沒做完。
   * 加一欄直接寫狀態，開檔案第一眼就分得出哪幾列還要動手。
   */
  const squadIndex = REVIEW_COLUMNS.indexOf('分隊');
  for (const row of merged) {
    if (appealedTemsis.has(row[temsisIndex])) {
      // 有申訴的不論填了沒都標成不用看：填了「不算」也會被申訴補回去，標「已填」會讓人以為生效了。
      row[statusIndex] = STATUS.appealed;
      row[reasonIndex] = `${APPEAL_NOTE}；${row[reasonIndex] ?? ''}`;
    } else {
      row[statusIndex] = row[decisionIndex] ? STATUS.done : STATUS.todo;
    }
  }

  // 還沒填判定的排前面：使用者開檔案要做的事就是填那些。
  // 用明確的順序排，不靠字串比大小：三個狀態的中文字序跟「要不要動手」無關。
  return merged.sort(
    (left, right) => STATUS_ORDER.indexOf(left[statusIndex]) - STATUS_ORDER.indexOf(right[statusIndex])
      || String(left[squadIndex]).localeCompare(String(right[squadIndex]), 'zh-Hant'),
  );
}

/**
 * 這一列還要不要使用者動手（純函式）：沒填判定、也不是申訴案件。
 *
 * @param {string[]} row 與 {@link REVIEW_COLUMNS} 同順序
 * @returns {boolean}
 */
export function isReviewRowPending(row) {
  return row[REVIEW_COLUMNS.indexOf('處理狀態')] !== STATUS.appealed
    && !row[REVIEW_COLUMNS.indexOf(REVIEW_COLUMN)];
}

/**
 * 寫出人工判定清單。
 *
 * **一列都沒有時不刪舊檔**——與其他清單相反，這裡刻意不清：
 * 這個檔案裝的是使用者的判定，不是這次的結果。刪掉就等於把他填的東西丟了。
 *
 * @param {string[][]} rows {@link mergeReviewRows} 的輸出
 * @param {import('./dateRange.mjs').MonthRange} monthRange
 * @returns {Promise<{filePath: string|null, pending: number}>}
 *   `pending`＝還沒填判定的件數
 */
export async function writeReviewList(rows, monthRange) {
  const filePath = reviewFilePath(monthRange);
  if (rows.length === 0) {
    log.info('這次沒有需要人工判定的案件（先前若有填過判定的檔案會原樣留著）。');
    return { filePath: null, pending: 0 };
  }

  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const workbook = new ExcelJS.Workbook();
  // 大標直接寫「還有幾件要填」：使用者開檔案第一眼要知道的就是這個。
  // 申訴的那幾件不算「要填」：填了也不影響結果（見 `STATUS.appealed`）。
  const todoCount = rows.filter(isReviewRowPending).length;
  const appealedCount = rows.filter((row) => row[REVIEW_COLUMNS.indexOf('處理狀態')] === STATUS.appealed).length;
  const appealedNote = appealedCount > 0 ? `；其中 ${appealedCount} 件分隊有申訴，不用看` : '';
  const title = todoCount === 0
    ? `${monthRange.label}　${REVIEW.heading}　←　沒有要你填的了，不用再動（共 ${rows.length} 件${appealedNote}）`
    : `${monthRange.label}　${REVIEW.heading}　←　還有 ${todoCount} 件要填（共 ${rows.length} 件${appealedNote}）`
      + `：在「${REVIEW_COLUMN}」欄填「${DECISION.count}」或「${DECISION.skip}」，存檔後再跑一次`;

  const sheet = buildListSheet(
    workbook,
    '人工判定',
    title,
    REVIEW_COLUMNS,
    rows,
    { wideColumns: ['為什麼要你看', '判斷依據', '要看的檔案（已下載）', '你的備註'] },
  );

  // 下拉選單：這一欄是整條來回的關鍵，打錯字就整列失效，能點就不要讓人打字。
  const decisionColumn = REVIEW_COLUMNS.indexOf(REVIEW_COLUMN) + 1;
  for (let offset = 0; offset < rows.length; offset += 1) {
    sheet.getCell(offset + 3, decisionColumn).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`"${DECISION.count},${DECISION.skip}"`],
    };
  }

  try {
    await workbook.xlsx.writeFile(filePath);
  } catch (error) {
    if (error?.code === 'EBUSY' || error?.code === 'EPERM') {
      throw new Error(
        `${path.basename(filePath)} 正被其他程式開啟（通常是 Excel），無法覆寫。`
          + '請關閉後重新執行；你已經填好的判定都還在，不會遺失。',
      );
    }
    throw error;
  }

  // 寫到新位置成功之後才把舊位置那一份刪掉（自然搬家）。
  // 順序反了的話，寫檔失敗就會連使用者填過的判定一起弄丟。
  for (const legacy of legacyReviewFilePaths(monthRange)) {
    if (legacy !== filePath) await fs.rm(legacy, { force: true }).catch(() => {});
  }

  log.ok(
    `人工判定清單已寫出：${path.relative(process.cwd(), filePath)}`
      + `（共 ${rows.length} 件，${todoCount === 0 ? '**沒有要你填的了**' : `其中 ${todoCount} 件還沒填`}${appealedNote}）`,
  );
  return { filePath, pending: todoCount };
}
