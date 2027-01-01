/**
 * 鎖定後自動產出未結案清單的測試（不連網路、不開瀏覽器；檔案寫在暫存資料夾）。
 *
 * 執行：npm run tool:ems:test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {
  buildOpenListRows,
  buildSquadRows,
  createMonthlyOpenList,
  dueListMonth,
  selectOpenListCases,
  writeOpenRevisionList,
} from './openRevisionList.mjs';

/** 台灣 2027/1/1 12:00。 */
const LOCKED_AT = new Date('2027-01-01T04:00:00Z');

/** 造一張假工單（時間用本機時間寫，跑在哪個時區都成立）。 */
function openRequest(overrides = {}) {
  return {
    temsis: '2026121510100310380001',
    squad: '測試甲分隊',
    applicant: '測試員甲',
    reason: '補登',
    requestedAt: new Date(2026, 11, 15, 10, 0).toISOString(),
    unlockedAt: new Date(2026, 11, 15, 10, 5).toISOString(),
    lastCheckedAt: new Date(LOCKED_AT.getTime() + 60_000).toISOString(),
    state: 'waiting',
    ...overrides,
  };
}

/** 在暫存資料夾裡跑，結束後刪掉。 */
async function withTempDir(run) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'open-list-'));
  try {
    await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('何時該產：1 日 12 點整起產上個月的，12 點前與產過之後不產', () => {
  assert.equal(dueListMonth(new Date(LOCKED_AT.getTime() - 1000), '2026-11'), null);
  assert.equal(dueListMonth(LOCKED_AT, '2026-11'), '2026-12');
  assert.equal(dueListMonth(LOCKED_AT, '2026-12'), null);
});

test('何時該產：沒有紀錄時，剛鎖定要產、鎖定很久了不回頭補', () => {
  assert.equal(dueListMonth(LOCKED_AT, null), '2026-12');
  assert.equal(dueListMonth(new Date('2027-01-10T00:00:00Z'), null), '2026-12');
  assert.equal(dueListMonth(new Date('2026-12-31T16:40:00Z'), null), null, '1/1 凌晨不該跑去產 11 月的');
});

test('只列這個月申請的（起訖日都含），依申請時間排', () => {
  const cases = selectOpenListCases([
    openRequest({ temsis: '月底', requestedAt: new Date(2026, 11, 31, 23, 59).toISOString() }),
    openRequest({ temsis: '月初', requestedAt: new Date(2026, 11, 1, 0, 0).toISOString() }),
    openRequest({ temsis: '上月', requestedAt: new Date(2026, 10, 30, 23, 59).toISOString() }),
    openRequest({ temsis: '下月', requestedAt: new Date(2027, 0, 1, 0, 0).toISOString() }),
    openRequest({ temsis: '沒時間', requestedAt: '' }),
  ], { start: '2026-12-01', end: '2026-12-31' });
  assert.deepEqual(cases.map((item) => item.temsis), ['月初', '月底']);
});

test('備註：鎖定後有確認到的留白，沒確認到的要寫明，不能當成確定沒結案', () => {
  const rows = buildOpenListRows([
    openRequest(),
    openRequest({ lastCheckedAt: new Date(LOCKED_AT.getTime() - 60_000).toISOString() }),
    openRequest({ lastCheckedAt: '' }),
    openRequest({ state: 'missing', lastCheckedAt: '' }),
    openRequest({ lookup: 'failed', checkNote: '這次查詢出錯' }),
  ], LOCKED_AT);
  const notes = rows.map((row) => row.at(-1));
  assert.equal(notes[0], '');
  assert.match(notes[1], /鎖定後沒查成/);
  assert.match(notes[2], /還沒輪到確認/);
  assert.match(notes[3], /可能已刪除/);
  assert.equal(notes[4], '這次查詢出錯');
});

test('各分隊件數：件數多的在前，申請人去重', () => {
  assert.deepEqual(buildSquadRows([
    openRequest({ squad: '' }),
    openRequest(),
    openRequest(),
    openRequest({ applicant: '測試員乙' }),
  ]), [['測試甲分隊', 3, '測試員甲、測試員乙'], ['分隊不明', 1, '測試員甲']]);
});

test('產檔：TEMSIS 是文字、兩個分頁都在；已有同名檔案時不覆蓋', () => withTempDir(async (dir) => {
  const first = await writeOpenRevisionList([openRequest()], '2026-12', LOCKED_AT, { outputDir: dir });
  assert.equal(path.basename(first.filePath), '未結案清單_2026-12-01至2026-12-31.xlsx');
  assert.equal(first.count, 1);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(first.filePath);
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['未結案', '測試案件', '各分隊件數']);
  assert.strictEqual(workbook.getWorksheet('未結案').getCell('B3').value, '2026121510100310380001');
  assert.equal(workbook.getWorksheet('未結案').getCell('D2').value, '申請人');
  assert.equal(workbook.getWorksheet('未結案').getCell('D3').value, '測試員甲');

  const before = await fs.readFile(first.filePath);
  const second = await writeOpenRevisionList([], '2026-12', LOCKED_AT, { outputDir: dir });
  assert.notEqual(second.filePath, first.filePath);
  assert.equal(second.count, 0);
  assert.deepEqual(await fs.readFile(first.filePath), before, '使用者先下載的那份要原封不動');
}));

