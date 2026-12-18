/**
 * 心電圖 STEMI 篩檢的**判讀規則**（全部是純函式，不碰網路與檔案）。
 *
 * 使用者 2026-12-17 指定的流程：篩出有做心電圖的案件（與月報心電圖傳輸率同一個母體），
 * 看做出來的心電圖有沒有被 AI 判讀成 STEMI——
 *   1. 先看查詢結果那一列的「傳輸紀錄」：AI 輔助判讀寫著 STEMI 就算
 *   2. 有 AI 判讀結果、但不是 STEMI → 採用 AI 的結果（使用者選的，省一半時間）
 *   3. 完全沒有 AI 判讀結果 → 看同仁上傳的那張心電圖上有沒有 STEMI 標示
 *
 * 規則放在這裡（而不是瀏覽器流程裡），是為了每一條都能寫測試釘住：
 * 最容易出事的是**否定寫法**——`NSTEMI`、`Non-STEMI`、`STEMI: No`、`無 STEMI`
 * 都含有 STEMI 五個字母，認錯一次就多一件假的 STEMI。
 *
 * ⚠ AI 欄實際會寫什麼字還沒看過（使用者 2026-12-17：不確定，先寬鬆判、試跑時統計）。
 *   所以每一件都把讀到的 AI 字樣存下來，報表另有「AI 判讀字樣統計」分頁，
 *   看過實際字樣之後再回頭收緊 `config.mjs` 的 `STEMI` 規則（記得把 `logicVersion` 加 1）。
 */
import { STEMI, TEMSIS_CODE_LENGTH } from './config.mjs';
import { getMonthRange, rocMonthText } from './dateRange.mjs';

/** 每一件的結論（集中定義，避免各處字串打錯）。 */
export const CONCLUSION = {
  stemi: 'STEMI',
  suspect: '疑似（請確認）',
  notStemi: '非 STEMI',
  noResult: '查無判讀結果',
  unknown: '無法判定',
};

/** 結論從哪裡來。 */
export const SOURCE = {
  ai: '傳輸紀錄 AI 判讀',
  upload: '上傳的心電圖',
  manual: '人工判定',
  none: '',
};

/** 一段文字的判斷結果。 */
export const TEXT_VERDICT = { stemi: 'stemi', weak: 'weak', negated: 'negated', none: 'none' };

/** 一個上傳檔案的判讀結果。 */
export const FILE_KIND = {
  stemi: '寫著 STEMI',
  weak: '有疑似字樣',
  negated: '寫明不是 STEMI',
  clear: '看得出是心電圖，沒有 STEMI 標示',
  unclear: '照片讀不清楚',
  notEcg: '不是心電圖',
  failed: '讀取失敗',
  skipped: '影音或壓縮檔，未判讀',
};

/**
 * @typedef {Object} AiRow 傳輸紀錄的一列（只取這三欄）
 * @property {string} time 量測時間
 * @property {string} status AI 判讀狀態
 * @property {string} result AI 輔助判讀
 */

/**
 * @typedef {Object} FileResult 一個上傳檔案的判讀結果
 * @property {string} fileName 檔名（只拿來看副檔名與寫在報表上；**不含網址**）
 * @property {string} fileType 檔案類型（12導程心電圖／案件影音）
 * @property {string} uploadTime 上傳時間原文
 * @property {boolean} manualAdded 同仁事後新增的（有「刪除」鍵）
 * @property {string} kind 見 `FILE_KIND`
 * @property {string} why 判斷依據
 * @property {string} [matched] 讀到的字樣（STEMI／疑似／否定時才有）
 * @property {string} [savedAs] 存給人看的檔名（相對於功能資料夾）
 */

/**
 * @typedef {Object} StemiCase 要篩檢的一件
 * @property {string} temsis
 * @property {string} squad
 * @property {string} caseDate
 * @property {string} month 屬於哪一段（`YYYY-MM`），也是查回這件時用的查詢期間
 * @property {boolean} hasProcedure 有勾 EKG檢查
 * @property {boolean} hasTwelveLead 心電圖選了 12 導程
 */

