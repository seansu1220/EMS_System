/**
 * 審核批次的測試（純函式，不讀寫檔案）。
 *
 * 釘住使用者 2026-12-02 要的：
 *   1. 這次篩選過的，下一次不會再出現（避免重複要求分隊提供佐證資料）
 *   2. 這次還沒結案、之後才結案的，下一次要列進來（標成之前留下的）
 *   3. 同一批重新匯出：內容不變、只會多（後來才結案的補進來）
 *   4. 看得出各批列了幾件
 *
 * 執行：npm run tool:ems:test
 */
// 解鎖日用本機時區：固定成台灣時間，換到別的時區的電腦跑也一樣。
process.env.TZ = 'Asia/Taipei';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  batchName,
  countNewlyListed,
  isCarriedOver,
  selectBatchEntries,
  summarizeBatches,
  withReviewBatch,
} from './revisionBatch.mjs';

/** 造一筆追蹤項目（只填批次用得到的欄位）。 */
function entry(overrides = {}) {
  return {
    temsis: 'T1',
    version: 1,
    unlockedAt: '2026-11-12T02:00:00.000Z',
    requestId: 'req-1',
    state: 'compared',
    cloudSynced: true,
    ...overrides,
  };
}

const NOVEMBER = { start: '2026-11-01', end: '2026-11-30' };
const DECEMBER = { start: '2026-12-01', end: '2026-12-31' };
const temsisOf = (entries) => entries.map((item) => item.temsis);

test('批次名稱就是期間資料夾的名稱', () => {
  assert.equal(batchName(NOVEMBER), '2026-11-01至2026-11-30');
});

test('依解鎖時間（台灣時間）判斷：迄日（含）以前的都算，迄日以後的留給下一批', () => {
  const entries = [
    entry({ temsis: 'A', unlockedAt: '2026-10-31T16:30:00.000Z' }), // 台灣 11/1 00:30 → 算
    entry({ temsis: 'B', unlockedAt: '2026-11-30T15:59:00.000Z' }), // 台灣 11/30 23:59 → 算
    entry({ temsis: 'C', unlockedAt: '2026-11-30T16:00:00.000Z' }), // 台灣 12/1 00:00 → 下一批
  ];
  assert.deepEqual(temsisOf(selectBatchEntries(entries, NOVEMBER).closed), ['A', 'B']);
});

test('起日以前解鎖、還沒列進任何一批的照樣列（之前留下的）', () => {
  const carried = entry({ temsis: 'OLD', unlockedAt: '2026-10-20T02:00:00.000Z' });
  const { closed } = selectBatchEntries([carried, entry({ temsis: 'NEW' })], NOVEMBER);
  assert.deepEqual(temsisOf(closed), ['OLD', 'NEW']);
  assert.equal(isCarriedOver(carried, NOVEMBER), true);
  assert.equal(isCarriedOver(closed[1], NOVEMBER), false);
});

test('已列進別批的不再出現；本來就是這一批的照列（同一批重新匯出）', () => {
  const entries = [
    entry({ temsis: 'OTHER', reviewBatch: '2026-10-01至2026-10-31' }),
    entry({ temsis: 'SAME', reviewBatch: '2026-11-01至2026-11-30' }),
    entry({ temsis: 'NEW' }),
  ];
  assert.deepEqual(temsisOf(selectBatchEntries(entries, NOVEMBER).closed), ['SAME', 'NEW']);
});

test('結案前又解鎖一次的舊版不列；未結案的只算件數（迄日以前的全部，含之前留下的）', () => {
  const { closed, open } = selectBatchEntries([
    entry({ temsis: 'S', state: 'superseded' }),
    entry({ temsis: 'W', state: 'waiting' }),
    entry({ temsis: 'W-OLD', state: 'waiting', unlockedAt: '2026-10-20T02:00:00.000Z' }),
    entry({ temsis: 'G', state: 'gaveUp' }),
    entry({ temsis: 'W-LATER', state: 'waiting', unlockedAt: '2026-12-02T02:00:00.000Z' }),
  ], NOVEMBER);
  assert.deepEqual(closed, []);
  assert.deepEqual(temsisOf(open), ['W-OLD', 'W', 'G']);
});

