/**
 * 數據紀錄純邏輯的測試（內容解讀、貼上解析、統計）。執行：npm run test:dataset
 * src 底下是 TypeScript、匯入不寫副檔名，先用 esbuild（vite 內含）打包成一份再測。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundled = await build({
  stdin: {
    contents: ['datasetValue', 'datasetPaste', 'datasetStats'].map((name) => `export * from './src/lib/${name}';`).join('\n')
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
const recordsOf = (list) => list.map((values, index) => ({ id: `r${index}`, values, rowOrder: index, createdAt: '2026-01-01' }));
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
  assert.equal(lib.filterRecords(squadFields, records, { ...lib.EMPTY_FILTER, year: '2026' }).length, 1);
  assert.equal(lib.filterRecords(squadFields, records, { ...lib.EMPTY_FILTER, choices: { squad: '大湳分隊' } }).length, 2);
  assert.equal(lib.filterRecords(squadFields, records, { ...lib.EMPTY_FILTER, searchText: '114 年' }).length, 1);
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

test('座標軸刻度整齊且涵蓋資料', () => {
  assert.deepEqual(lib.chartScale([3, 98], true).ticks, [0, 25, 50, 75, 100]);
  for (const [values, zero] of [[[5], false], [[0], true], [[-4, 6], true], [[92.1, 96.7], false], [[], true]]) {
    const { min, max, ticks } = lib.chartScale(values, zero);
    assert.ok(values.every((value) => value >= min && value <= max) && max > min && ticks.length >= 2, JSON.stringify(values));
  }
});
