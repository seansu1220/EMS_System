/**
 * 數據紀錄純邏輯的測試（內容解讀、貼上解析、統計）。執行：npm run test:dataset
 * src 底下是 TypeScript、匯入不寫副檔名，先用 esbuild（vite 內含）打包成一份再測。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundled = await build({
  stdin: {
    contents: ['datasetValue', 'datasetPaste', 'datasetStats', 'datasetReport', 'datasetSource', 'datasetSummary', 'tenderLogic'].map((name) => `export * from './src/lib/${name}';`).join('\n')
      + "\nexport * from './src/config/datasets';",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'esm',
  define: { __APP_VERSION__: '"test"', __BUILD_TIME__: '""' },
});
const lib = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);

const rateFields = lib.DATASET_TEMPLATES.find((each) => each.id === 'monthly-rate').fields;
const squadFields = lib.DATASET_TEMPLATES.find((each) => each.id === 'squad-monthly').fields;
const recordsOf = (list) => list.map((values, index) => ({ id: `r${index}`, values, sources: {}, history: {}, rowOrder: index, createdAt: '2026-01-01' }));
const config = (changes) => ({ measure: 'count', aggregation: 'sum', groupBy: 'month', timeUnit: 'month', splitBy: null, ...changes });

test('月份與日期接受民國、西元各種寫法，不合理的不收', () => {
  for (const text of ['115/3', '115年3月', '民國115年3月', '2026-03', '１１５／３', '11503']) {
    assert.equal(lib.parseMonthText(text), '2026-03', text);
  }
  for (const text of ['115/3/1', '115.3.1', '115年3月1日', '2026/3/1', '1150301', '2026/3/1 00:00']) {
    assert.equal(lib.parseDateText(text), '2026-03-01', text);
  }
  assert.equal(lib.parseMonthText('115/13'), null);
  assert.equal(lib.parseMonthText('3/15'), null);
  assert.equal(lib.parseDateText('115/2/30'), null);
  assert.equal(lib.parseDateText('2026/3/1 14:30'), null, '有時刻的不可默默丟掉時間');
});

test('數字接受千分位、百分比、單位；約 30 這種照原文保留', () => {
  assert.equal(lib.parseNumberText('1,234.5'), 1234.5);
  assert.equal(lib.parseNumberText('85.3%'), 85.3);
  assert.equal(lib.parseNumberText('12 件', '件'), 12);
  assert.equal(lib.parseNumberText('-3'), -3);
  assert.equal(lib.parseNumberText('約30'), null);
  const count = squadFields.find((field) => field.id === 'count');
  assert.deepEqual(lib.parseCellText(count, '—'), { value: null, invalid: false });
  assert.deepEqual(lib.readCell(count, squadFields, { count: '約30' }), { value: null, invalid: true, text: '約30' });
});

test('改欄位種類後舊資料讀得出來', () => {
  const text = { ...squadFields[2], type: 'text' };
  assert.equal(lib.readCell(text, [text], { count: 12 }).text, '12');
  assert.equal(lib.readCell(squadFields[2], squadFields, { count: '12' }).value, 12);
  assert.equal(lib.readCell(text, [text], { count: true }).text, '是');
});

test('自動計算：缺一邊或除以 0 為空白', () => {
  const rate = rateFields.find((field) => field.id === 'rate');
  assert.equal(lib.readCell(rate, rateFields, { matched: 3, total: 4 }).text, '75.0%');
  assert.equal(lib.readCell(rate, rateFields, { matched: 3 }).value, null);
  assert.equal(lib.readCell(rate, rateFields, { matched: 3, total: 0 }).value, null);
});

test('Excel 貼上：引號、格內換行、大標題、空白欄列、合計列', () => {
  const text = '115年統計\t\t\t\r\n月份\t件數（件）\t\t備註\r\n115/1\t1,200\t\t"第一行\n第二行 ""引號"""\r\n115/2\t30\t\t"沒有結尾\r\n\t\t\t\r\n合計\t1,230\t\t\r\n';
  const table = lib.parsePastedTable(text, true);
  assert.deepEqual(table.headers, ['月份', '件數（件）', '備註']);
  assert.deepEqual(table.rows, [['115/1', '1,200', '第一行\n第二行 "引號"'], ['115/2', '30', '"沒有結尾']]);
  assert.equal(table.skippedTitleRows, 1);
  assert.equal(table.skippedTotalRows, 1);
  const fields = lib.inferFields(table);
  assert.deepEqual(fields.map(({ name, type, unit }) => [name, type, unit]), [['月份', 'month', ''], ['件數', 'number', '件'], ['備註', 'text', '']]);
  assert.equal(lib.parsePastedTable('  \n', true), null);
});

test('單欄貼上：第一列是欄名，其餘是資料', () => {
  const table = lib.parsePastedTable('件數\n1\n2', true);
  assert.deepEqual([table.headers, table.rows], [['件數'], [['1'], ['2']]]);
});

test('猜種類：案號不當數字、重複內容當選項、民國日期看欄名', () => {
  assert.equal(lib.inferFieldType('案號', ['2026090710100307554102', '2026090710100307554103']), 'text');
  assert.equal(lib.inferFieldType('編號', ['001', '002']), 'text');
  assert.equal(lib.inferFieldType('分隊', ['大湳', '中路', '大湳', '中路']), 'select');
  assert.equal(lib.inferFieldType('發生日期', ['1150301', '1150302']), 'date');
  assert.equal(lib.inferFieldType('每月件數', ['11503', '11504']), 'number');
  assert.equal(lib.inferFieldType('比率', ['85.3%', '90%']), 'number');
  const mostlyNumbers = Array.from({ length: 19 }, (_unused, index) => String(index + 1));
  assert.equal(lib.inferFieldType('件數', [...mostlyNumbers, '約30']), 'number', '少數看不懂的不影響整欄');
  assert.equal(lib.inferFieldType('編號', [...mostlyNumbers, '007']), 'text', '有一格會失真就不當數字');
});

test('加入既有表：對欄位、略過自動計算欄、重複不重複加', () => {
  const table = lib.parsePastedTable('月份\t總件數（件）\t符合件數\t達成率（%）\n115/1\t10\t9\t90\n115/2\t約5\t4\t80', true);
  const matched = lib.matchColumns(table, rateFields, true);
  assert.deepEqual(matched, ['month', 'total', 'matched', null]);
  const mapping = matched.map((id) => rateFields.find((field) => field.id === id) ?? null);
  const { records, invalidCount } = lib.buildPastedRecords(table.rows, mapping);
  assert.equal(invalidCount, 1);
  assert.deepEqual(records[1], { month: '2026-02', total: '約5', matched: 4 });
  const existing = recordsOf([{ month: '2026-01', total: 10, matched: 9 }]);
  const { fresh, duplicateCount } = lib.splitDuplicates(records, existing, mapping.filter(Boolean));
  assert.equal(duplicateCount, 1);
  assert.equal(fresh.length, 1);
});

test('比率彙總是先合計再相除，不是平均百分比', () => {
  const records = recordsOf([{ month: '2026-01', matched: 1, total: 1 }, { month: '2026-01', matched: 0, total: 9 }]);
  const stats = lib.buildStats(rateFields, records, config({ measure: 'rate' }));
  assert.equal(stats.rows[0].total, 10);
  assert.equal(stats.grandTotal, 10);
});

test('依月份統計：由舊到新、缺的月份補空、跨年、季與年', () => {
  const records = recordsOf([{ month: '2026-02', count: 5 }, { month: '2025-12', count: 3 }, { count: 9 }]);
  const monthly = lib.buildStats(squadFields, records, config({}));
  assert.deepEqual(monthly.rows.map((row) => [row.label, row.total]),
    [['114 年 12 月', 3], ['115 年 1 月', null], ['115 年 2 月', 5], ['（沒填）', 9]]);
  const quarterly = lib.buildStats(squadFields, records, config({ timeUnit: 'quarter' }));
  assert.deepEqual(quarterly.rows.map((row) => row.label), ['114 年第 4 季', '115 年第 1 季', '（沒填）']);
  const yearly = lib.buildStats(squadFields, records, config({ timeUnit: 'year' }));
  assert.deepEqual(yearly.rows.map((row) => row.shortLabel), ['114 年', '115 年', '（沒填）']);
});

test('依分隊統計由大到小，可再依月份橫向分', () => {
  const records = recordsOf([
    { month: '2026-01', squad: '大湳分隊', count: 1 },
    { month: '2026-01', squad: '中路分隊', count: 5 },
    { month: '2026-02', squad: '大湳分隊', count: 7 },
  ]);
  const stats = lib.buildStats(squadFields, records, config({ groupBy: 'squad', splitBy: 'month' }));
  assert.deepEqual(stats.rows.map((row) => [row.label, row.cells, row.total]), [['大湳分隊', [1, 7], 8], ['中路分隊', [5, null], 5]]);
  assert.deepEqual(stats.columnTotals, [6, 7]);
});

test('篩選與排序；空白固定排最後', () => {
  const records = recordsOf([
    { month: '2026-01', squad: '大湳分隊', count: 1 },
    { month: '2025-01', squad: '中路分隊', count: 5 },
    { squad: '大湳分隊' },
  ]);
  assert.equal(lib.filterRecords(squadFields, records, lib.EMPTY_FILTER, { start: '2026-01', end: '2026-12' }).length, 1);
  assert.equal(lib.filterRecords(squadFields, records, { ...lib.EMPTY_FILTER, choices: { squad: '大湳分隊' } }, null).length, 2);
  assert.equal(lib.filterRecords(squadFields, records, { ...lib.EMPTY_FILTER, searchText: '114 年' }, null).length, 1);
  for (const descending of [true, false]) {
    assert.equal(lib.sortRecords(squadFields, records, { fieldId: 'count', descending }).at(-1).id, 'r2');
  }
  assert.deepEqual(lib.sortRecords(squadFields, records, null).map((record) => record.id), ['r0', 'r1', 'r2']);
});

test('預設統計：欄位被移除後自動換成可用的', () => {
  assert.equal(lib.suggestStats(rateFields).measure, 'rate');
  const removed = rateFields.map((field) => (field.id === 'rate' ? { ...field, hidden: true } : field));
  assert.equal(lib.resolveStats(removed, config({ measure: 'rate' })).measure, 'matched');
  assert.equal(lib.suggestStats([rateFields[1]]), null);
});

test('欄位檢查', () => {
  assert.equal(lib.validateFields(rateFields), null);
  assert.match(lib.validateFields([{ ...rateFields[0], name: ' ' }]), /還沒取名稱/);
  assert.match(lib.validateFields([rateFields[0], { ...rateFields[1], name: '月份' }]), /兩個欄位都叫/);
  assert.match(lib.validateFields(rateFields.filter((field) => field.id !== 'total')), /還沒選好/);
  for (const template of lib.DATASET_TEMPLATES) assert.equal(lib.validateFields(template.fields), null, template.title);
});

const emsFields = lib.DATASET_TEMPLATES.find((each) => each.id === 'ems-indicators').fields;
/** v1.49 的「標案」範本（v1.50 拿掉了，線上可能還有當時建的表）。 */
const tenderFields = [
  ['year', '年度', 'year'], ['title', '標案名稱', 'text'], ['budget', '經費', 'number'],
  ['startDate', '開始日', 'date'], ['endDate', '結束日', 'date'], ['status', '進度', 'select'], ['vendor', '廠商', 'text'],
].map(([id, name, type]) => ({ ...lib.createField(type, name), id }));
const today = new Date(2026, 11, 24);

