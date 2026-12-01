/**
 * 審核批次的測試（純函式，不讀寫檔案）。
 *
 * 釘住使用者 2026-12-02 要的：
 *   1. 期間依**申請解鎖的時間**分（本機手動解鎖沒有申請時間，用解鎖時間）
 *   2. 這次篩選過的，下一次不會再出現（避免重複要求分隊提供佐證資料）
 *   3. 11 月申請、12 月才結案的，還是列在 11 月那批（重新匯出 11 月補進來），不跑到 12 月
 *   4. 同一批重新匯出：內容不變、只會多
 *   5. 看得出各批列了幾件
 *
 * 執行：npm run tool:ems:test
 */
// 申請日用本機時區：固定成台灣時間，換到別的時區的電腦跑也一樣。
process.env.TZ = 'Asia/Taipei';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applicationTime,
  batchName,
  countNewlyListed,
  requestIdsMissingTime,
  selectBatchEntries,
  summarizeBatches,
  withRequestTimes,
  withReviewBatch,
} from './revisionBatch.mjs';

/** 造一筆追蹤項目（只填批次用得到的欄位）。 */
function entry(overrides = {}) {
  return {
    temsis: 'T1',
    version: 1,
    requestedAt: '2026-11-12T01:50:00.000Z',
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

test('依申請時間（台灣時間）判斷，起訖日都含；不是看解鎖時間', () => {
  const entries = [
    entry({ temsis: 'A', requestedAt: '2026-10-31T16:30:00.000Z' }), // 台灣 11/1 00:30 申請 → 算
    entry({ temsis: 'B', requestedAt: '2026-11-30T15:59:00.000Z', unlockedAt: '2026-12-01T01:00:00.000Z' }), // 11/30 申請、12/1 才解鎖 → 算
    entry({ temsis: 'C', requestedAt: '2026-11-30T16:00:00.000Z' }), // 台灣 12/1 00:00 申請 → 下一批
    entry({ temsis: 'D', requestedAt: '2026-10-31T15:59:00.000Z', unlockedAt: '2026-11-01T01:00:00.000Z' }), // 10/31 申請 → 不算
  ];
  assert.deepEqual(temsisOf(selectBatchEntries(entries, NOVEMBER).closed), ['A', 'B']);
});

test('本機手動解鎖（沒有工單）或還沒補到申請時間的，用解鎖時間', () => {
  const manual = entry({ temsis: 'M', requestId: null, requestedAt: undefined, unlockedAt: '2026-11-20T02:00:00.000Z' });
  assert.equal(applicationTime(manual), '2026-11-20T02:00:00.000Z');
  assert.deepEqual(temsisOf(selectBatchEntries([manual], NOVEMBER).closed), ['M']);
});

test('已列進別批的不再出現；本來就是這一批的照列（同一批重新匯出）', () => {
  const entries = [
    entry({ temsis: 'OTHER', reviewBatch: '2026-11-01至2026-11-15' }),
    entry({ temsis: 'SAME', reviewBatch: '2026-11-01至2026-11-30' }),
    entry({ temsis: 'NEW' }),
  ];
  assert.deepEqual(temsisOf(selectBatchEntries(entries, NOVEMBER).closed), ['SAME', 'NEW']);
});

test('結案前又解鎖一次的舊版不列；還沒結案的只算這段期間申請的', () => {
  const { closed, open } = selectBatchEntries([
    entry({ temsis: 'S', state: 'superseded' }),
    entry({ temsis: 'W', state: 'waiting' }),
    entry({ temsis: 'W-OCT', state: 'waiting', requestedAt: '2026-10-20T02:00:00.000Z' }),
    entry({ temsis: 'G', state: 'gaveUp' }),
    entry({ temsis: 'W-DEC', state: 'waiting', requestedAt: '2026-12-02T02:00:00.000Z' }),
  ], NOVEMBER);
  assert.deepEqual(closed, []);
  assert.deepEqual(temsisOf(open), ['W', 'G']);
});

test('補申請時間：只補線上工單、還沒記過的；讀不到的照舊', () => {
  const tracker = {
    formatVersion: 1,
    entries: [
      entry({ temsis: 'A', requestId: 'r-a', requestedAt: undefined }),
      entry({ temsis: 'B', requestId: 'r-b', requestedAt: undefined }),
      entry({ temsis: 'C', requestId: 'r-c' }),
      entry({ temsis: 'M', requestId: null, requestedAt: undefined }),
    ],
  };
  assert.deepEqual(requestIdsMissingTime(tracker.entries), ['r-a', 'r-b']);
  const updated = withRequestTimes(tracker, new Map([['r-a', '2026-11-05T01:00:00.000Z'], ['r-c', '2099-01-01T00:00:00.000Z']]));
  assert.deepEqual(updated.entries.map((item) => item.requestedAt), [
    '2026-11-05T01:00:00.000Z', undefined, '2026-11-12T01:50:00.000Z', undefined,
  ]);
  assert.deepEqual(requestIdsMissingTime(updated.entries), ['r-b']);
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

test('情境：11 月申請、12 月才結案的，還是補進 11 月那批；12 月那批不重複也不會撈到它', () => {
  const now = new Date('2026-12-02T01:00:00.000Z');
  let tracker = {
    formatVersion: 1,
    entries: [
      entry({ temsis: 'NOV-DONE' }),
      entry({ temsis: 'NOV-LATE', state: 'waiting', requestedAt: '2026-11-20T02:00:00.000Z' }),
      entry({ temsis: 'DEC-EARLY', requestedAt: '2026-12-01T02:00:00.000Z' }),
    ],
  };
  // 12/2 匯出 11 月那批：只有 NOV-DONE（NOV-LATE 還沒結案；DEC-EARLY 是 12 月申請的）。
  const november = selectBatchEntries(tracker.entries, NOVEMBER);
  assert.deepEqual(temsisOf(november.closed), ['NOV-DONE']);
  assert.deepEqual(temsisOf(november.open), ['NOV-LATE']);
  tracker = withReviewBatch(tracker, november.closed, batchName(NOVEMBER), now);

  // 12 月中 NOV-LATE 才結案；12 月有人又申請把 NOV-DONE 解鎖改了一次（新的一筆）。
  tracker = {
    ...tracker,
    entries: [
      ...tracker.entries.map((item) => (item.temsis === 'NOV-LATE' ? { ...item, state: 'compared' } : item)),
      entry({ temsis: 'NOV-DONE', version: 2, requestedAt: '2026-12-15T02:00:00.000Z' }),
    ],
  };

  // 1 月初匯出 12 月那批：NOV-LATE 不在（它屬於 11 月）；NOV-DONE 第二次是 12 月申請的新修改，照列。
  const december = selectBatchEntries(tracker.entries, DECEMBER);
  assert.deepEqual(december.closed.map((item) => `${item.temsis}-v${item.version}`), ['DEC-EARLY-v1', 'NOV-DONE-v2']);
  tracker = withReviewBatch(tracker, december.closed, batchName(DECEMBER), now);

  // 重新匯出 11 月那批：原本那件還在、NOV-LATE 補進來（這次新列進 1 件），不會撈到 12 月的。
  const novemberAgain = selectBatchEntries(tracker.entries, NOVEMBER);
  assert.deepEqual(temsisOf(novemberAgain.closed), ['NOV-DONE', 'NOV-LATE']);
  assert.equal(countNewlyListed(novemberAgain.closed), 1);
  tracker = withReviewBatch(tracker, novemberAgain.closed, batchName(NOVEMBER), now);

  assert.deepEqual(summarizeBatches(tracker.entries), [
    { name: '2026-11-01至2026-11-30', count: 2 },
    { name: '2026-12-01至2026-12-31', count: 2 },
  ]);
});

test('兩次選的期間重疊時也不重複：列過的歸第一次那一批', () => {
  let tracker = { formatVersion: 1, entries: [entry({ temsis: 'A', requestedAt: '2026-11-20T02:00:00.000Z' })] };
  const first = { start: '2026-11-15', end: '2026-11-30' };
  tracker = withReviewBatch(tracker, selectBatchEntries(tracker.entries, first).closed, batchName(first), new Date());
  assert.deepEqual(selectBatchEntries(tracker.entries, NOVEMBER).closed, []);
});
