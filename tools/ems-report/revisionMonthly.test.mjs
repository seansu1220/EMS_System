/**
 * 解鎖修改紀錄的測試（純函式與活頁簿組裝，不讀本機檔案、不連雲端）。
 *
 * 釘住的是使用者要的三樣東西都在、而且不會漏件或重複：
 *   1. 期間依解鎖時間（本機時區）判斷，起訖日都含；結案前又解鎖的舊版不列
 *   2. 未結案、已結案分得對；已結案的每一件在修改內容分頁至少一列
 *   3. 原內容 → 修改後：判斷得出欄位時一欄一列，判斷不出時整段照列
 *   4. 申請事由：線上工單從雲端補讀，手動解鎖、讀不到時寫明
 *   5. 編號與原表資料夾對得起來：總表第一欄點下去開的，就是複製原表的那個資料夾
 *   6. 第二階段（v1.60.0）：只列已結案；佐證審核分頁有下拉選單，重新匯出時上次填的審核結果對得回來
 *
 * 執行：npm run tool:ems:test
 */
// 期間判斷用本機時區：固定成台灣時間，換到別的時區的電腦跑也一樣。
process.env.TZ = 'Asia/Taipei';

import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  REVIEW_COLUMNS,
  buildChangeRows,
  buildReviewRows,
  buildRevisionReportWorkbook,
  caseFilesToCopy,
  caseFolderPath,
  caseNumber,
  changedFieldsText,
  classifyEntries,
  countKeptDecisions,
  decisionKey,
  extractDecisions,
  selectEntriesInRange,
  toChangeRows,
} from './revisionMonthly.mjs';

/** 佐證審核分頁某一欄的欄號（從 1 起算）。 */
const reviewColumn = (name) => REVIEW_COLUMNS.indexOf(name) + 1;

/** 造一筆追蹤項目（只填報表用得到的欄位）。 */
function entry(overrides = {}) {
  return {
    temsis: '2026101210100310380001',
    version: 1,
    remark: '救護紀錄表內容-v1',
    backupFile: 'before.pdf',
    unlockedAt: '2026-10-12T02:00:00.000Z',
    requestId: 'req-1',
    caseDate: '2026-10-12',
    vehicle: '大湳91',
    squad: '大湳分隊',
    state: 'compared',
    lastCheckedAt: '2026-10-13T02:00:00.000Z',
    lastStatus: '已結案',
    comparedAt: '2026-10-13T02:00:00.000Z',
    closedFile: 'after.pdf',
    reportFile: 'report.txt',
    changeCount: 1,
    cloudItems: [],
    cloudSynced: true,
    failCount: 0,
    lastError: null,
    ...overrides,
  };
}

const OCTOBER = { start: '2026-10-01', end: '2026-10-31' };

test('期間依解鎖時間（台灣時間）判斷，起訖日都含', () => {
  const entries = [
    entry({ temsis: 'A', unlockedAt: '2026-09-30T16:30:00.000Z' }), // 台灣 10/1 00:30 → 算
    entry({ temsis: 'B', unlockedAt: '2026-10-31T15:59:00.000Z' }), // 台灣 10/31 23:59 → 算
    entry({ temsis: 'C', unlockedAt: '2026-10-31T16:00:00.000Z' }), // 台灣 11/1 00:00 → 不算
    entry({ temsis: 'D', unlockedAt: '2026-09-30T15:59:00.000Z' }), // 台灣 9/30 23:59 → 不算
  ];
  assert.deepEqual(selectEntriesInRange(entries, OCTOBER).map((item) => item.temsis), ['A', 'B']);
});

test('結案前又解鎖一次的舊版不列，免得同一件出現兩次', () => {
  const entries = [entry({ version: 1, state: 'superseded' }), entry({ version: 2, state: 'waiting' })];
  assert.deepEqual(selectEntriesInRange(entries, OCTOBER).map((item) => item.version), [2]);
});

test('等結案中算未結案；比對完成算已結案', () => {
  const { open, closed } = classifyEntries([
    entry({ temsis: 'A', state: 'waiting' }),
    entry({ temsis: 'B', state: 'compared' }),
    entry({ temsis: 'C', state: 'gaveUp' }),
  ]);
  assert.deepEqual(open.map((item) => item.temsis), ['A', 'C']);
  assert.deepEqual(closed.map((item) => item.temsis), ['B']);
});

