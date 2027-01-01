/**
 * 第一階段「未結案清單」的篩選與表格內容（純函式，不依賴 React、不碰 Firestore）。
 *
 * 使用者 2026-12-01 指定：確認同仁修改救護紀錄表的內容分兩階段——
 *   第一階段：先篩出解鎖後還沒結案的，匯出 Excel（這裡；資料全在雲端工單上、不含病患資料，網頁直接下載）
 *   第二階段：依修改內容決定哪些要附佐證資料（含完整前後內容，只在救護科電腦產出）
 *
 * 篩選口徑與救護科電腦的 `tools/ems-report/revisionBatch.mjs` 一致：
 * v1.42 起依**申請時間**（工單 `requestedAt`，本機時區）判斷、起訖日都含（使用者 2026-12-02：依申請解鎖的時間比較好分別）；
 * 追蹤狀態 waiting／expired／gaveUp／missing（系統查不到、可能已刪除）算未結案；testCase（已改成測試案件）不算未結案，另外放一張；superseded（結案前又解鎖一次的舊版）不列，以最後一次解鎖為準。
 * 11 月申請的不管多久才結案都屬於 11 月那批：還沒結案的就在 11 月的清單裡催。
 * ⚠️ 救護科電腦每月鎖定後自動產出的那份（`tools/ems-report/openRevisionList.mjs`，v1.50.2）口徑、欄位、檔名相同，要改一起改。
 * ⚠️ 不經網頁的本機手動解鎖沒有工單，這份清單看不到（救護科電腦的第二階段摘要才算得到）。
 */
import type { UnlockRequest, UnlockRevisionState } from '../types/unlockRequest';
import type { DateRange, OpenRevisionCase } from '../types/revisionCheck';
import { toDateKey } from './revisionCheckLogic';

/**
 * Excel 的欄位（順序即輸出順序）：使用者 2026-12-02 給的格式（編號、TEMSIS、分隊、解鎖時間、申請事由、備註），
 * 期間改依申請時間後在解鎖時間前面加「申請時間」，一眼對得上選的期間；
 * v1.51 分隊後面加「申請人」（使用者 2027-01-01：第一張表就要看得到誰申請）。
 */
export const OPEN_REVISION_COLUMNS: readonly string[] = ['編號', 'TEMSIS', '分隊', '申請人', '申請時間', '解鎖時間', '申請事由', '備註'];

/** 算未結案的追蹤狀態。 */
const OPEN_STATES: readonly OpenRevisionCase['state'][] = ['waiting', 'expired', 'gaveUp', 'missing'];

/** Excel 欄寬（字寬單位）的上下限：太窄看不到、太寬要一直往右捲。 */
const COLUMN_WIDTH = { min: 8, max: 50, padding: 2 } as const;

/** 已改成測試案件的狀態：不算未結案，另外放一張。 */
const TEST_STATES: readonly OpenRevisionCase['state'][] = ['testCase'];

function isOneOf(state: UnlockRevisionState, wanted: readonly OpenRevisionCase['state'][]): state is OpenRevisionCase['state'] {
  return (wanted as readonly string[]).includes(state);
}

/** ISO 字串 → 本機時區的 `YYYY-MM-DD`；空字串或不合法回傳 null。 */
function isoToDateKey(iso: string): string | null {
  const date = new Date(iso);
  return !iso || Number.isNaN(date.getTime()) ? null : toDateKey(date);
}

/**
 * 挑出這段期間申請、還沒結案的工單，依申請時間由早到晚排。
 *
 * @param requests 解鎖工單（管理員看得到全部）
 * @param range 這一批的期間（依申請時間，起訖日都含）
 */
export function selectOpenRevisionCases(requests: readonly UnlockRequest[], range: DateRange): OpenRevisionCase[] {
  return selectCases(requests, range, OPEN_STATES);
}

/** 挑出這段期間申請、已改成測試案件的工單（排序同上）。 */
export function selectTestRevisionCases(requests: readonly UnlockRequest[], range: DateRange): OpenRevisionCase[] {
  return selectCases(requests, range, TEST_STATES);
}

function selectCases(
  requests: readonly UnlockRequest[], range: DateRange, states: readonly OpenRevisionCase['state'][],
): OpenRevisionCase[] {
  const cases: OpenRevisionCase[] = [];
  for (const request of requests) {
    const { revision } = request;
    if (!revision || !isOneOf(revision.state, states)) continue;
    const day = isoToDateKey(request.requestedAt);
    if (!day || day < range.start || day > range.end) continue;
    cases.push({
      temsis: request.temsis,
      squad: request.result?.squad ?? '',
      applicant: request.applicantName || request.requestedByName,
      requestedAt: request.requestedAt,
      unlockedAt: revision.backedUpAt,
      lastCheckedAt: revision.lastCheckedAt ?? '',
      checkNote: revision.checkNote ?? '',
      reason: request.reason,
      state: revision.state,
    });
  }
  return cases.sort((left, right) => Date.parse(left.requestedAt) - Date.parse(right.requestedAt));
}

/** ISO 字串 → 本機時區的 `YYYY-MM-DD HH:mm`；空字串或不合法回傳空字串。 */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${toDateKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 備註欄（與救護科電腦的說法一致）。 */
export function openRevisionNote(item: OpenRevisionCase): string {
  if (item.checkNote) return item.checkNote;
  if (item.state === 'testCase') return `${formatDateTime(item.lastCheckedAt)} 確認，目前是測試案件`;
  if (item.state === 'expired') return '解鎖太久沒結案，已停止追蹤';
  if (item.state === 'gaveUp') return '比對一直失敗，請到系統核對';
  if (item.state === 'missing') return '系統查不到這張紀錄表（可能已刪除），請到系統確認';
  return item.lastCheckedAt ? '' : '剛解鎖，還沒輪到確認，請到系統看有沒有結案';
}

/** Excel 第 1 列的大標。 */
export function openRevisionTitle(cases: readonly OpenRevisionCase[], range: DateRange): string {
  return `解鎖後未結案（${range.start} ~ ${range.end} 申請的，依申請時間；共 ${cases.length} 件）`;
}

/** 「測試案件」分頁第 1 列的大標。 */
export function testRevisionTitle(cases: readonly OpenRevisionCase[], range: DateRange): string {
  return `已改成測試案件，不算未結案（${range.start} ~ ${range.end} 申請的；共 ${cases.length} 件）`;
}

/** 編號：補零到至少 2 位，件數破百補到 3 位（與救護科電腦的編號同一套）。 */
function caseNumber(index: number, total: number): string {
  return String(index + 1).padStart(Math.max(2, String(total).length), '0');
}

/** Excel 的資料列（不含欄名），欄位順序同 `OPEN_REVISION_COLUMNS`。 */
export function buildOpenRevisionRows(cases: readonly OpenRevisionCase[]): string[][] {
  return cases.map((item, index) => [
    caseNumber(index, cases.length), item.temsis, item.squad, item.applicant, formatDateTime(item.requestedAt),
    formatDateTime(item.unlockedAt), item.reason, openRevisionNote(item),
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