test('測試案件放另一張，不算進未結案與各分隊件數', () => withTempDir(async (dir) => {
  const result = await writeOpenRevisionList([
    openRequest(),
    openRequest({ temsis: '2026121510100310380002', squad: '測試乙分隊', state: 'testCase' }),
    openRequest({ state: 'testCase', requestedAt: new Date(2026, 10, 30).toISOString() }),
  ], '2026-12', LOCKED_AT, { outputDir: dir });
  assert.deepEqual([result.count, result.testCount, result.squadRows.length], [1, 1, 1]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(result.filePath);
  assert.equal(workbook.getWorksheet('未結案').rowCount, 3);
  assert.equal(workbook.getWorksheet('測試案件').getCell('B3').value, '2026121510100310380002');
  assert.match(workbook.getWorksheet('測試案件').getCell('H3').value, /目前是測試案件/);
}));

test('沒確認到的件數：查詢出錯、進不了案件的算，案件裡找到的不算', () => withTempDir(async (dir) => {
  const result = await writeOpenRevisionList([
    openRequest(),
    openRequest({ lookup: 'case' }),
    openRequest({ lookup: 'failed' }),
    openRequest({ lookup: 'unknown' }),
  ], '2026-12', LOCKED_AT, { outputDir: dir });
  assert.equal(result.unconfirmed, 2);
}));

test('一個月只產一次，重開監看也不重產', () => withTempDir(async (dir) => {
  const deps = {
    now: () => LOCKED_AT,
    stateFile: path.join(dir, 'state.json'),
    fetchRequests: async () => [],
    write: async () => ({ filePath: path.join(dir, 'x.xlsx'), count: 0, unconfirmed: 0, squadRows: [] }),
  };
  const task = createMonthlyOpenList(deps);
  assert.equal(await task.dueMonth(), '2026-12');
  assert.equal(await task.run({}, '2026-12', LOCKED_AT), true);
  assert.equal(await task.dueMonth(), null);
  assert.equal(await createMonthlyOpenList(deps).dueMonth(), null);
}));

test('雲端讀不到：不丟例外、不產空清單，隔一段時間才再試', () => withTempDir(async (dir) => {
  let current = LOCKED_AT;
  let writes = 0;
  const task = createMonthlyOpenList({
    now: () => current,
    stateFile: path.join(dir, 'state.json'),
    fetchRequests: async () => { throw new Error('斷線'); },
    write: async () => { writes += 1; },
  });
  assert.equal(await task.dueMonth(), '2026-12');
  assert.equal(await task.run({}, '2026-12', LOCKED_AT), false);
  assert.equal(writes, 0);
  assert.equal(await task.dueMonth(), null, '不能每一輪都重試');
  current = new Date(LOCKED_AT.getTime() + 31 * 60 * 1000);
  assert.equal(await task.dueMonth(), '2026-12');
}));
