/**
 * 執行報告的測試。寫進暫存目錄再讀回來檢查內容，不動使用者的 out/。
 *
 * 釘住的是使用者 2026-08-10 的要求：簡短、有排版、
 * 而且**「要你確認的事」要講得出「發生什麼事 → 你要做什麼」**，不是丟一個數字。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeRunSummary } from './ekgSummary.mjs';
import { PATHS } from './config.mjs';
import { VERDICT } from './ekgVerify.mjs';

const MONTH = { start: '2026-07-01', end: '2026-07-31', label: '2026-07' };

const BASE = {
  monthRange: MONTH,
  denominatorCounts: new Map([['平鎮分隊', 10], ['龍岡分隊', 11]]),
  numeratorCounts: new Map([['平鎮分隊', 8], ['龍岡分隊', 10]]),
  sourceCounts: { ekgChecked: 242, twelveLead: 284, union: 20 },
  outcomes: [],
  appeals: null,
  files: ['2026-07-心電圖到院前傳輸率.xlsx（正式報表）'],
};

/**
 * 產報告時把 stdout 靜音（比照 `loggerLive.test.mjs`）。
 *
 * ⚠ 不靜音的話 `node --test` 會間歇性整個測試檔失敗，錯誤是
 * `Unable to deserialize cloned data` ——測試 runner 用子行程的 stdout 傳結果，
 * 我們 logger 印出來的東西會把那個通道弄亂。症狀是測試總數每次都不一樣。
 */
async function quietly(run) {
  const originalLog = console.log;
  console.log = () => {};
  try {
    return await run();
  } finally {
    console.log = originalLog;
  }
}

/** 寫一份報告並讀回內容，順便清掉檔案。 */
async function render(overrides = {}) {
  const filePath = await quietly(() => writeRunSummary({ ...BASE, ...overrides }));
  const text = await fs.readFile(filePath, 'utf8');
  await fs.rm(filePath, { force: true });
  return text;
}

test('報告落在 out/internal/，不是要發給分隊的 out/report/', async () => {
  const filePath = await quietly(() => writeRunSummary(BASE));
  assert.equal(path.dirname(filePath), PATHS.internalDir);
  assert.match(path.basename(filePath), /^2026-07-心電圖執行報告\.md$/);
  await fs.rm(filePath, { force: true });
});

test('先講結論數字：分母、分子、傳輸率', async () => {
  const text = await render();
  assert.match(text, /\| 分母（EKG或12導程） \| \*\*21\*\* \|/);
  assert.match(text, /\| 分子（到院前傳出） \| \*\*18\*\* \|/);
  assert.match(text, /85\.7%/);
});

test('分母比原始聯集多時，要講清楚多的是申訴補的', async () => {
  const text = await render();
  assert.match(text, /申訴另補 1 件/);
});

