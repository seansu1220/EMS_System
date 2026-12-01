/**
 * 解鎖修改紀錄的測試（純函式與活頁簿組裝，不讀本機檔案、不連雲端）。
 *
 * 釘住的是使用者要的東西都在、而且不會漏件或重複（哪幾件列進哪一批見 `revisionBatch.test.mjs`）：
 *   1. 已結案的每一件在修改內容分頁至少一列
 *   2. 原內容 → 修改後：判斷得出欄位時一欄一列，判斷不出時整段照列
 *   3. 申請事由：線上工單從雲端補讀，手動解鎖、讀不到時寫明
 *   4. 編號與原表資料夾對得起來：總表第一欄點下去開的，就是複製原表的那個資料夾
 *   5. 第二階段（v1.60.0）：只列已結案；重新匯出時上次填的審核結果對得回來
 *   6. v1.61.0：審核欄接在修改內容分頁最後兩欄（同一件合併成一格、有下拉選單）；摘要有審核進度公式與各批紀錄
 *
 * 執行：npm run tool:ems:test
 */
// 期間判斷用本機時區：固定成台灣時間，換到別的時區的電腦跑也一樣。
process.env.TZ = 'Asia/Taipei';

import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  CHANGE_COLUMNS,
  buildChangeRows,
  buildRevisionReportWorkbook,
  buildSummaryRows,
  caseFilesToCopy,
  caseFolderPath,
  caseNumber,
  countKeptDecisions,
  decisionKey,
  extractDecisions,
  progressFormula,
  toChangeRows,
} from './revisionMonthly.mjs';

/** 修改內容分頁某一欄的欄號（從 1 起算）。 */
const changeColumn = (name) => CHANGE_COLUMNS.indexOf(name) + 1;
/** 修改內容分頁某一欄的欄名字母。 */
const changeLetter = (name) => String.fromCharCode(64 + changeColumn(name));

/** 造一筆追蹤項目（只填報表用得到的欄位）。 */
function entry(overrides = {}) {
  return {
    temsis: '2026101210100310380001',
    version: 1,
    remark: '救護紀錄表內容-v1',
    backupFile: 'before.pdf',
    unlockedAt: '2026-10-12T02:00:00.000Z',
    requestedAt: '2026-10-12T01:58:00.000Z',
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
  const at = (row, name) => row[CHANGE_COLUMNS.indexOf(name)];
  assert.deepEqual(rows.map((row) => row.slice(0, 2)), [['01', 'A'], ['02', 'B'], ['03', 'C']]);
  assert.deepEqual(['項次', '欄位', '原內容', '修改後內容', '改了哪裡'].map((name) => at(rows[0], name)), [1, '血壓', '120/80', '130/85', '']);
  for (const row of rows) assert.equal(row.length, CHANGE_COLUMNS.length);
  assert.equal(at(rows[1], '欄位'), '（解鎖後沒有改動任何內容）');
  assert.equal(at(rows[2], '欄位'), '（讀不到本機的紀錄表檔案，無法列出）');
  assert.deepEqual([at(rows[0], '分隊'), at(rows[0], '申請時間'), at(rows[0], '解鎖時間')], ['大湳分隊', '2026-10-12 09:58', '2026-10-12 10:00']);
  assert.deepEqual([at(rows[0], '需附佐證資料'), at(rows[0], '審核備註')], [null, null], '還沒填過就是空白');
});

test('修改內容分頁的欄位：案件欄 → 每一處修改 → 最後兩欄填審核結果', () => {
  assert.deepEqual(CHANGE_COLUMNS, [
    '編號', 'TEMSIS', '案件日期', '出勤車輛', '分隊', '申請時間', '解鎖時間', '申請事由',
    '項次', '欄位', '原內容', '修改後內容', '改了哪裡', '需附佐證資料', '審核備註',
  ]);
});

test('申請事由：線上工單從雲端補讀；手動解鎖、沒連上、讀不到都寫明', () => {
  const details = new Map([['req-1', { reason: '補登生命徵象', requestedByName: '大湳分隊' }]]);
  const closed = [
    { entry: entry({ requestId: 'req-1' }), rows: [], error: null },
    { entry: entry({ requestId: null }), rows: [], error: null },
    { entry: entry({ requestId: 'req-gone' }), rows: [], error: null },
  ];
  const reasonAt = changeColumn('申請事由') - 1;
  const reasons = buildChangeRows(closed, details).map((row) => row[reasonAt]);
  assert.deepEqual(reasons, ['補登生命徵象', '（本機手動解鎖，沒有線上申請事由）', '（雲端讀不到這張工單）']);
  assert.equal(buildChangeRows([closed[0]], null)[0][reasonAt], '（沒連上雲端，讀不到事由）');
});