test('判斷得出欄位時一個欄位一列，原內容與修改後都是完整內容（含姓名）', () => {
  const rows = toChangeRows({
    kind: 'value',
    before: ['王小明', 'A123456789'],
    after: ['王曉明', 'A123456780'],
    fields: ['傷病患姓名', '身分證字號'],
    fieldSource: 'inline',
    segments: [
      { label: '傷病患姓名', before: '王小明', after: '王曉明' },
      { label: '身分證字號', before: 'A123456789', after: 'A123456780' },
    ],
    option: null,
  }, 2000);
  assert.deepEqual(rows, [
    { field: '傷病患姓名', before: '王小明', after: '王曉明', detail: '' },
    { field: '身分證字號', before: 'A123456789', after: 'A123456780', detail: '' },
  ]);
});

test('判斷不出欄位時整段照列，欄位寫明', () => {
  const [row] = toChangeRows({
    kind: 'value', before: ['舊的'], after: ['新的'], fields: [], fieldSource: 'unknown', segments: [], option: null,
  }, 2000);
  assert.deepEqual(row, { field: '未能判斷欄位', before: '舊的', after: '新的', detail: '' });
});

test('勾選框寫出是哪一項；看不出勾沒勾時照原文、空白寫「（空白）」', () => {
  const [row] = toChangeRows({
    kind: 'checkbox', before: ['□'], after: [], fields: [], fieldSource: 'unknown', segments: [], option: '意識不清',
  }, 2000);
  assert.deepEqual(row, { field: '更動勾選「意識不清」', before: '□', after: '（空白）', detail: '' });
});

test('太長的內容會截斷', () => {
  const [row] = toChangeRows({
    kind: 'value', before: ['一'.repeat(50)], after: ['二'], fields: ['備註'], fieldSource: 'nearby', segments: [], option: null,
  }, 10);
  assert.equal(row.field, '備註（附近）');
  assert.equal(row.before, `${'一'.repeat(10)}…（後面省略）`);
});

test('每一件已結案在修改內容分頁至少一列：沒改動、讀不到檔案都寫明', () => {
  const rows = buildChangeRows([
    { entry: entry({ temsis: 'A' }), rows: [{ field: '血壓', before: '120/80', after: '130/85' }], error: null },
    { entry: entry({ temsis: 'B' }), rows: [], error: null },
    { entry: entry({ temsis: 'C' }), rows: null, error: '找不到 after.pdf' },
  ]);
  assert.deepEqual(rows.map((row) => row.slice(0, 2)), [['01', 'A'], ['02', 'B'], ['03', 'C']]);
  assert.deepEqual(rows[0].slice(4), [1, '血壓', '120/80', '130/85', '']);
  assert.equal(rows[0].length, 9);
  assert.equal(rows[1].length, 9);
  assert.equal(rows[2].length, 9);
  assert.equal(rows[1][5], '（解鎖後沒有改動任何內容）');
  assert.equal(rows[2][5], '（讀不到本機的紀錄表檔案，無法列出）');
});

test('申請事由：線上工單從雲端補讀；手動解鎖、沒連上、讀不到都寫明', () => {
  const details = new Map([['req-1', { reason: '補登生命徵象', requestedByName: '大湳分隊' }]]);
  const closed = [
    { entry: entry({ requestId: 'req-1' }), rows: [], error: null },
    { entry: entry({ requestId: null }), rows: [], error: null },
    { entry: entry({ requestId: 'req-gone' }), rows: [], error: null },
  ];
  const reasonAt = reviewColumn('申請事由') - 1;
  const reasons = buildReviewRows(closed, details).map((row) => row[reasonAt]);
  assert.deepEqual(reasons, ['補登生命徵象', '（本機手動解鎖，沒有線上申請事由）', '（雲端讀不到這張工單）']);
  assert.equal(buildReviewRows([closed[0]], null)[0][reasonAt], '（沒連上雲端，讀不到事由）');
});

