/**
 * 解鎖流程的測試（用假的 frame 物件，不需要真的開瀏覽器）。
 *
 * 重點同 session.test.mjs：要**實際執行到函式內部**，
 * 語法檢查抓不到「用了沒 import 的常數」，只有真的跑過才會顯現。
 *
 * 另一個重點是釘住安全行為：**比對不到相符的 TEMSIS 時絕不可以挑一張來解**。
 *
 * 執行：npm run tool:ems:test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyClosedRecordPolicy, locateUnlockTarget, performUnlock, printUnlockSummary } from './unlock.mjs';
import { groupByRow, normalizeText } from './pageFinder.mjs';
import { getRecentRange } from './dateRange.mjs';
import { SITE } from './config.mjs';

/**
 * 造一個最小的假 page：只要能回傳一個假的內容框，
 * 且該 frame 的 evaluate() 回傳我們指定的配對結果即可。
 */
function createFakePage(pairsResult) {
  const frame = {
    name: () => SITE.frames.content,
    async evaluate() {
      return pairsResult;
    },
  };
  return { frames: () => [frame] };
}

test('案件內只有一張（有鎖頭的）紀錄表時直接鎖定，不需要開紀錄表比對', async () => {
  const page = createFakePage({
    pairs: [{ recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' }],
    recordCount: 1,
    unlockCount: 1,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async () => assert.fail('只有一張時不應該去開紀錄表'),
  });
  assert.equal(outcome.status, '已定位');
});

test('唯一那張沒有鎖頭時不可以按「調整為未結案」，要交給第二條路徑', async () => {
  // 2026-09-11 實跑抓到的真實情況：1 張紀錄表寫著「救護紀錄」（沒鎖）、卻仍有 1 顆按鈕。
  // 舊版只看按鈕數量就判成「已定位」，正式模式會去按那顆按鈕——但案件早就是未結案了。
  // 那顆按鈕解完也永遠不會消失（使用者 2026-08-06 確認），所以數量根本說明不了有沒有鎖。
  const page = createFakePage({
    pairs: [{ recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄' }],
    recordCount: 1,
    unlockCount: 1,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async () => assert.fail('沒鎖頭那張不該去開'),
  });
  assert.equal(outcome.status, '無需處理');
  assert.match(outcome.detail, /都沒有鎖頭/);
  // 只有一張時它必定就是目標，記下位置後面才讀得到車輛與分隊
  // （2026-09-13 實跑時結果顯示「車輛讀不到」）。
  assert.equal(outcome.recordIndex, 0);
});

test('找不到解鎖按鈕時回報需人工處理', async () => {
  const page = createFakePage({ pairs: [], recordCount: 0, unlockCount: 0, unlockTexts: [] });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001');
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /找不到/);
});

test('有多個解鎖按鈕卻沒有可比對的紀錄表時，回報需人工處理', async () => {
  const page = createFakePage({ pairs: [], recordCount: 0, unlockCount: 3, unlockTexts: [] });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async () => assert.fail('沒有紀錄表可開就不該去讀'),
  });
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /無法比對/);
});

test('多張紀錄表時，只鎖定 TEMSIS 相符的那一張', async () => {
  const page = createFakePage({
    pairs: [
      // 要逐張比對的都是「鎖住的」紀錄表；沒鎖頭那張已是未結案，另有專門的測試。
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
      { recordIndex: 2, unlockIndex: 2, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 3,
    unlockCount: 3,
    unlockTexts: [],
  });
  const sheetTemsis = ['T115070100001', 'T115070100002', 'T115070100003'];
  const outcome = await locateUnlockTarget({}, page, 'T115070100002', {
    readCodes: async (_context, _page, _texts, index) => ({
      dispatchNo: '1150701000123',
      temsis: sheetTemsis[index],
      kind: 'pdf',
    }),
  });
  assert.equal(outcome.status, '已定位');
  assert.match(outcome.detail, /第 2 張/);
  assert.match(outcome.detail, /第 2 個解鎖按鈕/);
});

test('多張紀錄表的 TEMSIS 都相符時停下來讓人看，不自己挑', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 2,
    unlockCount: 2,
    unlockTexts: [],
  });
  // 兩張讀到同一個 TEMSIS：可能是序號沒生效、每次都開到同一張，這種情況不能照解。
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async () => ({ dispatchNo: '1150701000123', temsis: 'T115070100001', kind: 'pdf' }),
  });
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /都相符/);
});