/**
 * @typedef {Object} StemiOutcome 一件的篩檢結果（存進進度檔，續跑時沿用）
 * @property {string} temsis
 * @property {string} squad
 * @property {string} caseDate
 * @property {string} month
 * @property {boolean} hasProcedure
 * @property {boolean} hasTwelveLead
 * @property {string} conclusion 見 `CONCLUSION`
 * @property {string} source 見 `SOURCE`
 * @property {string} matched 判讀字樣
 * @property {string} reason 依據（寫給人看）
 * @property {{rows: AiRow[], note: string, ekgRows?: number}} ai 傳輸紀錄讀到的 AI 欄
 *   （`ekgRows`＝AI 兩欄都沒有值時，EKG 欄有值的列數，診斷用；v1.68.1 起才有）
 * @property {FileResult[]} files 看過的上傳檔
 * @property {boolean} failed 執行出錯（不是結論；續跑時會再查一次）
 * @property {{decision: string}|null} [manual] 使用者在「要你看的」分頁填的判定（蓋掉程式的結論）
 * @property {number} logicVersion 用第幾版規則跑出來的
 * @property {boolean} [uploadsSkipped] 「只看傳輸紀錄」模式（`stemi --ai-only`，v1.68.2）篩的、
 *   AI 沒有結論而**沒有看上傳**的那一件。一般模式不把它當已篩（之後完整篩檢會回頭補看上傳）
 */

/**
 * 從 TEMSIS 推出案件所在的那個月（指定案件驗證用：查回這件時要給查詢期間；純函式）。
 *
 * TEMSIS 是 22 碼數字，前 8 碼是案件日期 `YYYYMMDD`。格式不對回 null，呼叫端不必開系統。
 *
 * @param {string} temsis
 * @returns {import('./dateRange.mjs').MonthRange|null}
 */
export function monthRangeOfTemsis(temsis) {
  const code = String(temsis ?? '').trim();
  if (code.length !== TEMSIS_CODE_LENGTH || !/^\d+$/.test(code)) return null;
  const year = Number(code.slice(0, 4));
  const month = Number(code.slice(4, 6));
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return getMonthRange(year, month);
}

/** 全形英數與符號轉半形、轉大寫、空白收成一格。 */
export function normalizeStemiText(text) {
  return String(text ?? '')
    .replace(/[！-～]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/[\s　]+/g, ' ')
    .toUpperCase();
}

/** 找出所有符合任一樣式的位置。 */
function findMentions(text, patterns) {
  const mentions = [];
  for (const pattern of patterns) {
    const regex = new RegExp(pattern, 'g');
    for (const found of text.matchAll(regex)) {
      if (!found[0]) continue;
      mentions.push({ index: found.index, end: found.index + found[0].length, matched: found[0].trim() });
    }
  }
  return mentions.sort((left, right) => left.index - right.index);
}

/** 這個位置的字樣前後有沒有否定寫法。 */
function isNegated(text, mention, config) {
  const before = text.slice(Math.max(0, mention.index - config.negationWindow), mention.index);
  const after = text.slice(mention.end, mention.end + config.negationWindow);
  return new RegExp(config.negationBefore).test(before) || new RegExp(config.negationAfter).test(after);
}

/**
 * 這段文字是在說 STEMI、疑似、明說不是，還是根本沒提。
 *
 * 判斷順序：**沒被否定的** STEMI 字樣 → 沒被否定的疑似字樣 → 有否定寫法 → 都沒有。
 * 同一段裡既有 `NSTEMI` 又有獨立的 `STEMI` 時，以有 STEMI 為準（寧可多列一件讓人確認）。
 *
 * @param {string} text
 * @param {{ocr?: boolean}} [options] `ocr`＝照片辨識出來的字，多認 `5TEMI`、`STEM1` 這類誤讀
 * @param {typeof STEMI} [config]
 * @returns {{verdict: string, matched: string}}
 */