test('第二階段只列已結案：分頁是摘要、佐證審核、已結案-修改內容；未結案只在摘要寫件數', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [entry({ state: 'waiting', temsis: 'OPEN1' }), entry({ state: 'waiting', temsis: 'OPEN2' })],
    closed: [{ entry: entry(), rows: [{ field: '血壓', before: '120/80', after: '130/85' }], error: null }],
  }, null);
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['摘要', '佐證審核', '已結案-修改內容']);
  const summary = workbook.getWorksheet('摘要');
  const openLine = summary.getColumn(2).values.find((value) => String(value).startsWith('2 件：清單請到網頁'));
  assert.ok(openLine, '摘要要寫未結案件數，並指到網頁第一階段');
  const allText = workbook.worksheets.flatMap((sheet) => sheet.getSheetValues().flat()).map(String).join('|');
  assert.equal(allText.includes('OPEN1'), false, '未結案的 TEMSIS 不列在這份');
});

test('編號補零到至少 2 位，件數破百補到 3 位；資料夾名稱是「編號_TEMSIS」', () => {
  assert.equal(caseNumber(0, 5), '01');
  assert.equal(caseNumber(9, 120), '010');
  assert.equal(caseFolderPath('已結案', '03', '2026-1012 10100'), '已結案/03_2026101210100');
});

test('要複製的原表：解鎖前、結案後與差異說明，沒有的檔不列', () => {
  const closedEntry = entry({ backupFile: 'x/before.pdf', closedFile: 'x/after.pdf', reportFile: null });
  assert.deepEqual(caseFilesToCopy(closedEntry), [
    { source: 'x/before.pdf', name: '解鎖前.pdf' },
    { source: 'x/after.pdf', name: '結案後.pdf' },
  ]);
});

test('總表各分頁的編號是超連結，指向同一件的原表資料夾', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [entry({ state: 'waiting', temsis: 'OPEN1' })],
    closed: [
      { entry: entry({ temsis: 'DONE1' }), rows: [{ field: '血壓', before: '120/80', after: '130/85' }], error: null },
      { entry: entry({ temsis: 'DONE2' }), rows: [], error: null },
    ],
  }, null);
  const linkAt = (sheetName, rowNumber) => workbook.getWorksheet(sheetName).getRow(rowNumber).getCell(1).value;
  assert.deepEqual(linkAt('佐證審核', 4), { text: '02', hyperlink: '已結案/02_DONE2' });
  assert.deepEqual(linkAt('已結案-修改內容', 3), { text: '01', hyperlink: '已結案/01_DONE1' });
});

test('修改內容分頁：同一件改好幾處時，編號～出勤車輛上下合併成一格，欄位與前後內容仍一處一列', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [],
    closed: [
      { entry: entry({ temsis: 'DONE1' }), rows: [], error: null },
      {
        entry: entry({ temsis: 'DONE2' }),
        rows: [
          { field: 'GCS-E', before: '4', after: '1' },
          { field: 'GCS-V', before: '5', after: '1' },
          { field: 'GCS-M', before: '6', after: '1' },
        ],
        error: null,
      },
    ],
  }, null);
  const sheet = workbook.getWorksheet('已結案-修改內容');
  assert.equal(sheet.getCell('A3').isMerged, false);
  for (const column of ['A', 'B', 'C', 'D']) {
    assert.equal(sheet.getCell(`${column}5`).master.address, `${column}4`);
    assert.equal(sheet.getCell(`${column}6`).master.address, `${column}4`);
  }
  assert.equal(sheet.getCell('E5').isMerged, false);
  assert.deepEqual([4, 5, 6].map((row) => sheet.getCell(`F${row}`).value), ['GCS-E', 'GCS-V', 'GCS-M']);
  assert.deepEqual(sheet.getCell('A4').value, { text: '02', hyperlink: '已結案/02_DONE2' });
});

test('生命徵象的勾選寫出時間點與欄位', () => {
  const [row] = toChangeRows({
    kind: 'checkbox', before: ['■'], after: ['□'], fields: ['生命徵象（送醫途中）意識狀況'],
    fieldSource: 'inline', segments: [], option: '清', checkAction: 'unchecked', checkedBefore: true, checkedAfter: false,
  }, 2000);
  assert.deepEqual(row, { field: '生命徵象（送醫途中）意識狀況：取消勾選「清」', before: '已勾選', after: '未勾選', detail: '' });
});

