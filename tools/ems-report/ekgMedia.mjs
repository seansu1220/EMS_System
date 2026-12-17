/**
 * 上傳清單的**內容判讀**：這個檔案到底是不是 12 導程心電圖、
 * 那句備註到底算不算「補述原因」。
 *
 * 為什麼需要這一支（使用者 2026-09-21 提出的兩個實務問題）：
 *
 *   1. 有人把 12 導程心電圖用**「案件影音」**這個檔案類型傳上去。
 *      舊規則只認「檔案類型＝12導程心電圖」，這種一律判成「沒有 12 導程」，
 *      明明有做、也在到院前就傳了，分隊卻白白掉一件。
 *      → 把「案件影音」那幾列的檔案抓回來判讀內容。
 *
 *   2. 到院後才傳，但**備註欄寫了原因**的，使用者要當成有在到院前完成。
 *      → 判斷備註是不是人寫的補述，而不是機器自動填的樣板字。
 *
 * 設計原則：
 *   - **判讀規則全部是純函式**（輸入文字 → 輸出結論），可單獨測試；
 *     只有 `inspectMediaFile` 會碰網路。
 *   - **判不出來就明講判不出來，絕不猜。** 照片走 OCR（`ekgOcr.mjs`），
 *     辨識得出導程名稱就算數；**辨識失敗一律回「讀不出來」而不是「不是心電圖」**
 *     ——拍糊了不代表那不是心電圖。讀不出來的列進人工判定清單（`ekgReview.mjs`），
 *     使用者點開看一眼就能補回來。硬猜的話兩種錯都會發生：
 *     把現場照片當成心電圖而灌水，或把心電圖照片漏掉而讓分隊掉一件。
 *
 * ⚠ 個資原則：檔案內容**只存在記憶體**，判讀完即丟——不落檔、不寫進 log、
 *   不印在終端機。對外只回傳「是不是心電圖」與一句判斷依據。
 *   檔案下載網址帶著案件資料夾編號，只能出現在 `out/internal/` 的內部清單。
 */
import { EKG } from './config.mjs';
import { extractPdfText } from './pdfText.mjs';

/**
 * 判讀結果的四種值，集中定義避免各處字串打錯。
 *
 * `unreadable` 與 `failed` 分得很清楚：前者是「這種檔案程式本來就讀不出內容」
 * （照片），後者是「本來讀得出來，但這次沒讀成」（網路、權限、檔案壞掉）。
 * 兩者要給使用者的話不一樣——前者請他點開看，後者請他重跑。
 */
export const MEDIA_KIND = {
  twelveLead: '12導程心電圖',
  notEcg: '不是心電圖',
  unreadable: '程式讀不出內容',
  failed: '讀取失敗',
};

