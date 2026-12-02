/**
 * 「比對與匯出」分頁的「匯出解鎖修改紀錄」面板（v1.38 起，**只有管理員看得到**，使用者 2026-11-03 指定）。
 * v1.41 起是確認同仁修改內容的**第二階段**（使用者 2026-12-01 指定）：未結案清單改由上方第一階段在網頁直接下載，
 * 這份只列已結案的，使用者依修改內容決定哪些要附佐證資料；同一批重新匯出時已填的會保留。
 * v1.42 起（使用者 2026-12-02）：審核欄接在「已結案-修改內容」分頁最後兩欄；期間依**申請時間**，
 * 每一件只屬於它申請的那一批——列過的不會出現在別批，後來才結案的再匯出同一批就補進來；
 * 面板顯示每一批已列幾件、還沒補進來幾件、還沒結案幾件。
 *
 * 選期間（預設上個月，可調到日）按「匯出」→ 救護科電腦的監看程式下一輪就在**那台電腦上**產出 Excel：
 * 已結案每一件的修改內容（原內容 → 修改後）、申請事由與佐證審核欄。
 * 報表含病患資料，**只存在救護科電腦、不上雲**（使用者選定只做電腦端完整版），所以網頁沒有下載，
 * 只顯示檔名與件數。v1.39 起每個期間一個資料夾：總表＋「已結案」原表資料夾，
 * 總表的編號點下去就開那一件的原表（使用者 2026-11-03：要分資料夾，看總表時才好對照原表）。
 * 階段判斷與期間計算在 `lib/revisionCheckLogic`，審到哪裡在 `lib/reviewProgressLogic`，這裡只負責顯示與按鈕。
 */
import { useEffect, useMemo, useState } from 'react';
import { requestRevisionReport, subscribeRevisionReport } from '../services/revisionCheckService';
import {
  controlPhase,
  formatMoment,
  isControlBusy,
  previousMonthRange,
  validateDateRange,
} from '../lib/revisionCheckLogic';
import { describeReviewProgress, summarizeReviewProgress } from '../lib/reviewProgressLogic';
import { UNLOCK_WATCH_POLL_SECONDS } from '../config/constants';
import type { AppUser } from '../types/user';
import type { DateRange, RevisionReportControl } from '../types/revisionCheck';
import type { UnlockRequest } from '../types/unlockRequest';
import { Button, Card, ErrorBanner, INPUT_CLASS } from './ui';

/**
 * 報表在救護科電腦上的位置（給人找檔案用；底下每個期間一個資料夾）。
 * v1.43 起（使用者 2026-12-02）：一個功能一個資料夾，跟捷徑放在一起，不再放 tools\ems-report\out\ 底下。
 */
const REPORT_FOLDER = '捷徑\\確認同仁修改救護紀錄表\\{起日}至{迄日}\\';

/** 目前狀態的一句話。 */
function describeReport(control: RevisionReportControl | null): string {
  const phase = controlPhase(control);
  if (phase === 'idle' || !control) return '還沒匯出過。';
  const period = `${control.rangeStart} ~ ${control.rangeEnd}`;
  if (phase === 'waiting') {
    return `已送出 ${period}（${formatMoment(control.requestedAt)}），等救護科電腦的監看程式接手；`
      + `監看開著的話約 ${UNLOCK_WATCH_POLL_SECONDS} 秒內會開始，一直沒動靜代表監看沒開。`;
  }
  if (phase === 'running') return `產出中：${period}（${formatMoment(control.startedAt)} 開始）…`;
  if (phase === 'failed') return `${period} 沒有產出：${control.errorMessage || '原因請看救護科電腦的監看視窗'}`;
  const openCount = control.openCount ?? 0;
  const added = control.addedCount;
  return `${formatMoment(control.finishedAt)} 已在救護科電腦產出「${control.fileName}」：`
    + `已結案 ${control.closedCount ?? 0} 件（有改動 ${control.changedCount ?? 0} 件`
    + (added !== null ? `；這次新列進 ${added} 件` : '') + '）'
    + (openCount > 0 ? `；這段期間申請、還沒結案的 ${openCount} 件不在這份，結案後再匯出這一批就會補進來。` : '。');
}

export function RevisionReportPanel({ user, requests }: { user: AppUser; requests: UnlockRequest[] | null }) {
  const [control, setControl] = useState<RevisionReportControl | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [range, setRange] = useState<DateRange>(() => previousMonthRange(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      subscribeRevisionReport(
        (next) => {
          setControl(next);
          setLoaded(true);
          setError(null);
        },
        (subscribeError) => setError(subscribeError.message),
      ),
    [],
  );

  async function handleExport() {
    const rangeError = validateDateRange(range);
    if (rangeError) {
      setError(rangeError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await requestRevisionReport(user, range);
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const phase = controlPhase(control);
  const progress = useMemo(() => (requests ? summarizeReviewProgress(requests) : null), [requests]);

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-slate-800">第二階段：匯出已結案修改內容（決定要不要附佐證）</h2>
        <p className="mt-1 text-xs text-slate-500">
          依<strong className="font-semibold text-slate-600">申請時間</strong>挑出這段期間申請、已結案的案件，在救護科電腦產出 Excel：
          「已結案-修改內容」分頁看每一件的原內容 → 修改後，最後兩欄「需附佐證資料」用下拉選「需附／不需附」、需要時寫「審核備註」；
          點「編號」就開那一件的解鎖前／結案後原表。
          <strong className="font-semibold text-slate-600">每一件只屬於它申請的那一批</strong>：列過的不會出現在別批；
          這段期間申請、後來才結案的，再匯出同一批（同樣的起訖日）就會補進來，已填的審核結果會保留（兩欄空白的就是還沒審的）。
          匯出前請先在 Excel 存檔並關掉。
          檔案含病患資料，只會產生在救護科電腦的 {REPORT_FOLDER}，網頁不提供下載。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          className={`${INPUT_CLASS} w-auto`}
          value={range.start}
          disabled={busy}
          onChange={(event) => setRange((current) => ({ ...current, start: event.target.value }))}
          aria-label="起日"
        />
        <span className="text-sm text-slate-500">至</span>
        <input
          type="date"
          className={`${INPUT_CLASS} w-auto`}
          value={range.end}
          disabled={busy}
          onChange={(event) => setRange((current) => ({ ...current, end: event.target.value }))}
          aria-label="迄日"
        />
        <Button variant="secondary" disabled={busy} onClick={() => setRange(previousMonthRange(new Date()))}>
          上個月
        </Button>
        <Button disabled={!loaded || busy || isControlBusy(control)} onClick={handleExport}>
          {busy ? '送出中…' : '匯出'}
        </Button>
      </div>

      <p className={`text-sm ${phase === 'failed' ? 'text-red-600' : 'text-slate-700'}`}>
        {loaded ? describeReport(control) : '讀取中…'}
      </p>
      <div className="text-sm text-slate-700">
        <p>
          <span className="font-semibold">審到哪裡</span>
          <span className="text-xs text-slate-500">（依網頁工單；不經網頁的本機手動解鎖不算在內）</span>
        </p>
        {progress ? (
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {describeReviewProgress(progress).map((line) => <li key={line}>{line}</li>)}
          </ul>
        ) : (
          <p className="mt-1">讀取中…</p>
        )}
      </div>
      <ErrorBanner message={error} />
    </Card>
  );
}