test('年度欄位：各種寫法、依年分組、篩選', () => {
  for (const text of ['115', '115年', '115年度', '民國115年', '2026', '115/3']) assert.equal(lib.parseYearText(text), '2026', text);
  assert.equal(lib.parseYearText('15'), null);
  assert.equal(lib.inferFieldType('年度', ['114', '115']), 'year');
  assert.equal(lib.inferFieldType('件數', ['114', '115']), 'number');
  const records = recordsOf([{ year: '2025', budget: 100 }, { year: '2026', budget: 50 }]);
  assert.equal(lib.readCell(tenderFields[0], tenderFields, { year: '2026' }).text, '115 年');
  const stats = lib.buildStats(tenderFields, records, config({ measure: 'budget', groupBy: 'year' }));
  assert.deepEqual(stats.rows.map((row) => [row.label, row.total]), [['114 年', 100], ['115 年', 50]]);
  assert.equal(lib.filterRecords(tenderFields, records, lib.EMPTY_FILTER, { start: '2026-03', end: '2026-05' }).length, 1);
});

test('期間選擇：近 12 個月、今年只到本月、自訂選反會對調', () => {
  const resolve = (preset, custom = { start: '', end: '' }) => lib.resolveRange({ preset, custom }, today);
  assert.deepEqual(resolve('last12'), { start: '2026-01', end: '2026-12' });
  assert.deepEqual(lib.resolveRange({ preset: 'last12' }, new Date(2026, 2, 1)), { start: '2025-04', end: '2026-03' });
  assert.deepEqual(lib.resolveRange({ preset: 'thisYear' }, new Date(2026, 2, 1)), { start: '2026-01', end: '2026-03' });
  assert.deepEqual(resolve('lastYear'), { start: '2025-01', end: '2025-12' });
  assert.deepEqual(resolve('year:2023'), { start: '2023-01', end: '2023-12' });
  assert.deepEqual(resolve('custom', { start: '2026-05', end: '2026-02' }), { start: '2026-02', end: '2026-05' });
  assert.equal(resolve('all'), null);
});