test('多張紀錄表都對不上時回報需人工處理，絕不隨便挑一張', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 2,
    unlockCount: 2,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100009', {
    readCodes: async () => ({ dispatchNo: '1150701000123', temsis: 'T115070100001', kind: 'pdf' }),
  });
  assert.equal(outcome.status, '需人工處理');
});

test('TEMSIS 相符但同一列找不到解鎖按鈕時，寧可人工處理也不猜按鈕', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: -1, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: -1, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 2,
    unlockCount: 2,
    unlockTexts: [],
  });
  // 只有第 1 張相符，才測得到「相符卻配不到按鈕」這條路（兩張都相符會先被另一道檢查擋下）。
  const sheetTemsis = ['T115070100001', 'T115070100002'];
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async (_context, _page, _texts, index) => ({
      dispatchNo: '1150701000123',
      temsis: sheetTemsis[index],
      kind: 'pdf',
    }),
  });
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /同一列/);
});

/**
 * 造一個假的「案件內部」畫面給 performUnlock 用。
 *
 * 這裡有兩張紀錄表，第 1 張（第 0 個解鎖按鈕）是要解的那一張。
 * 兩個成功訊號各自可以獨立控制，因為實際系統上它們**不會同時發生**
 * （使用者 2026-08-05 確認：解鎖按鈕永遠不會消失，能變的只有那一列的鎖頭與訊息）：
 *
 * @param {Object} [options]
 * @param {[string, string]} [options.targetTexts] 目標那一列的連結文字：按之前 / 按之後
 * @param {[boolean, boolean]} [options.messages] 成功訊息有沒有出現：按之前 / 按之後
 * @param {boolean} [options.clickSucceeds] 按不按得到
 * @param {boolean} [options.loseRow] 按完之後那一列消失（模擬畫面被導走）
 */