test('第二階段只列已結案：分頁是摘要、已結案-修改內容；未結案只在摘要寫件數', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [entry({ state: 'waiting', temsis: 'OPEN1' }), entry({ state: 'waiting', temsis: 'OPEN2' })],
    closed: [{ entry: entry(), rows: [{ field: '血壓', before: '120/80', after: '130/85' }], error: null }],
  }, null);
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['摘要', '已結案-修改內容']);
  const summary = workbook.getWorksheet('摘要');
  const openLine = summary.getColumn(2).values.find((value) => String(value).startsWith('2 件：結案後再匯出這一批'));
  assert.ok(openLine, '摘要要寫還沒結案的件數，結案後再匯出這一批就補進來');
  assert.match(String(openLine), /第一階段/, '指到網頁第一階段');
  const allText = workbook.worksheets.flatMap((sheet) => sheet.getSheetValues().flat()).map(String).join('|');
  assert.equal(allText.includes('OPEN1'), false, '未結案的 TEMSIS 不列在這份');
});

test('摘要：依申請時間、這次新列進幾件、各批紀錄', () => {
  const closed = [
    { entry: entry({ temsis: 'A' }), rows: [], error: null },
    { entry: entry({ temsis: 'B' }), rows: [{ field: '血壓', before: '1', after: '2' }], error: null },
  ];
  const rows = new Map(buildSummaryRows(OCTOBER, [entry({ state: 'waiting' })], closed, {
    kept: 1, added: 1, batches: [{ name: '2026-09-01至2026-09-30', count: 5 }, { name: '2026-10-01至2026-10-31', count: 2 }],
  }));
  assert.match(rows.get('這一批'), /^2026-10-01 ~ 2026-10-31 申請解鎖的（依申請時間/);
  assert.equal(rows.get('已結案（這份列的）'), '2 件（有改動 1 件、沒有改動 1 件）');
  assert.equal(rows.get('這次新列進來'), '1 件（其餘 1 件之前匯出這一批時就列過了）');
  assert.match(rows.get('還沒結案（這份不列）'), /^1 件：結案後再匯出這一批/);
  assert.equal(rows.get('各批紀錄'), '2026-09-01至2026-09-30：5 件\n2026-10-01至2026-10-31：2 件（這一批）');
  assert.match(rows.get('重新匯出'), /這次保留了 1 件$/);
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

test('總表的編號是超連結，指向同一件的原表資料夾', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [entry({ state: 'waiting', temsis: 'OPEN1' })],
    closed: [
      { entry: entry({ temsis: 'DONE1' }), rows: [{ field: '血壓', before: '120/80', after: '130/85' }], error: null },
      { entry: entry({ temsis: 'DONE2' }), rows: [], error: null },
    ],
  }, null);
  const linkAt = (rowNumber) => workbook.getWorksheet('已結案-修改內容').getRow(rowNumber).getCell(1).value;
  assert.deepEqual(linkAt(3), { text: '01', hyperlink: '已結案/01_DONE1' });
  assert.deepEqual(linkAt(4), { text: '02', hyperlink: '已結案/02_DONE2' });
});