test('總表分欄：月、季、年、整段，頭尾不滿的註明月份', () => {
  const labels = (range, unit) => lib.buildReportColumns(range, unit).map((column) => column.label);
  assert.deepEqual(labels({ start: '2025-12', end: '2026-01' }, 'month'), ['114/12', '115/1']);
  assert.deepEqual(labels({ start: '2026-02', end: '2026-07' }, 'quarter'), ['115 年第 1 季（2～3 月）', '115 年第 2 季', '115 年第 3 季（7 月）']);
  assert.deepEqual(labels({ start: '2025-11', end: '2026-12' }, 'year'), ['114 年（11～12 月）', '115 年']);
  assert.deepEqual(labels({ start: '2025-11', end: '2026-12' }, 'total'), []);
});

test('總表彙總：合計、平均、比率，並標出只記了幾個月', () => {
  const fields = [...emsFields, { ...emsFields[2], id: 'avg', name: '平均到達分鐘', aggregation: 'average' }];
  const records = recordsOf([
    { month: '2026-01', stemi: 3, avg: 6 }, { month: '2026-02', stemi: 5, avg: 8 }, { month: '2026-04', stemi: 1 },
  ]);
  const report = lib.buildPeriodReport(fields, records, { start: '2026-01', end: '2026-06' }, 'quarter');
  const rowOf = (id) => report.rows.find((row) => row.field.id === id);
  assert.deepEqual(rowOf('stemi').cells.map((cell) => [cell.value, cell.recordedMonths]), [[8, 2], [1, 1]]);
  assert.equal(rowOf('stemi').total.value, 9);
  assert.deepEqual(rowOf('avg').cells.map((cell) => cell.value), [7, null]);
  assert.equal(lib.missingMonthsNote(fields, rowOf('stemi').cells[0], report.columns[0]), '2/3 個月');
  assert.equal(lib.missingMonthsNote(fields, rowOf('avg').cells[1], report.columns[1]), null);
  const rate = lib.buildPeriodReport(rateFields, recordsOf([
    { month: '2026-01', matched: 1, total: 1 }, { month: '2026-02', matched: 0, total: 9 },
  ]), { start: '2026-01', end: '2026-03' }, 'quarter');
  assert.equal(rate.rows.find((row) => row.field.id === 'rate').cells[0].value, 10);
});

