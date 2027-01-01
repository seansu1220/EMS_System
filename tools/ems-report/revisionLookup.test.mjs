/**
 * 找紀錄表的順序與結論（不連網路、不開瀏覽器；編號是虛構的）。
 *
 * 執行：npm run tool:ems:test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isTestCase, locateSheet, lookupNote, SheetNotFoundError } from './revisionLookup.mjs';
import { NOT_FOUND_MESSAGE_PREFIX } from './revisionTrack.mjs';

const ENTRY = { temsis: '2026121510100310380001', version: 1, backupFile: 'x.pdf' };
const SHEET = { status: '已填寫', openSheet: async () => ({ text: '' }) };

/** 造假的查詢：`normal`／`test`／`inCase` 各回什麼，並記下實際走過的順序。 */
function fakeDeps({ normal = null, testCase = null, inCase }) {
  const steps = [];
  return {
    steps,
    query: async (_session, _temsis, _range, testData) => {
      steps.push(testData ? '測試' : '一般');
      return testData ? testCase : normal;
    },
    inCase: async () => {
      steps.push('案件');
      return inCase();
    },
  };
}

test('一般查詢就查得到：不再查別的', async () => {
  const deps = fakeDeps({ normal: SHEET });
  assert.equal((await locateSheet({}, ENTRY, deps)).lookup, 'normal');
  assert.deepEqual(deps.steps, ['一般']);
  assert.equal(lookupNote('normal'), null);
});

test('改成測試案件的：勾「是否為測試資料」再查就找得到，不算刪除', async () => {
  const deps = fakeDeps({ testCase: SHEET });
  const found = await locateSheet({}, ENTRY, deps);
  assert.deepEqual([found.lookup, found.status], ['test', '已填寫']);
  assert.deepEqual(deps.steps, ['一般', '測試']);
});

test('測試案件的認定：勾了才查到，或狀態帶「(測)」；一般案件不算', () => {
  assert.equal(isTestCase('test', '已填寫'), true);
  assert.equal(isTestCase('case', '已填寫(測)'), true);
  assert.equal(isTestCase('case', '已結案（測）'), true);
  assert.equal(isTestCase('normal', '已填寫'), false);
});

test('兩種都查不到才進案件裡找', async () => {
  const deps = fakeDeps({ inCase: () => SHEET });
  assert.equal((await locateSheet({}, ENTRY, deps)).lookup, 'case');
  assert.deepEqual(deps.steps, ['一般', '測試', '案件']);
});

test('案件裡真的沒有才說不用催；進不了案件只能說不知道', async () => {
  const gone = fakeDeps({ inCase: () => ({ missing: 'gone', detail: '案件裡 2 張紀錄表都不是這張' }) });
  await assert.rejects(locateSheet({}, ENTRY, gone), (error) => error instanceof SheetNotFoundError
    && error.lookup === 'gone' && error.message.startsWith(NOT_FOUND_MESSAGE_PREFIX));
  const blocked = fakeDeps({ inCase: () => { throw new Error('備份檔上讀不到派遣案號'); } });
  await assert.rejects(locateSheet({}, ENTRY, blocked), (error) => error.lookup === 'unknown');
  assert.match(lookupNote('gone'), /^不用催/);
  assert.doesNotMatch(lookupNote('unknown'), /不用催/);
});

test('查詢本身出錯要往外丟（由呼叫端重試），不能當成查不到', async () => {
  const deps = { query: async () => { throw new Error('找不到查詢按鈕'); } };
  await assert.rejects(locateSheet({}, ENTRY, deps), (error) => !(error instanceof SheetNotFoundError));
});