function createUnlockPage(options = {}) {
  const {
    targetTexts = ['救護紀錄(鎖)', '救護紀錄(鎖)'],
    messages = [false, false],
    clickSucceeds = true,
    loseRow = false,
  } = options;
  let clicked = false;
  const at = (pair) => (clicked ? pair[1] : pair[0]);
  const frame = {
    name: () => SITE.frames.content,
    async evaluate(_fn, params) {
      if (params.mode === 'click') {
        clicked = clickSucceeds;
        return clickSucceeds;
      }
      if (params.mode === 'pageMarkers') {
        return at(messages) ? { marker: params.markers[0], text: params.markers[0] } : null;
      }
      // mode === 'pairs'：紀錄表連結與解鎖按鈕以所在的列配對。
      if (clicked && loseRow) return { pairs: [], recordCount: 0, unlockCount: 0, unlockTexts: [] };
      const pairs = [
        { recordIndex: 0, unlockIndex: 0, recordText: at(targetTexts) },
        { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
      ];
      return { pairs, recordCount: 2, unlockCount: 2, unlockTexts: [] };
    },
  };
  return {
    frames: () => [frame],
    on() {},
    off() {},
    async waitForLoadState() {},
    async waitForTimeout() {},
  };
}

test('按下去的那一列由「救護紀錄(鎖)」變成「救護紀錄」就算解開了', async () => {
  const result = await performUnlock(
    createUnlockPage({ targetTexts: ['救護紀錄(鎖)', '救護紀錄'] }),
    0,
  );
  assert.equal(result.confirmed, true);
  assert.match(result.signals.join(), /「救護紀錄\(鎖\)」已變成「救護紀錄」/);
});

test('畫面出現「已修改為未結案並解鎖」也算解開了', async () => {
  // 使用者 2026-08-05 實際遇到的情況：真的解開了，舊版卻只看按鈕而說無法確認。
  const result = await performUnlock(createUnlockPage({ messages: [false, true] }), 0);
  assert.equal(result.confirmed, true);
  assert.match(result.signals.join(), /已修改為未結案並解鎖/);
});

test('鎖頭不見的必須是**你按的那一列**，別張解開不算數', async () => {
  // 第 1 個解鎖按鈕（序號 0）沒動，卻去解了第 2 張——這種情況要照實回報沒驗到。
  const page = createUnlockPage();
  const result = await performUnlock(page, 0);
  assert.equal(result.confirmed, false);
});

test('本來就在畫面上的成功訊息不算數，避免把沒生效當成功', async () => {
  const result = await performUnlock(createUnlockPage({ messages: [true, true] }), 0);
  assert.equal(result.confirmed, false);
});

test('按完之後找不到那一列時，不可以當成解開了', async () => {
  // 畫面被導走（逾時、跳錯誤頁）時什麼都讀不到——不知道不等於成功。
  const result = await performUnlock(createUnlockPage({ loseRow: true }), 0);
  assert.equal(result.confirmed, false);
  assert.equal(result.after, null);
});

test('兩個訊號都沒動時，不可以當成解鎖成功', async () => {
  // 這種情況可能是根本沒生效（例如確認視窗被取消），必須讓使用者知道要自己確認。
  const result = await performUnlock(createUnlockPage(), 0);
  assert.equal(result.confirmed, false);
  assert.deepEqual(result.signals, []);
});

test('按不到解鎖按鈕時要拋錯，不可以安靜地當作做完了', async () => {
  await assert.rejects(
    () => performUnlock(createUnlockPage({ clickSucceeds: false }), 1),
    (error) => {
      assert.match(error.message, /按不到第 2 個/);
      return true;
    },
  );
});

test('groupByRow 把同一列的多個按鈕算成一筆案件', () => {
  const matches = [
    { index: 0, rowIndex: 5, text: '救護紀錄PDF', tag: 'img', visible: true },
    { index: 1, rowIndex: 5, text: '救護紀錄PDF(桃)', tag: 'img', visible: true },
    { index: 2, rowIndex: 6, text: '救護紀錄PDF', tag: 'img', visible: true },
  ];
  const groups = groupByRow(matches);
  assert.equal(groups.length, 2, '兩列＝兩筆案件');
  assert.equal(groups[0][0].index, 0, '每組第一個要是該列最前面的按鈕');
  assert.equal(groups[1][0].index, 2);
});

test('groupByRow 對不在表格內的元素各自獨立成一組', () => {
  const matches = [
    { index: 0, rowIndex: -1, text: '查詢', tag: 'img', visible: true },
    { index: 1, rowIndex: -1, text: '查詢', tag: 'img', visible: true },
  ];
  assert.equal(groupByRow(matches).length, 2);
});

test('normalizeText 去掉空白與標點並轉大寫', () => {
  assert.equal(normalizeText(' T E M S I S 編號：'), 'TEMSIS編號');
  assert.equal(normalizeText('派遣案號　：'), '派遣案號');
});

test('getRecentRange 回推兩個月且不會因大小月而算短', () => {
  const range = getRecentRange(2, new Date(2026, 6, 31)); // 2026-07-31
  assert.equal(range.start, '2026-05-31');
  assert.equal(range.end, '2026-07-31');

  // 5/31 往回兩個月＝3/31（存在），4/30 往回兩個月＝2/28（2 月沒有 30 號，夾到月底）
  assert.equal(getRecentRange(2, new Date(2026, 4, 31)).start, '2026-03-31');
  assert.equal(getRecentRange(2, new Date(2026, 3, 30)).start, '2026-02-28');
});

test('getRecentRange 跨年也要正確', () => {
  const range = getRecentRange(2, new Date(2026, 0, 15)); // 2026-01-15
  assert.equal(range.start, '2025-11-15');
  assert.equal(range.end, '2026-01-15');
});

/**
 * 一次貼上多行時，行與行之間沒有停頓，全部會在同一瞬間進入 stdin。
 * 這裡開子行程真的餵一段多行輸入，確認每一行都收得到（而不是只吃到第一行）。
 *
 * @param {string} input 餵給子行程的原始輸入
 * @returns {Promise<string[]>} promptTemsisList() 的解析結果
 */
async function collectPastedTemsis(input) {
  const { spawn } = await import('node:child_process');
  const moduleUrl = new URL('./unlock.mjs', import.meta.url).href;
  const script = `import(${JSON.stringify(moduleUrl)}).then(async (mod) => {
    const list = await mod.promptTemsisList();
    process.stdout.write('RESULT:' + JSON.stringify(list));
    process.exit(0);
  });`;
  const child = spawn(process.execPath, ['-e', script], { stdio: ['pipe', 'pipe', 'inherit'] });
  child.stdin.end(input);
  let stdout = '';
  for await (const chunk of child.stdout) stdout += chunk;
  const marker = stdout.lastIndexOf('RESULT:');
  assert.notEqual(marker, -1, `子行程沒有回報結果：${stdout}`);
  return JSON.parse(stdout.slice(marker + 'RESULT:'.length));
}

test('一次貼上多行 TEMSIS，後面幾行不可以被吃掉', async () => {
  const parsed = await collectPastedTemsis('A123\nB456\nC789\n\n');
  assert.deepEqual(parsed, ['A123', 'B456', 'C789']);
});

test('貼上的一行含多個號碼、且重複的只留一筆', async () => {
  const parsed = await collectPastedTemsis('A123 B456\nA123\nC789,D012\n\n');
  assert.deepEqual(parsed, ['A123', 'B456', 'C789', 'D012']);
});

test('其中一張紀錄表打不開時：不整筆失敗，但也不自動解鎖', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
      { recordIndex: 2, unlockIndex: 2, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 3,
    unlockCount: 3,
    unlockTexts: [],
  });
  // 第 1 張就相符，但第 2 張打不開——那張有沒有也相符無從得知，因此不能動手。
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async (_context, _page, _texts, index) => {
      if (index === 1) throw new Error('按下「救護紀錄(鎖)」後系統跳出訊息：「查無資料」，紀錄表沒有開啟');
      return { dispatchNo: '1150701000123', temsis: `T11507010000${index + 1}`, kind: 'pdf' };
    },
  });
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /第 1 張紀錄表的 TEMSIS 相符/);
  assert.match(outcome.detail, /第 2 張打不開/);
  // 已經比對出來的線索要留著，使用者才有辦法接手人工處理。
  assert.equal(outcome.recordIndex, 0);
});