export function detectStemi(text, options = {}, config = STEMI) {
  const normalized = normalizeStemiText(text);
  if (!normalized.trim()) return { verdict: TEXT_VERDICT.none, matched: '' };

  const strongPatterns = [...config.strongPatterns, ...(options.ocr ? config.ocrStrongPatterns : [])];
  let negatedMatch = '';
  for (const [patterns, verdict] of [[strongPatterns, TEXT_VERDICT.stemi], [config.weakPatterns, TEXT_VERDICT.weak]]) {
    for (const mention of findMentions(normalized, patterns)) {
      if (isNegated(normalized, mention, config)) {
        negatedMatch ||= surrounding(normalized, mention);
        continue;
      }
      return { verdict, matched: surrounding(normalized, mention) };
    }
  }
  if (!negatedMatch) {
    const written = findMentions(normalized, config.negatedPatterns)[0];
    if (written) negatedMatch = written.matched;
  }
  return negatedMatch
    ? { verdict: TEXT_VERDICT.negated, matched: negatedMatch }
    : { verdict: TEXT_VERDICT.none, matched: '' };
}

/** 字樣連同前後幾個字一起帶出來，報表上才看得出上下文（例如 `NON-STEMI`）。 */
function surrounding(text, mention) {
  const from = Math.max(0, mention.index - 6);
  const to = Math.min(text.length, mention.end + 6);
  return text.slice(from, to).replace(/\d{5,}/g, '#####').trim();
}

/** AI 欄的值是不是「還沒有判讀結果」（空白、判讀中、失敗…）。 */
export function isPendingAiValue(value, config = STEMI) {
  const text = String(value ?? '').replace(/\s+/g, '').toUpperCase();
  if (!text) return true;
  return config.aiPendingMarkers.some((marker) => {
    const wanted = marker.replace(/\s+/g, '').toUpperCase();
    // 英文代號只認完全相等：`NA` 若用包含比對，`SIGNAL` 也會被當成沒判讀。
    if (/^[\x20-\x7e]+$/.test(wanted)) return text === wanted;
    return text === wanted || (wanted.length >= 2 && text.includes(wanted));
  });
}

/**
 * 依傳輸紀錄的 AI 欄下結論。
 *
 * @param {AiRow[]} rows
 * @param {typeof STEMI} [config]
 * @returns {{conclusion: string, matched: string, reason: string}}
 *   `conclusion` 為 `noResult` 時，代表要去看上傳的心電圖
 */
export function assessAiRows(rows, config = STEMI) {
  const list = rows ?? [];
  for (const target of [TEXT_VERDICT.stemi, TEXT_VERDICT.weak]) {
    for (const row of list) {
      const found = detectStemi(`${row.status ?? ''} ${row.result ?? ''}`, {}, config);
      if (found.verdict !== target) continue;
      return target === TEXT_VERDICT.stemi
        ? { conclusion: CONCLUSION.stemi, matched: found.matched, reason: `傳輸紀錄的 AI 判讀寫著「${found.matched}」（量測時間 ${row.time || '讀不到'}）` }
        : { conclusion: CONCLUSION.suspect, matched: found.matched, reason: `傳輸紀錄的 AI 判讀寫著「${found.matched}」，字面上不是 STEMI，請確認` };
    }
  }
  const judged = list.filter((row) => !isPendingAiValue(row.result, config));
  if (judged.length > 0) {
    const sample = [...new Set(judged.map((row) => String(row.result).trim()))].slice(0, 3).join('／');
    return {
      conclusion: CONCLUSION.notStemi,
      matched: '',
      reason: `傳輸紀錄有 ${judged.length} 筆 AI 判讀結果，都不是 STEMI（${sample}）`,
    };
  }
  const statuses = [...new Set(list.map((row) => String(row.status ?? '').trim()).filter(Boolean))];
  return {
    conclusion: CONCLUSION.noResult,
    matched: '',
    reason: list.length === 0
      ? '傳輸紀錄沒有 AI 判讀的資料'
      : `傳輸紀錄有 ${list.length} 列，但沒有 AI 判讀結果${statuses.length ? `（判讀狀態：${statuses.slice(0, 3).join('／')}）` : ''}`,
  };
}