test('補述這類長文字只改一兩處：「改了哪裡」一處一行；原內容被截斷，後面改的地方照樣列得出', () => {
  const unchanged = '患者自述騎機車自摔，'.repeat(10);
  const [row] = toChangeRows({
    kind: 'value',
    before: [`${unchanged}左膝擦傷約3公分`],
    after: [`${unchanged}右膝擦傷約12公分`],
    fields: ['補述欄'],
    fieldSource: 'inline',
    segments: [{ label: '補述欄', before: `${unchanged}左膝擦傷約3公分`, after: `${unchanged}右膝擦傷約12公分` }],
    option: null,
  }, 60);
  assert.equal(row.before, `${unchanged.slice(0, 60)}…（後面省略）`);
  assert.equal(row.detail, ['‧ 在「騎機車自摔，」後面：「左」改成「右」', '‧ 在「膝擦傷約」後面：「3」改成「12」'].join('\n'));
});

test('判斷不出欄位的長文字也寫「改了哪裡」；整段重寫寫一句', () => {
  const [edited] = toChangeRows({
    kind: 'value', before: ['到院前已給予氧氣面罩', '10L/min 並保暖'], after: ['到院前已給予氧氣面罩', '15L/min 並保暖'],
    fields: [], fieldSource: 'unknown', segments: [], option: null,
  }, 2000);
  assert.equal(edited.detail, '‧ 在「給予氧氣面罩」後面：「10L」改成「15L」');
  const [rewritten] = toChangeRows({
    kind: 'value', before: ['家屬代訴患者今日早上起床後即無法言語'], after: ['119 派遣後抵達現場發現患者倒臥在浴室地板'],
    fields: ['補述欄'], fieldSource: 'nearby', segments: [], option: null,
  }, 2000);
  assert.equal(rewritten.detail, '整段改寫，請直接對照前後兩段內容');
});

test('修改內容分頁最後一欄是「改了哪裡」，自動換行', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [],
    closed: [{
      entry: entry({ temsis: 'DONE1' }),
      rows: [{ field: '補述欄', before: '舊', after: '新', detail: '‧ 在「車禍後」後面：「左」改成「右」' }],
      error: null,
    }],
  }, null);
  const sheet = workbook.getWorksheet('已結案-修改內容');
  assert.equal(sheet.getCell('I2').value, '改了哪裡');
  assert.equal(sheet.getCell('I3').value, '‧ 在「車禍後」後面：「左」改成「右」');
  assert.equal(sheet.getColumn(9).alignment?.wrapText, true);
});

test('修改的欄位：一行一個、重複的只列一次；沒改動、讀不到檔案寫明', () => {
  const rows = [
    { field: 'GCS-E', before: '4', after: '1' },
    { field: '補述欄', before: '舊', after: '新' },
    { field: 'GCS-E', before: '3', after: '2' },
  ];
  assert.equal(changedFieldsText(rows, 2000), 'GCS-E\n補述欄');
  assert.equal(changedFieldsText([], 2000), '（解鎖後沒有改動任何內容）');
  assert.match(changedFieldsText(null, 2000), /讀不到本機紀錄表/);
});

test('佐證審核分頁：需附佐證資料有下拉選單、要填的欄名塗色、可篩選、凍結表頭', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [],
    closed: [
      { entry: entry({ temsis: 'DONE1' }), rows: [{ field: '血壓', before: '120/80', after: '130/85' }], error: null },
      { entry: entry({ temsis: 'DONE2' }), rows: [], error: null },
    ],
  }, null);
  const sheet = workbook.getWorksheet('佐證審核');
  const evidence = reviewColumn('需附佐證資料');
  assert.deepEqual(sheet.getRow(2).values.slice(1), REVIEW_COLUMNS);
  for (const rowNumber of [3, 4]) {
    const validation = sheet.getRow(rowNumber).getCell(evidence).dataValidation;
    assert.equal(validation.type, 'list');
    assert.deepEqual(validation.formulae, ['"需附,不需附"']);
  }
  assert.equal(sheet.getRow(2).getCell(evidence).fill.fgColor.argb, 'FFFFF2CC');
  assert.equal(sheet.getRow(2).getCell(reviewColumn('審核備註')).fill.fgColor.argb, 'FFFFF2CC');
  assert.deepEqual(sheet.autoFilter, { from: { row: 2, column: 1 }, to: { row: 2, column: REVIEW_COLUMNS.length } });
  assert.equal(sheet.views[0].ySplit, 2);
  const [rule] = sheet.conditionalFormattings[0].rules;
  const letter = sheet.getColumn(evidence).letter;
  assert.deepEqual(rule.formulae, [`$${letter}3="需附"`]);
  assert.equal(sheet.getCell(`${letter}3`).value, null, '還沒填過就是空白');
});