test('記批次：只記還沒記過的；線上工單標成要補寫雲端；別的不動', () => {
  const now = new Date('2026-12-02T01:00:00.000Z');
  const tracker = {
    formatVersion: 1,
    entries: [
      entry({ temsis: 'A' }),
      entry({ temsis: 'B', requestId: null }),
      entry({ temsis: 'C', reviewBatch: '2026-10-01至2026-10-31' }),
      entry({ temsis: 'D', state: 'waiting' }),
    ],
  };
  const listed = tracker.entries.slice(0, 3);
  const updated = withReviewBatch(tracker, listed, '2026-11-01至2026-11-30', now);
  const [a, b, c, d] = updated.entries;
  assert.deepEqual([a.reviewBatch, a.reviewListedAt, a.cloudSynced], ['2026-11-01至2026-11-30', now.toISOString(), false]);
  assert.deepEqual([b.reviewBatch, b.cloudSynced], ['2026-11-01至2026-11-30', true], '本機手動解鎖沒有工單，不必寫雲端');
  assert.equal(c.reviewBatch, '2026-10-01至2026-10-31', '第一次列進哪一批就算哪一批');
  assert.equal(d.reviewBatch, undefined);
  assert.equal(tracker.entries[0].reviewBatch, undefined, '不改到傳進來的清單');
});

test('同一個 TEMSIS 解鎖兩次是兩筆：只記列到的那一版', () => {
  const tracker = { formatVersion: 1, entries: [entry({ version: 1 }), entry({ version: 2, state: 'waiting' })] };
  const updated = withReviewBatch(tracker, [tracker.entries[0]], 'B', new Date());
  assert.deepEqual(updated.entries.map((item) => item.reviewBatch), ['B', undefined]);
});

test('情境：11 月那批匯出後，12 月那批不重複 11 月列過的，11 月後來才結案的補進來', () => {
  const now = new Date('2026-12-02T01:00:00.000Z');
  let tracker = {
    formatVersion: 1,
    entries: [
      entry({ temsis: 'NOV-DONE' }),
      entry({ temsis: 'NOV-LATE', state: 'waiting', unlockedAt: '2026-11-20T02:00:00.000Z' }),
      entry({ temsis: 'DEC-EARLY', unlockedAt: '2026-12-01T02:00:00.000Z' }),
    ],
  };
  // 12/2 匯出 11 月那批：只有 NOV-DONE（DEC-EARLY 是 12 月解鎖的，留給下一批）。
  const november = selectBatchEntries(tracker.entries, NOVEMBER);
  assert.deepEqual(temsisOf(november.closed), ['NOV-DONE']);
  assert.equal(countNewlyListed(november.closed), 1);
  tracker = withReviewBatch(tracker, november.closed, batchName(NOVEMBER), now);

  // 12 月中 NOV-LATE 才結案，12 月有人又把 NOV-DONE 解鎖改了一次（新的一筆）。
  tracker = {
    ...tracker,
    entries: [
      ...tracker.entries.map((item) => (item.temsis === 'NOV-LATE' ? { ...item, state: 'compared' } : item)),
      entry({ temsis: 'NOV-DONE', version: 2, unlockedAt: '2026-12-15T02:00:00.000Z' }),
    ],
  };

  // 1 月初匯出 12 月那批：NOV-DONE 第一次不再出現；NOV-LATE 補列（之前留下的）；NOV-DONE 第二次是新的修改，照列。
  const december = selectBatchEntries(tracker.entries, DECEMBER);
  assert.deepEqual(december.closed.map((item) => `${item.temsis}-v${item.version}`), ['NOV-LATE-v1', 'DEC-EARLY-v1', 'NOV-DONE-v2']);
  assert.deepEqual(december.closed.map((item) => isCarriedOver(item, DECEMBER)), [true, false, false]);
  tracker = withReviewBatch(tracker, december.closed, batchName(DECEMBER), now);

  assert.deepEqual(summarizeBatches(tracker.entries), [
    { name: '2026-11-01至2026-11-30', count: 1 },
    { name: '2026-12-01至2026-12-31', count: 3 },
  ]);
  // 這時候再重新匯出 11 月那批：還是只有原本那一件，不會把 12 月那批的拉回來。
  assert.deepEqual(temsisOf(selectBatchEntries(tracker.entries, NOVEMBER).closed), ['NOV-DONE']);
});