/**
 * 依一個檔案讀出來的文字，判斷它屬於哪一種（純函式）。
 *
 * @param {string} text 抽出來的文字（PDF／JSON／照片辨識）
 * @param {{ocr: boolean, looksLikeEcg: boolean}} context
 *   `looksLikeEcg`＝這段文字看得出是 12 導程心電圖（導程名稱、機器字樣，見 `ekgMedia.looksLikeTwelveLead`）
 * @returns {{kind: string, matched: string, why: string}}
 */
export function classifyFileText(text, context, config = STEMI) {
  const found = detectStemi(text, { ocr: context.ocr }, config);
  const how = context.ocr ? '照片辨識' : '檔案內容';
  if (found.verdict === TEXT_VERDICT.stemi) return { kind: FILE_KIND.stemi, matched: found.matched, why: `${how}讀到「${found.matched}」` };
  if (found.verdict === TEXT_VERDICT.weak) return { kind: FILE_KIND.weak, matched: found.matched, why: `${how}讀到「${found.matched}」，字面上不是 STEMI，請確認` };
  if (found.verdict === TEXT_VERDICT.negated) return { kind: FILE_KIND.negated, matched: found.matched, why: `${how}讀到「${found.matched}」` };
  if (context.looksLikeEcg) return { kind: FILE_KIND.clear, matched: '', why: `${how}看得出是 12 導程心電圖，上面沒有 STEMI 字樣` };
  if (!String(text ?? '').trim()) {
    return context.ocr
      ? { kind: FILE_KIND.unclear, matched: '', why: '照片辨識讀不出任何字（可能拍糊、光線不足），請自己看' }
      : { kind: FILE_KIND.notEcg, matched: '', why: '檔案裡沒有文字' };
  }
  return context.ocr
    ? { kind: FILE_KIND.unclear, matched: '', why: '照片辨識讀到字，但認不出是心電圖，也沒有 STEMI 字樣，請自己看' }
    : { kind: FILE_KIND.notEcg, matched: '', why: '檔案內容不是心電圖' };
}

/**
 * 依看過的上傳檔下結論（純函式）。
 *
 * 讀不清楚的照片**只有在沒有任何一張看得清楚的心電圖時**才讓這件變成「無法判定」：
 * 案件影音裡常有現場照片，每張都要人看的話清單會塞滿。
 *
 * @param {FileResult[]} files
 * @returns {{conclusion: string, matched: string, reason: string}}
 */
export function concludeFromFiles(files) {
  const list = files ?? [];
  const first = (kind) => list.find((file) => file.kind === kind);
  const stemi = first(FILE_KIND.stemi);
  if (stemi) return { conclusion: CONCLUSION.stemi, matched: stemi.matched ?? '', reason: `上傳的心電圖（${describeFile(stemi)}）：${stemi.why}` };
  const weak = first(FILE_KIND.weak);
  if (weak) return { conclusion: CONCLUSION.suspect, matched: weak.matched ?? '', reason: `上傳的心電圖（${describeFile(weak)}）：${weak.why}` };
  const negated = first(FILE_KIND.negated);
  if (negated) return { conclusion: CONCLUSION.notStemi, matched: negated.matched ?? '', reason: `上傳的心電圖（${describeFile(negated)}）：${negated.why}` };
  const clear = list.filter((file) => file.kind === FILE_KIND.clear);
  if (clear.length > 0) return { conclusion: CONCLUSION.notStemi, matched: '', reason: `看了 ${clear.length} 張上傳的心電圖，都沒有 STEMI 標示` };
  const unsure = list.filter((file) => file.kind === FILE_KIND.unclear || file.kind === FILE_KIND.failed);
  if (unsure.length > 0) {
    return { conclusion: CONCLUSION.unknown, matched: '', reason: `上傳的檔案有 ${unsure.length} 個程式讀不清楚，請自己看（${unsure[0].why}）` };
  }
  return {
    conclusion: CONCLUSION.noResult,
    matched: '',
    reason: list.length === 0 ? '沒有 AI 判讀，案件內部的上傳也沒有心電圖檔' : '沒有 AI 判讀，上傳的檔案都不是心電圖',
  };
}

