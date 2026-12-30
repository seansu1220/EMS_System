/**
 * 線上解鎖工單的測試（純函式與回寫邏輯，不連雲端、不開瀏覽器）。
 *
 * 這裡釘住的是**兩端之間的契約**：本機這一端算出來的狀態，
 * 必須是網頁那一端看得懂的那幾個字串（見 `src/types/unlockRequest.ts`）。
 * 對不上的話網頁會顯示成不明狀態，而且是靜悄悄地錯。
 *
 * 執行：npm run tool:ems:test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoLockedThroughMonth,
  effectiveLockedThroughMonth,
  isRevisionCheckPending,
  isTemsisInLockedPeriod,
  selectSquadOpenTemsis,
  shouldSettleAsLocked,
  toQueueStatus,
} from './unlockQueue.mjs';
import { runUnlockFlow } from './unlock.mjs';

test('解鎖成功對應到網頁的「已解鎖」', () => {
  assert.equal(toQueueStatus('已解鎖'), 'unlocked');
});

test('本來就沒鎖對應到「本來就沒鎖」，不可以算成失敗', () => {
  // 網頁上這兩種要分得出來：一個是做完了，一個是根本不用做，都不是出問題。
  assert.equal(toQueueStatus('無需處理'), 'noAction');
});

test('需人工處理、查無案件、失敗，對申請人來說都是「需人工處理」', () => {
  for (const status of ['需人工處理', '查無案件', '失敗']) {
    assert.equal(toQueueStatus(status), 'failed', `${status} 應該對應 failed`);
  }
});

test('沒見過的狀態一律當成失敗，不可以誤報成已解鎖', () => {
  assert.equal(toQueueStatus('某個新狀態'), 'failed');
});

test('鎖定時段：鎖定月份當月與以前都算鎖定，之後的不算', () => {
  // 鎖到 2026-09（民國 115 年 9 月，含）：9/30 的案件鎖、10/1 的不鎖、跨年的舊案件也鎖。
  assert.equal(isTemsisInLockedPeriod('2026093010100310380001', '2026-09'), true);
  assert.equal(isTemsisInLockedPeriod('2026090110100310380001', '2026-09'), true);
  assert.equal(isTemsisInLockedPeriod('2025120110100310380001', '2026-09'), true);
  assert.equal(isTemsisInLockedPeriod('2026100110100310380001', '2026-09'), false);
  assert.equal(isTemsisInLockedPeriod('2027010110100310380001', '2026-09'), false);
});

test('鎖定時段：管理員／救護科管理者送的（lockBypass）照常解鎖，其他人的才標成時段已鎖定', () => {
  const temsis = '2026093010100310380001';
  assert.equal(shouldSettleAsLocked({ temsis, lockBypass: false }, '2026-09'), true);
  assert.equal(shouldSettleAsLocked({ temsis, lockBypass: true }, '2026-09'), false);
  // 不在鎖定範圍內的，有沒有旗標都照常處理。
  assert.equal(shouldSettleAsLocked({ temsis: '2026100110100310380001', lockBypass: false }, '2026-09'), false);
});

test('鎖定時段：沒有鎖定或編號太短（判不出月份）一律不算鎖定', () => {
  assert.equal(isTemsisInLockedPeriod('2025120110100310380001', null), false);
  assert.equal(isTemsisInLockedPeriod('20251', '2026-09'), false);
});

/** 造一個假 session：解鎖流程只會用到 context 與 page，這裡都不會真的被碰到。 */
function createFlowSession() {
  return { context: {}, page: {} };
}

const RANGE = { start: '2026-06-01', end: '2026-08-06', label: '近兩個月' };

test('每解完一筆就回報一次，不是等整批跑完才一起回報', async () => {
  // 中途關掉視窗時，前面做完的幾筆在網頁上才不會停在「待處理」。
  const events = [];
  await runUnlockFlow(createFlowSession(), {
    temsisList: ['T1', 'T2'],
    range: RANGE,
    dryRun: true,
    onCaseStart: (temsis) => events.push(`start:${temsis}`),
    onCaseDone: (outcome) => events.push(`done:${outcome.temsis}`),
  });
  // 第一筆要「開始→完成」都回報完，才輪到第二筆開始。
  assert.deepEqual(events, ['start:T1', 'done:T1', 'start:T2', 'done:T2']);
});

