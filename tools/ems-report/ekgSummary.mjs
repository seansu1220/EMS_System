/**
 * 跑完月報表後的**執行報告**（Markdown）。
 *
 * 使用者 2026-08-10 要求：跑完直接給一份簡短的檔案，講清楚產出狀況、
 * 有哪些要確認、那些案件是什麼情形——而不是要他自己翻幾百行的終端機紀錄。
 *
 * 寫作原則（照使用者的話：「簡單清楚，不要複雜冗長又沒排版」）：
 *   - 先講結論數字，再講要他動手的事，最後才是明細
 *   - 「要你確認的事」**沒有就寫沒有**，不要留一個空標題讓人以為漏了什麼
 *   - 一律用表格，不用長段落
 *
 * ⚠ 個資：與逐案判定表同一個標準——落在 `out/internal/`（不對外），
 *   TEMSIS 只寫末 4 碼（這份是拿來「快速看狀況」的，要逐案核對請開逐案判定表）。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { PATHS } from './config.mjs';
import { monthlyFileName } from './fileNames.mjs';
import { log } from './logger.mjs';
import { maskCode } from './sheetFields.mjs';
import { VERDICT, countsAsNumerator } from './ekgVerify.mjs';
import { DECISION, REVIEW_COLUMN } from './ekgReview.mjs';
import { MEDIA_KIND } from './ekgMedia.mjs';
import { appealedCaseTemsis } from './ekgAppeal.mjs';
import { EKG } from './config.mjs';

/** 申訴表 TEMSIS 的正確長度（寫在報告上請人補齊時要講出數字）。 */
const APPEAL_TEMSIS_LENGTH = EKG.appeal.temsisLength;

/** 檔名前綴。 */
const SUMMARY_PREFIX = '心電圖執行報告';

