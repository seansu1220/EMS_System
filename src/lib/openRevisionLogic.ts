/**
 * 第一階段「未結案清單」的篩選與表格內容（純函式，不依賴 React、不碰 Firestore）。
 *
 * 使用者 2026-12-01 指定：確認同仁修改救護紀錄表的內容分兩階段——
 *   第一階段：先篩出解鎖後還沒結案的，匯出 Excel（這裡；資料全在雲端工單上、不含病患資料，網頁直接下載）
 *   第二階段：依修改內容決定哪些要附佐證資料（含完整前後內容，只在救護科電腦產出）
 *
 * 篩選口徑與救護科電腦的 `tools/ems-report/revisionBatch.mjs` 一致：
 * 依解鎖時間（本機時區）判斷；追蹤狀態 waiting／expired／gaveUp 算未結案；
 * superseded（結案前又解鎖一次的舊版）不列，以最後一次解鎖為準。
 * v1.42 起（使用者 2026-12-02：上個月沒結案的，下個月還是要考慮）**迄日以前解鎖、還沒結案的全部列**，
 * 起日以前解鎖的在備註寫明是更早留下的（跟第二階段的批次一樣：沒結案的會一直跟到結案為止）。
 * ⚠️ 不經網頁的本機手動解鎖沒有工單，這份清單看不到（救護科電腦的第二階段摘要才算得到）。
 */
import type { UnlockRequest, UnlockRevisionState } from '../types/unlockRequest';
import type { DateRange, OpenRevisionCase } from '../types/revisionCheck';
import { toDateKey } from './revisionCheckLogic';

/** Excel 的欄位（順序即輸出順序；v1.42 起照使用者 2026-12-02 給的格式，只留這六欄）。 */
export const OPEN_REVISION_COLUMNS: readonly string[] = ['編號', 'TEMSIS', '分隊', '解鎖時間', '申請事由', '備註'];

/** 算未結案的追蹤狀態。 */
const OPEN_STATES: readonly OpenRevisionCase['state'][] = ['waiting', 'expired', 'gaveUp'];

/** Excel 欄寬（字寬單位）的上下限：太窄看不到、太寬要一直往右捲。 */
const COLUMN_WIDTH = { min: 8, max: 50, padding: 2 } as const;

function isOpenState(state: UnlockRevisionState): state is OpenRevisionCase['state'] {
  return (OPEN_STATES as readonly string[]).includes(state);
}

/** ISO 字串 → 本機時區的 `YYYY-MM-DD`；空字串或不合法回傳 null。 */
function isoToDateKey(iso: string): string | null {
  const date = new Date(iso);
  return !iso || Number.isNaN(date.getTime()) ? null : toDateKey(date);
}

/**
 * 挑出迄日（含）以前解鎖、還沒結案的工單，依解鎖時間由早到晚排；起日以前解鎖的標成更早留下的。
 *
 * @param requests 解鎖工單（管理員看得到全部）
 * @param range 這一批的期間（依解鎖時間，起訖日都含）
 */
export function selectOpenRevisionCases(requests: readonly UnlockRequest[], range: DateRange): OpenRevisionCase[] {
  const cases: OpenRevisionCase[] = [];
  for (const request of requests) {
    const { revision } = request;
    if (!revision || !isOpenState(revision.state)) continue;
    const day = isoToDateKey(revision.backedUpAt);
    if (!day || day > range.end) continue;
    cases.push({
      temsis: request.temsis,
      squad: request.result?.squad ?? '',
      unlockedAt: revision.backedUpAt,
      lastCheckedAt: revision.lastCheckedAt ?? '',
      reason: request.reason,
      state: revision.state,
      carriedOver: day < range.start,
    });
  }
  return cases.sort((left, right) => Date.parse(left.unlockedAt) - Date.parse(right.unlockedAt));
}

/** ISO 字串 → 本機時區的 `YYYY-MM-DD HH:mm`；空字串或不合法回傳空字串。 */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${toDateKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 備註欄（狀態的說法與救護科電腦一致）；更早留下的先寫明，幾句之間用「；」隔開。 */
export function openRevisionNote(item: OpenRevisionCase): string {
  const notes = [item.carriedOver ? '更早解鎖，到現在還沒結案' : ''];
  if (item.state === 'expired') notes.push('解鎖太久沒結案，已停止追蹤');
  else if (item.state === 'gaveUp') notes.push('比對一直失敗，請到系統核對');
  else if (!item.lastCheckedAt) notes.push('還沒確認過結案狀態');
  return notes.filter(Boolean).join('；');
}

/** Excel 第 1 列的大標：有更早留下的就分開寫件數。 */
export function openRevisionTitle(cases: readonly OpenRevisionCase[], range: DateRange): string {
  const carried = cases.filter((item) => item.carriedOver).length;
  const period = `${range.start} ~ ${range.end}`;
  if (carried === 0) return `解鎖後未結案（${period}，依解鎖時間；共 ${cases.length} 件）`;
  return `解鎖後未結案（${period} 解鎖 ${cases.length - carried} 件，加上更早解鎖、到現在還沒結案 ${carried} 件；共 ${cases.length} 件）`;
}

/** 編號：補零到至少 2 位，件數破百補到 3 位（與救護科電腦的編號同一套）。 */
function caseNumber(index: number, total: number): string {
  return String(index + 1).padStart(Math.max(2, String(total).length), '0');
}

/** Excel 的資料列（不含欄名），欄位順序同 `OPEN_REVISION_COLUMNS`。 */
export function buildOpenRevisionRows(cases: readonly OpenRevisionCase[]): string[][] {
  return cases.map((item, index) => [
    caseNumber(index, cases.length), item.temsis, item.squad, formatDateTime(item.unlockedAt), item.reason, openRevisionNote(item),
  ]);
}

/** 下載的檔名，例如 `未結案清單_2026-11-01至2026-11-30.xlsx`。 */
export function openRevisionFileName(range: DateRange): string {
  return `未結案清單_${range.start}至${range.end}.xlsx`;
}

/** 文字在 Excel 裡大約佔幾個字寬（中日韓全形字算 2）；多行取最長的一行。 */
function displayWidth(text: string): number {
  return Math.max(0, ...text.split('\n').map((line) =>
    [...line].reduce((width, char) => width + (/[ᄀ-ￜ]/.test(char) ? 2 : 1), 0)));
}

/** 依欄名與內容算每一欄的寬度（有上下限）。 */
export function openRevisionColumnWidths(rows: readonly string[][]): number[] {
  return OPEN_REVISION_COLUMNS.map((name, column) => {
    const widest = Math.max(displayWidth(name), ...rows.map((row) => displayWidth(row[column] ?? '')));
    return Math.min(COLUMN_WIDTH.max, Math.max(COLUMN_WIDTH.min, widest + COLUMN_WIDTH.padding));
  });
}

/** 一個分隊幾件（件數多的排前面，同件數依分隊名），面板上一眼看出要催哪幾隊。 */
export function countOpenBySquad(cases: readonly OpenRevisionCase[]): { squad: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of cases) {
    const squad = item.squad || '分隊不明';
    counts.set(squad, (counts.get(squad) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([squad, count]) => ({ squad, count }))
    .sort((left, right) => right.count - left.count || left.squad.localeCompare(right.squad, 'zh-Hant'));
}
