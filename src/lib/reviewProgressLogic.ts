/**
 * 第二階段「審到哪裡」（v1.42，使用者 2026-12-02：要看得出到底輸出到哪裡了）。純函式，不依賴 React、不碰 Firestore。
 *
 * 救護科電腦每匯出一批，就把列到的案件記上批次名稱 `{起日}至{迄日}`，並寫上雲端工單的 `revision.reviewBatch`
 * （見 `tools/ems-report/revisionBatch.mjs`）。每一件依**申請時間**只屬於一段期間（使用者 2026-12-02 指定）：
 * 11 月申請、12 月才結案的，還是屬於 11 月那批，再匯出 11 月就會補進來。
 *
 * 所以這裡對每一批算三個數：已列進來、已結案但還沒補進來、還沒結案；
 * 申請時間不在任何一批裡的，另外算「還沒匯出過的期間」。
 * ⚠️ 不經網頁的本機手動解鎖沒有工單，不算在內。
 */
import type { UnlockRequest } from '../types/unlockRequest';
import type { ReviewBatchProgress, ReviewProgress } from '../types/revisionCheck';
import { toDateKey } from './revisionCheckLogic';

/** 算未結案的追蹤狀態（與第一階段一致；`missing`＝系統查不到、可能已刪除，也算沒了結）。 */
const OPEN_STATES: readonly string[] = ['waiting', 'expired', 'gaveUp', 'missing'];

/** 批次名稱的格式 `{起日}至{迄日}`。 */
const BATCH_NAME_PATTERN = /^(\d{4}-\d{2}-\d{2})至(\d{4}-\d{2}-\d{2})$/;

/** 從批次名稱讀出期間；讀不出來時起訖日為空字串（不會有案件落在裡面）。 */
function emptyBatch(name: string): ReviewBatchProgress {
  const matched = BATCH_NAME_PATTERN.exec(name);
  return { name, start: matched?.[1] ?? '', end: matched?.[2] ?? '', listed: 0, pendingClosed: 0, open: 0 };
}

/** 申請時間 → 本機時區的 `YYYY-MM-DD`；不合法回傳 null。 */
function requestDay(iso: string): string | null {
  const date = new Date(iso);
  return !iso || Number.isNaN(date.getTime()) ? null : toDateKey(date);
}

/** 依工單算出各批的狀況與還沒匯出過的件數。 */
export function summarizeReviewProgress(requests: readonly UnlockRequest[]): ReviewProgress {
  const tracked = requests.filter((request) => request.revision && request.revision.state !== 'superseded');
  const batches = new Map<string, ReviewBatchProgress>();
  for (const { revision } of tracked) {
    const name = revision?.state === 'compared' ? revision.reviewBatch : null;
    if (!name) continue;
    const batch = batches.get(name) ?? emptyBatch(name);
    batch.listed += 1;
    batches.set(name, batch);
  }
  const sorted = [...batches.values()].sort((left, right) => left.name.localeCompare(right.name));
  const unexported = { closed: 0, open: 0 };
  for (const { revision, requestedAt } of tracked) {
    if (!revision || revision.reviewBatch) continue;
    const isOpen = OPEN_STATES.includes(revision.state);
    if (!isOpen && revision.state !== 'compared') continue;
    const day = requestDay(requestedAt);
    const batch = day ? sorted.find((item) => item.start && day >= item.start && day <= item.end) : undefined;
    if (batch && isOpen) batch.open += 1;
    else if (batch) batch.pendingClosed += 1;
    else if (isOpen) unexported.open += 1;
    else unexported.closed += 1;
  }
  return { batches: sorted, unexported };
}

/** 面板上一批一行（加最後一行還沒匯出過的期間）。 */
export function describeReviewProgress(progress: ReviewProgress): string[] {
  const lines = progress.batches.map((batch) => {
    const period = batch.start ? `${batch.start} ~ ${batch.end}` : batch.name;
    const pending = batch.pendingClosed > 0
      ? `；後來才結案、還沒補進來 ${batch.pendingClosed} 件（再匯出這一批就會補進來）`
      : '';
    return `${period}：已列 ${batch.listed} 件${pending}；還沒結案 ${batch.open} 件`;
  });
  const { closed, open } = progress.unexported;
  if (lines.length === 0) lines.push('還沒有匯出過任何一批');
  if (closed + open > 0) lines.push(`還沒匯出過的期間：已結案 ${closed} 件、還沒結案 ${open} 件`);
  return lines;
}