test('總表填數字：有那個月就改、沒有就新建、重複的月份擋下', () => {
  const records = recordsOf([{ month: '2026-01', stemi: 3 }]);
  const writes = lib.planMonthWrites(emsFields, records, [
    { month: '2026-01', fieldId: 'stemi', value: 4 },
    { month: '2026-02', fieldId: 'stemi', value: 5 },
    { month: '2026-02', fieldId: 'ekg', value: null },
  ]);
  assert.deepEqual(writes, [
    { recordId: 'r0', isNew: false, timeFieldId: 'month', values: { stemi: 4 } },
    { recordId: 'month-2026-02', isNew: true, timeFieldId: 'month', values: { stemi: 5, ekg: null, month: '2026-02' } },
  ]);
  // 那個 ID 的資料後來被改成別的月份：不能覆蓋它。
  const moved = [{ ...records[0], id: 'month-2026-02' }];
  assert.equal(lib.planMonthWrites(emsFields, moved, [{ month: '2026-02', fieldId: 'stemi', value: 1 }])[0].recordId, 'month-2026-02-2');
  const doubled = recordsOf([{ month: '2026-01' }, { month: '2026-01' }]);
  assert.throws(() => lib.planMonthWrites(emsFields, doubled, [{ month: '2026-01', fieldId: 'stemi', value: 1 }]), /有 2 筆資料/);
});