/** 檔案寫成「類型 上傳時間」給人看（不寫網址）。 */
function describeFile(file) {
  return [file.fileType, file.uploadTime].filter(Boolean).join(' ') || file.fileName || '檔案';
}

/**
 * 讀「你的判定」欄。看不懂回 `unreadable`、空白回 null。
 * @returns {string|null} `STEMI.decisions` 的值、`'unreadable'` 或 null
 */
export function parseStemiDecision(text, config = STEMI) {
  const value = String(text ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!value) return null;
  if (['STEMI', '是', '算', 'Y', 'YES', 'V', '有'].includes(value)) return config.decisions.stemi;
  if (['不是', '否', '非', '不算', 'N', 'NO', '沒有', '無', '非STEMI', 'NSTEMI'].includes(value)) return config.decisions.notStemi;
  return 'unreadable';
}

/**
 * 最終結論：使用者填了判定就以判定為準（純函式）。
 * @param {StemiOutcome} outcome
 * @returns {{conclusion: string, source: string}}
 */
export function finalConclusion(outcome, config = STEMI) {
  const decision = outcome?.manual?.decision;
  if (decision === config.decisions.stemi) return { conclusion: CONCLUSION.stemi, source: SOURCE.manual };
  if (decision === config.decisions.notStemi) return { conclusion: CONCLUSION.notStemi, source: SOURCE.manual };
  return { conclusion: outcome?.conclusion ?? CONCLUSION.unknown, source: outcome?.source ?? SOURCE.none };
}

/** 這一件要不要列進「要你看的」（疑似、無法判定、執行出錯）。 */
export function needsReview(outcome) {
  if (!outcome) return false;
  return outcome.failed
    || outcome.conclusion === CONCLUSION.suspect
    || outcome.conclusion === CONCLUSION.unknown;
}

/**
 * @typedef {Object} MonthSummary 每月統計的一列
 * @property {string} month `YYYY-MM`（合計列為 `合計`）
 * @property {string} monthText 給人看的寫法（`114年11月`）
 * @property {number} total 執行心電圖總數（EKG檢查 ∪ 12導程，已排除 OHCA）
 * @property {number} stemi STEMI 件數（含人工判定為 STEMI 的）
 * @property {number} stemiAi 其中由傳輸紀錄 AI 判讀
 * @property {number} stemiUpload 其中由上傳的心電圖
 * @property {number} stemiManual 其中由人工判定
 * @property {number} suspect 疑似、還沒確認
 * @property {number} unknown 無法判定（含執行出錯）
 * @property {number} noResult 查無判讀結果
 * @property {number} notStemi 非 STEMI
 * @property {number} unscreened 還沒篩檢到的
 * @property {string} [queryError] 這個月沒有查成（例如「查詢失敗，請重跑」「這次沒查到」）；合計列沒有這一欄
 */

/**
 * 每月與合計的統計（純函式）。
 *
 * @param {{label: string, total: number, cases: StemiCase[], queryError?: string}[]} months 每月的母體（照時間排）
 * @param {Map<string, StemiOutcome>} outcomes TEMSIS → 結果
 * @returns {MonthSummary[]} 最後一列是合計
 */
export function summarizeByMonth(months, outcomes) {
  const rows = months.map((month) => {
    const row = emptySummary(month.label, rocMonthText(month.label));
    row.total = month.total;
    if (month.queryError) row.queryError = month.queryError;
    for (const item of month.cases) {
      const outcome = outcomes.get(item.temsis);
      if (!outcome) { row.unscreened += 1; continue; }
      addOutcome(row, outcome);
    }
    return row;
  });
  const total = emptySummary('合計', '合計');
  for (const row of rows) {
    for (const key of Object.keys(total)) {
      if (typeof total[key] === 'number') total[key] += row[key];
    }
  }
  return [...rows, total];
}