test('打得開的都不相符、另有打不開的張數時，說明要分開講', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 2,
    unlockCount: 2,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100009', {
    readCodes: async (_context, _page, _texts, index) => {
      if (index === 1) throw new Error('60 秒內沒有出現紀錄表');
      return { dispatchNo: '1150701000123', temsis: 'T115070100001', kind: 'pdf' };
    },
  });
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /1 張比對過的紀錄表都沒有相符/);
  assert.match(outcome.detail, /第 2 張打不開/);
});

test('全部紀錄表都打不開時，明說是打不開而不是不相符', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 2,
    unlockCount: 2,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async () => { throw new Error('60 秒內沒有出現紀錄表'); },
  });
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /全部打不開/);
});

/**
 * 造一個能控制「畫面還在不在案件內部」的假 page。
 *
 * `hasCaseDetail()` 傳給 evaluate 的參數是特徵字**陣列**，
 * 配對查詢傳的則是物件，用這點區分兩種呼叫。
 *
 * @param {boolean[]} detailStates 每次被問「還在案件內部嗎」時依序回答
 */
function createFakePageWithDetail(pairsResult, detailStates) {
  const answers = [...detailStates];
  const frame = {
    name: () => SITE.frames.content,
    async evaluate(_fn, params) {
      if (Array.isArray(params)) return answers.length > 0 ? answers.shift() : true;
      return pairsResult;
    },
  };
  return { frames: () => [frame] };
}