test('呈現方式：每月一筆的是總表，有分隊或標案的是清單', () => {
  assert.equal(lib.suggestLayout(emsFields), 'report');
  assert.equal(lib.suggestLayout(squadFields), 'list');
  assert.equal(lib.suggestLayout(tenderFields), 'list');
  assert.equal(lib.canEditReport(squadFields), false);
});

test('座標軸刻度整齊且涵蓋資料', () => {
  assert.deepEqual(lib.chartScale([3, 98], true).ticks, [0, 25, 50, 75, 100]);
  for (const [values, zero] of [[[5], false], [[0], true], [[-4, 6], true], [[92.1, 96.7], false], [[], true]]) {
    const { min, max, ticks } = lib.chartScale(values, zero);
    assert.ok(values.every((value) => value >= min && value <= max) && max > min && ticks.length >= 2, JSON.stringify(values));
  }
});

const source = (asOf, purpose = '') => ({ asOf, purpose, byName: '測試', at: '2026-08-03T00:00:00Z' });

test('去年同期：只比兩年都有記的月份；比率用合計相除', () => {
  const records = recordsOf([
    { month: '2025-01', ohca: 10, ohcaSurvival: 1, stemi: 5 }, { month: '2025-02', ohca: 10, ohcaSurvival: 1, stemi: 5 },
    { month: '2025-12', ohca: 90, ohcaSurvival: 9, stemi: 99 },
    { month: '2026-01', ohca: 10, ohcaSurvival: 2, stemi: 8 }, { month: '2026-02', ohca: 30, ohcaSurvival: 6, stemi: 7 },
    { month: '2026-03', stemi: 100 },
  ]);
  const range = { start: '2026-01', end: '2026-12' };
  const compare = (id) => lib.compareWithLastYear(emsFields, records, range, emsFields.find((field) => field.id === id));
  const stemi = compare('stemi');
  assert.deepEqual([stemi.current, stemi.previous, stemi.difference, stemi.percent, stemi.isPartial], [15, 10, 5, 50, true]);
  const rate = compare('ohcaRate');
  assert.deepEqual([rate.current, rate.previous, rate.isPartial], [20, 10, false]);
  assert.equal(lib.describeDifference(emsFields.find((field) => field.id === 'ohcaRate'), rate), '增加 10.0 個百分點');
  assert.equal(compare('ekg'), null);
  const text = lib.buildReportText(emsFields, records, range);
  assert.match(text, /STEMI 人數：115 人（只有 3\/12 個月有資料；以兩年都有記的 2 個月比，15 人對去年 10 人，增加 5（50\.0%））/);
});