test('修改內容分頁：同一件改好幾處時，案件欄與審核欄上下合併成一格，欄位與前後內容仍一處一列', () => {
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
  const merged = ['編號', 'TEMSIS', '案件日期', '出勤車輛', '分隊', '申請時間', '解鎖時間', '申請事由', '需附佐證資料', '審核備註'];
  for (const column of merged.map(changeLetter)) {
    assert.equal(sheet.getCell(`${column}5`).master.address, `${column}4`);
    assert.equal(sheet.getCell(`${column}6`).master.address, `${column}4`);
  }
  for (const column of ['項次', '欄位', '原內容', '修改後內容', '改了哪裡'].map(changeLetter)) {
    assert.equal(sheet.getCell(`${column}5`).isMerged, false);
  }
  assert.deepEqual([4, 5, 6].map((row) => sheet.getCell(`${changeLetter('欄位')}${row}`).value), ['GCS-E', 'GCS-V', 'GCS-M']);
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

test('「改了哪裡」、申請事由、審核備註自動換行', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [],
    closed: [{
      entry: entry({ temsis: 'DONE1' }),
      rows: [{ field: '補述欄', before: '舊', after: '新', detail: '‧ 在「車禍後」後面：「左」改成「右」' }],
      error: null,
    }],
  }, null);
  const sheet = workbook.getWorksheet('已結案-修改內容');
  const detail = changeLetter('改了哪裡');
  assert.equal(sheet.getCell(`${detail}2`).value, '改了哪裡');
  assert.equal(sheet.getCell(`${detail}3`).value, '‧ 在「車禍後」後面：「左」改成「右」');
  for (const name of ['改了哪裡', '申請事由', '審核備註']) {
    assert.equal(sheet.getCell(`${changeLetter(name)}3`).alignment?.wrapText, true, name);
  }
});

test('審核欄：每一件一個下拉選單、欄名塗色、選「需附」塗淡紅、凍結表頭與前兩欄；不開篩選', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [],
    closed: [
      {
        entry: entry({ temsis: 'DONE1' }),
        rows: [{ field: '血壓', before: '120/80', after: '130/85' }, { field: '脈搏', before: '80', after: '90' }],
        error: null,
      },
      { entry: entry({ temsis: 'DONE2' }), rows: [], error: null },
    ],
  }, null);
  const sheet = workbook.getWorksheet('已結案-修改內容');
  const evidence = changeLetter('需附佐證資料');
  for (const rowNumber of [3, 5]) {
    const validation = sheet.getCell(`${evidence}${rowNumber}`).dataValidation;
    assert.equal(validation.type, 'list');
    assert.deepEqual(validation.formulae, ['"需附,不需附"']);
  }
  assert.equal(sheet.getCell(`${evidence}2`).fill.fgColor.argb, 'FFFFF2CC');
  assert.equal(sheet.getCell(`${changeLetter('審核備註')}2`).fill.fgColor.argb, 'FFFFF2CC');
  assert.deepEqual([sheet.views[0].xSplit, sheet.views[0].ySplit], [2, 2]);
  const [rule] = sheet.conditionalFormattings[0].rules;
  assert.deepEqual(rule.formulae, [`$${evidence}3="需附"`]);
  assert.equal(sheet.conditionalFormattings[0].ref, `${evidence}3:${evidence}5`);
  assert.equal(sheet.autoFilter ?? null, null, '合併過的分頁不開篩選');
});

test('摘要的審核進度是公式：數需附、不需附，其餘算還沒填', () => {
  const formula = progressFormula('M', 40, 12);
  assert.equal(formula, '"需附 "&COUNTIF(\'已結案-修改內容\'!$M$3:$M$40,"需附")&" 件、不需附 "'
    + '&COUNTIF(\'已結案-修改內容\'!$M$3:$M$40,"不需附")&" 件、還沒填 "'
    + '&(12-COUNTIF(\'已結案-修改內容\'!$M$3:$M$40,"需附")-COUNTIF(\'已結案-修改內容\'!$M$3:$M$40,"不需附"))&" 件"');
  const workbook = buildRevisionReportWorkbook(OCTOBER, {
    open: [], closed: [{ entry: entry({ temsis: 'DONE1' }), rows: [], error: null }],
  }, null);
  const summary = workbook.getWorksheet('摘要');
  const row = summary.getColumn(1).values.findIndex((value) => value === '審核進度');
  const cell = summary.getRow(row).getCell(2).value;
  assert.match(cell.formula, /COUNTIF/);
  assert.equal(cell.result, '需附 0 件、不需附 0 件、還沒填 1 件');
});

test('沒有已結案的件數時也產得出來（不加條件格式；審核進度寫明）', () => {
  const workbook = buildRevisionReportWorkbook(OCTOBER, { open: [entry({ state: 'waiting' })], closed: [] }, null);
  const sheet = workbook.getWorksheet('已結案-修改內容');
  assert.equal(sheet.conditionalFormattings.length, 0);
  const summary = new Map(workbook.getWorksheet('摘要').getSheetValues().slice(3).map((values) => [values[1], values[2]]));
  assert.equal(summary.get('審核進度'), '這一批沒有要審的案件');
});