test('紀錄表按下去把畫面導走時，重新進入案件再繼續比對剩下幾張', async () => {
  const page = createFakePageWithDetail(
    {
      pairs: [
        { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
        { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
        { recordIndex: 2, unlockIndex: 2, recordText: '救護紀錄(鎖)' },
      ],
      recordCount: 3,
      unlockCount: 3,
      unlockTexts: [],
    },
    // 第 2 張失敗後被問到時回答「不在案件內部了」，重新進入後恢復正常。
    [false],
  );
  const opened = [];
  let reentered = 0;
  const outcome = await locateUnlockTarget({}, page, 'T115070100003', {
    readCodes: async (_context, _page, _texts, index) => {
      opened.push(index);
      if (index === 1) throw new Error('畫面就離開了案件內部，紀錄表沒有開出來');
      return { dispatchNo: '1150701000123', temsis: `T11507010000${index + 1}`, kind: 'pdf' };
    },
    reenterCase: async () => { reentered += 1; },
  });
  assert.deepEqual(opened, [0, 1, 2], '第 3 張必須照樣比對到，不能因為第 2 張失敗就停手');
  assert.equal(reentered, 1, '畫面被導走時要重新進入案件一次');
  // 第 3 張才是相符的那張，但第 2 張沒掃到，所以仍不自動解鎖。
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /第 3 張紀錄表的 TEMSIS 相符/);
  assert.match(outcome.detail, /第 2 張打不開/);
});

test('畫面被導走又回不去時，其餘幾張要記成「沒有比對到」而不是不相符', async () => {
  const page = createFakePageWithDetail(
    {
      pairs: [
        { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
        { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
        { recordIndex: 2, unlockIndex: 2, recordText: '救護紀錄(鎖)' },
      ],
      recordCount: 3,
      unlockCount: 3,
      unlockTexts: [],
    },
    [false],
  );
  const opened = [];
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async (_context, _page, _texts, index) => {
      opened.push(index);
      if (index === 1) throw new Error('畫面就離開了案件內部，紀錄表沒有開出來');
      return { dispatchNo: '1150701000123', temsis: `T11507010000${index + 1}`, kind: 'pdf' };
    },
    reenterCase: async () => { throw new Error('案件列表查不到這個派遣案號'); },
  });
  assert.deepEqual(opened, [0, 1], '回不去就不該再盲點下去');
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /第 2、3 張打不開/);
});

test('打得開的都不相符、只剩一張沒掃到時，要點出「你要的很可能是那張」', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄(鎖)' },
      { recordIndex: 2, unlockIndex: 2, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 3,
    unlockCount: 3,
    unlockTexts: [],
  });
  // 目標是第 2 張，偏偏第 2 張就是打不開的那張。
  const outcome = await locateUnlockTarget({}, page, 'T115070100002', {
    readCodes: async (_context, _page, _texts, index) => {
      if (index === 1) throw new Error('按下「救護紀錄(鎖)」後畫面就離開了案件內部');
      return { dispatchNo: '1150701000123', temsis: `T11507010000${index + 1}`, kind: 'pdf' };
    },
  });
  assert.equal(outcome.status, '需人工處理');
  assert.match(outcome.detail, /很可能就是第 2 張/);
});

