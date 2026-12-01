/**
 * 「比對與匯出」分頁的**第一階段：下載未結案清單**（v1.41，**只有管理員看得到**，使用者 2026-12-01 指定）。
 *
 * 確認同仁修改救護紀錄表分兩階段：第一階段先篩出解鎖後還沒結案的匯出 Excel（這裡，用來催分隊結案）；
 * 第二階段依修改內容決定哪些要附佐證資料（下方 `RevisionReportPanel`，救護科電腦產出）。
 * 清單全取自雲端工單、不含病患資料，所以直接在網頁產檔下載，不必等救護科電腦。
 * v1.42 起（使用者 2026-12-02）：欄位照使用者給的格式只留六欄；迄日以前解鎖、還沒結案的全部列
 * （更早解鎖、上一批就沒結案的照樣要催，備註寫明）。
 * 篩選與表格內容在 `lib/openRevisionLogic`，產檔在 `services/openRevisionExport`，這裡只負責顯示與按鈕。
 */
import { useMemo, useState } from 'react';
import { downloadOpenRevisionWorkbook } from '../services/openRevisionExport';
import { countOpenBySquad, selectOpenRevisionCases } from '../lib/openRevisionLogic';
import { formatMoment, previousMonthRange, validateDateRange } from '../lib/revisionCheckLogic';
import type { DateRange } from '../types/revisionCheck';
import type { UnlockRequest } from '../types/unlockRequest';
import { Button, Card, ErrorBanner, INPUT_CLASS } from './ui';

/** 各分隊件數那一行最多列幾隊（其餘寫「等 N 隊」），免得一長串擠滿畫面。 */
const MAX_SQUADS_SHOWN = 8;

/** 最近一次確認結案狀態的時間（取所有件裡最新的）；都沒確認過回傳空字串。 */
function latestCheckedAt(isoList: string[]): string {
  return isoList.filter(Boolean).sort().pop() ?? '';
}

export function OpenRevisionPanel({ requests }: { requests: UnlockRequest[] | null }) {
  const [range, setRange] = useState<DateRange>(() => previousMonthRange(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rangeError = validateDateRange(range);
  const cases = useMemo(
    () => (requests && !rangeError ? selectOpenRevisionCases(requests, range) : []),
    [requests, range, rangeError],
  );
  const squads = useMemo(() => countOpenBySquad(cases), [cases]);
  const carriedCount = cases.filter((item) => item.carriedOver).length;
  const checkedAt = latestCheckedAt(cases.map((item) => item.lastCheckedAt));

  async function handleDownload() {
    if (rangeError) {
      setError(rangeError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await downloadOpenRevisionWorkbook(cases, range);
    } catch (downloadError) {
      setError((downloadError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const squadText = squads.slice(0, MAX_SQUADS_SHOWN).map(({ squad, count }) => `${squad} ${count}`).join('、')
    + (squads.length > MAX_SQUADS_SHOWN ? ` 等 ${squads.length} 隊` : '');

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-slate-800">第一階段：下載未結案清單</h2>
        <p className="mt-1 text-xs text-slate-500">
          依解鎖時間挑出期間內、分隊還沒改完結案的案件，直接在這裡下載 Excel（編號、TEMSIS、分隊、解鎖時間、申請事由、備註），
          用來催分隊結案。起日以前解鎖、到現在還沒結案的也一起列（備註寫「更早解鎖」），沒結案的會一直跟到結案為止。
          清單不含病患資料，不必等救護科電腦。是否結案是救護科電腦最近一次確認的結果（每天一次）；
          要最新的，先按上方「立即比對」，完成後再下載。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          className={`${INPUT_CLASS} w-auto`}
          value={range.start}
          disabled={busy}
          onChange={(event) => setRange((current) => ({ ...current, start: event.target.value }))}
          aria-label="未結案清單起日"
        />
        <span className="text-sm text-slate-500">至</span>
        <input
          type="date"
          className={`${INPUT_CLASS} w-auto`}
          value={range.end}
          disabled={busy}
          onChange={(event) => setRange((current) => ({ ...current, end: event.target.value }))}
          aria-label="未結案清單迄日"
        />
        <Button variant="secondary" disabled={busy} onClick={() => setRange(previousMonthRange(new Date()))}>
          上個月
        </Button>
        <Button disabled={requests === null || busy || rangeError !== null} onClick={handleDownload}>
          {busy ? '產生中…' : '下載 Excel'}
        </Button>
      </div>

      <p className="text-sm text-slate-700">
        {requests === null && '讀取中…'}
        {requests !== null && rangeError && rangeError}
        {requests !== null && !rangeError && (cases.length === 0
          ? '這段期間沒有未結案的案件。'
          : `未結案 ${cases.length} 件${carriedCount > 0 ? `（其中更早解鎖的 ${carriedCount} 件）` : ''}：${squadText}。`)}
        {requests !== null && !rangeError && checkedAt && `（最近確認 ${formatMoment(checkedAt)}）`}
      </p>
      <ErrorBanner message={error} />
    </Card>
  );
}
