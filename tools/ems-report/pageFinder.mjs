/**
 * 以「畫面上看得到的文字」定位欄位與按鈕。
 *
 * 為什麼不用 id：解鎖流程走的畫面（案件列表、案件內部、救護紀錄表）尚未探測過，
 * id 無從得知；而且這套系統改版時 id 會變、畫面文字不太會變。
 * 以文字定位等於用「人看畫面的方式」找元素，比 id 耐用。
 *
 * ⚠ 個資原則：本檔只回傳「元素的描述」（標籤文字、按鈕文字、序號），
 *   絕不回傳任何欄位值或資料列內容。按鈕文字會先遮蔽 5 碼以上數字再截斷。
 *
 * 實作說明：所有頁面端邏輯集中在 `queryPage` 一個函式裡。
 * Playwright 會把函式序列化送進瀏覽器執行，**函式內不能引用模組作用域的任何東西**，
 * 拆成多個函式就得把比對規則複製好幾份，改一處漏一處，因此刻意只留一份。
 */

/**
 * @typedef {Object} FieldMatch
 * @property {string} selector 可直接餵給 Playwright 的選擇器
 * @property {string} labelText 命中的標籤文字（供人核對找對了沒）
 * @property {boolean} visible 目前是否可見（不可見代表在收合的進階搜尋區塊裡）
 * @property {string} matchedBy 靠哪一種關聯找到的，排查時很有用
 */

/**
 * @typedef {Object} ClickableMatch
 * @property {number} index 在「所有符合的元素」中的序號（0 起算，document 順序）
 * @property {string} tag
 * @property {string} text 元素上看得到的文字（已遮蔽數字並截斷）
 * @property {boolean} visible
 * @property {number} rowIndex 所在表格列的序號（-1 代表不在表格內）
 */

/**
 * 文字正規化：去掉空白與常見標點並轉大寫。
 *
 * 舊系統的標籤常寫成「T E M S I S 編號：」「派遣案號 ：」這類形式，
 * 不正規化就會比對不到。此處與 `queryPage` 內的同名函式行為必須一致
 * （已由 pageFinder.test.mjs 釘住）。
 *
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  return String(text ?? '')
    .replace(/[\s　]+/g, '')
    .replace(/[：:＊*．.、,，]/g, '')
    .toUpperCase();
}

/**
 * 所有頁面端查詢的唯一入口，在瀏覽器裡執行。
 *
 * @param {Object} params
 * @param {'field'|'clickables'|'click'|'pairs'} params.mode
 */