test('目標：合計的依有記的月數放大，比率直接比，最多不超過反過來判斷', () => {
  const stemi = { ...emsFields.find((field) => field.id === 'stemi'), target: 5 };
  assert.deepEqual(lib.evaluateTarget(stemi, { value: 14, recordedMonths: 3 }), { goal: 15, met: false });
  const rate = { ...emsFields.find((field) => field.id === 'ohcaRate'), target: 10 };
  assert.deepEqual(lib.evaluateTarget(rate, { value: 12, recordedMonths: 3 }), { goal: 10, met: true });
  assert.equal(lib.evaluateTarget({ ...rate, targetDirection: 'atMost' }, { value: 12, recordedMonths: 3 }).met, false);
  assert.equal(lib.evaluateTarget({ ...rate, target: null }, { value: 12, recordedMonths: 3 }), null);
});

test('數字來源：改掉的留進歷史、沒變的不留、當月未過完會標出來', () => {
  const first = source('2026-07-20', '局務會報');
  const next = source('2026-08-03', '年度統計');
  const saved = { values: { stemi: 9, ekg: 5 }, sources: { stemi: first }, history: {} };
  const paths = lib.cellChangePaths(saved, { stemi: 11, ekg: 5, ohca: 3 }, next);
  assert.deepEqual(paths['history.stemi'], [{ value: 9, source: first }]);
  assert.deepEqual([paths['values.stemi'], paths['sources.stemi'], paths['sources.ekg']], [11, next, next]);
  assert.ok(!('history.ekg' in paths) && !('history.ohca' in paths));
  assert.equal(lib.isProvisional('2026-07', first), true);
  assert.equal(lib.isProvisional('2026-07', next), false);
  assert.equal(lib.isProvisional('2026-07', null), false);
  assert.equal(lib.describeMonths(['2026-05', '2025-12', '2026-01', '2026-02']), '114/12～115/2、115/5');
});

test('來源整理成一批一行，自動計算的不重複列', () => {
  const batch = source('2026-08-03', '局務會報');
  const records = recordsOf([{ month: '2026-01', stemi: 1, ekg: 2 }, { month: '2026-02', stemi: 3, ekg: 4 }])
    .map((record) => ({ ...record, sources: { stemi: batch, ekg: batch } }));
  records[1].sources = { stemi: batch };
  const lines = lib.summarizeSources(lib.sourcedCells(emsFields, records, lib.reportFields(emsFields), { start: '2026-01', end: '2026-12' }));
  assert.deepEqual(lines.map((line) => `${line.title}｜${line.detail}`), [
    '115/08/03 輸出（局務會報）｜STEMI 人數 115/1～115/2；12 導程心電圖 115/1',
    '沒有註明輸出日期｜12 導程心電圖 115/2',
  ]);
});

const tenderYear = (changes = {}, dates = {}) => {
  const draft = lib.createYearDraft('2026');
  return { ...draft, expenses: [], milestones: draft.milestones.map((each) => ({ ...each, date: dates[each.id] ?? '' })), ...changes };
};

test('標案金額：核銷率、剩餘、超支、沒填預算', () => {
  const expenses = [{ amount: 300 }, { amount: 400 }];
  assert.deepEqual(lib.moneyOf({ budget: 1000, expenses }), { budget: 1000, spent: 700, remaining: 300, spentPercent: 70 });
  assert.equal(lib.moneyOf({ budget: 500, expenses }).remaining, -200);
  assert.deepEqual(lib.moneyOf({ budget: null, expenses }), { budget: null, spent: 700, remaining: null, spentPercent: null });
});

test('標案時間：履約進度、下一個日期、後擴最晚到哪天', () => {
  const year = tenderYear({ extensionYears: 2 }, { award: '2026-01-10', start: '2026-02-01', end: '2026-02-10' });
  assert.deepEqual(lib.progressOf(year, '2026-02-05'), { totalDays: 10, elapsedDays: 5, percent: 50 });
  assert.equal(lib.progressOf(year, '2026-01-01').elapsedDays, 0);
  assert.equal(lib.progressOf(year, '2027-01-01').percent, 100);
  const next = lib.nextMilestone(year, '2026-02-05');
  assert.deepEqual([next.milestone.id, next.days], ['end', 5]);
  assert.equal(lib.nextMilestone(year, '2026-03-01'), null);
  assert.equal(lib.describeExtension(year), '有後擴，最多 2 年，最晚可到 117/02/10');
  assert.equal(lib.describeExtension(tenderYear({ extensionYears: 1 }, { end: '2028-02-29' })), '有後擴，最多 1 年，最晚可到 118/02/28');
  assert.equal(lib.describeExtension(tenderYear()), null);
});