test('沒有鎖頭的紀錄表不是解鎖目標：不開它，也不因此擋下定位', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      // 實測踩到的那張：沒有鎖頭，按下去會被帶進編輯畫面而不是開 PDF。
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄' },
      { recordIndex: 2, unlockIndex: 2, recordText: '救護紀錄(鎖)' },
    ],
    recordCount: 3,
    unlockCount: 3,
    unlockTexts: [],
  });
  const opened = [];
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async (_context, _page, _texts, index) => {
      opened.push(index);
      return { dispatchNo: '1150701000123', temsis: `T11507010000${index + 1}`, kind: 'pdf' };
    },
  });
  assert.deepEqual(opened, [0, 2], '沒鎖頭那張不該去點');
  assert.equal(outcome.status, '已定位', '沒鎖頭的張數不影響能不能動手');
  assert.equal(outcome.unlockIndex, 0);
  assert.match(outcome.detail, /第 2 張沒有鎖頭/);
});

test('讀不到按鈕文字時寧可多開一張，不可以當成沒鎖頭而略過', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '' },
      { recordIndex: 1, unlockIndex: 1, recordText: undefined },
    ],
    recordCount: 2,
    unlockCount: 2,
    unlockTexts: [],
  });
  const opened = [];
  const outcome = await locateUnlockTarget({}, page, 'T115070100002', {
    readCodes: async (_context, _page, _texts, index) => {
      opened.push(index);
      return { dispatchNo: '1150701000123', temsis: `T11507010000${index + 1}`, kind: 'pdf' };
    },
  });
  assert.deepEqual(opened, [0, 1]);
  assert.equal(outcome.status, '已定位');
});

test('整件案子都沒有鎖頭時，明說沒有需要解鎖的對象', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄' },
    ],
    recordCount: 2,
    unlockCount: 2,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async () => assert.fail('沒鎖頭的都不該去點'),
  });
  // 本來就沒鎖不是「卡住了」，是「不需要動作」——兩者混在一起的話，
  // 一次順利的執行會看起來像是出了狀況（使用者 2026-08-06 指正）。
  assert.equal(outcome.status, '無需處理');
  assert.match(outcome.detail, /都沒有鎖頭/);
  // 兩張都沒鎖頭時無從確定是哪一張，不可以隨便挑一張去讀車輛。
  assert.equal(outcome.recordIndex, undefined, '多張時不可以猜是哪一張');
});

test('有鎖頭的都比對過都不相符、其餘本來就沒鎖時，是「無需處理」不是「卡住了」', async () => {
  // 使用者 2026-08-05 實跑遇到的第 4 筆：第 1 張有鎖但 TEMSIS 不符、第 2 張沒鎖被略過。
  // 案號是用這個 TEMSIS 查出來的，案件不會錯，所以要找的那張只可能是沒鎖的第 2 張。
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄' },
    ],
    recordCount: 2,
    // 實測：**沒有鎖頭的那一列一樣有「調整為未結案」按鈕**，所以按鈕數是 2 不是 1。
    unlockCount: 2,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async () => ({ temsis: 'T115070100999', dispatchNo: null, kind: 'pdf' }),
  });
  assert.equal(outcome.status, '無需處理');
  assert.match(outcome.detail, /本來就沒有鎖頭/);
});