/** 一列全為 0 的統計。 */
function emptySummary(month, monthText) {
  return {
    month, monthText, total: 0, stemi: 0, stemiAi: 0, stemiUpload: 0, stemiManual: 0,
    suspect: 0, unknown: 0, noResult: 0, notStemi: 0, unscreened: 0,
  };
}

/** 把一件的結果加進統計列。 */
function addOutcome(row, outcome) {
  const { conclusion, source } = finalConclusion(outcome);
  if (conclusion === CONCLUSION.stemi) {
    row.stemi += 1;
    if (source === SOURCE.manual) row.stemiManual += 1;
    else if (source === SOURCE.ai) row.stemiAi += 1;
    else row.stemiUpload += 1;
  } else if (outcome.failed || conclusion === CONCLUSION.unknown) row.unknown += 1;
  else if (conclusion === CONCLUSION.suspect) row.suspect += 1;
  else if (conclusion === CONCLUSION.noResult) row.noResult += 1;
  else row.notStemi += 1;
}

/**
 * AI 兩欄出現過哪些字樣、各幾列幾件、程式怎麼讀（試跑時拿來校正規則；純函式）。
 *
 * 字樣是判讀結果的分類字，不是個資；仍然遮掉 5 碼以上的數字、截到 60 字。
 *
 * @param {Iterable<StemiOutcome>} outcomes
 * @returns {{column: string, value: string, rows: number, cases: number, reading: string}[]}
 *   依出現列數由多到少
 */
export function tallyAiValues(outcomes) {
  const tally = new Map();
  for (const outcome of outcomes) {
    const seenInCase = new Set();
    for (const row of outcome?.ai?.rows ?? []) {
      for (const [column, raw] of [['AI 判讀狀態', row.status], ['AI 輔助判讀', row.result]]) {
        const value = String(raw ?? '').replace(/\d{5,}/g, '#####').replace(/\s+/g, ' ').trim().slice(0, 60) || '(空白)';
        const key = `${column}\u0000${value}`;
        const entry = tally.get(key) ?? { column, value, rows: 0, cases: 0, reading: readingOf(column, raw) };
        entry.rows += 1;
        if (!seenInCase.has(key)) { entry.cases += 1; seenInCase.add(key); }
        tally.set(key, entry);
      }
    }
  }
  return [...tally.values()].sort((left, right) => right.rows - left.rows || left.value.localeCompare(right.value, 'zh-Hant'));
}

/** 程式怎麼解讀這個字樣（寫在統計表上，對照用）。 */
function readingOf(column, value) {
  const found = detectStemi(value);
  if (found.verdict === TEXT_VERDICT.stemi) return '判成 STEMI';
  if (found.verdict === TEXT_VERDICT.weak) return '判成疑似（列給人確認）';
  if (found.verdict === TEXT_VERDICT.negated) return '判成寫明不是 STEMI';
  if (column === 'AI 判讀狀態') return '只當參考';
  return isPendingAiValue(value) ? '當成還沒判讀（會去看上傳）' : '當成 AI 判讀不是 STEMI';
}

/**
 * 判讀規則改版後，用**已經存下來的 AI 字樣**直接重算，不必重新開系統（純函式）。
 *
 * 試跑後會依實際字樣收緊規則（使用者 2026-12-17 同意的做法），而跨十幾個月的篩檢
 * 重跑一次要幾十個小時；AI 那一步的字樣本來就存在進度檔裡，重算只要一瞬間。
 * 只有 AI 還是「沒有判讀結果」、要看上傳心電圖的那些，才回傳 null 讓呼叫端重查。
 *
 * @param {StemiOutcome} outcome
 * @param {typeof STEMI} [config]
 * @returns {StemiOutcome|null}
 */
export function reassessFromStoredAi(outcome, config = STEMI) {
  if (!outcome || outcome.failed) return null;
  const ai = assessAiRows(outcome.ai?.rows ?? [], config);
  if (ai.conclusion === CONCLUSION.noResult) return null;
  // 重算後 AI 有結論＝本來就不必看上傳，`uploadsSkipped`（只看傳輸紀錄時沒看上傳）不再適用，拿掉；
  // 留著的話一般模式會把這件當成還沒篩、白白重查一次。
  const { uploadsSkipped: _skipped, ...rest } = outcome;
  return {
    ...rest,
    conclusion: ai.conclusion,
    source: SOURCE.ai,
    matched: ai.matched,
    reason: ai.reason,
    files: [],
    logicVersion: config.logicVersion,
  };
}