/** 取副檔名（小寫、不含點）；沒有副檔名時回傳空字串。 */
export function fileExtension(fileName) {
  const name = String(fileName ?? '').trim();
  // 網址帶查詢字串時（`…/a.pdf?x=1`）先把它切掉，否則副檔名會變成 `pdf?x=1`。
  const withoutQuery = name.split(/[?#]/)[0];
  const lastDot = withoutQuery.lastIndexOf('.');
  if (lastDot < 0 || lastDot === withoutQuery.length - 1) return '';
  return withoutQuery.slice(lastDot + 1).toLowerCase();
}

/** 這一欄的值含有任一字樣（忽略空白與大小寫）。 */
function containsAny(value, markers) {
  const text = String(value ?? '').replace(/\s+/g, '').toUpperCase();
  if (!text) return false;
  return markers.some((marker) => {
    const wanted = String(marker ?? '').replace(/\s+/g, '').toUpperCase();
    return wanted !== '' && text.includes(wanted);
  });
}

/**
 * 把上傳清單的每一列分成三堆。
 *
 * ⚠ **只看「檔案類型」欄的值**（使用者 2026-08-05 指正）。
 *   比對整列或比對備註的話，備註欄的「ZOLL12導程附檔上傳(JSON檔)」
 *   會讓檔案類型根本不是 12 導程的列也被算成有做。
 *
 * @param {import('./pageFinder.mjs').FileRow[]} rows
 * @param {typeof EKG.verify} [config]
 * @returns {{twelveLead: import('./pageFinder.mjs').FileRow[],
 *   media: import('./pageFinder.mjs').FileRow[],
 *   others: import('./pageFinder.mjs').FileRow[]}}
 */
export function classifyFileRows(rows, config = EKG.verify) {
  const twelveLead = [];
  const media = [];
  const others = [];
  for (const row of rows ?? []) {
    if (containsAny(row?.fileType, config.twelveLeadMarkers)) twelveLead.push(row);
    else if (containsAny(row?.fileType, config.mediaMarkers)) media.push(row);
    else others.push(row);
  }
  return { twelveLead, media, others };
}

/**
 * 這段備註算不算「人工補述的原因」。
 *
 * 判斷方式是**先把已知的機器樣板字刪掉，再看剩下幾個字**：
 *   - `ZOLL介接心電圖`　　　　　　　　　　　→ 刪完什麼都不剩，不算補述
 *   - `ZOLL介接心電圖，現場無訊號延後上傳`　→ 刪完還剩一句話，算補述
 *
 * 不這樣做的話只有兩條路，兩條都不對：要求備註完全等於樣板字，
 * 機器字後面接一句人工補述就被當成樣板而漏掉；或只要非空就算，
 * 那所有 ZOLL 自動上傳又到院後才傳的案件全部補進分子，「到院後」這個判定等於失效。
 *
 * @param {string} text 備註原文
 * @param {{minLength: number, autoPatterns: string[]}} [config]
 * @param {{trustAsHuman?: boolean, fileType?: string}} [options]
 *   `trustAsHuman`＝這一列的檔案類型是「案件影音」，代表是人自己上傳、自己打的字
 *   （使用者 2026-09-21 說明：設備自動傳的一律落在「12導程心電圖」那個類型），
 *   因此不套用機器樣板過濾，只看長度。
 *   `fileType`＝這一列的檔案類型，用來排掉「備註只是重複類型名稱」的情形。
 * @returns {boolean}
 */
export function isMeaningfulRemark(text, config = EKG.verify.remark, options = {}) {
  const original = String(text ?? '').trim();
  if (!original) return false;

  let residue = original;

  /**
   * ⚠ **備註只是把檔案類型再寫一次，不算補述**（2026-10-10 加）。
   *
   * 2026-09 實跑抓到一件：檔案類型是「案件影音」，備註也只寫「案件影音」
   * ——那是在說「這是什麼」，不是「為什麼沒能在到院前上傳」，卻讓那一件補進了分子。
   *
   * 這個過濾連 `trustAsHuman` 的情形也要做：人自己打的字同樣可能只是複述類型。
   */
  if (options.fileType) residue = residue.split(String(options.fileType).trim()).join('');

  if (!options.trustAsHuman) {
    for (const pattern of config.autoPatterns ?? []) {
      if (!pattern) continue;
      // 逐一刪去：樣板字可能重複出現（有人一次傳好幾個檔案再把備註貼在一起）。
      residue = residue.split(pattern).join('');
    }
  }
  // 刪完只剩標點、括號、空白的，等於沒寫。
  residue = residue.replace(/[\s　()（）,，、。.;；:：\-—_/／\\|｜]+/g, '');
  return residue.length >= config.minLength;
}

/**
 * 這段文字看起來是不是 12 導程心電圖的內容。
 *
 * 兩條路任一成立即可：
 *   1. 直接寫著「12導程」「12-Lead」這類字樣（`strongMarkers`）
 *   2. 湊滿 `minLeadMarkers` 個不同的**導程名稱**（aVR、V1…V6）
 *
 * 第 2 條要求湊滿好幾個，是因為單獨一個完全不足以斷定：
 * `V1` 可能是版本號、`III` 可能是頁碼。四個不同的導程名稱同時出現在
 * 一份非心電圖的檔案裡，實務上不會發生。
 *
 * @param {string} text
 * @param {typeof EKG.verify.media} [config]
 * @returns {{is: boolean, why: string}}
 */
export function looksLikeTwelveLead(text, config = EKG.verify.media) {
  const raw = String(text ?? '').toUpperCase();
  if (!raw.trim()) return { is: false, why: '檔案裡抽不出任何文字' };
  // 「12 LEAD」中間的空白要不要算，兩種寫法都會遇到，因此兩種形式都比一次。
  const squeezed = raw.replace(/\s+/g, '');

  for (const marker of config.strongMarkers ?? []) {
    const wanted = String(marker ?? '').toUpperCase();
    if (!wanted) continue;
    if (raw.includes(wanted) || squeezed.includes(wanted.replace(/\s+/g, ''))) {
      return { is: true, why: `檔案內容出現「${marker}」` };
    }
  }

  const hits = (config.leadMarkers ?? []).filter((marker) => {
    const wanted = String(marker ?? '').toUpperCase();
    return wanted !== '' && squeezed.includes(wanted);
  });
  if (hits.length >= config.minLeadMarkers) {
    return { is: true, why: `檔案內容出現 ${hits.length} 個導程名稱（${hits.join('、')}）` };
  }

  /**
   * **機器／心電圖紙的字樣 ＋ 較少的導程名稱**也算數（使用者 2026-10-10 建議）。
   *
   * 翻拍螢幕的照片，波形旁邊那些導程名稱又小又糊，常常只讀得到兩三個；
   * 但畫面上的 `ZOLL`、紙上的 `1.0 cm/mV` 這類字又大又清楚。
   * 「這是一台心電圖機」本身就是很強的證據，導程名稱只是用來確認
   * 它顯示的是 12 導程，而不是單一導程的心律監測。
   */
  const devices = (config.deviceMarkers ?? []).filter((marker) => {
    const wanted = String(marker ?? '').replace(/\s+/g, '').toUpperCase();
    return wanted !== '' && squeezed.includes(wanted);
  });
  if (devices.length > 0 && hits.length >= config.minLeadMarkersWithDevice) {
    return {
      is: true,
      why: `檔案內容出現心電圖機器字樣（${devices.join('、')}）`
        + ` ＋ ${hits.length} 個導程名稱（${hits.join('、')}）`,
    };
  }

  const found = [
    hits.length > 0 ? `${hits.length} 個導程名稱（${hits.join('、')}）` : '',
    devices.length > 0 ? `機器字樣（${devices.join('、')}）` : '',
  ].filter(Boolean).join('、');
  return {
    is: false,
    why: found
      ? `只讀到 ${found}，不足以斷定是 12 導程`
      : '檔案內容沒有任何 12 導程、導程名稱或心電圖機器的字樣',
  };
}

/**
 * 把 OCR 讀出來的字整理成可以比對的形式。
 *
 * OCR 對心電圖上的小字有幾種固定的讀法差異（2026-09-21 實測）：
 * 大小寫不一致（`avR`）、把 `aVF` 讀成 `aVvF`（中間多一個 V）、字與字之間多空白。
 * 不整理的話，`AVVF` 不含 `AVF`，明明讀對了卻比不到。
 *
 * ⚠ 只做這三件事，**不做猜測性的修正**。OCR 常把 `V4` 讀成 `VA`、`V6` 讀成 `VE`，
 *   但把 `VA` 當成 `V4` 的規則會讓任何含 `VA` 的文件都往 12 導程靠，
 *   而導程名稱本來就要湊滿四個才算數，漏掉一兩個不影響結論。
 *
 * @param {string} text
 * @returns {string}
 */
export function normalizeOcrText(text) {
  return String(text ?? '')
    .toUpperCase()
    .replace(/[\s　]+/g, '')
    // `AVVR` → `AVR`：只收斂 A 後面連續的 V，不動其他地方。
    .replace(/AV{2,}/g, 'AV');
}

/**
 * 這個檔案該用什麼 MIME 型別交給瀏覽器。
 *
 * 系統回的 `content-type` 有時候是 `application/octet-stream`（什麼都沒說），
 * 那時候要靠副檔名補，否則瀏覽器載不進來、OCR 就整批失敗。
 *
 * @param {string} fileName
 * @param {string} [headerValue] 回應的 content-type
 * @returns {string}
 */
export function mimeTypeOf(fileName, headerValue = '') {
  const declared = String(headerValue).split(';')[0].trim().toLowerCase();
  if (declared.startsWith('image/')) return declared;
  const extension = fileExtension(fileName);
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  return extension ? `image/${extension}` : 'application/octet-stream';
}

/**
 * 依副檔名決定「這個檔案要怎麼處理」。
 *
 * 抽成純函式是為了能單獨測——這是整段判讀的第一個岔路，
 * 走錯的話後面全錯（把影片抓回來解析、把照片硬判成不是心電圖）。
 *
 * `image` 走 OCR（見 `ekgOcr.mjs`）；`text` 走抽文字；`skip` 連抓都不抓。
 *
 * @param {string} fileName
 * @param {typeof EKG.verify.media} [config]
 * @returns {'text'|'image'|'skip'}
 */
export function mediaHandling(fileName, config = EKG.verify.media) {
  const extension = fileExtension(fileName);
  if (config.textExtensions.includes(extension)) return 'text';
  if (config.imageExtensions.includes(extension)) return 'image';
  if (config.skipExtensions.includes(extension)) return 'skip';
  // 沒見過的副檔名當作讀得出文字來試一次：試了最多是判成「不是心電圖」，
  // 直接放棄則是永遠漏掉一種新格式。
  return 'text';
}

/**
 * 把抓回來的位元組轉成可判讀的文字。
 *
 * PDF 走 pdfjs 抽文字；其餘（JSON、XML、純文字）直接當 UTF-8 讀。
 * 二進位檔讀出來會是亂碼，但亂碼裡不會湊出四個導程名稱，
 * 因此結論仍然是「不是心電圖」，不會誤判。
 *
 * @param {Buffer|Uint8Array} bytes
 * @param {string} fileName
 * @returns {Promise<string>}
 */
export async function bytesToText(bytes, fileName) {
  if (fileExtension(fileName) === 'pdf') return extractPdfText(bytes, { maxPages: 3 });
  return Buffer.from(bytes).toString('utf8');
}

/**
 * 判讀一張照片：先 OCR，再比對字樣。
 *
 * **OCR 讀不出來一律回 `unreadable`，不可以回 `notEcg`**：
 * 辨識失敗不代表那不是心電圖（可能是拍糊了、光線太暗、角度太斜）。
 * 判成「不是」等於把一件案子永久判死；判成「讀不出來」則會進人工判定清單，
 * 使用者點開看一眼就能補回來。
 *
 * @param {Buffer} bytes
 * @param {string} fileName
 * @param {string} mimeType
 * @param {typeof EKG.verify.media} config
 * @param {(bytes: Buffer, mimeType: string, shouldStop: (text: string) => boolean)
 *   => Promise<{text: string, rounds: number}>} readImageText 由 `ekgOcr.mjs` 注入
 * @returns {Promise<{kind: string, why: string}>}
 */
async function inspectImage(bytes, fileName, mimeType, config, readImageText) {
  const pleaseLook = '請自己點開看，確認是 12 導程就在人工判定欄填「算」';
  // 認出足夠字樣就不必再換門檻重跑，多數照片第一輪就會停。
  const shouldStop = (soFar) => looksLikeTwelveLead(normalizeOcrText(soFar), config).is;
  const { text, rounds } = await readImageText(bytes, mimeType, shouldStop);

  if (!text.trim()) {
    return {
      kind: MEDIA_KIND.unreadable,
      why: rounds === 0
        ? `照片辨識沒有啟用或準備失敗，${pleaseLook}`
        : `照片辨識試了 ${rounds} 輪都讀不出任何字（可能拍糊、光線不足或角度太斜），${pleaseLook}`,
    };
  }

  const verdict = looksLikeTwelveLead(normalizeOcrText(text), config);
  if (verdict.is) return { kind: MEDIA_KIND.twelveLead, why: `照片辨識：${verdict.why}` };
  return {
    kind: MEDIA_KIND.unreadable,
    why: `照片辨識讀到字了，但認不出是 12 導程（${verdict.why}），${pleaseLook}`,
  };
}

/**
 * 抓一個檔案回來判讀內容。**這是本檔唯一碰網路的函式。**
 *
 * 用 Playwright 的 `context.request`（與瀏覽器共用登入 Cookie）直接 GET 檔案網址，
 * 而**不是**去點畫面上的連結：點連結要同時應付彈出視窗、下載事件、
 * Chrome 內建 PDF 閱讀器三種情形，慢又容易卡住（第 2 章為了救護紀錄表已經踩過一輪）。
 *
 * ⚠ 個資：位元組與抽出來的文字都只存在這個函式裡，回傳前即丟棄。
 *
 * @param {import('playwright-core').APIRequestContext} request `session.context.request`
 * @param {{text: string, href: string}} link 檔案連結（絕對網址）
 * @param {typeof EKG.verify.media} [config]
 * @param {{readImageText?: Function, onNeedsReview?: Function}} [options]
 *   `readImageText`＝照片辨識函式（由 `ekgOcr.mjs` 注入）。
 *   刻意用注入而不是直接 import：那一支要用到瀏覽器，
 *   直接相依會讓這裡的純函式測試也得開瀏覽器。
 *   `onNeedsReview(bytes, fileName)`＝判不出來時把檔案交出去存檔，
 *   回傳存好的檔名。同樣用注入：本檔不碰檔案系統。
 * @returns {Promise<{kind: string, why: string}>}
 */
export async function inspectMediaFile(request, link, config = EKG.verify.media, options = {}) {
  const fileName = link?.text || link?.href || '';
  const handling = mediaHandling(fileName, config);
  if (handling === 'skip') {
    return { kind: MEDIA_KIND.notEcg, why: `${fileExtension(fileName)} 是影音或壓縮檔，不是心電圖` };
  }
  if (handling === 'image' && typeof options.readImageText !== 'function') {
    return {
      kind: MEDIA_KIND.unreadable,
      why: `${fileExtension(fileName) || '無副檔名'} 是照片，這次沒有啟用照片辨識，請自己點開看`,
    };
  }
  if (!link?.href) return { kind: MEDIA_KIND.failed, why: '這一列的檔案連結沒有網址' };

  const fetched = await fetchMediaBytes(request, link.href, config);
  if (fetched.result) return fetched.result;
  const { bytes, response } = fetched;

  try {
    const result = handling === 'image'
      ? await inspectImage(
        bytes,
        fileName,
        mimeTypeOf(fileName, response.headers()['content-type']),
        config,
        options.readImageText,
      )
      : await (async () => {
        const verdict = looksLikeTwelveLead(await bytesToText(bytes, fileName), config);
        return { kind: verdict.is ? MEDIA_KIND.twelveLead : MEDIA_KIND.notEcg, why: verdict.why };
      })();

    /**
     * 判不出來的檔案**順手存一份給使用者看**（2026-10-10 加）。
     *
     * 使用者原話：「人工判定的圖片部分，我希望直接幫我載下來，
     * 因為你給的那個網址點進去不會有圖片，而且也沒辦法直接點。」
     * 反正位元組已經在手上了，交給呼叫端決定要不要落檔最省事
     * ——本檔仍然不碰檔案系統，維持「純函式 ＋ 一個 fetch」。
     */
    if (result.kind === MEDIA_KIND.unreadable || result.kind === MEDIA_KIND.failed) {
      const savedAs = await options.onNeedsReview?.(bytes, fileName);
      if (savedAs) return { ...result, savedAs };
    }
    return result;
  } catch (error) {
    // 讀不動不代表不是心電圖（可能是加密 PDF、壞檔）。**回「讀取失敗」而不是「不是」**，
    // 這樣它會進人工判定清單，而不是默默被當成沒做。
    return {
      kind: MEDIA_KIND.failed,
      why: `檔案抓回來了但解析不了：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * 抓一個影音檔的位元組；**回來是空檔就重抓**（見 `config.emptyBodyRetries`）。
 *
 * 重抓完還是空的，回「讀取失敗」而不是交給判讀：
 * 空檔丟給照片辨識只會得到「讀不出任何字」，被誤寫成拍糊，
 * 而存下來的空檔使用者也打不開（2026-10 月報表實跑踩到）。
 *
 * @param {import('playwright-core').APIRequestContext} request
 * @param {string} href
 * @param {typeof EKG.verify.media} config
 * @returns {Promise<{result: {kind: string, why: string}}
 *   | {result?: undefined, bytes: Buffer, response: import('playwright-core').APIResponse}>}
 *   有 `result`＝已經有結論（失敗或超過上限），呼叫端直接回傳它
 */
export async function fetchMediaBytes(request, href, config) {
  const attempts = 1 + Math.max(0, config.emptyBodyRetries ?? 0);
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let response;
    try {
      response = await request.get(href, { timeout: config.fetchTimeoutMs });
    } catch (error) {
      return {
        result: {
          kind: MEDIA_KIND.failed,
          why: `抓檔案時連線失敗：${error instanceof Error ? error.message : String(error)}`,
        },
      };
    }
    if (!response.ok()) {
      return { result: { kind: MEDIA_KIND.failed, why: `抓檔案時系統回 HTTP ${response.status()}` } };
    }

    // 先看長度再決定要不要整個讀進記憶體：有人把幾百 MB 的影片改成 .dat 傳上來，
    // 整個讀進來會讓 Node 直接爆掉，而那種檔案本來就不會是心電圖。
    const declaredLength = Number(response.headers()['content-length'] ?? '0');
    if (declaredLength > config.maxBytes) {
      return {
        result: {
          kind: MEDIA_KIND.notEcg,
          why: `檔案 ${Math.round(declaredLength / 1024 / 1024)} MB，超過 ${Math.round(config.maxBytes / 1024 / 1024)} MB 上限，當成影音不判讀`,
        },
      };
    }

    let bytes;
    try {
      bytes = await response.body();
    } catch (error) {
      return {
        result: {
          kind: MEDIA_KIND.failed,
          why: `檔案下載到一半失敗：${error instanceof Error ? error.message : String(error)}`,
        },
      };
    }
    if (bytes.length > config.maxBytes) {
      return { result: { kind: MEDIA_KIND.notEcg, why: '檔案超過大小上限，當成影音不判讀' } };
    }
    if (bytes.length > 0) return { bytes, response };
    if (attempt < attempts) await delay(config.emptyBodyRetryDelayMs ?? 0);
  }
  return {
    result: {
      kind: MEDIA_KIND.failed,
      why: `系統回傳的是空檔（0 位元組），共抓了 ${attempts} 次都一樣；請到系統的案件影音自己點開看`,
    },
  };
}

/** 等一段時間（毫秒）。 */
function delay(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}