function queryPage(params) {
  const normalize = (text) =>
    String(text ?? '')
      .replace(/[\s　]+/g, '')
      .replace(/[：:＊*．.、,，]/g, '')
      .toUpperCase();

  const isVisible = (element) =>
    Boolean(element.offsetParent) || element.getClientRects().length > 0;

  /** 遮蔽 5 碼以上連續數字，避免按鈕文字裡夾帶案件編號被記錄下來。 */
  const mask = (text) => String(text ?? '').replace(/\d{5,}/g, '#####');

  /** 元素上「人看得到」的文字：內容文字 ＋ alt/title/value（圖片按鈕只有這些）。 */
  const labelOf = (element) =>
    [
      element.getAttribute('alt'),
      element.getAttribute('title'),
      element.getAttribute('value'),
      // 只取沒有子元素的節點的文字，否則外層容器會把整頁文字都吃進來。
      element.children.length === 0 ? element.textContent : '',
    ]
      .filter(Boolean)
      .join(' ');

  /**
   * 收集所有文字符合的可點擊元素（document 順序，因此序號是穩定的）。
   * 每次都重新查詢：這套系統每個動作都會重載 frame，舊的元素參照會失效。
   */
  const collectClickables = (texts, exact, onlyVisible) => {
    const wanted = texts.map(normalize);
    const matched = [];
    for (const element of document.querySelectorAll('a, img, button, input, [onclick]')) {
      const type = (element.getAttribute('type') || '').toLowerCase();
      if (element.tagName === 'INPUT' && !['submit', 'button', 'image', 'reset'].includes(type)) {
        continue;
      }
      const text = normalize(labelOf(element));
      if (!text) continue;
      const hit = exact ? wanted.includes(text) : wanted.some((item) => text.includes(item));
      if (!hit) continue;
      if (onlyVisible && !isVisible(element)) continue;
      matched.push(element);
    }
    return matched;
  };

  /** 所有表格列，用來標示元素落在第幾列（判斷「幾筆案件」時要用）。 */
  const allRows = [...document.querySelectorAll('tr')];

  const describeClickable = (element, index) => {
    const row = element.closest('tr');
    return {
      index,
      tag: element.tagName.toLowerCase(),
      text: mask(labelOf(element)).replace(/\s+/g, ' ').trim().slice(0, 40),
      visible: isVisible(element),
      // 同一列的多個按鈕（例如「救護紀錄PDF」與「救護紀錄PDF(桃)」）屬於同一筆案件，
      // 有這個序號才不會把 2 個按鈕誤判成 2 筆案件。
      rowIndex: row ? allRows.indexOf(row) : -1,
    };
  };

  if (params.mode === 'clickables') {
    return collectClickables(params.texts, params.exact, params.onlyVisible).map(describeClickable);
  }

  if (params.mode === 'clickableTexts') {
    // 找不到目標按鈕時，回報「這一頁到底有哪些可以點的東西」，
    // 省下請使用者重跑一次探測的功夫。數字已遮蔽，且只取文字不取任何欄位值。
    const seen = new Set();
    for (const element of document.querySelectorAll('a, img, button, input, [onclick]')) {
      const type = (element.getAttribute('type') || '').toLowerCase();
      if (element.tagName === 'INPUT' && !['submit', 'button', 'image', 'reset'].includes(type)) {
        continue;
      }
      const text = mask(labelOf(element)).replace(/\s+/g, ' ').trim().slice(0, 20);
      if (text) seen.add(text);
      if (seen.size >= params.limit) break;
    }
    return [...seen];
  }

  if (params.mode === 'rowFields') {
    // 讀取「某個按鈕所在的那一列」的指定欄位。
    // 表格有標題列可以對照，比從 PDF 硬抓可靠得多
    // （PDF 的文字順序是「標題1 標題2 … 值1 值2 …」，抓標籤後面的字會抓到下一個標題）。
    const target = collectClickables(params.texts, params.exact, true)[params.index];
    if (!target) return null;
    const row = target.closest('tr');
    const table = row ? row.closest('table') : null;
    if (!row || !table) return null;

    const textOf = (cell) => (cell.textContent || '').replace(/\s+/g, ' ').trim();
    // 標題列：優先找含 <th> 的列，沒有就用表格第一列。
    const headerRow = [...table.rows].find((item) => item.querySelector('th')) || table.rows[0];
    const headers = headerRow && headerRow !== row ? [...headerRow.cells].map(textOf) : [];
    const cells = [...row.cells].map(textOf);

    // ⚠ 個資：**只回傳指定欄位的值**，其餘儲存格內容一律不帶出去。
    const values = {};
    for (const wanted of params.wantedHeaders) {
      const index = headers.findIndex((header) => normalize(header).includes(normalize(wanted)));
      if (index >= 0 && cells[index] !== undefined) values[wanted] = cells[index].slice(0, 40);
    }
    return { headers, values, columnCount: cells.length };
  }

  if (params.mode === 'click') {
    const target = collectClickables(params.texts, params.exact, params.onlyVisible)[params.index];
    if (!target) return false;
    target.scrollIntoView({ block: 'center' });
    target.click();
    return true;
  }

  /**
   * 一個元素「旁邊看得到的文字」的所有可能出處，附上**距離**。
   *
   * 舊系統的勾選框標籤沒有固定寫法：可能包在 `<label>` 裡、可能就寫在同一格
   * （`<td><input>EKG檢查</td>`）、也可能在左右相鄰的儲存格（`<td>血糖檢查</td><td><input></td>`）。
   * 四種都要收，但**距離必須分級**：
   * 同一列的隔壁格文字，對「我自己」和「隔壁那個勾選框」來說都讀得到，
   * 不分距離的話，`<td><input A>氣管內管</td><td><input B>EKG檢查</td>` 會讓 A
   * 因為讀得到隔壁的「EKG檢查」而搶在 B 前面被選中（實測踩到）。
   *
   * distance 0＝就是這個元素自己的標籤；1＝隔壁格或相鄰節點。
   */
  const nearbyTextsOf = (element) => {
    const texts = [];
    const push = (value, distance) => {
      const text = String(value ?? '').replace(/\s+/g, ' ').trim();
      if (text) texts.push({ text, distance });
    };

    if (element.id) {
      const explicit = document.querySelector(`label[for="${CSS.escape(element.id)}"]`);
      if (explicit) push(explicit.textContent, 0);
    }
    const wrapping = element.closest('label');
    if (wrapping) push(wrapping.textContent, 0);

    const cell = element.closest('td, th');
    if (cell) {
      push(cell.textContent, 0);
      push(cell.nextElementSibling?.textContent, 1);
      push(cell.previousElementSibling?.textContent, 1);
    }
    // 非表格版面：緊鄰的前後文字節點（`<input><span>EKG檢查</span>` 這種寫法）。
    push(element.nextElementSibling?.textContent, 1);
    push(element.nextSibling?.nodeType === 3 ? element.nextSibling.textContent : '', 1);
    return texts;
  };

  /** 只取文字（供排查清單顯示）。 */
  const firstNearbyText = (element) => nearbyTextsOf(element)[0]?.text ?? '';

  /**
   * 依「旁邊的文字」比對一組候選標籤，回傳命中的候選序號與比對方式。
   *
   * 分數越小越好，三個條件依重要性排序：
   *   1. 候選序號（設定檔把最精確的字樣排前面，這個最優先）
   *   2. 距離（自己的標籤勝過隔壁格的標籤）
   *   3. 完全相等勝過包含
   */
  const rankByLabels = (entries, wantedLabels) => {
    let best = null;
    for (const { text, distance } of entries) {
      const normalized = normalize(text);
      if (!normalized) continue;
      for (const [rank, label] of wantedLabels.entries()) {
        if (!label) continue;
        const exact = normalized === label;
        const hit = exact || normalized.includes(label);
        if (!hit) continue;
        const score = rank * 4 + distance * 2 + (exact ? 0 : 1);
        if (!best || score < best.score) {
          best = { score, rank, exact, distance, text: text.slice(0, 30) };
        }
      }
    }
    return best;
  };

  /** 勾選框（含單選鈕），排除按鈕類的 input。 */
  const checkboxesIn = () =>
    [...document.querySelectorAll('input')].filter((element) =>
      ['checkbox', 'radio'].includes((element.getAttribute('type') || '').toLowerCase()),
    );

  if (params.mode === 'checkbox' || params.mode === 'checkboxList') {
    // 這個系統有大量**同名**的勾選框（`_scar`、`_nScar`… 一組幾十個共用一個 name），
    // 用 name 當選擇器會一次選到一整群，絕不能拿 name 當選擇器。
    //
    // 沒有 id 的（例如查詢頁那排「危急個案／大傷案件／毒化災／輻射傷害」，四個共用
    // `name="_cba"` 而 id 全是空的）**當場補一個 id 給它**，才有辦法精準指到那一個。
    // 這只改瀏覽器端的 DOM 屬性，送出的仍是 name 與 value，不影響查詢結果；
    // 換頁後會消失，所以每次都要重新找一次，不可把選擇器留到下一頁用。
    let generatedIdSerial = 0;
    const selectorOfInput = (element) => {
      if (!element.id) {
        let candidate = '';
        do {
          generatedIdSerial += 1;
          candidate = `emsToolAutoId${generatedIdSerial}`;
        } while (document.getElementById(candidate));
        element.id = candidate;
      }
      return `#${CSS.escape(element.id)}`;
    };

    if (params.mode === 'checkboxList') {
      // 找不到目標勾選框時，回報「這一頁的勾選框旁邊各自寫著什麼」。
      // ⚠ 個資：只取標籤文字（表單結構），且已遮蔽長數字並截斷。
      const seen = new Set();
      const listed = [];
      for (const element of checkboxesIn()) {
        const text = mask(firstNearbyText(element)).slice(0, 24);
        if (!text || seen.has(text)) continue;
        seen.add(text);
        listed.push(text);
        if (listed.length >= params.limit) break;
      }
      return listed;
    }

    const wantedLabels = params.labels.map(normalize);
    let bestMatch = null;
    for (const element of checkboxesIn()) {
      // 先比文字再取選擇器：沒有 id 的會被補上 id，不先過濾的話整頁 400 多個勾選框都會被加。
      const ranked = rankByLabels(nearbyTextsOf(element), wantedLabels);
      if (!ranked) continue;
      const visible = isVisible(element);
      // 文字一樣好的時候**看得見的優先**：這一頁有整組隱藏的重複欄位，
      // 操作到看不見的那一組時畫面毫無反應，條件等於沒設（2026-08 在另一個系統踩過同樣的坑）。
      const better = !bestMatch
        || ranked.score < bestMatch.score
        || (ranked.score === bestMatch.score && visible && !bestMatch.visible);
      if (better) {
        bestMatch = {
          score: ranked.score,
          selector: selectorOfInput(element),
          labelText: ranked.text,
          exact: ranked.exact,
          checked: element.checked,
          visible,
          matchedBy: ranked.exact ? '旁邊的文字完全相符' : '旁邊的文字包含此字樣',
        };
      }
    }
    if (!bestMatch) return null;
    const { score, ...result } = bestMatch;
    return result;
  }

  if (params.mode === 'rowsWithColumnValue') {
    // 找出「某一欄有值」的列，例如傳輸紀錄裡 EKG 那一欄不是空的那幾列。
    //
    // 為什麼需要這個而不是用文字找列：傳輸紀錄的 EKG 是**欄位標題**，
    // 資料列裡放的是量測數值，用「內容含 EKG」去找永遠找不到（實測踩過）。
    //
    // ⚠ 個資：**只回傳 `wantedHeaders` 命中的欄位值**，其餘儲存格一律不帶出去。
    const wantedColumn = params.columnCandidates.map(normalize);
    const results = [];
    for (const table of document.querySelectorAll('table')) {
      const headerRow = [...table.rows].find((item) => item.querySelector('th')) || table.rows[0];
      if (!headerRow) continue;
      const headers = [...headerRow.cells].map((cell) =>
        (cell.textContent || '').replace(/\s+/g, ' ').trim(),
      );
      // 欄名以**完全相等**比對：`EKG` 若用包含比對會連「EKG判讀狀態」一起命中。
      const columnIndex = headers.findIndex((header) => wantedColumn.includes(normalize(header)));
      if (columnIndex < 0) continue;

      const wantedValues = (params.valueMarkers ?? []).map(normalize);
      for (const row of table.rows) {
        if (row === headerRow) continue;
        const cells = [...row.cells];
        const marker = (cells[columnIndex]?.textContent || '').replace(/\s+/g, ' ').trim();
        // 空白、`-`、`無` 都當作「這一列沒有做」。
        if (!marker || ['-', '－', '無', 'N/A'].includes(marker)) continue;
        // 有指定 valueMarkers 時，這一欄的**值**還要對得上才算數。
        // 上傳清單就是這樣用的：只認「檔案類型」欄寫著 12導程 的列，
        // 不能讓備註欄的「ZOLL12導程附檔上傳」之類的字樣矇混過關。
        if (wantedValues.length > 0 && !wantedValues.some((want) => normalize(marker).includes(want))) {
          continue;
        }

        const values = {};
        for (const wanted of params.wantedHeaders) {
          const index = headers.findIndex((header) => normalize(header).includes(normalize(wanted)));
          if (index >= 0 && cells[index]) {
            values[wanted] = mask(cells[index].textContent || '')
              .replace(/\s+/g, ' ').trim().slice(0, params.maxValueLength);
          }
        }
        results.push({ marker: mask(marker).slice(0, 20), values });
        if (results.length >= params.maxRows) return { headers, matched: results };
      }
      return { headers, matched: results };
    }
    return { headers: [], matched: [] };
  }

  if (params.mode === 'fileRows') {
    // 案件內部「上傳」那張檔案清單，**一次把判定需要的四樣東西全部讀回來**：
    // 檔案類型、上傳時間、備註、檔案連結。
    //
    // 為什麼要一次讀完，而不是像以前那樣只撈「檔案類型＝12導程」那幾列：
    // 2026-09-21 起「案件影音」那幾列也要判（有人把 12 導程傳成案件影音），
    // 到院後那幾列還要看備註。分三次進 DOM 撈，就要按三次「上傳」或
    // 在三個地方各寫一份「哪張表才是檔案清單」的規則，改一處漏一處。
    // 撈回來之後怎麼分類，全部交給 `ekgMedia.mjs` 的純函式，好寫測試。
    //
    // ⚠ 個資：只取這四欄，其餘儲存格一律不帶出去。其中：
    //   - 檔案類型／上傳時間：遮蔽長數字（與其他模式一致）
    //   - 備註：**不遮蔽、不截斷到 40 字**——它是人寫的理由，截掉就讀不懂了；
    //     但仍有 `maxRemarkLength` 上限，避免有人貼一整篇進去
    //   - 檔案連結的 href：**刻意不遮蔽**，遮了就抓不到檔案。
    //     它只存在記憶體與 `out/internal/` 的內部清單，不印在終端機、不進 log。
    const wantedType = params.typeColumns.map(normalize);
    /**
     * 儲存格的文字；**下拉選單只取選中的那一項、輸入框取它的值**（2026-11-13 加）。
     *
     * 2026-10 大園分隊有一件，使用者在系統上看到檔案類型是「12導程心電圖」，
     * 程式卻判成「上傳清單裡沒有 12 導程」。只讀 textContent 的話：
     * 輸入框裡的字讀不到（變成空白）；下拉選單則會把**所有選項**串在一起
     * （每一列都含「12導程」，全部誤判）。兩種都要換成畫面上真正顯示的那一段。
     */
    const textOfCell = (cell) => {
      if (!cell) return '';
      const hasControls = cell.querySelector('select, input, textarea');
      if (!hasControls) return (cell.textContent || '').replace(/\s+/g, ' ').trim();
      const clone = cell.cloneNode(true);
      const originals = [...cell.querySelectorAll('select, input, textarea')];
      [...clone.querySelectorAll('select, input, textarea')].forEach((control, position) => {
        const original = originals[position];
        let shown = '';
        if (original.tagName === 'SELECT') shown = original.selectedOptions?.[0]?.textContent || '';
        else if (!['hidden', 'button', 'submit', 'checkbox', 'radio', 'file'].includes(original.type)) {
          shown = original.value || '';
        }
        control.replaceWith(document.createTextNode(` ${shown} `));
      });
      return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    };

    for (const table of document.querySelectorAll('table')) {
      const headerRow = [...table.rows].find((item) => item.querySelector('th')) || table.rows[0];
      if (!headerRow) continue;
      const headers = [...headerRow.cells].map(textOfCell);

      // 欄名以**完全相等**比對，與 rowsWithColumnValue 同一套規則。
      const typeIndex = headers.findIndex((header) => wantedType.includes(normalize(header)));
      // 依候選順序取第一個「包含」該字樣的欄（設定檔的順序就是優先順序）。
      const indexOfFirst = (candidates) => {
        for (const candidate of candidates) {
          const index = headers.findIndex((header) => normalize(header).includes(normalize(candidate)));
          if (index >= 0) return index;
        }
        return -1;
      };
      const timeIndex = indexOfFirst(params.timeColumns);
      // 這兩欄**都要有**才是檔案清單。只認檔案類型的話，會命中上傳表單那張
      // （欄位是 上傳檔案｜檔案說明／備註｜上傳檔案預覽｜確定上傳）而讀到空資料。
      if (typeIndex < 0 || timeIndex < 0) continue;

      const remarkIndex = indexOfFirst(params.remarkColumns);
      const linkIndex = indexOfFirst(params.linkColumns);
      const actionIndex = indexOfFirst(params.actionColumns || []);
      /** 這一列（或它的操作欄）有沒有「刪除」這類按鈕＝事後回電腦新增的（2026-11-13 加）。 */
      const hasManualMarker = (row, cells) => {
        const markers = params.manualMarkers || [];
        if (markers.length === 0) return false;
        const scope = actionIndex >= 0 && cells[actionIndex] ? cells[actionIndex] : row;
        // 只認**看得見、按得下去的按鈕**：藏起來或停用的不算（不然每列都有、只是藏起來時會全部誤判），
        // 備註與檔案連結那兩格也不看（檔名或備註裡剛好有「刪除」兩個字，例如「誤傳已刪除」）。
        const skipCells = [cells[remarkIndex], cells[linkIndex]].filter(Boolean);
        return [...scope.querySelectorAll('a, button, input[type="button"], input[type="submit"], input[type="image"], img')]
          .some((element) => {
            if (skipCells.some((cell) => cell.contains(element))) return false;
            if (element.disabled) return false;
            const style = window.getComputedStyle(element);
            if (style.display === 'none' || style.visibility === 'hidden' || element.getClientRects().length === 0) return false;
            const label = `${element.textContent || ''}${element.value || ''}${element.title || ''}${element.alt || ''}`;
            return markers.some((marker) => label.includes(marker));
          });
      };

      const matched = [];
      for (const row of table.rows) {
        if (row === headerRow) continue;
        const cells = [...row.cells];
        const fileType = textOfCell(cells[typeIndex]);
        const uploadTime = textOfCell(cells[timeIndex]);
        // 兩欄都空＝版面用的空白列或「查無資料」那一列，不是檔案。
        if (!fileType && !uploadTime) continue;

        const linkCell = linkIndex >= 0 ? cells[linkIndex] : null;
        const links = linkCell
          ? [...linkCell.querySelectorAll('a[href]')].map((anchor) => ({
            text: (anchor.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
            // 轉成絕對網址：抓檔案時要直接餵給 HTTP 用戶端，相對路徑接不起來。
            href: new URL(anchor.getAttribute('href'), location.href).href,
          }))
          : [];

        matched.push({
          fileType: mask(fileType).slice(0, 40),
          uploadTime: mask(uploadTime).slice(0, 40),
          remark: remarkIndex >= 0
            ? textOfCell(cells[remarkIndex]).slice(0, params.maxRemarkLength)
            : '',
          links,
          manualAdded: hasManualMarker(row, cells),
        });
        if (matched.length >= params.maxRows) break;
      }
      return { headers, matched };
    }
    return { headers: [], matched: [] };
  }

  if (params.mode === 'pageMarkers') {
    // 判斷「畫面上有沒有出現某一段系統訊息」，例如解鎖成功後左上角的紅字。
    //
    // ⚠ 個資：命中的字樣本來就寫在設定檔裡，不是資料；另外回傳的那一小段文字
    //   取自**放著這段訊息的最小元素**（就是那行紅字本身），已遮蔽長數字並截斷。
    const wanted = params.markers.map(normalize);
    const pageText = normalize(document.body ? document.body.textContent : '');
    const hit = wanted.findIndex((marker) => marker && pageText.includes(marker));
    if (hit < 0) return null;

    // 找出真正含有這段字的最小元素，把原文帶回去供紀錄核對（確認抓到的是同一句話）。
    let text = '';
    for (const element of document.querySelectorAll('body *')) {
      if (element.children.length > 0) continue;
      if (!normalize(element.textContent).includes(wanted[hit])) continue;
      text = mask(element.textContent).replace(/\s+/g, ' ').trim().slice(0, 60);
      break;
    }
    return { marker: params.markers[hit], text };
  }

  if (params.mode === 'tableHeaders') {
    // 找不到目標時，回報「這一頁有哪些表格、各自的欄位叫什麼」。
    // ⚠ 個資：**只取標題列**，資料列一個都不碰（與探測模式同一套規則）。
    const described = [];
    for (const table of document.querySelectorAll('table')) {
      const headerRow = [...table.rows].find((item) => item.querySelector('th')) || table.rows[0];
      if (!headerRow) continue;
      const headers = [...headerRow.cells]
        .map((cell) => mask(cell.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20))
        .filter(Boolean);
      // 只有一格的多半是版面用的表格，不是資料表。
      if (headers.length < 2) continue;
      described.push(`[${headers.join('｜')}]（${table.rows.length} 列）`);
      if (described.length >= params.limit) break;
    }
    return described;
  }

  if (params.mode === 'markedRows') {
    // 取出「含有指定字樣」的表格列，例如傳輸紀錄畫面中寫著「12導程」的那幾列。
    //
    // ⚠ 個資：這是本模組唯一會帶出資料格內容的模式，因為判斷「上傳時間在不在到院之前」
    //   非做不可。防護作法：只回傳**命中字樣的那幾列**（不是整張表）、每格截斷、
    //   5 碼以上連續數字遮蔽（時間戳記被 `/`、`:` 隔開，不受影響）。
    //   呼叫端用完即棄，不落檔（見 ekgVerify.mjs）。
    const wanted = params.markers.map(normalize);

    /**
     * 取文字時**把下拉選單的內容拿掉**。
     *
     * 查詢頁的「心電圖」下拉本身就有一個叫「12導程心電圖」的選項，
     * 不排除的話，那一整列查詢條件會被當成一筆 12 導程的上傳紀錄
     * （實測踩到：一張假頁面上抓出 3 列，其中一列是查詢表單）。
     * 下拉是「可以選什麼」，不是「這件案子做了什麼」，本來就不該算數。
     */
    const visibleTextOf = (node) => {
      const clone = node.cloneNode(true);
      for (const control of clone.querySelectorAll('select, option, datalist, script, style')) {
        control.remove();
      }
      return clone.textContent || '';
    };
    const textOf = (cell) =>
      mask(visibleTextOf(cell)).replace(/\s+/g, ' ').trim().slice(0, params.maxCellLength);

    const collected = [];
    let headers = [];
    let scanned = 0;
    for (const table of document.querySelectorAll('table')) {
      const headerRow = [...table.rows].find((item) => item.querySelector('th')) || table.rows[0];
      for (const row of table.rows) {
        if (row === headerRow) continue;
        scanned += 1;
        const rowText = normalize(visibleTextOf(row));
        if (!wanted.some((marker) => rowText.includes(marker))) continue;
        if (headers.length === 0 && headerRow && headerRow !== row) {
          headers = [...headerRow.cells].map(textOf);
        }
        collected.push([...row.cells].map(textOf));
        if (collected.length >= params.maxRows) return { headers, rows: collected, scanned };
      }
    }
    return { headers, rows: collected, scanned };
  }

  if (params.mode === 'selectByOption' || params.mode === 'selectList') {
    const selects = [...document.querySelectorAll('select')];

    if (params.mode === 'selectList') {
      // ⚠ 個資：下拉選項屬系統代碼表（分隊、狀態…），非個人資料，可安全列出；
      //   這裡只取每個下拉的 id 與前幾個選項，供比對是哪一個欄位。
      return selects.slice(0, params.limit).map((element) => ({
        selector: element.id ? `#${element.id}` : '(沒有 id)',
        nearbyText: mask(firstNearbyText(element)).slice(0, 24),
        optionCount: element.options.length,
        sampleOptions: [...element.options].slice(0, 6).map((option) => mask(option.textContent).trim().slice(0, 16)),
      }));
    }

    const wantedTexts = params.optionTexts.map(normalize);
    let bestMatch = null;
    for (const element of selects) {
      if (!element.id) continue; // 沒有 id 就無法穩定指定，不猜
      for (const option of element.options) {
        const normalized = normalize(option.textContent);
        if (!normalized) continue;
        for (const [rank, wanted] of wantedTexts.entries()) {
          const exact = normalized === wanted;
          if (!exact && !normalized.includes(wanted)) continue;
          const score = rank * 2 + (exact ? 0 : 1);
          if (bestMatch && score >= bestMatch.score) continue;
          bestMatch = {
            score,
            selector: `#${element.id}`,
            optionValue: option.value,
            optionText: option.textContent.replace(/\s+/g, ' ').trim().slice(0, 30),
            nearbyText: firstNearbyText(element).slice(0, 30),
            visible: isVisible(element),
            matchedBy: exact ? '選項文字完全相符' : '選項文字包含此字樣',
          };
        }
      }
    }
    if (!bestMatch) return null;
    const { score, ...result } = bestMatch;
    return result;
  }

  if (params.mode === 'rowsByColumnValue' || params.mode === 'clickRowButton') {
    // 找出「某一欄的值等於指定值」的那幾列，並取出**同一列裡面的**那顆按鈕。
    //
    // 這是「線上使用狀況」刪除佔用紀錄的定位方式，也是全檔最不能出錯的一段：
    // 刪錯一列就是把別人的紀錄放掉，而且不可復原。因此定位只認**同一個 `<tr>`**，
    // 不靠序號、不靠 id——那一頁每顆刪除鈕的 id 都是 `_btnDelete`，完全一樣。
    const wantedValue = normalize(params.value);
    const columnWanted = params.columnCandidates.map(normalize);
    const buttonWanted = params.buttonTexts.map(normalize);
    const textOf = (cell) => (cell.textContent || '').replace(/\s+/g, ' ').trim();

    /** 找出含有目標欄位的那張表（一頁可能有多張表，版面表也算在內）。 */
    const findTarget = () => {
      for (const table of document.querySelectorAll('table')) {
        const headerRow = [...table.rows].find((item) => item.querySelector('th')) || table.rows[0];
        if (!headerRow) continue;
        const headers = [...headerRow.cells].map(textOf);
        // 欄名用**完全相等**比對：用「包含」的話「TEMSIS」會同時命中別的欄。
        const columnIndex = headers.findIndex((header) => columnWanted.includes(normalize(header)));
        if (columnIndex < 0) continue;
        return { table, headerRow, headers, columnIndex };
      }
      return null;
    };

    // 比對值是空的時候**一律當成找不到**。不擋的話，空字串會與每個空儲存格相等，
    // 於是「剛好一列相符」有可能成立在一列根本沒填編號的資料上——那就是刪錯列。
    if (wantedValue === '') {
      return params.mode === 'clickRowButton'
        ? { clicked: false, reason: 'notFound', matches: [], scanned: 0 }
        : { found: true, headers: [], matches: [], scanned: 0 };
    }

    const target = findTarget();
    if (!target) {
      // 找不到那一欄時回報這一頁實際有哪些欄名，才知道是不是欄位改名了。
      const allHeaders = [...document.querySelectorAll('table')]
        .map((table) => [...table.querySelectorAll('th')].map(textOf).filter(Boolean))
        .filter((headers) => headers.length > 0)
        .map((headers) => headers.join('｜'));
      return { found: false, reason: 'noColumn', headers: [], tableHeaders: allHeaders, matches: [], scanned: 0 };
    }

    const { table, headerRow, headers, columnIndex } = target;
    const matches = [];
    let scanned = 0;
    for (const row of table.rows) {
      if (row === headerRow) continue;
      if (scanned >= params.maxRows) break;
      scanned += 1;
      const cells = [...row.cells];
      // 欄數不足的列（跨欄的「查無資料」、分頁列等）直接略過：
      // 不擋的話讀 undefined 的 textContent 會整個 evaluate 拋錯，連掃描結果都拿不到。
      if (!cells[columnIndex]) continue;
      if (normalize(textOf(cells[columnIndex])) !== wantedValue) continue;

      // 同一列裡面的那顆按鈕——**不是**整頁第幾顆。
      const button = [...row.querySelectorAll('input, button, a, img, [onclick]')].find((element) => {
        const type = (element.getAttribute('type') || '').toLowerCase();
        if (element.tagName === 'INPUT' && !['submit', 'button', 'image', 'reset'].includes(type)) {
          return false;
        }
        return buttonWanted.includes(normalize(labelOf(element)));
      });

      // ⚠ 個資：只帶回呼叫端指定的那幾欄，其餘儲存格（使用者帳號、裝置ID…）一律不外流。
      const values = {};
      for (const wanted of params.wantedHeaders) {
        const index = headers.findIndex((header) => normalize(header).includes(normalize(wanted)));
        if (index >= 0 && cells[index] !== undefined) values[wanted] = textOf(cells[index]).slice(0, 40);
      }

      matches.push({
        rowIndex: [...table.rows].indexOf(row),
        hasButton: Boolean(button),
        // 第三道閘：這一頁的按鈕 `onclick` 自帶該列資料（以 `(^w^)` 分隔），
        // 按下去之前確認它真的寫著這組編號。按鈕自證身分比任何外部推論都可靠。
        buttonSelfIdentifies: button
          ? normalize(button.getAttribute('onclick') || '').includes(wantedValue)
          : false,
        values,
        button,
      });
    }

    const describeMatches = matches.map((item) => ({
      rowIndex: item.rowIndex,
      hasButton: item.hasButton,
      buttonSelfIdentifies: item.buttonSelfIdentifies,
      values: item.values,
    }));

    if (params.mode === 'rowsByColumnValue') {
      return { found: true, headers, matches: describeMatches, scanned };
    }

    // mode === 'clickRowButton'：**定位與按下在同一次頁面執行內完成**，
    // 中間沒有任何空隙讓畫面重排、讓列的順序改變。三個條件全成立才動手。
    if (matches.length !== 1) {
      return { clicked: false, reason: matches.length === 0 ? 'notFound' : 'notUnique',
        matches: describeMatches, scanned };
    }
    const only = matches[0];
    if (!only.hasButton) return { clicked: false, reason: 'noButton', matches: describeMatches, scanned };
    if (!only.buttonSelfIdentifies) {
      return { clicked: false, reason: 'buttonMismatch', matches: describeMatches, scanned };
    }
    only.button.scrollIntoView({ block: 'center' });
    only.button.click();
    return { clicked: true, matches: describeMatches, scanned };
  }

  if (params.mode === 'statusRows' || params.mode === 'clickStatusRow') {
    // 裝置管理：依「狀態」欄找出卡住的裝置，並按下**同一列裡的**鎖定／啟用鈕。
    //
    // 「是哪一列」優先用**裝置ID 欄**認（2026-10-29 探測確認有這一欄，且每列的
    // 鎖定／啟用鈕 `onclick` 自帶該列的裝置ID）。找不到裝置ID 欄時才退回
    // **整列除了狀態欄、時間類欄位與按鈕格之外的文字**。
    // 兩種辨識文字都只在頁面裡算成雜湊值帶出去，原文不離開瀏覽器。
    const textOf = (cell) => (cell.textContent || '').replace(/\s+/g, ' ').trim();
    const statusWanted = params.statusColumns.map(normalize);
    const identityWanted = params.identityColumns.map(normalize);
    const volatileWanted = params.volatileHeaderKeywords.map(normalize);
    const labelWanted = params.labelColumns.map(normalize);
    const buttonWanted = Object.fromEntries(
      Object.entries(params.buttonTexts).map(([key, texts]) => [key, texts.map(normalize)]),
    );
    /** cyrb53：不是加密，只是讓列的辨識文字以短碼帶出、原文不外流。 */
    const hashText = (text) => {
      let h1 = 0xdeadbeef;
      let h2 = 0x41c6ce57;
      for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index);
        h1 = Math.imul(h1 ^ code, 2654435761);
        h2 = Math.imul(h2 ^ code, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
    };
    const findButton = (scope, key) =>
      [...scope.querySelectorAll('input, button, a, img, [onclick]')].find((element) => {
        const type = (element.getAttribute('type') || '').toLowerCase();
        if (element.tagName === 'INPUT' && !['submit', 'button', 'image', 'reset'].includes(type)) {
          return false;
        }
        return buttonWanted[key].includes(normalize(labelOf(element)));
      });
    const isButtonCell = (cell) => Object.keys(buttonWanted).some((key) => findButton(cell, key));

    /** 找出有狀態欄的那張表（欄名**完全相等**比對）。 */
    let target = null;
    for (const table of document.querySelectorAll('table')) {
      const headerRow = [...table.rows].find((item) => item.querySelector('th')) || table.rows[0];
      if (!headerRow) continue;
      const headers = [...headerRow.cells].map(textOf);
      const statusIndex = headers.findIndex((header) => statusWanted.includes(normalize(header)));
      if (statusIndex < 0) continue;
      target = { table, headerRow, headers, statusIndex };
      break;
    }
    if (!target) {
      const allHeaders = [...document.querySelectorAll('table')]
        .map((table) => [...table.querySelectorAll('th')].map(textOf).filter(Boolean))
        .filter((headers) => headers.length > 0)
        .map((headers) => headers.join('｜'));
      return params.mode === 'clickStatusRow'
        ? { clicked: false, reason: 'noTable' }
        : { found: false, headers: [], tableHeaders: allHeaders, rows: [], scanned: 0 };
    }

    const { table, headerRow, headers, statusIndex } = target;
    const labelIndex = labelWanted
      .map((wanted) => headers.findIndex((header) => normalize(header).includes(wanted)))
      .find((index) => index >= 0) ?? -1;
    const identityIndex = headers.findIndex((header) => identityWanted.includes(normalize(header)));
    /** 說明用文字只留分隔符號前面那段（「中路分隊/姓名」→「中路分隊」），姓名不帶出。 */
    const labelOfCell = (cell) => {
      const text = textOf(cell);
      return text.includes(params.labelSeparator) ? text.split(params.labelSeparator)[0].trim().slice(0, 20) : null;
    };
    /** 整列不會變的文字（沒有裝置ID 欄時的退路）。 */
    const wholeRowIdentity = (cells) => cells
      .filter((cell, index) => {
        if (index === statusIndex || isButtonCell(cell)) return false;
        const header = normalize(headers[index] ?? '');
        return !volatileWanted.some((keyword) => header.includes(keyword));
      })
      .map((cell) => normalize(textOf(cell)))
      .join('|');
    const rows = [];
    for (const row of table.rows) {
      if (row === headerRow) continue;
      if (rows.length >= params.maxRows) break;
      const cells = [...row.cells];
      // 跨欄的「查無資料」、分頁列等欄數不足的列直接略過。
      if (!cells[statusIndex]) continue;
      const deviceId = identityIndex >= 0 && cells[identityIndex] ? normalize(textOf(cells[identityIndex])) : '';
      const identity = identityIndex >= 0 ? deviceId : wholeRowIdentity(cells);
      const lockButton = findButton(row, 'lock');
      const enableButton = findButton(row, 'enable');
      /** 按鈕的 `onclick` 自己寫著這一列的裝置ID 嗎（沒有裝置ID 欄時無從驗證，視為通過）。 */
      const selfIdentifies = (button) =>
        Boolean(button) && (identityIndex < 0 || normalize(button.getAttribute('onclick') || '').includes(deviceId));
      rows.push({
        element: row,
        rowIndex: [...table.rows].indexOf(row),
        // 辨識文字全是空的列無從分辨，給 null，呼叫端一律不動它。
        fingerprint: identity.replace(/\|/g, '') ? hashText(identity) : null,
        status: textOf(cells[statusIndex]).slice(0, 20),
        label: labelIndex >= 0 && cells[labelIndex] ? labelOfCell(cells[labelIndex]) : null,
        // 裝置ID 末 4 碼：同一分隊有很多台時，人才分得出是哪一台（裝置ID 不是個資）。
        idTail: deviceId ? deviceId.slice(-4) : null,
        buttons: {
          lock: selfIdentifies(lockButton),
          enable: selfIdentifies(enableButton),
        },
        // 頁面內才用得到：真的要按的那兩顆（`describe` 會拿掉，不帶出頁面）。
        lockButton,
        enableButton,
      });
    }
    const countByFingerprint = new Map();
    for (const item of rows) {
      countByFingerprint.set(item.fingerprint, (countByFingerprint.get(item.fingerprint) ?? 0) + 1);
    }
    // 拿掉頁面元素，只把可序列化的欄位帶出去。
    const describe = ({ element, lockButton, enableButton, ...item }) => ({
      ...item,
      unique: item.fingerprint !== null && countByFingerprint.get(item.fingerprint) === 1,
    });

    if (params.mode === 'statusRows') {
      return { found: true, headers, rows: rows.map(describe), scanned: rows.length };
    }

    // mode === 'clickStatusRow'：找列、驗狀態、按下在同一次頁面執行內完成，不留畫面重排的空隙。
    const sameRows = rows.filter((item) => item.fingerprint === params.fingerprint);
    if (sameRows.length === 0) return { clicked: false, reason: 'notFound' };
    if (sameRows.length > 1) return { clicked: false, reason: 'notUnique' };
    const [only] = sameRows;
    const expected = params.expectedStatus.map(normalize);
    if (!expected.some((wanted) => normalize(only.status).includes(wanted))) {
      return { clicked: false, reason: 'statusChanged', row: describe(only) };
    }
    // 按鈕必須在那一列裡，而且（有裝置ID 欄時）它的 onclick 自己寫著這一列的裝置ID。
    if (!only.buttons[params.buttonKey]) return { clicked: false, reason: 'noButton', row: describe(only) };
    const button = params.buttonKey === 'lock' ? only.lockButton : only.enableButton;
    button.scrollIntoView({ block: 'center' });
    button.click();
    return { clicked: true, row: describe(only) };
  }

  if (params.mode === 'pairs') {
    // 把「紀錄連結」與「解鎖按鈕」以所在的表格列配對。
    // 純粹靠序號配對很危險（順序未必一致），同一列才能確定是同一張紀錄表。
    const records = collectClickables(params.recordTexts, params.recordExact, true);
    const unlocks = collectClickables(params.unlockTexts, params.unlockExact, true);
    const pairs = records.map((record, recordIndex) => {
      const row = record.closest('tr');
      const unlockIndex = row ? unlocks.findIndex((unlock) => row.contains(unlock)) : -1;
      return {
        recordIndex,
        unlockIndex,
        recordText: mask(labelOf(record)).replace(/\s+/g, ' ').trim().slice(0, 40),
      };
    });
    return {
      pairs,
      recordCount: records.length,
      unlockCount: unlocks.length,
      unlockTexts: unlocks.map(describeClickable),
    };
  }

  // mode === 'field' / 'fieldList'：依標籤文字找輸入欄。
  const selectorOf = (element) => {
    if (element.id) return `#${CSS.escape(element.id)}`;
    const name = element.getAttribute('name');
    if (name) return `${element.tagName.toLowerCase()}[name="${CSS.escape(name)}"]`;
    return null;
  };

  /** 可輸入的欄位（排除按鈕、勾選框等）。 */
  const inputsIn = (root) =>
    [...root.querySelectorAll('input, textarea')].filter((element) => {
      if (element.tagName === 'TEXTAREA') return true;
      const type = (element.getAttribute('type') || 'text').toLowerCase();
      return ['text', 'search', 'tel', 'number', ''].includes(type);
    });

  const describeField = (input, labelElement, matchedBy) => {
    const selector = selectorOf(input);
    if (!selector) return null;
    return {
      selector,
      labelText: (labelElement.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30),
      visible: isVisible(input),
      matchedBy,
    };
  };

  if (params.mode === 'fieldList') {
    // 找不到目標欄位時，用這份清單回報「這一頁實際上有哪些輸入欄」，
    // 省下請使用者重跑一次探測的功夫。只取欄位本身與左側標籤，不取任何欄位值。
    return [...document.querySelectorAll('input, textarea')]
      .filter((element) => {
        if (element.tagName === 'TEXTAREA') return true;
        const type = (element.getAttribute('type') || 'text').toLowerCase();
        return ['text', 'search', 'tel', 'number', ''].includes(type);
      })
      .map((element) => {
        const cell = element.closest('td, th');
        const previous = cell ? cell.previousElementSibling : null;
        return {
          selector: selectorOf(element) || '(沒有 id 也沒有 name)',
          nearbyText: mask(previous ? previous.textContent : '').replace(/\s+/g, ' ').trim().slice(0, 30),
          visible: isVisible(element),
        };
      });
  }

  const wantedLabels = params.labels.map(normalize);
  const labelElements = [...document.querySelectorAll('td, th, label, span, div, b, font')].filter(
    (element) => {
      // 本身含輸入元件的節點是容器不是標籤，排除掉才不會抓到整張表格。
      if (element.querySelector('input, textarea, select')) return false;
      const text = normalize(element.textContent);
      if (!text || text.length > params.maxLabelLength) return false;
      return wantedLabels.some((label) => text.includes(label));
    },
  );

  // 依候選順序排序，讓精確的標籤先被試（例如「TEMSIS編號」優先於「TEMSIS」）。
  const rankOf = (element) => {
    const text = normalize(element.textContent);
    return wantedLabels.findIndex((label) => text.includes(label));
  };
  labelElements.sort((left, right) => rankOf(left) - rankOf(right));

  for (const labelElement of labelElements) {
    // 1) 標準關聯：<label for="...">
    if (labelElement.tagName === 'LABEL' && labelElement.htmlFor) {
      const target = document.getElementById(labelElement.htmlFor);
      const result = target && describeField(target, labelElement, 'label[for]');
      if (result) return result;
    }

    // 2) 表格版面：標籤在某個儲存格，欄位在後面的儲存格。
    const cell = labelElement.closest('td, th');
    let sibling = cell ? cell.nextElementSibling : null;
    while (sibling) {
      const input = inputsIn(sibling)[0];
      const result = input && describeField(input, labelElement, '同列的下一個儲存格');
      if (result) return result;
      sibling = sibling.nextElementSibling;
    }

    // 3) 退而求其次：同一列裡的第一個輸入欄。
    const row = labelElement.closest('tr');
    if (row) {
      const input = inputsIn(row)[0];
      const result = input && describeField(input, labelElement, '同一列');
      if (result) return result;
    }

    // 4) 非表格版面：往上找兩層容器內的第一個輸入欄。
    let container = labelElement.parentElement;
    for (let depth = 0; depth < 2 && container; depth += 1) {
      const input = inputsIn(container)[0];
      const result = input && describeField(input, labelElement, `父層容器（第 ${depth + 1} 層）`);
      if (result) return result;
      container = container.parentElement;
    }
  }
  return null;
}

/**
 * 依標籤文字找輸入欄。
 * @param {import('playwright-core').Frame} frame
 * @param {string[]} labelCandidates 由前往後比對
 * @param {{maxLabelLength?: number}} [options]
 * @returns {Promise<FieldMatch|null>} 找不到時回傳 null（不猜欄位）
 */
export async function findField(frame, labelCandidates, options = {}) {
  return frame.evaluate(queryPage, {
    mode: 'field',
    labels: labelCandidates,
    // 標籤文字通常很短；30 字可容納「TEMSIS編號（可多筆）」這類含說明的標籤。
    maxLabelLength: options.maxLabelLength ?? 30,
  });
}

/**
 * 列出這一頁所有的輸入欄與其左側標籤（找不到目標欄位時的排查用）。
 * @param {import('playwright-core').Frame} frame
 * @returns {Promise<{selector:string, nearbyText:string, visible:boolean}[]>}
 */
export async function listFields(frame) {
  return frame.evaluate(queryPage, { mode: 'fieldList' });
}

/**
 * 依「旁邊看得到的文字」找勾選框。
 *
 * 為什麼不用 id：救護紀錄表查詢頁有 400 多個勾選框，id 全是 `_scarcbc040102`
 * 這種代碼，光看 id 完全無從得知哪一個是「EKG檢查」。改用人看畫面的方式定位，
 * 系統改版換 id 也不會壞。
 *
 * **絕不用 name 當選擇器**：這個系統有大量同名的勾選框，用 name 會一次選到一整群。
 * 本來就沒有 id 的（查詢頁那排「危急個案／大傷案件／毒化災／輻射傷害」四個共用 `name="_cba"`、
 * id 全是空的）會**當場補一個 id**，回傳的選擇器因此永遠只指到那一個。
 * 補的 id 換頁就沒了，所以每換一次頁都要重新找，不可把選擇器留著下一頁用。
 *
 * 文字一樣好時**看得見的優先**：頁面上有整組隱藏的重複欄位，
 * 操作到看不見的那一組時畫面毫無反應，等於條件根本沒設。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {string[]} labelCandidates 由前往後比對，最精確的放前面
 * @returns {Promise<{selector:string, labelText:string, checked:boolean,
 *   visible:boolean, matchedBy:string}|null>} 找不到時回傳 null（不猜欄位）
 */
export async function findCheckbox(frame, labelCandidates) {
  return frame.evaluate(queryPage, { mode: 'checkbox', labels: labelCandidates });
}

/**
 * 列出這一頁所有勾選框旁邊的文字（找不到目標勾選框時的排查用）。
 * ⚠ 只取標籤文字（表單結構），數字已遮蔽。
 * @returns {Promise<string[]>}
 */
export async function listCheckboxLabels(frame, limit = 60) {
  return frame.evaluate(queryPage, { mode: 'checkboxList', limit });
}

/**
 * 依**選項文字**反推是哪一個下拉選單。
 *
 * 為什麼不找標籤：這一頁有 20 幾個下拉，標籤又常常只是隔壁儲存格的一段文字；
 * 而「12導程心電圖」這種選項只會出現在唯一一個下拉裡，用選項反推精確得多，
 * 系統把標籤從「心電圖」改成「心電圖類型」也不受影響。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {string[]} optionTextCandidates 由前往後比對，最精確的放前面
 * @returns {Promise<{selector:string, optionValue:string, optionText:string,
 *   nearbyText:string, visible:boolean, matchedBy:string}|null>}
 */
export async function findSelectByOption(frame, optionTextCandidates) {
  return frame.evaluate(queryPage, { mode: 'selectByOption', optionTexts: optionTextCandidates });
}

/**
 * 找出「某一欄有值」的列，並取回指定欄位的值。
 *
 * 用途：傳輸紀錄那張生命徵象表裡，找出 **EKG 那一欄不是空的**那幾列，
 * 取它們的量測時間。那張表的 EKG 是欄位標題、資料列裡是量測數值，
 * 用「內容含 EKG」的方式找列永遠找不到（2026-08-04 實測踩過）。
 *
 * ⚠ 個資：只回傳 `wantedHeaders` 命中的欄位值，其餘儲存格不帶出去；長數字已遮蔽。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {string[]} columnCandidates 目標欄名（**完全相等**比對，避免 `EKG` 命中「EKG判讀狀態」）
 * @param {string[]} wantedHeaders 要取回的欄位名稱（以「包含」比對）
 * @param {{maxRows?: number, valueMarkers?: string[], maxValueLength?: number}} [options]
 *   `maxValueLength`：每格最多取幾個字（預設 40；STEMI 篩檢讀 AI 判讀文字時放寬）。
 *   `valueMarkers`：不給就是「這一欄只要有值就算」（傳輸紀錄的 EKG 欄用法）；
 *   給了就要求該欄的**值**含有其中之一（上傳清單的「檔案類型＝12導程心電圖」用法）
 * @returns {Promise<{headers: string[], matched: {marker: string, values: Record<string,string>}[]}>}
 */
export async function findRowsWithColumnValue(frame, columnCandidates, wantedHeaders, options = {}) {
  return frame.evaluate(queryPage, {
    mode: 'rowsWithColumnValue',
    columnCandidates,
    wantedHeaders,
    valueMarkers: options.valueMarkers ?? [],
    maxRows: options.maxRows ?? 20,
    maxValueLength: options.maxValueLength ?? 40,
  });
}

/**
 * @typedef {Object} FileRow 案件內部「上傳」清單的一列（一列一個檔案）
 * @property {string} fileType 檔案類型欄的值（例如「12導程心電圖」「案件影音」）
 * @property {string} uploadTime 上傳時間欄的原文
 * @property {string} remark 檔案說明／備註欄的原文（人寫的字，未遮蔽）
 * @property {{text: string, href: string}[]} links 檔案連結欄裡的下載連結（絕對網址）
 * @property {boolean} manualAdded 這一列有「刪除」鍵＝同仁事後回電腦新增的（不是 ZOLL 程式連動上傳）
 */

/**
 * 讀取案件內部「上傳」那張檔案清單的每一列。
 *
 * 與 {@link findRowsWithColumnValue} 的分工：那一支是「把條件帶進 DOM 去篩」，
 * 用在傳輸紀錄那種只要挑出特定列的場合；這一支是「整張表原樣讀回來」，
 * 分類規則留在 Node 端的純函式裡（`ekgMedia.mjs`），因為檔案清單要判的事
 * 有三件（是不是 12 導程、是不是案件影音、備註算不算補述），
 * 而且每一件都要寫測試釘住——規則塞進 DOM 就測不到了。
 *
 * ⚠ 個資：只取四欄。其中檔案連結的網址**刻意不遮蔽**（遮了就抓不到檔案），
 *   呼叫端必須確保它不進終端機、不進 log，只落在 `out/internal/`。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {Object} options
 * @param {string[]} options.typeColumns 檔案類型欄的欄名候選（**完全相等**比對）
 * @param {string[]} options.timeColumns 上傳時間欄的欄名候選（「包含」比對，依序）
 * @param {string[]} options.remarkColumns 備註欄的欄名候選（「包含」比對，依序）
 * @param {string[]} options.linkColumns 檔案連結欄的欄名候選（「包含」比對，依序）
 * @param {string[]} [options.actionColumns] 操作欄的欄名候選（找不到就看整列）
 * @param {string[]} [options.manualMarkers] 代表「事後新增」的按鈕字樣（例如「刪除」）
 * @param {number} [options.maxRows] 最多讀幾列（預設 40）
 * @param {number} [options.maxRemarkLength] 備註最多留幾個字（預設 300）
 * @returns {Promise<{headers: string[], matched: FileRow[]}>}
 */
export async function findFileRows(frame, options) {
  return frame.evaluate(queryPage, {
    mode: 'fileRows',
    typeColumns: options.typeColumns,
    timeColumns: options.timeColumns,
    remarkColumns: options.remarkColumns,
    linkColumns: options.linkColumns,
    actionColumns: options.actionColumns ?? [],
    manualMarkers: options.manualMarkers ?? [],
    maxRows: options.maxRows ?? 40,
    maxRemarkLength: options.maxRemarkLength ?? 300,
  });
}

/**
 * 找出畫面上有沒有出現指定的系統訊息（例如解鎖成功後的那行紅字）。
 *
 * 用途是**判斷動作有沒有生效**：這套系統做完事會在畫面上留一句話，
 * 那句話比「按鈕有沒有消失」可靠得多（按鈕可能本來就不會消失）。
 *
 * ⚠ 個資：只回傳命中的字樣（來自設定檔）與該行文字，長數字已遮蔽並截斷。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {string[]} markers 要找的字樣（任一命中即可，比對忽略空白與全半形差異）
 * @returns {Promise<{marker: string, text: string}|null>} 沒出現時回傳 null
 */
export async function findPageMarker(frame, markers) {
  return frame.evaluate(queryPage, { mode: 'pageMarkers', markers });
}

/**
 * 列出這一頁每張表格的欄位標題（找不到目標時的排查用）。
 *
 * ⚠ 個資：只取標題列，資料列一個都不碰。欄名屬畫面結構，不是個人資料。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {number} [limit] 最多列幾張表
 * @returns {Promise<string[]>} 例如 `[項次｜上傳時間｜檔案類型]（3 列）`
 */
export async function listTableHeaders(frame, limit = 8) {
  return frame.evaluate(queryPage, { mode: 'tableHeaders', limit });
}

/**
 * 取出「含有指定字樣」的表格列，例如傳輸紀錄裡寫著「12導程」的那幾列。
 *
 * ⚠ 個資：這是本模組唯一會帶出資料格內容的函式。判斷「上傳時間在不在到院之前」
 *   非讀不可，因此防護放在**限縮範圍**：只回傳命中的那幾列、每格截斷、長數字遮蔽。
 *   呼叫端只從中取出時間字串，其餘用完即棄，不寫入任何檔案。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {string[]} markers 用來認出目標列的字樣（任一命中即可）
 * @param {{maxRows?: number, maxCellLength?: number}} [options]
 * @returns {Promise<{headers:string[], rows:string[][], scanned:number}>}
 */
export async function findMarkedRows(frame, markers, options = {}) {
  return frame.evaluate(queryPage, {
    mode: 'markedRows',
    markers,
    maxRows: options.maxRows ?? 20,
    maxCellLength: options.maxCellLength ?? 40,
  });
}

/**
 * 列出這一頁的下拉選單與各自的前幾個選項（找不到目標下拉時的排查用）。
 * ⚠ 下拉選項屬系統代碼表（分隊、狀態…），非個人資料。
 * @returns {Promise<{selector:string, nearbyText:string, optionCount:number, sampleOptions:string[]}[]>}
 */
export async function listSelects(frame, limit = 40) {
  return frame.evaluate(queryPage, { mode: 'selectList', limit });
}

/**
 * 列出這一頁所有可點擊元素的文字（去重，找不到目標按鈕時的排查用）。
 * @param {import('playwright-core').Frame} frame
 * @param {number} [limit] 最多列幾個
 * @returns {Promise<string[]>}
 */
export async function listClickableTexts(frame, limit = 40) {
  return frame.evaluate(queryPage, { mode: 'clickableTexts', limit });
}

/**
 * 把可點擊元素依「所在表格列」分組。
 *
 * 查詢結果一列就是一筆案件，但一列可能有好幾個按鈕
 * （「救護紀錄PDF」與「救護紀錄PDF(桃)」），直接數按鈕會把筆數算成兩倍。
 *
 * @param {ClickableMatch[]} matches
 * @returns {ClickableMatch[][]} 每組是同一列的元素，順序同原本的 document 順序
 */
export function groupByRow(matches) {
  /** @type {Map<number, ClickableMatch[]>} */
  const groups = new Map();
  for (const match of matches) {
    // rowIndex 為 -1 代表不在表格內，各自獨立成一組（用負的唯一鍵避免全部黏在一起）。
    const key = match.rowIndex >= 0 ? match.rowIndex : -1 - match.index;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(match);
  }
  return [...groups.values()];
}

/**
 * 列出所有文字符合的可點擊元素。
 * @param {import('playwright-core').Frame} frame
 * @param {string[]} textCandidates
 * @param {{onlyVisible?: boolean, exact?: boolean}} [options]
 *   exact＝true 時要求文字完全相同，用來區分「救護紀錄」與「救護紀錄PDF」
 * @returns {Promise<ClickableMatch[]>}
 */
export async function findClickables(frame, textCandidates, options = {}) {
  return frame.evaluate(queryPage, {
    mode: 'clickables',
    texts: textCandidates,
    exact: options.exact ?? false,
    onlyVisible: options.onlyVisible ?? true,
  });
}

/**
 * 點擊第 index 個文字符合的可點擊元素。
 * @returns {Promise<boolean>} 是否真的點到
 */
export async function clickMatch(frame, textCandidates, index = 0, options = {}) {
  return frame.evaluate(queryPage, {
    mode: 'click',
    texts: textCandidates,
    index,
    exact: options.exact ?? false,
    onlyVisible: options.onlyVisible ?? true,
  });
}

/**
 * 讀取「某個按鈕所在那一列」的指定欄位。
 *
 * ⚠ 個資：只回傳 `wantedHeaders` 命中的欄位值，其餘儲存格內容不會被帶出來；
 *   `headers`（欄位名稱）屬表格結構，可安全記錄，用來排查欄名對不上的情況。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {string[]} textCandidates 用來定位那一列的按鈕文字
 * @param {number} index 第幾個符合的按鈕
 * @param {string[]} wantedHeaders 想取得的欄位名稱（以「包含」比對）
 * @param {{exact?: boolean}} [options] 必須與取得 index 時的比對方式一致
 * @returns {Promise<{headers: string[], values: Record<string,string>, columnCount: number}|null>}
 */
export async function readRowFields(frame, textCandidates, index, wantedHeaders, options = {}) {
  return frame.evaluate(queryPage, {
    mode: 'rowFields',
    texts: textCandidates,
    index,
    wantedHeaders,
    exact: options.exact ?? false,
  });
}

/**
 * 把「紀錄連結」與「解鎖按鈕」以所在的表格列配對。
 *
 * 案件內部有多張紀錄表時，必須確定「這個解鎖按鈕屬於哪一張紀錄表」，
 * 靠序號猜是不安全的（順序未必一致，猜錯就解到別張），因此以同一列為憑據。
 *
 * @returns {Promise<{pairs: {recordIndex:number, unlockIndex:number, recordText:string}[],
 *   recordCount:number, unlockCount:number, unlockTexts: ClickableMatch[]}>}
 */
export async function findPairedRows(frame, recordTexts, unlockTexts, options = {}) {
  return frame.evaluate(queryPage, {
    mode: 'pairs',
    recordTexts,
    unlockTexts,
    recordExact: options.recordExact ?? false,
    unlockExact: options.unlockExact ?? false,
  });
}

/**
 * @typedef {Object} RowMatch
 * @property {number} rowIndex 這一列在表格中的位置（僅供人核對，不拿來當定位依據）
 * @property {boolean} hasButton 同一列裡有沒有那顆按鈕
 * @property {boolean} buttonSelfIdentifies 那顆按鈕的 `onclick` 是否自己寫著這組值
 * @property {Record<string,string>} values 指定欄位的值（其餘儲存格不外流）
 */

/**
 * 找出「某一欄的值等於指定值」的那幾列。
 *
 * 與 {@link findRowsWithColumnValue} 的差別：那個是「這一欄有沒有值／含不含某字樣」，
 * 這個是「這一欄**正好等於**某個編號」，而且會一併回報**同一列裡**有沒有指定的按鈕。
 * 用途是線上使用狀況頁「找出該刪哪一列」。
 *
 * ⚠ 個資：只回傳 `wantedHeaders` 指定的欄位值，使用者帳號、裝置ID 等一律不帶出去。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {{value: string, columnCandidates: string[], buttonTexts: string[],
 *   wantedHeaders?: string[], maxRows?: number}} options
 *   `columnCandidates` 以**完全相等**比對欄名（用包含的話 `TEMSIS` 會誤中別欄）
 * @returns {Promise<{found: boolean, reason?: string, headers: string[],
 *   tableHeaders?: string[], matches: RowMatch[], scanned: number}>}
 *   `found` 為 false 代表**連那一欄都找不到**（版面改了），與「找得到欄位但沒有相符的列」
 *   是兩件事，呼叫端必須分開處理。
 */
export async function findRowsByColumnValue(frame, options) {
  return frame.evaluate(queryPage, {
    mode: 'rowsByColumnValue',
    value: options.value,
    columnCandidates: options.columnCandidates,
    buttonTexts: options.buttonTexts,
    wantedHeaders: options.wantedHeaders ?? [],
    maxRows: options.maxRows ?? 500,
  });
}

/**
 * 按下「某一欄的值等於指定值」那一列裡面的按鈕。
 *
 * ⚠ **這是不可復原的動作，因此定位與按下必須在同一次頁面執行內完成**：
 * 先找再按會留下一個空隙，萬一期間畫面重排（這套系統整頁重送很常見），
 * 按下去的就可能是別一列。三個條件全成立才會動手：
 *   1. 相符的列**剛好一列**（0 列或 2 列以上一律不動手）
 *   2. 那一列裡面**有**指定的按鈕
 *   3. 那顆按鈕的 `onclick` **自己寫著**這組值
 *
 * @param {import('playwright-core').Frame} frame
 * @param {{value: string, columnCandidates: string[], buttonTexts: string[],
 *   wantedHeaders?: string[], maxRows?: number}} options
 * @returns {Promise<{clicked: boolean, reason?: 'notFound'|'notUnique'|'noButton'|'buttonMismatch',
 *   matches: RowMatch[], scanned: number}>}
 */
export async function clickRowButtonByColumnValue(frame, options) {
  return frame.evaluate(queryPage, {
    mode: 'clickRowButton',
    value: options.value,
    columnCandidates: options.columnCandidates,
    buttonTexts: options.buttonTexts,
    wantedHeaders: options.wantedHeaders ?? [],
    maxRows: options.maxRows ?? 500,
  });
}

/**
 * @typedef {Object} StatusRow 裝置管理清單的一列
 * @property {number} rowIndex 這一列在表格中的位置（僅供人核對，不拿來當定位依據）
 * @property {string|null} fingerprint 辨識這一列的短碼（整列不會變的欄位算出的雜湊；認不出時為 null）
 * @property {boolean} unique 這個短碼在整張表裡是否只出現一次（不唯一的列一律不動）
 * @property {string} status 狀態欄的文字
 * @property {string|null} label 說明「是哪一台」的單位（只取分隔符號前面那段，姓名不帶出），讀不到為 null
 * @property {string|null} idTail 裝置ID 末 4 碼（沒有裝置ID 欄時為 null）
 * @property {{lock: boolean, enable: boolean}} buttons 同一列裡有沒有鎖定／啟用鈕
 *   （有裝置ID 欄時，還要求按鈕的 `onclick` 自己寫著這一列的裝置ID 才算有）
 */

/**
 * @typedef {Object} StatusRowQuery
 * @property {string[]} statusColumns 狀態欄名候選（**完全相等**比對）
 * @property {string[]} identityColumns 用來認列的編號欄（**完全相等**比對；找不到才退回整列文字）
 * @property {string[]} labelColumns 說明用欄位候選（「包含」比對）
 * @property {string} labelSeparator 說明用欄位只取這個符號前面那段；沒有這個符號就不取
 * @property {string[]} volatileHeaderKeywords 沒有編號欄時，欄名含這些字的欄不拿來辨識列
 * @property {{lock: string[], enable: string[]}} buttonTexts 同列按鈕文字（**完全相等**比對）
 * @property {number} [maxRows]
 */

/**
 * 讀出裝置管理清單每一列的狀態與按鈕（唯讀）。
 *
 * ⚠ 個資：只帶回狀態、單位、裝置ID 末 4 碼與辨識短碼；使用者姓名等欄位原文不離開頁面。
 *
 * @param {import('playwright-core').Frame} frame
 * @param {StatusRowQuery} options
 * @returns {Promise<{found: boolean, headers: string[], tableHeaders?: string[],
 *   rows: StatusRow[], scanned: number}>}
 *   `found` 為 false 代表**連狀態欄都找不到**（還沒載完或版面改了），與「沒有卡住的裝置」是兩件事。
 */
export async function findStatusRows(frame, options) {
  return frame.evaluate(queryPage, {
    mode: 'statusRows',
    ...options,
    maxRows: options.maxRows ?? 500,
  });
}

/**
 * 按下「辨識短碼相符、且狀態符合預期」那一列裡的鎖定或啟用鈕。
 *
 * 三個條件全成立才動手，且判斷與按下在同一次頁面執行內完成：
 *   1. 短碼相符的列**剛好一列**
 *   2. 那一列的狀態**此刻**仍是預期的狀態（例如鎖定前必須還是「持續取得資料」）
 *   3. 那一列裡面**有**指定的按鈕，且（有裝置ID 欄時）按鈕的 `onclick` 自己寫著這一列的裝置ID
 *
 * @param {import('playwright-core').Frame} frame
 * @param {StatusRowQuery & {fingerprint: string, expectedStatus: string[], buttonKey: 'lock'|'enable'}} options
 * @returns {Promise<{clicked: boolean,
 *   reason?: 'noTable'|'notFound'|'notUnique'|'statusChanged'|'noButton', row?: StatusRow}>}
 */
export async function clickStatusRowButton(frame, options) {
  return frame.evaluate(queryPage, {
    mode: 'clickStatusRow',
    ...options,
    maxRows: options.maxRows ?? 500,
  });
}