/** 「只看傳輸紀錄」版的依據後面接這一句（讓人知道這件沒有看上傳）。 */
const AI_ONLY_REASON_TAIL = '（只看傳輸紀錄，沒有看上傳）';

/**
 * 把一件的結果換算成「只看傳輸紀錄」的版本（`stemi --ai-only` 產出報表與統計用；純函式，不改傳入物件）。
 *
 * 使用者 2026-12-18 決定先單純算「傳輸紀錄 AI 判讀有 STEMI」的件數（TOOLS_SPEC 10.12）：
 *   - STEMI／疑似／非 STEMI 照 `assessAiRows`（AI 輔助判讀有寫字的）
 *   - AI 輔助判讀空白、但 AI 判讀狀態有值且不是判讀中／失敗（實際只看過「成功」）→ 非 STEMI
 *     （AI 判讀過、沒判成 STEMI 時，系統的 AI 輔助判讀欄就是空白）
 *   - 其餘（AI 兩欄空白，或只有判讀中／失敗）→ 查無判讀結果
 *
 * 進度檔裡存的永遠是原始結果（完整篩檢看過上傳的也一樣），這個換算**只在產出時做**；
 * 人工判定是針對上傳照片的，這個版本不採用（`manual` 設為 null），上傳檔也不呈現（`files` 為空）。
 *
 * @param {StemiOutcome} outcome
 * @param {typeof STEMI} [config]
 * @returns {StemiOutcome}
 */
export function toAiOnlyOutcome(outcome, config = STEMI) {
  if (outcome.failed) return outcome;
  const rows = outcome.ai?.rows ?? [];
  const base = { ...outcome, manual: null, files: [] };
  const ai = assessAiRows(rows, config);
  if (ai.conclusion !== CONCLUSION.noResult) {
    return { ...base, conclusion: ai.conclusion, source: SOURCE.ai, matched: ai.matched, reason: ai.reason };
  }
  const statuses = [...new Set(rows
    .filter((row) => !isPendingAiValue(row.status, config))
    .map((row) => String(row.status).trim()))];
  if (statuses.length > 0) {
    return {
      ...base,
      conclusion: CONCLUSION.notStemi,
      source: SOURCE.ai,
      matched: '',
      reason: `傳輸紀錄的 AI 判讀狀態「${statuses.slice(0, 3).join('／')}」，AI 輔助判讀沒有寫 STEMI`,
    };
  }
  return {
    ...base,
    conclusion: CONCLUSION.noResult,
    source: SOURCE.none,
    matched: '',
    reason: `${outcome.ai?.note || ai.reason}${AI_ONLY_REASON_TAIL}`,
  };
}

/**
 * 產出報表與統計前，依模式整理每一件的結果（純函式，回傳新的 Map，不改傳入的）。
 *
 *   - 只看傳輸紀錄（`aiOnly`）：每一件換算成 `toAiOnlyOutcome` 的版本
 *   - 一般模式：只看傳輸紀錄時**沒看上傳**的那些（`uploadsSkipped`，且沒有人工判定）拿掉，
 *     統計上算「還沒篩」——上傳還沒看，不能當成「查無判讀結果」
 *
 * @param {Map<string, StemiOutcome>} outcomes TEMSIS → 進度裡的原始結果
 * @param {{aiOnly?: boolean}} [options]
 * @returns {Map<string, StemiOutcome>}
 */
export function prepareReportOutcomes(outcomes, options = {}) {
  const prepared = new Map();
  for (const [temsis, outcome] of outcomes) {
    if (options.aiOnly) { prepared.set(temsis, toAiOnlyOutcome(outcome)); continue; }
    if (outcome.uploadsSkipped && !outcome.manual) continue;
    prepared.set(temsis, outcome);
  }
  return prepared;
}