test('沒有已結案的件數時也產得出來（不加條件格式、不開篩選）', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, { open: [entry({ state: 'waiting' })], closed: [] }, null);
  const sheet = workbook.getWorksheet('佐證審核');
  assert.equal(sheet.conditionalFormattings.length, 0);
  assert.equal(sheet.autoFilter ?? null, null);
});

test('重新匯出：上次填的審核結果依 TEMSIS＋解鎖時間對回來；排序過、同一件解鎖兩次也對得上', async () => {
  const first = entry({ temsis: 'DONE1', unlockedAt: '2026-10-05T02:00:00.000Z' });
  const againFirst = entry({ temsis: 'DONE1', unlockedAt: '2026-10-20T02:00:00.000Z' });
  const second = entry({ temsis: 'DONE2', unlockedAt: '2026-10-10T02:00:00.000Z' });
  const closed = [first, second, againFirst].map((item) => ({ entry: item, rows: [], error: null }));
  const previous = buildRevisionReportWorkbook(OCTOBER, { open: [], closed }, null);

  // 使用者在 Excel 裡填了兩件，然後把列的順序整個倒過來再存檔（模擬排序過）。
  const sheet = previous.getWorksheet('佐證審核');
  const evidence = reviewColumn('需附佐證資料');
  const note = reviewColumn('審核備註');
  sheet.getRow(3).getCell(evidence).value = '需附';
  sheet.getRow(3).getCell(note).value = '改了到院時間，請附派遣紀錄';
  sheet.getRow(5).getCell(evidence).value = '不需附';
  const dataRows = [3, 4, 5].map((rowNumber) => sheet.getRow(rowNumber).values.slice(1));
  dataRows.reverse().forEach((values, index) => { sheet.getRow(3 + index).values = values; });

  // 存檔再讀回（走一趟真的 xlsx 格式，確認讀得回來）。
  const reloaded = new ExcelJS.Workbook();
  await reloaded.xlsx.load(await previous.xlsx.writeBuffer());
  const decisions = extractDecisions(reloaded);
  assert.equal(decisions.size, 2);
  assert.deepEqual(decisions.get(decisionKey('DONE1', '2026-10-05 10:00')), { evidence: '需附', note: '改了到院時間，請附派遣紀錄' });
  assert.deepEqual(decisions.get(decisionKey('DONE1', '2026-10-20 10:00')), { evidence: '不需附', note: '' });

  // 後來又多結案一件（DONE3），重新匯出：舊的兩件保留、新的一件空白。
  const later = [...closed, { entry: entry({ temsis: 'DONE3', unlockedAt: '2026-10-25T02:00:00.000Z' }), rows: [], error: null }];
  const rows = buildReviewRows(later, null, decisions);
  const pick = (row) => [row[1], row[evidence - 1], row[note - 1]];
  assert.deepEqual(rows.map(pick), [
    ['DONE1', '需附', '改了到院時間，請附派遣紀錄'],
    ['DONE2', null, null],
    ['DONE1', '不需附', null],
    ['DONE3', null, null],
  ]);
  assert.equal(countKeptDecisions(later, decisions), 2);
});

test('舊版總表（沒有佐證審核分頁）讀回來是空的，不會出錯', () => {
  const old = new ExcelJS.Workbook();
  old.addWorksheet('已結案-申請事由').addRow(['舊版']);
  assert.equal(extractDecisions(old).size, 0);
});
