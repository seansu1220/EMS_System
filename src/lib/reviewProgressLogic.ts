/**
 * 第二階段「審到哪裡」（v1.42，使用者 2026-12-02：要看得出到底輸出到哪裡了）。純函式，不依賴 React、不碰 Firestore。
 *
 * 救護科電腦每匯出一批，就把列到的案件記上批次名稱，並寫上雲端工單的 `revision.reviewBatch`
 * （見 `tools/ems-report/revisionBatch.mjs`）。這裡依工單算出各批列了幾件、還有幾件沒列。
 * 列過的下一批不會再出現；還沒結案的，結案後匯出下一批時才會列。
 * ⚠️ 不經網頁的本機手動解鎖沒有工單，不算在內。
 */
import type { UnlockRequest } from '../types/unlockRequest';
import type { ReviewProgress } from '../types/revisionCheck';

/** 算未結案的追蹤狀態（與第一階段一致）。 */
const OPEN_STATES: readonly string[] = ['waiting', 'expired', 'gaveUp'];

/** 依工單算出各批列了幾件、已結案還沒列幾件、未結案幾件。 */
export function summarizeReviewProgress(requests: readonly UnlockRequest[]): ReviewProgress {
  const batchCounts = new Map<string, number>();
  let unlistedClosed = 0;
  let open = 0;
  for (const { revision } of requests) {
    if (!revision) continue;
    if (OPEN_STATES.includes(revision.state)) {
      open += 1;
    } else if (revision.state === 'compared') {
      if (revision.reviewBatch) batchCounts.set(revision.reviewBatch, (batchCounts.get(revision.reviewBatch) ?? 0) + 1);
      else unlistedClosed += 1;
    }
  }
  const batches = [...batchCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => left.name.localeCompare(right.name));
  return { batches, unlistedClosed, open };
}

/** 面板上的一句話：已列過哪幾批、還沒列的有幾件。 */
export function describeReviewProgress(progress: ReviewProgress): string {
  const listed = progress.batches.length === 0
    ? '還沒有列過任何一批'
    : `已列過：${progress.batches.map(({ name, count }) => `${name.replace('至', ' ~ ')} ${count} 件`).join('、')}`;
  return `${listed}。還沒列進任何一批：已結案 ${progress.unlistedClosed} 件（匯出下一批時會列）、`
    + `未結案 ${progress.open} 件（結案後才會列）。`;
}