test('回寫雲端失敗不可以中斷解鎖流程', async () => {
  // 案件已經解了，雲端寫不寫得進去是另一回事——不能因此讓剩下幾筆都不跑。
  const done = [];
  const outcomes = await runUnlockFlow(createFlowSession(), {
    temsisList: ['T1', 'T2'],
    range: RANGE,
    dryRun: true,
    onCaseDone: (outcome) => {
      done.push(outcome.temsis);
      throw new Error('網路斷了');
    },
  });
  assert.equal(outcomes.length, 2, '兩筆都要跑完');
  assert.deepEqual(done, ['T1', 'T2']);
});

test('沒有給回呼時照常運作（一般的 unlock 指令就是這樣用）', async () => {
  const outcomes = await runUnlockFlow(createFlowSession(), {
    temsisList: ['T1'],
    range: RANGE,
    dryRun: true,
  });
  assert.equal(outcomes.length, 1);
});

test('立即比對：從沒按過就沒有請求', () => {
  assert.equal(isRevisionCheckPending({ requestedAtMs: null, handledRequestAtMs: null }), false);
});

test('立即比對：按了還沒人處理過＝待處理', () => {
  assert.equal(isRevisionCheckPending({ requestedAtMs: 1000, handledRequestAtMs: null }), true);
});

test('立即比對：處理過的那一次不再重做，之後再按才算新的', () => {
  assert.equal(isRevisionCheckPending({ requestedAtMs: 1000, handledRequestAtMs: 1000 }), false);
  assert.equal(isRevisionCheckPending({ requestedAtMs: 2000, handledRequestAtMs: 1000 }), true);
});

// ── 每月自動鎖定（v1.67.0，網頁 v1.46）──
// 台灣時間 = UTC+8：12/1 09:00 台灣＝12/1 01:00Z。

test('每月自動鎖定：1 日 12 點前只鎖到上上個月', () => {
  assert.equal(autoLockedThroughMonth(new Date('2026-12-01T03:59:59Z')), '2026-10');
});

test('每月自動鎖定：1 日 12 點整起鎖上個月', () => {
  assert.equal(autoLockedThroughMonth(new Date('2026-12-01T04:00:00Z')), '2026-11');
});

test('每月自動鎖定：月中照樣鎖上個月', () => {
  assert.equal(autoLockedThroughMonth(new Date('2026-12-15T06:00:00Z')), '2026-11');
});

test('每月自動鎖定：跨年——1 月 1 日 12 點起鎖去年 12 月', () => {
  assert.equal(autoLockedThroughMonth(new Date('2027-01-01T04:00:00Z')), '2026-12');
  assert.equal(autoLockedThroughMonth(new Date('2027-01-01T03:30:00Z')), '2026-11');
});

test('每月自動鎖定：台灣已經是 1 日、但 UTC 還在上個月最後一天時也算對', () => {
  // 台灣 12/1 08:00＝11/30 24:00Z 前一刻：還沒到 12 點，只鎖到 10 月。
  assert.equal(autoLockedThroughMonth(new Date('2026-11-30T23:59:00Z')), '2026-10');
});

test('實際生效的鎖定：手動與自動取較晚者', () => {
  const now = new Date('2026-12-15T06:00:00Z');
  assert.equal(effectiveLockedThroughMonth(null, now), '2026-11');
  assert.equal(effectiveLockedThroughMonth('2026-09', now), '2026-11');
  assert.equal(effectiveLockedThroughMonth('2026-12', now), '2026-12');
});

// ── 同分隊未結案名單（v1.67.0）──

test('同分隊未結案：只列等結案、太久沒結案的，不列自己、去重、排序', () => {
  const requests = [
    { temsis: '2026112010100310380003', revisionState: 'waiting' },
    { temsis: '2026112010100310380001', revisionState: 'expired' },
    { temsis: '2026112010100310380003', revisionState: 'waiting' },
    { temsis: '2026112010100310380009', revisionState: 'waiting' },
    { temsis: '2026112010100310380004', revisionState: 'compared' },
    { temsis: '2026112010100310380005', revisionState: 'superseded' },
    { temsis: '2026112010100310380006', revisionState: 'missing' },
    { temsis: '2026112010100310380007', revisionState: 'gaveUp' },
    { temsis: '2026112010100310380008', revisionState: null },
    { temsis: '', revisionState: 'waiting' },
  ];
  assert.deepEqual(selectSquadOpenTemsis(requests, '2026112010100310380009'), [
    '2026112010100310380001',
    '2026112010100310380003',
  ]);
});

test('同分隊未結案：沒有就回空陣列', () => {
  assert.deepEqual(selectSquadOpenTemsis([], '2026112010100310380001'), []);
});