test('沒事要確認時就直接寫沒有，不留一個空標題', async () => {
  const text = await render();
  assert.match(text, /## 要你確認的事\n\n沒有。這次全部都處理完了。/);
});

test('判定不出來的要寫成「怎麼了 → 你要做什麼」，並逐件列出', async () => {
  const text = await render({
    outcomes: [{
      temsis: '2026070510100322073401', squad: '大竹分隊', verdict: VERDICT.unknown,
      reason: '以 TEMSIS 查不到案件', caseDate: '2026/07/05 22:07:34', arrival: null, upload: null,
    }],
  });
  // 2026-10-10 起：待確認事項只講一條，而且以**人工判定清單的件數**為主
  //   ——使用者原本看到「3 件判定不出來」與「7 個檔案讀不出內容」兩條，
  //   兩個數字都對不上他要開的那份清單（實際是 5 件）。
  assert.match(text, /\*\*有 1 件案子要你看\*\*/);
  assert.match(text, /1 件是程式判定不出來/);
  // 2026-09-21 起改走人工判定清單：使用者看完在「你的判定」欄填，再跑一次就重算。
  // 這一句非有不可——只講「有幾件判不出來」而不講「你要做什麼」，使用者就卡在那裡。
  assert.match(text, /心電圖-人工判定/);
  assert.match(text, /你的判定/);
  // 逐件明細那一段，TEMSIS 只寫末 4 碼。
  assert.match(text, /## 判定不出來的案件/);
  assert.match(text, /大竹分隊 \| 2026\/07\/05 22:07:34 \| \*+3401/);
  assert.ok(!text.includes('2026070510100322073401'), '摘要不寫完整 TEMSIS');
});

test('填過人工判定或分隊有申訴的，不再列成待辦，逐件明細寫出最後算不算', async () => {
  // 2026-12-02 加。2026-11 實跑：使用者三件都填完了、其中一件分隊還有申訴，
  // 報告卻寫「有 2 件案子要你看……目前都不計入分子」。
  const unknown = (temsis, extra = {}) => ({
    temsis, squad: '八德分隊', verdict: VERDICT.unknown, reason: '判不出來',
    caseDate: '2026/07/05 22:07:34', arrival: null, upload: null, ...extra,
  });
  const text = await render({
    outcomes: [
      unknown('2026070510100322070001', { manual: { decision: '算', note: '' } }),
      unknown('2026070510100322070002', { squad: '青埔分隊', manual: { decision: '不算', note: '' } }),
    ],
    appeals: {
      numerator: new Map([['青埔分隊', 1]]),
      denominator: new Map(),
      missingProcedure: new Map(),
      results: [{
        appeal: { squad: '青埔分隊', caseDate: '2026/07/05', temsis: '2026070510100322070002' },
        outcome: '補進分子',
        matchedBy: 'TEMSIS',
        squad: '青埔分隊',
        caseTemsis: '2026070510100322070002',
        reason: '原本沒有 12 導程可查核，依申訴改列為到院前傳出',
      }],
      skipped: { example: 1, outOfRange: 0, noDate: [] },
    },
  });
  assert.doesNotMatch(text, /件案子要你看/, '兩件都處理完了，不該再叫他看');
  assert.match(text, /\*\*但「不算」的其中 1 件分隊有提報申訴，依「申訴優先」仍算進分子\*\*/);
  assert.match(text, /\*+0001 \| 判不出來 \| 你填「算」，已計入 \|/);
  assert.match(text, /\*+0002 \| 判不出來 \| 分隊有申訴，已依申訴計入 \|/);
});

test('三項調整都要列出來，少列清冊會讓人以為程式沒處理', async () => {
  const text = await render({
    appeals: {
      numerator: new Map([['龍岡分隊', 1]]),
      denominator: new Map([['龍岡分隊', 1]]),
      missingProcedure: new Map([['龍岡分隊', 1]]),
      results: [{
        appeal: { squad: '龍岡分隊', caseDate: '2026/07/06 8:37:13', temsis: '2026070610100308371301' },
        outcome: '新增案件',
        matchedBy: '',
        reason: '不在本次兩份查詢結果裡',
      }],
      skipped: { example: 1, outOfRange: 0, noDate: [] },
    },
  });
  assert.match(text, /\| 分子 \| 龍岡分隊 1 件 \|/);
  assert.match(text, /\| 分母（不在兩份查詢結果裡的案件） \| 龍岡分隊 1 件 \|/);
  assert.match(text, /\| 有處置未勾選清冊 \| 龍岡分隊 1 件 \|/);
});

test('申訴表填錯的地方要指出是第幾列', async () => {
  const text = await render({
    appeals: {
      numerator: new Map([['平鎮分隊', 1]]),
      denominator: new Map(),
      missingProcedure: new Map(),
      results: [{
        appeal: { squad: '平鎮分隊', caseDate: '2026/7/20 20:20', temsis: '2026072010100320182701' },
        outcome: '補進分子',
        matchedBy: 'TEMSIS',
        reason: '依申訴改列為到院前傳出',
      }],
      skipped: { example: 1, outOfRange: 21, noDate: ['30'] },
    },
  });
  // 2026-10-09 起：填不完整的列**視為沒有提報**，不再列進「要你確認的事」
  //   （那張表是累積的，同樣幾列每個月都會再被唸一次）。
  //   但列號仍要留在申訴那一段備查——分隊來問「我明明填了」時要答得出來。
  const [, afterTodo] = text.split('## 要你確認的事');
  const todoSection = afterTodo.split(/^## /m)[0];
  assert.doesNotMatch(todoSection, /第 30 列/, '填不完整的列不該出現在待辦裡');
  assert.match(text, /視為沒有提報/);
  assert.match(text, /第 30 列/, '但列號仍要留在報告裡備查');
  assert.match(text, /\| 平鎮分隊 \| 2026\/7\/20 20:20 \| \*+2701 \| 補進分子 \| TEMSIS \|/);
});

test('沒有申訴表時要講明，不要讓人以為漏跑了', async () => {
  const text = await render({ appeals: null });
  assert.match(text, /這次沒有讀申訴表/);
});

test('報告本身要提醒不能發給分隊', async () => {
  const text = await render();
  assert.match(text, /不要發給分隊/);
});

test('排除的 OHCA 案件要在報告上交代清楚，不可以默默少掉', () => {
  return render({
    excluded: {
      cases: [
        { temsis: '2026071210100315383901', squad: '三民分隊', caseDate: '2026/07/12 15:38:39', from: '有12導程' },
        { temsis: '2026071010100321472201', squad: '龜山分隊', caseDate: '2026/07/10 21:47:22', from: '有勾EKG檢查、有12導程' },
      ],
      countsBySquad: new Map([['三民分隊', 1], ['龜山分隊', 1]]),
    },
  }).then((text) => {
    assert.match(text, /## 已排除的案件（處置勾了 CPR ＝ OHCA）/);
    assert.match(text, /共 2 件，\*\*分母與分子都不計入\*\*/);
    assert.match(text, /三民分隊 1 件、龜山分隊 1 件/);
    // 結論那一段也要提一句，免得只看數字的人以為分母算錯了。
    assert.match(text, /以上已排除 2 件 OHCA/);
    // TEMSIS 只寫末 4 碼（與這份報告其餘部分同一個標準）。
    assert.ok(!text.includes('2026071210100315383901'), '摘要不寫完整 TEMSIS');
    assert.match(text, /\*+3901/);
  });
});

test('沒有排除的案件時，不要留一個空的排除段落', () => {
  return Promise.all([
    render({ excluded: { cases: [], countsBySquad: new Map() } }),
    render({}),
  ]).then(([empty, missing]) => {
    assert.ok(!empty.includes('已排除的案件'), '一件都沒有就整段不寫');
    assert.ok(!missing.includes('已排除的案件'), '沒傳這個欄位也不該出現');
    assert.ok(!empty.includes('以上已排除'), '結論那一句也不該出現');
  });
});