test('沒有解鎖按鈕、但紀錄表都沒鎖時，也是「無需處理」', async () => {
  const page = createFakePage({
    pairs: [{ recordIndex: 0, unlockIndex: -1, recordText: '救護紀錄' }],
    recordCount: 1,
    unlockCount: 0,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001');
  assert.equal(outcome.status, '無需處理');
});

test('有鎖頭卻打不開、又沒有相符的，仍然是需人工處理（不可以說成不需動作）', async () => {
  const page = createFakePage({
    pairs: [
      { recordIndex: 0, unlockIndex: 0, recordText: '救護紀錄(鎖)' },
      { recordIndex: 1, unlockIndex: 1, recordText: '救護紀錄' },
    ],
    recordCount: 2,
    // 實測：**沒有鎖頭的那一列一樣有「調整為未結案」按鈕**，所以按鈕數是 2 不是 1。
    unlockCount: 2,
    unlockTexts: [],
  });
  const outcome = await locateUnlockTarget({}, page, 'T115070100001', {
    readCodes: async () => { throw new Error('紀錄表沒有開出來'); },
  });
  assert.equal(outcome.status, '需人工處理');
});

/** 收集 printUnlockSummary 印出來的每一行。 */
function capturePrinted(run) {
  const printed = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (text) => printed.push(String(text));
  console.error = (text) => printed.push(String(text));
  try {
    run();
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  return printed.join('\n');
}

test('「本來就沒鎖」要與「需要你接手」分開算，不可以混成同一個數字', () => {
  // 使用者 2026-08-05 實跑：4 筆裡 3 筆解開、1 筆本來就沒鎖。
  // 舊版寫成「已解鎖 3 筆、未處理 1 筆」，看起來像是有一筆出了問題。
  const outcomes = [
    { temsis: 'T1', status: '已解鎖', detail: '已解鎖', recordIndex: 0, caseDate: '2026/07/31 17:50:20' },
    { temsis: 'T2', status: '已解鎖', detail: '已解鎖', recordIndex: 0, caseDate: '2026/07/12 10:38:41' },
    { temsis: 'T3', status: '已解鎖', detail: '已解鎖', recordIndex: 4, caseDate: '2026/07/02 18:32:30' },
    { temsis: 'T4', status: '無需處理', detail: '本來就沒有鎖頭', caseDate: '2026/07/12 10:58:01' },
  ];
  const text = capturePrinted(() => printUnlockSummary(outcomes, { dryRun: false }));
  assert.match(text, /已解鎖 3 筆/);
  assert.match(text, /本來就沒鎖也沒被佔用 1 筆/);
  assert.match(text, /需要你接手 0 筆/);
  // 全部都正常時，不可以再叫使用者去人工處理。
  assert.doesNotMatch(text, /請自行到系統處理/);
});

test('真的有卡住的那幾筆，才提醒使用者要自己接手', () => {
  const text = capturePrinted(() => printUnlockSummary([
    { temsis: 'T1', status: '已解鎖', detail: '已解鎖', recordIndex: 0 },
    { temsis: 'T2', status: '無需處理', detail: '本來就沒有鎖頭' },
    { temsis: 'T3', status: '需人工處理', detail: '定位不明確' },
  ], { dryRun: false }));
  assert.match(text, /需要你接手 1 筆/);
  assert.match(text, /有 1 筆程式無法判斷/);
});

test('正式解鎖後要單獨列出「這次到底動了哪幾件」', () => {
  const printed = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (text) => printed.push(String(text));
  console.error = (text) => printed.push(String(text));
  try {
    printUnlockSummary([
      {
        temsis: 'T115070100001',
        status: '已解鎖',
        detail: '第 1 張紀錄表的 TEMSIS 相符；已解鎖',
        recordIndex: 0,
        caseDate: '2026/08/01 05:05:03',
        vehicle: '中壢92',
        squad: '中壢分隊',
      },
      {
        temsis: 'T115070100009',
        status: '需人工處理',
        detail: '定位不明確',
        caseDate: '2026/08/01 09:15:33',
      },
    ], { dryRun: false });
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  const text = printed.join('\n');
  assert.match(text, /實際動過的案件/);
  assert.match(text, /2026\/08\/01 05:05:03/, '清單要有案件日期時間');
  assert.match(text, /中壢92（中壢分隊）/, '清單要有車輛與分隊');
  assert.match(text, /第 1 張紀錄表/, '清單要說明是第幾張');
  // 沒動到的那筆不可以混進「動過的清單」裡。
  const list = text.slice(text.indexOf('實際動過的案件'));
  assert.doesNotMatch(list, /09:15:33/, '沒解鎖的案件不可以出現在解鎖清單中');
});

test('試跑不會印出動過的清單，並明說沒有任何案件被解鎖', () => {
  const printed = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (text) => printed.push(String(text));
  console.error = (text) => printed.push(String(text));
  try {
    printUnlockSummary([
      { temsis: 'T115070100001', status: '已定位', detail: '第 1 張相符', recordIndex: 0 },
    ], { dryRun: true });
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  const text = printed.join('\n');
  assert.doesNotMatch(text, /解鎖清單/);
  assert.match(text, /沒有任何案件被實際解鎖/);
});

test('解除線上佔用要算成功、單獨報一個數字，並列進動過的清單', () => {
  const printed = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (text) => printed.push(String(text));
  console.error = (text) => printed.push(String(text));
  try {
    printUnlockSummary([
      {
        temsis: 'T115070100021',
        status: '已解除佔用',
        detail: '紀錄表本來就沒有鎖頭，是被線上使用佔用著',
        caseDate: '2026/09/11 08:10:00',
        vehicle: '中路92',
        usageOccupiedAt: '2026/09/11 09:59:22',
      },
      {
        temsis: 'T115070100022',
        status: '無需處理',
        detail: '兩邊都沒事',
        caseDate: '2026/09/11 08:20:00',
      },
    ], { dryRun: false });
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  const text = printed.join('\n');
  assert.match(text, /解除線上佔用 1 筆/, '第二條路徑要單獨報一個數字');
  assert.match(text, /需要你接手 0 筆/, '解除佔用是成功，不可以混進「需要你接手」');
  const list = text.slice(text.indexOf('實際動過的案件'));
  assert.match(list, /解除線上佔用/, '動過的清單要列出它，並說明動的是哪一種');
  assert.match(list, /2026\/09\/11 09:59:22/, '要寫出從什麼時候被佔用著，供事後核對');
  assert.doesNotMatch(list, /08:20:00/, '沒動到的那筆不可以混進來');
});

test('試跑定位到線上佔用時不算動過，也不可以算成需要接手', () => {
  const printed = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (text) => printed.push(String(text));
  console.error = (text) => printed.push(String(text));
  try {
    printUnlockSummary([
      { temsis: 'T115070100023', status: '已定位佔用', detail: '會刪掉這一列' },
    ], { dryRun: true });
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  const text = printed.join('\n');
  assert.match(text, /定位到線上佔用 1 筆/);
  assert.match(text, /需要你接手 0 筆/, '試跑定位成功不是「有問題」');
});

test('解鎖已結案暫停開放時，定位到有鎖頭的那一張也不動手（v1.66.0）', () => {
  const outcome = { temsis: 'X', status: '已定位', detail: '第 1 張紀錄表的 TEMSIS 相符', unlockIndex: 0, recordIndex: 0 };
  assert.equal(applyClosedRecordPolicy(outcome, false), true);
  assert.equal(outcome.status, '不開放解鎖');
  assert.match(outcome.detail, /^第 1 張紀錄表的 TEMSIS 相符；.*暫停開放/);
});

test('解鎖已結案暫停開放時，被裝置佔用那條路（沒鎖頭）與其他結果都不受影響', () => {
  for (const status of ['無需處理', '需人工處理', '查無案件', '失敗']) {
    const outcome = { temsis: 'X', status, detail: '原說明' };
    assert.equal(applyClosedRecordPolicy(outcome, false), false, status);
    assert.deepEqual(outcome, { temsis: 'X', status, detail: '原說明' }, `${status} 不可以被改動`);
  }
});

test('重新開放解鎖已結案時照舊往下解鎖', () => {
  const outcome = { temsis: 'X', status: '已定位', detail: '原說明' };
  assert.equal(applyClosedRecordPolicy(outcome, true), false);
  assert.equal(outcome.status, '已定位');
});