test('標案時間軸：照間隔排、太近的換排、今天太遠就不畫', () => {
  const year = tenderYear({}, { notice: '2026-01-01', award: '2026-01-05', start: '2026-02-01', end: '2026-12-31' });
  const timeline = lib.buildTimeline(year, '2026-07-01');
  assert.deepEqual(timeline.points.map((point) => point.id), ['notice', 'award', 'start', 'end']);
  assert.equal(timeline.laneCount, 1);
  const labels = timeline.points.map((point) => point.labelPosition);
  assert.ok(labels.every((each, index) => each >= 6.5 && each <= 93.5 && (index === 0 || each - labels[index - 1] >= 13 - 1e-9)), String(labels));
  const crowded = { ...year, milestones: Array.from({ length: 10 }, (_unused, index) => ({ id: `m${index}`, name: `第 ${index} 批`, date: `2026-12-${10 + index}` })) };
  const spread = lib.buildTimeline(crowded, '2026-01-01');
  assert.equal(spread.laneCount, 2);
  for (const lane of [0, 1]) {
    const inLane = spread.points.filter((point) => point.lane === lane).map((point) => point.labelPosition);
    assert.ok(inLane.every((each, index) => each >= 6.5 - 1e-9 && each <= 93.5 && (index === 0 || each - inLane[index - 1] >= 13 - 1e-9)), String(inLane));
  }
  assert.ok(timeline.todayPosition > 45 && timeline.todayPosition < 55);
  assert.ok(timeline.points.every(({ position }) => position >= 0 && position <= 100));
  assert.equal(lib.buildTimeline(year, '2029-01-01').todayPosition, null);
  assert.equal(lib.buildTimeline(tenderYear(), '2026-07-01'), null);
  const single = lib.buildTimeline(tenderYear({}, { end: '2026-07-01' }), '2026-07-01');
  assert.equal(single.points[0].position, 50);
});

test('標案檢查與加新年度', () => {
  assert.match(lib.validateTender(' ', tenderYear()), /名稱/);
  assert.match(lib.validateTender('甲', tenderYear({}, { start: '2026-05-01', end: '2026-04-01' })), /還早/);
  assert.equal(lib.validateTender('甲', tenderYear()), null);
  const custom = tenderYear({ milestones: [...tenderYear().milestones, { id: 'x1', name: '第 1 批驗收', date: '2026-06-01' }] });
  assert.deepEqual(lib.createYearDraft('2027', custom).milestones.at(-1), { id: 'x1', name: '第 1 批驗收', date: '' });
});

test('舊標案清單轉換：同名合併、年度分開、其他內容進備註', () => {
  const dataset = { fields: tenderFields };
  assert.equal(lib.isLegacyTenderList(dataset), true);
  assert.equal(lib.isLegacyTenderList({ fields: emsFields }), false);
  const converted = lib.convertLegacyTenders(dataset, recordsOf([
    { year: '2025', title: 'AED', budget: 100, startDate: '2025-01-15' },
    { year: '2026', title: 'AED', budget: '約 120', endDate: '2026-12-31', vendor: '甲公司' },
    { year: '2026', title: 'AED', budget: 5 },
    { title: '救護車', startDate: '2024-03-01' },
  ]), '2026');
  assert.deepEqual(converted.map((each) => [each.name, each.years.map((year) => [year.year, year.budget])]),
    [['AED', [['2025', 100], ['2026', null]]], ['救護車', [['2024', null]]]]);
  assert.equal(converted[0].years[1].milestones.find((each) => each.id === 'end').date, '2026-12-31');
  assert.equal(converted[0].note, '115 年度　經費：約 120；廠商：甲公司\n115 年度　另一筆：5');
});