test('重新匯出：上次填的審核結果依 TEMSIS＋解鎖時間對回來；合併的儲存格、同一件解鎖兩次也對得上', async () => {
  const first = entry({ temsis: 'DONE1', unlockedAt: '2026-10-05T02:00:00.000Z' });
  const againFirst = entry({ temsis: 'DONE1', unlockedAt: '2026-10-20T02:00:00.000Z' });
  const second = entry({ temsis: 'DONE2', unlockedAt: '2026-10-10T02:00:00.000Z' });
  const twoChanges = [{ field: '血壓', before: '1', after: '2' }, { field: '脈搏', before: '3', after: '4' }];
  const closed = [
    { entry: first, rows: twoChanges, error: null },
    { entry: second, rows: [], error: null },
    { entry: againFirst, rows: twoChanges, error: null },
  ];
  const previous = buildRevisionReportWorkbook(OCTOBER, { open: [], closed }, null);

  // 使用者在 Excel 裡填了兩件（合併格的第一格）：第 3～4 列是 DONE1 第一次、第 6～7 列是 DONE1 第二次。
  const sheet = previous.getWorksheet('已結案-修改內容');
  const [evidence, note] = [changeLetter('需附佐證資料'), changeLetter('審核備註')];
  sheet.getCell(`${evidence}3`).value = '需附';
  sheet.getCell(`${note}3`).value = '改了到院時間，請附派遣紀錄';
  sheet.getCell(`${evidence}6`).value = '不需附';

  // 存檔再讀回（走一趟真的 xlsx 格式，確認合併過的也讀得回來）。
  const reloaded = new ExcelJS.Workbook();
  await reloaded.xlsx.load(await previous.xlsx.writeBuffer());
  const decisions = extractDecisions(reloaded);
  assert.equal(decisions.size, 2);
  assert.deepEqual(decisions.get(decisionKey('DONE1', '2026-10-05 10:00')), { evidence: '需附', note: '改了到院時間，請附派遣紀錄' });
  assert.deepEqual(decisions.get(decisionKey('DONE1', '2026-10-20 10:00')), { evidence: '不需附', note: '' });

  // 後來又多結案一件（DONE3），重新匯出：舊的兩件保留、新的一件空白。
  const later = [...closed, { entry: entry({ temsis: 'DONE3', unlockedAt: '2026-10-25T02:00:00.000Z' }), rows: [], error: null }];
  const rows = buildChangeRows(later, null, decisions);
  const pick = (row) => [row[1], row[changeColumn('需附佐證資料') - 1], row[changeColumn('審核備註') - 1]];
  assert.deepEqual(rows.map(pick), [
    ['DONE1', '需附', '改了到院時間，請附派遣紀錄'],
    ['DONE1', '需附', '改了到院時間，請附派遣紀錄'],
    ['DONE2', null, null],
    ['DONE1', '不需附', null],
    ['DONE1', '不需附', null],
    ['DONE3', null, null],
  ]);
  assert.equal(countKeptDecisions(later, decisions), 2);
});

test('v1.60.0 的總表（填在另一頁「佐證審核」）也讀得回來', () => {
  const old = new ExcelJS.Workbook();
  const sheet = old.addWorksheet('佐證審核');
  sheet.addRow(['大標']);
  sheet.addRow(['編號', 'TEMSIS', '需附佐證資料', '審核備註', '解鎖時間']);
  sheet.addRow(['01', 'DONE1', '需附', '', '2026-10-05 10:00']);
  sheet.addRow(['02', 'DONE2', '', '', '2026-10-06 10:00']);
  old.addWorksheet('已結案-修改內容').addRow(['沒有審核欄的舊版修改內容']);
  const decisions = extractDecisions(old);
  assert.equal(decisions.size, 1);
  assert.deepEqual(decisions.get(decisionKey('DONE1', '2026-10-05 10:00')), { evidence: '需附', note: '' });
});

test('更舊的總表（沒有審核欄）讀回來是空的，不會出錯', () => {
  const old = new ExcelJS.Workbook();
  old.addWorksheet('已結案-申請事由').addRow(['舊版']);
  assert.equal(extractDecisions(old).size, 0);
});