/** 產生 `YYYY-MM-DD HH:mm` 格式的當地時間字串。 */
function nowText() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    + ` ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** 把 Map 串成 `甲 2 件、乙 1 件`；空的回傳「無」。 */
function describeCounts(counts) {
  if (!counts || counts.size === 0) return '無';
  return [...counts]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'zh-Hant'))
    .map(([squad, count]) => `${squad} ${count} 件`)
    .join('、');
}

/**
 * 算出各種判定各幾件。
 *
 * 到院後**要拆成兩排**（2026-09-21）：備註有補述的計入分子、沒補述的不計入。
 * 合成一排寫「到院後 / 計入分子：否」的話，報告上的數字會與正式報表對不起來，
 * 而這份報告的用處正是「不必翻幾百行紀錄就看得懂這個月發生什麼事」。
 */
function countVerdicts(outcomes) {
  const of = (verdict) => outcomes.filter((item) => item.verdict === verdict).length;
  const afterCounted = outcomes.filter((item) => item.verdict === VERDICT.after && countsAsNumerator(item));
  // 事後回電腦新增（有「刪除」鍵）而計入的另列一排（使用者 2026-11-13 定的規則）。
  const afterManualAdd = afterCounted.filter((item) => !item.remark && item.manualAdd).length;
  return {
    before: of(VERDICT.before),
    after: of(VERDICT.after) - afterCounted.length,
    afterWithRemark: afterCounted.length - afterManualAdd,
    afterManualAdd,
    unknown: of(VERDICT.unknown),
    none: of(VERDICT.none),
  };
}

/** 這一件裡「程式判不出內容」的影音檔（排掉已經判出是 12 導程、只要覆核的那些）。 */
const unreadableMedia = (outcome) =>
  (outcome?.mediaReviews ?? []).filter((item) => item.kind !== MEDIA_KIND.twelveLead);

/**
 * 這一件**最後**算不算、為什麼（純函式，2026-12-02 加），給各段落的「目前結果」欄用。
 *
 * 舊版各段落只看程式的判定，於是使用者填完人工判定、分隊也申訴了，
 * 報告還寫「這些不計入分子」「有 2 件案子要你看」（2026-11 實跑）。
 * 順序與實際套用的順序一致：申訴最後套、會蓋掉人工判定，因此先看申訴。
 *
 * @param {import('./ekgVerify.mjs').VerifyOutcome} outcome
 * @param {Set<string>} appealedTemsis `ekgAppeal.appealedCaseTemsis` 的輸出
 * @returns {string}
 */
function finalResultOf(outcome, appealedTemsis) {
  if (appealedTemsis.has(outcome.temsis)) return '分隊有申訴，已依申訴計入';
  if (outcome.manual?.decision === DECISION.count) return `你填「${DECISION.count}」，已計入`;
  if (outcome.manual?.decision === DECISION.skip) return `你填「${DECISION.skip}」，不計入`;
  return countsAsNumerator(outcome) ? '已計入' : '還沒填，不計入';
}

/** 這一件還要不要使用者動手：沒填人工判定、也沒有申訴。 */
const stillNeedsYou = (outcome, appealedTemsis) => !outcome.manual && !appealedTemsis.has(outcome.temsis);

/**
 * 組出「要你確認的事」。**這是整份報告最重要的一段**，因此每一項都要寫成
 * 「發生什麼事 → 你要做什麼」，不能只丟一個數字。
 *
 * @returns {string[]} 每個元素是一行 Markdown 清單項目
 */
function buildTodoList(outcomes, appeals) {
  const todo = [];
  const appealedTemsis = appealedCaseTemsis(appeals?.results);

  /**
   * ⚠ 「要你看的」**只講一條、而且用件數講**（2026-10-10 改）。
   *
   * 原本分成兩條：「3 件判定不出來」與「7 個案件影音檔讀不出內容」。
   * 使用者實際的反應是「我看有七件可是檔案裡面只有三件」——
   * 7 是**檔案數**、3 是其中一種案件數，而真正要他看的是**5 件案子**。
   * 三個數字同時出現，沒有一個對得上他要開的那份清單。
   *
   * 因此改成：以**人工判定清單的件數**為主（那是他要動手的單位），
   * 檔案數只當補充說明。
   */
  // 已經算進分子的不列（判不出內容的檔案看了也不改變數字，人工判定清單也不列它們）；
  // 填過人工判定或分隊有申訴的也不列：最後算不算已經定了（2026-12-02 改）。
  const needsReview = outcomes.filter((item) => stillNeedsYou(item, appealedTemsis)
    && (item.verdict === VERDICT.unknown || (unreadableMedia(item).length > 0 && !countsAsNumerator(item))));
  if (needsReview.length > 0) {
    const pending = needsReview.filter((item) => item.verdict === VERDICT.unknown).length;
    const mediaFiles = needsReview.reduce((total, item) => total + unreadableMedia(item).length, 0);
    const parts = [];
    if (pending > 0) parts.push(`${pending} 件是程式判定不出來`);
    if (mediaFiles > 0) parts.push(`${mediaFiles} 個案件影音檔讀不出內容（照片辨識認不出導程名稱）`);
    todo.push(
      `**有 ${needsReview.length} 件案子要你看**（${parts.join('；')}），目前都不計入分子。`
        + '請開這個資料夾裡的「心電圖-人工判定」那份——**要你動手的就只有那一個檔案**，'
        + '「處理狀態」寫「★ 還沒填」的就是。點「要看的檔案（已下載）」欄看原始檔案，'
        + `在「${REVIEW_COLUMN}」欄填「${DECISION.count}」或「${DECISION.skip}」，`
        + '存檔後再跑一次這個月，程式就會照你的判定重算。',
    );
  }

  const unresolved = (appeals?.results ?? []).filter((item) => item.outcome === '無法處理');
  if (unresolved.length > 0) {
    todo.push(
      `申訴表有 **${unresolved.length} 件配對不到系統案件**（TEMSIS 格式不對，且分隊＋地點＋時間也對不上）。`
        + '請回表上確認編號，這幾件這次沒有被算到。',
    );
  }

  /**
   * ⚠ 申訴表**填不完整**的那幾列不列進「要你確認的事」（使用者 2026-10-09 決定：
   * 視為沒有提報）。那張表是累積的，同樣幾列每個月都會再出現一次，
   * 當成待辦只會讓這一段越來越長、最後整段被跳過不看。
   * 它們仍然列在下方的「分隊申訴表」那一段裡備查，見 `buildAppealSection()`。
   */
  return todo;
}

/**
 * 被排除的 OHCA 案件（處置勾了 CPR）那一段。一件都沒有就整段不寫。
 *
 * ⚠ 這一段**非寫不可**。分隊拿自己的件數來對時，少掉的那幾件如果沒有交代，
 * 就變成一個查不出原因的差異——而排除本身是使用者的規則，不是錯誤，
 * 講清楚反而是這份報告最有價值的地方。
 */
function buildExcludedSection(excluded) {
  if (!excluded || excluded.cases.length === 0) return [];

  const lines = [
    '## 已排除的案件（處置勾了 CPR ＝ OHCA）',
    '',
    `共 ${excluded.cases.length} 件，**分母與分子都不計入**。`
      + 'OHCA 心電圖與 12 導程心電圖是兩回事，不列入 12 導程的傳輸率。',
    '',
    `各分隊：${describeCounts(excluded.countsBySquad)}`,
    '',
    '| 分隊 | 案件日期 | TEMSIS | 原本出現在 |',
    '| --- | --- | --- | --- |',
  ];
  for (const item of excluded.cases) {
    lines.push(`| ${item.squad} | ${item.caseDate} | ${maskCode(item.temsis)} | ${item.from} |`);
  }
  lines.push('', '> 完整 TEMSIS 見逐案判定表，這幾件列在最前面。', '');
  return lines;
}

/** 分隊申訴那一段。沒有申訴表就整段不寫。 */
function buildAppealSection(appeals) {
  if (!appeals) return ['## 分隊申訴表', '', '這次沒有讀申訴表（未設定網址或讀取失敗）。', ''];

  const lines = ['## 分隊申訴表', ''];
  if (appeals.results.length === 0) {
    lines.push('這個月沒有落在查詢期間內的申訴案件。', '');
    return lines;
  }

  // ⚠ 三項都要列。少列「有處置未勾選清冊」那一項，會讓人以為程式只加了分母分子
  //   而沒處理清冊（使用者 2026-08-10 實際這樣誤會過，其實清冊早就補了）。
  lines.push(
    `共 ${appeals.results.length} 件。調整結果：`,
    '',
    '| 調整到哪裡 | 各分隊件數 |',
    '| --- | --- |',
    `| 分子 | ${describeCounts(appeals.numerator)} |`,
    `| 分母（不在兩份查詢結果裡的案件） | ${describeCounts(appeals.denominator)} |`,
    `| 有處置未勾選清冊 | ${describeCounts(appeals.missingProcedure)} |`,
    '',
    '| 分隊 | 案件日期 | TEMSIS | 結果 | 配對方式 |',
    '| --- | --- | --- | --- | --- |',
  );
  for (const item of appeals.results) {
    lines.push(
      `| ${item.squad || item.appeal.squad || '(分隊不明)'} | ${item.appeal.caseDate}`
        + ` | ${maskCode(item.appeal.temsis) || '(沒填)'} | ${item.outcome} | ${item.matchedBy || '配對不到'} |`,
    );
  }
  const skippedRows = appeals.skipped?.noDate ?? [];
  if (skippedRows.length > 0) {
    lines.push(
      '',
      `另有 ${skippedRows.length} 列**填不完整**（TEMSIS 不完整、也讀不出案件日期），`
        + `**視為沒有提報**：試算表第 ${skippedRows.join('、')} 列。`,
      '',
      '> 這幾列無從認出是系統裡的哪一件案子，因此不補分母也不補分子。',
      `> 要讓它們算進去，請把 TEMSIS 補成完整的 ${APPEAL_TEMSIS_LENGTH} 碼，下次跑就會處理。`,
      '> 列號留在這裡是為了備查——分隊來問「我明明填了為什麼沒算」時答得出來。',
    );
  }

  lines.push('');
  return lines;
}

/**
 * 到院後補述理由那一段（使用者 2026-09-21 要求：篩完把理由列出來看）。
 *
 * ⚠ 理由**原文照列，不摘要**。這一段的用途是讓使用者自己覆核
 * 「這個理由算不算數」——摘要過的理由沒辦法拿來判斷，等於這一段白寫。
 */
function buildRemarkSection(outcomes, appeals) {
  const fromUpload = outcomes.filter((item) => item.remark);
  const fromAppeal = (appeals?.results ?? []).filter((item) => String(item.appeal?.remark ?? '').trim());
  if (fromUpload.length === 0 && fromAppeal.length === 0) return [];

  const lines = [
    '## 到院後才傳、但有補述原因的案件',
    '',
    `共 ${fromUpload.length} 件是靠上傳清單的備註補回分子的`
      + `${fromAppeal.length > 0 ? `，另有 ${fromAppeal.length} 件申訴表上寫了原因` : ''}。`,
    '',
    '依使用者 2026-09-21 定的規則：到院後才傳，只要備註欄補述了原因就算有在到院前完成；'
      + '沒有補述的不算。**理由原文照列，請自己看一眼合不合理。**',
    '',
    '| 分隊 | 案件日期 | TEMSIS | 來源 | 補述理由 |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const item of fromUpload) {
    lines.push(
      `| ${item.squad} | ${item.caseDate ?? '(讀不到)'} | ${maskCode(item.temsis)}`
        + ` | 上傳清單的備註 | ${item.remark.text} |`,
    );
  }
  for (const item of fromAppeal) {
    lines.push(
      `| ${item.squad || item.appeal.squad || '(分隊不明)'} | ${item.appeal.caseDate}`
        + ` | ${maskCode(item.appeal.temsis) || '(沒填)'} | 申訴表第 ${item.appeal.lineNumber} 列 | ${item.appeal.remark} |`,
    );
  }
  lines.push('', '> 完整 TEMSIS 見「心電圖-到院後補述理由」那份。', '');
  return lines;
}

/**
 * 程式判不出內容的案件影音檔那一段。
 *
 * ⚠ 這裡**不寫檔案下載網址**：那串網址帶著案件資料夾編號，
 * 而這份報告是拿來快速看狀況的。要點開看請開 Excel 那份（同樣在 out/internal/）。
 */
function buildMediaSection(outcomes, appealedTemsis) {
  const reviews = outcomes.flatMap((item) =>
    unreadableMedia(item).map((review) => ({ item, review })));
  if (reviews.length === 0) return [];

  const lines = [
    '## 判不出內容的「案件影音」檔',
    '',
    `共 ${reviews.length} 個檔案。有人把 12 導程心電圖用「案件影音」這個類型傳上去，`
      + '程式會把檔案抓回來判讀內容；**照片（jpg／png）讀不出來，一律不猜**，列在這裡請你自己看。',
    '',
    '| 分隊 | 案件日期 | TEMSIS | 上傳時間 | 傳的時候到院了沒 | 為什麼判不出來 | 目前結果 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const { item, review } of reviews) {
    lines.push(
      `| ${item.squad} | ${item.caseDate ?? '(讀不到)'} | ${maskCode(item.temsis)}`
        + ` | ${review.uploadTime || '(讀不到)'} | ${review.timing} | ${review.why}`
        + ` | ${finalResultOf(item, appealedTemsis)} |`,
    );
  }
  lines.push(
    '',
    '> 檔案連結在「心電圖-人工判定」那份 Excel 裡，點開就看得到原始檔案。',
    '> 確認是 12 導程且在到院前傳的，在那份的「你的判定」欄填「算」，再跑一次這個月就會計入。',
    '',
  );
  return lines;
}

/**
 * 靠照片辨識判成 12 導程、**要使用者覆核**的那幾件（2026-10-07 加）。
 *
 * 與上一段分開寫：那一段是「程式判不出來，請你決定」，
 * 這一段是「程式已經判了、而且已經算進分子，但它是從像素猜的，請你確認沒猜錯」。
 * 混在一起的話，使用者不知道哪些已經影響了數字。
 */
function buildMediaConfirmedSection(outcomes, appealedTemsis) {
  const confirmed = outcomes.flatMap((item) =>
    (item.mediaReviews ?? [])
      .filter((review) => review.kind === MEDIA_KIND.twelveLead)
      .map((review) => ({ item, review })));
  if (confirmed.length === 0) return [];

  const lines = [
    '## 靠照片辨識判成 12 導程的案件（請覆核）',
    '',
    `共 ${confirmed.length} 個檔案。這些是程式**從照片的像素裡認出導程名稱**才判成 12 導程的，`
      + '確定性不如「檔案類型欄明寫 12導程」。判錯會直接影響分子，所以列出來讓你確認。',
    '',
    '| 分隊 | 案件日期 | TEMSIS | 上傳時間 | 傳的時候到院了沒 | 辨識到什麼 | 該列備註 | 目前結果 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const { item, review } of confirmed) {
    lines.push(
      `| ${item.squad} | ${item.caseDate ?? '(讀不到)'} | ${maskCode(item.temsis)}`
        + ` | ${review.uploadTime || '(讀不到)'} | ${review.timing} | ${review.why} | ${review.remark || '(空白)'}`
        + ` | ${finalResultOf(item, appealedTemsis)} |`,
    );
  }
  lines.push(
    '',
    `> ⚠ **備註與辨識結果對不上就要特別注意**。2026-09 實跑有一件辨識成 12 導程，`,
    '> 但備註寫著「APP人形圖受傷部位拍照」——那多半不是心電圖。',
    `> 覺得判錯了，就在「心電圖-人工判定」那份的「${REVIEW_COLUMN}」欄填「${DECISION.skip}」，`,
    '> 再跑一次這個月就會把它排除。',
    '',
  );
  return lines;
}

/** 判定不出來的那幾件，逐件列出來（這是使用者最常要追的）。 */
function buildPendingSection(outcomes, appealedTemsis) {
  const pending = outcomes.filter((item) => item.verdict === VERDICT.unknown);
  if (pending.length === 0) return [];

  const lines = [
    '## 判定不出來的案件',
    '',
    '程式自己判不出來；**還沒填人工判定、分隊也沒申訴的不計入分子**，每一件最後算不算看「目前結果」欄。'
      + '要逐案核對請開「心電圖-人工判定」那份（有完整 TEMSIS 與檔案連結）。',
    '',
    '| 分隊 | 案件日期 | TEMSIS | 原因 | 目前結果 |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const item of pending) {
    lines.push(
      `| ${item.squad} | ${item.caseDate ?? '(讀不到)'} | ${maskCode(item.temsis)} | ${item.reason}`
        + ` | ${finalResultOf(item, appealedTemsis)} |`,
    );
  }
  lines.push('');
  return lines;
}

/**
 * 寫出執行報告。
 *
 * @param {Object} input
 * @param {import('./dateRange.mjs').MonthRange} input.monthRange
 * @param {Map<string, number>} input.denominatorCounts 已含申訴調整
 * @param {Map<string, number>} input.numeratorCounts 已含申訴調整
 * @param {{ekgChecked: number, twelveLead: number, union: number}} input.sourceCounts 調整前的原始件數
 * @param {import('./ekgVerify.mjs').VerifyOutcome[]} input.outcomes
 * @param {Object|null} input.appeals `applyAppealSheet()` 的回傳
 * @param {{cases: import('./ekgExclude.mjs').ExcludedCase[],
 *   countsBySquad: Map<string, number>}} [input.excluded]
 *   因為處置勾了 CPR（OHCA）而排除在分母外的案件
 * @param {string[]} input.files 這次產出的檔案（相對路徑）
 * @returns {Promise<string>} 檔案路徑
 */
export async function writeRunSummary(input) {
  const { monthRange, denominatorCounts, numeratorCounts, sourceCounts, outcomes, appeals } = input;
  const sum = (counts) => [...counts.values()].reduce((total, count) => total + count, 0);
  const denominator = sum(denominatorCounts);
  const numerator = sum(numeratorCounts);
  const ratio = denominator === 0 ? '—' : `${((numerator / denominator) * 100).toFixed(1)}%`;
  const verdicts = countVerdicts(outcomes);
  const manualCounted = outcomes.filter((item) => item.manual?.decision === DECISION.count).length;
  const manualSkipped = outcomes.filter((item) => item.manual?.decision === DECISION.skip).length;
  const appealedTemsis = appealedCaseTemsis(appeals?.results);
  // 填「不算」、卻因為分隊有申訴而仍然算進分子的（申訴優先，使用者 2026-12-02 決定）。
  const skippedButAppealed = outcomes.filter((item) => item.manual?.decision === DECISION.skip
    && appealedTemsis.has(item.temsis)).length;
  const todo = buildTodoList(outcomes, appeals);

  const lines = [
    `# ${monthRange.label}　12導程心電圖到院前傳輸率　執行報告`,
    '',
    `產出時間：${nowText()}　／　查詢期間：${monthRange.start} ~ ${monthRange.end}`,
    '',
    '## 結果',
    '',
    '| 項目 | 數字 |',
    '| --- | --- |',
    `| 分母（EKG或12導程） | **${denominator}** |`,
    `| 分子（到院前傳出） | **${numerator}** |`,
    `| 全局傳輸率 | **${ratio}** |`,
    '',
    `分母組成：有勾EKG檢查 ${sourceCounts.ekgChecked} 件 ∪ 有12導程 ${sourceCounts.twelveLead} 件`
      + ` = ${sourceCounts.union} 件${denominator > sourceCounts.union ? `，申訴另補 ${denominator - sourceCounts.union} 件` : ''}。`
      + (input.excluded?.cases.length
        ? `（以上已排除 ${input.excluded.cases.length} 件 OHCA——處置勾了 CPR，詳見下方。）`
        : ''),
    '',
    '## 逐案查核',
    '',
    '| 判定 | 件數 | 計入分子 |',
    '| --- | --- | --- |',
    `| 到院前傳出 | ${verdicts.before} | 是 |`,
    `| 到院後才傳，**備註有補述原因** | ${verdicts.afterWithRemark} | 是 |`,
    `| 到院後才傳，**事後回電腦新增的 12 導程**（有刪除鍵） | ${verdicts.afterManualAdd} | 是 |`,
    `| 到院後才傳，沒有補述、也不是事後新增 | ${verdicts.after} | 否 |`,
    `| 判定不出來 | ${verdicts.unknown} | 否 |`,
    ...(verdicts.none > 0
      ? [`| 紀錄表沒選 12 導程，上傳清單也沒有 12 導程檔案 | ${verdicts.none} | 否 |`]
      : []),
    '',
    ...(manualCounted + manualSkipped > 0
      ? [
        `其中 **${manualCounted + manualSkipped} 件是依你在人工判定清單上填的結果**`
          + `（「${DECISION.count}」${manualCounted} 件、「${DECISION.skip}」${manualSkipped} 件）。`
          + '人工判定會蓋掉程式的判定，逐案判定表的「依據」欄看得到是哪幾件。'
          + (skippedButAppealed > 0
            ? `**但「${DECISION.skip}」的其中 ${skippedButAppealed} 件分隊有提報申訴，依「申訴優先」仍算進分子**`
              + '（見下方「分隊申訴表」）。'
            : ''),
        '',
      ]
      : []),
    '## 要你確認的事',
    '',
  ];

  if (todo.length === 0) {
    lines.push('沒有。這次全部都處理完了。', '');
  } else {
    lines.push(...todo.map((item, index) => `${index + 1}. ${item}`), '');
  }

  lines.push(
    ...buildExcludedSection(input.excluded),
    ...buildRemarkSection(outcomes, appeals),
    ...buildMediaSection(outcomes, appealedTemsis),
    ...buildMediaConfirmedSection(outcomes, appealedTemsis),
    ...buildAppealSection(appeals),
    ...buildPendingSection(outcomes, appealedTemsis),
    '## 這次產出的檔案',
    '',
    ...input.files.map((file) => `- ${file}`),
    '',
    '---',
    '',
    '> 這份報告與逐案判定表都在 `out/internal/`，含全局逐案資料，**不要發給分隊**。',
    '',
  );

  await fs.mkdir(PATHS.internalDir, { recursive: true });
  const filePath = path.join(PATHS.internalDir, monthlyFileName(monthRange, SUMMARY_PREFIX, 'md'));
  await fs.writeFile(filePath, lines.join('\n'), 'utf8');
  log.ok(`執行報告已寫出：${path.relative(process.cwd(), filePath)}`);
  if (todo.length > 0) log.warn(`　裡面有 ${todo.length} 件事需要你確認，建議先看這份。`);
  return filePath;
}
