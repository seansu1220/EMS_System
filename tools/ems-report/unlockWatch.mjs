/**
 * 常駐監看線上解鎖工單：**有人在網頁上掛新的申請，就立刻處理**。
 *
 * 與一次性的 `unlock-online` 差在「不結束」：登入一次之後就一直開著，
 * 每隔一段時間問雲端有沒有新工單，有就馬上做。
 *
 * ⚠ 這**不是繞過驗證碼**。驗證碼仍然由使用者本人輸入過一次，
 *   之後只是**不讓那次登入過期**——等同你自己開著分頁不關。
 *   真的被伺服器踢掉時，會停下來請本人再輸入一次，絕不自動辨識（見 TOOLS_SPEC 0.3）。
 *
 * 能這樣做的前提是該系統採**閒置逾時**（使用者 2026-08-06 判斷），
 * 因此定期做一次無害的切頁就能續命。若實際上有絕對上限，掉線時會照樣要求重新登入，
 * 程式不會因此壞掉，只是要多打幾次驗證碼——所以這個設計不賭那個前提。
 */
import { UNLOCK } from './config.mjs';
import { resetStuckDevicesSafely } from './deviceReset.mjs';
import { getRecentRange } from './dateRange.mjs';
import { log } from './logger.mjs';
import { gotoRecordQuery } from './navigation.mjs';
import { createMonthlyOpenList } from './openRevisionList.mjs';
import { checkRevisionsSafely } from './revisionCheck.mjs';
import { handleRevisionReportRequest } from './revisionMonthly.mjs';
import { createDailyTrigger, shouldBackupRequest } from './revisionTrack.mjs';
import { ensureSignedIn, isSignedIn } from './session.mjs';
import { runUnlockFlow, printUnlockSummary } from './unlock.mjs';
import {
  fetchPendingRequests,
  fetchRevisionCheckRequest,
  markRevisionCheckRunning,
  markRunning,
  resetToPending,
  saveResult,
  saveRevisionCheckResult,
} from './unlockQueue.mjs';
import { maskCode } from './sheetFields.mjs';

/** 把毫秒說成人話（給「已連續登入多久」用）。 */
function describeDuration(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} 分鐘`;
  return `${Math.floor(minutes / 60)} 小時 ${minutes % 60} 分`;
}

/**
 * 在終端機響一聲。
 *
 * 掉線是「需要人回來處理」的唯一時刻，而人多半不在螢幕前。
 * 響一下至少讓還在辦公室的人聽得到（半夜當然沒用，但那時本來就沒人）。
 */
function beep(times = 3) {
  for (let count = 0; count < times; count += 1) process.stdout.write(String.fromCharCode(7));
}

/** HH:mm，讓畫面上每一行看得出是什麼時候發生的。 */
function clock(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 心跳：做一次無害的切頁，讓伺服器知道這個 session 還有人在用。
 *
 * 用「切到救護紀錄表查詢頁」而不是重新整理：這是流程本來就會走的動作，
 * 對系統來說跟平常操作沒有兩樣，也不會送出任何查詢或改動任何資料。
 *
 * @returns {Promise<boolean>} 心跳之後是否仍在登入狀態
 */
export async function heartbeat(session) {
  try {
    await gotoRecordQuery(session.page);
  } catch (error) {
    // 切頁失敗多半就是被踢回登入頁了，交給下面的檢查判定。
    log.info(`心跳時切頁沒成功（${error instanceof Error ? error.message : error}），檢查是否還登入著`);
  }
  return isSignedIn(session.page);
}

/**
 * 取「此刻」的查詢期間，並記在 session 上。
 *
 * **每批工單都要重算**：監看是整天、甚至跨夜開著的，若沿用開視窗那一刻算好的期間，
 * 過了午夜之後迄日就永遠停在昨天，當天新報的案件會全部落在期間外而被誤判成「查無案件」
 * （使用者 2026-09-10 回報：視窗從 9/9 開著，9/10 的案件解不到）。
 *
 * @param {import('./session.mjs').EmsSession & {range?: import('./dateRange.mjs').MonthRange}} session
 * @param {Date} [now] 基準時間（可注入以便測試）
 * @returns {import('./dateRange.mjs').MonthRange} 這一批要用的查詢期間
 */
export function refreshQueryRange(session, now = new Date()) {
  const range = getRecentRange(UNLOCK.lookbackMonths, now);
  const previous = session.range;
  if (previous && previous.end !== range.end) {
    log.info(`[${clock(now)}] 已跨日，查詢期間更新為 ${range.start} ~ ${range.end}`);
  }
  session.range = range;
  return range;
}

/**
 * 這一筆是不是**真的處理到了**（純函式，方便測試）。
 *
 * 用途：決定要不要多花一次登入檢查。不在這個名單裡的狀態
 * （查無案件、需人工處理…）都有可能是**登入掉了**造成的假象，
 * 那種情況必須把工單退回待處理，不可以寫成失敗。
 *
 * ⚠ **新增解鎖路徑時務必同步把它的成功狀態加進來**（2026-09-11 踩到）：
 * 第二條路徑的 `已解除佔用` 一開始漏在這裡，於是一筆**已經把佔用紀錄刪掉**的工單，
 * 只要那一瞬間登入檢查沒過就會被退回待處理、結果也不寫——
 * 刪除已經發生而且不可復原，網頁上卻看不到，下一輪還會再跑一次。
 *
 * 試跑才會出現的狀態（`已定位`／`已定位佔用`）刻意不列入：
 * 監看一律以正式模式跑（`dryRun: false`），真的出現它們代表有別的地方不對勁，
 * 這時多檢查一次登入反而是對的。
 *
 * @param {string} status `UnlockOutcome.status`
 * @returns {boolean}
 */
export function isHandledOutcome(status) {
  return status === '已解鎖' || status === '已解除佔用' || status === '無需處理';
}

/**
 * 處理一批工單，逐筆回寫。
 *
 * **掉線時不可以把案件寫成失敗**：那種「查無案件」是因為根本沒登入，
 * 不是案件真的有問題。這種情況把工單退回「待處理」，下一輪重新登入後再跑。
 *
 * @returns {Promise<{done: number, requeued: number}>}
 */
export async function processBatch(session, queue, requests) {
  let requeued = 0;
  const outcomes = await runUnlockFlow(session, {
    temsisList: requests.map((request) => request.temsis),
    // 結案後比對的結果要寫回同一張工單，所以把工單編號一起帶進去。
    requestIds: requests.map((request) => request.id),
    // 功能上線（2026-11-03 13:40）以前送出的申請不備份、不追蹤（使用者指定）。
    skipBackup: requests.map((request) => !shouldBackupRequest(request.requestedAt, UNLOCK.backup.trackRequestsFrom)),
    // 現算而不是沿用開視窗時的快照，跨夜之後才不會漏掉當天的案件。
    range: refreshQueryRange(session),
    dryRun: false,
    onCaseStart: (_temsis, index) => markRunning(queue, requests[index].id),
    onCaseDone: async (outcome, index) => {
      // 只有「看起來失敗」時才多花一次檢查，成功的案件不必浪費時間。
      if (!isHandledOutcome(outcome.status)) {
        if (!(await isSignedIn(session.page))) {
          log.warn(`　登入已掉線，這一筆沒有真的處理到，退回待處理：${maskCode(outcome.temsis)}`);
          await resetToPending(queue, requests[index].id);
          requeued += 1;
          return;
        }
      }
      await saveResult(queue, requests[index].id, outcome);
    },
  });
  printUnlockSummary(outcomes, { dryRun: false });
  return { done: outcomes.length - requeued, requeued };
}

/**
 * 監看主迴圈（**不會自己結束**，關掉視窗或按 Ctrl+C 才停）。
 *
 * @param {import('./session.mjs').EmsSession} session
 *   已登入的工作階段（查詢期間不必先算好，每批工單都會由
 *   {@link refreshQueryRange} 現算，跨夜才不會沿用昨天的迄日）
 * @param {import('./unlockQueue.mjs').QueueSession} queue
 * @param {{dryRun: boolean, shouldStop: () => boolean}} options
 *   `dryRun`＝true 時只監看與心跳、不解鎖也不回寫
 *   （這正好可以拿來實測「登入到底能撐多久」）
 * @param {{fetchPending?: Function, processBatch?: Function, heartbeat?: Function,
 *   ensureSignedIn?: Function, resetDevices?: Function, checkRevisions?: Function,
 *   dailyTrigger?: {isDue: () => boolean, markDone: () => void},
 *   revisionRequests?: {fetch: Function, markRunning: Function, saveResult: Function},
 *   monthlyOpenList?: {dueMonth: Function, run: Function},
 *   handleReportRequest?: Function}} [deps]
 *   碰外部世界的事都可以換成替身，測試才跑得起來
 *   （比照 `locateUnlockTarget` 的既有作法）；`dailyTrigger` 換掉就能測「跨日」，
 *   `revisionRequests` 換掉就能測「管理員按了立即比對」。
 *
 * **開啟時與每天一次**（跨日後的第一輪）會確認解鎖過的案件結案了沒，結案就比對
 * 解鎖前後的紀錄表（見 `revisionCheck.mjs`，使用者 2026-11-03 指定）。試跑模式不做。
 * 管理員在網頁按「立即比對」（v1.55）時，下一輪（最慢 `pollMs`）就做一次，結果寫回網頁。
 * 管理員在網頁按「匯出修改紀錄」（v1.56）時，下一輪就在本機產出 Excel（不必登入救護系統，掉線時也做）。
 *
 * **每月 1 日中午自動鎖定之後**（v1.70）會先確認一輪結案，再把上個月還沒結案的產成 Excel
 * （見 `openRevisionList.mjs`）；那時掉線就等重新登入後補做。
 *
 * **每次剛登入後**（監看開啟時、掉線重新登入後）會先重置裝置管理裡
 * 卡在「持續取得資料」的裝置（見 `deviceReset.mjs`，使用者 2026-10-29 指定）。
 * 台數多時一輪近一小時，因此**每做完一台就先看有沒有新的解鎖申請**，有就先處理。
 */
export async function runUnlockWatch(session, queue, options, deps = {}) {
  const fetchPending = deps.fetchPending ?? fetchPendingRequests;
  const runBatch = deps.processBatch ?? processBatch;
  const beat = deps.heartbeat ?? heartbeat;
  const ensureLogin = deps.ensureSignedIn ?? ensureSignedIn;
  const resetDevices = deps.resetDevices ?? resetStuckDevicesSafely;
  const checkRevisions = deps.checkRevisions ?? checkRevisionsSafely;
  const daily = deps.dailyTrigger ?? createDailyTrigger();
  const monthlyOpenList = deps.monthlyOpenList ?? createMonthlyOpenList();
  const revisionRequests = deps.revisionRequests ?? {
    fetch: fetchRevisionCheckRequest,
    markRunning: markRevisionCheckRunning,
    saveResult: saveRevisionCheckResult,
  };
  const handleReport = deps.handleReportRequest ?? handleRevisionReportRequest;
  const { pollMs, heartbeatMs, statusEveryMs, reloginWaitMs, reloginRemindEveryMs } = UNLOCK.watch;
  const startedAt = Date.now();
  /** 最近一次登入成功的時間；掉線期間為 null。這才是「連續登入多久」的基準。 */
  let signedInSince = Date.now();
  let lastHeartbeat = Date.now();
  let lastStatus = Date.now();
  let handled = 0;

  /**
   * 重置卡住的裝置，每台之間穿插處理新的解鎖申請（使用者 2026-10-29 選定）。
   * 試跑模式不按任何鈕、不會花時間，也就不必穿插。
   */
  const resetDevicesNow = (dryRun) => resetDevices(session, {
    dryRun,
    shouldStop: options.shouldStop,
    betweenDevices: dryRun ? undefined : async () => {
      const pending = await fetchPending(queue).catch(() => []);
      if (pending.length === 0) return false;
      log.step(`[${clock()}] 重置裝置途中收到 ${pending.length} 筆解鎖申請，先處理`);
      const result = await runBatch(session, queue, pending);
      handled += result.done;
      lastHeartbeat = Date.now();
      return true;
    },
  });

  log.step('進入常駐監看');
  log.info(`每 ${pollMs / 1000} 秒查一次有沒有新工單；每 ${heartbeatMs / 60000} 分鐘維持一次登入。`);
  if (options.dryRun) {
    log.warn('本次為試跑：只監看與維持登入，**不會解鎖也不會回寫**。');
    log.info('（拿它放著跑就能看出登入到底能撐多久——掉線時畫面上會出現重新登入的提示。）');
  } else {
    log.info('有人在網頁上送出申請後，最慢一輪就會被處理，不需要你再做任何事。');
  }
  log.info('要結束請直接關掉這個視窗，或按 Ctrl+C。');

  // 剛登入完成：先把卡住的裝置重置一輪（試跑時只回報）。
  await resetDevicesNow(options.dryRun);

  /**
   * 確認解鎖過的案件結案了沒（開啟時一次、之後每天一次、管理員按「立即比對」時；試跑不做）。
   * 有還沒處理的「立即比對」就一併認領，做完把結果寫回網頁——每天那一輪剛好碰上也算數，不必連做兩次。
   *
   * @param {unknown} [requestedAt] 呼叫端已經讀到的請求時間；沒給就自己讀一次
   */
  const checkRevisionsNow = async (requestedAt) => {
    if (options.dryRun) return;
    // 要在確認**之前**問：確認到一半才跨過鎖定時間的，那一輪不算「鎖定後確認」，留給下一輪。
    const listMonth = await monthlyOpenList.dueMonth();
    const checkStartedAt = new Date();
    const pendingRequest = requestedAt ?? await revisionRequests.fetch(queue);
    const claimed = pendingRequest ? await revisionRequests.markRunning(queue, pendingRequest) : false;
    const summary = await checkRevisions(session, { queue });
    if (claimed) await revisionRequests.saveResult(queue, summary);
    daily.markDone();
    if (listMonth) await monthlyOpenList.run(queue, listMonth, checkStartedAt);
    lastHeartbeat = Date.now(); // 剛剛才操作過系統，心跳時間重算
  };
  await checkRevisionsNow();

  /** 目前是不是處在「掉線、等使用者回來登入」的狀態。 */
  let waitingForLogin = false;
  let lastReminder = 0;

  /** 動手之前先確認還登入著；等不到就轉成「等重新登入」並回傳 false，免得整批被寫成失敗。 */
  const confirmSignedIn = async () => {
    const loginState = await ensureLogin(session, { timeoutMs: reloginWaitMs });
    if (loginState === '等不到') {
      waitingForLogin = true;
      lastReminder = Date.now();
      signedInSince = null;
      return false;
    }
    if (loginState === '重新登入') {
      signedInSince = Date.now();
      await resetDevicesNow(false);
    }
    return true;
  };

  while (!options.shouldStop()) {
    // 管理員在網頁按了「匯出修改紀錄」（v1.56）：只讀本機檔案與雲端工單，不必登入，掉線時照樣做。
    if (!options.dryRun) await handleReport(queue);

    // 掉線時**不做任何解鎖動作**，只反覆等使用者回來登入。
    // 等不到不是失敗，跑下一輪再等——監看永遠不會因為沒人在而自己結束。
    if (waitingForLogin) {
      const result = await ensureLogin(session, { timeoutMs: reloginWaitMs });
      if (result === '等不到') {
        if (Date.now() - lastReminder >= reloginRemindEveryMs) {
          lastReminder = Date.now();
          beep();
          log.warn(`[${clock()}] 還在等你回來登入。這段期間送出的申請都會留在「待處理」，登入後會一起處理。`);
        }
        continue;
      }
      waitingForLogin = false;
      signedInSince = Date.now();
      lastHeartbeat = Date.now();
      log.ok(`[${clock()}] 已重新登入，繼續監看`);
      await resetDevicesNow(options.dryRun);
    }

    const requests = await fetchPending(queue).catch((error) => {
      // 雲端讀不到多半是網路暫時斷了，不該讓整個監看死掉。
      log.warn(`[${clock()}] 查不到雲端工單（下一輪再試）：${error.message}`);
      return [];
    });

    if (requests.length > 0) {
      log.step(`[${clock()}] 收到 ${requests.length} 筆新工單`);
      for (const [position, request] of requests.entries()) {
        log.info(
          `  ${position + 1}. ${maskCode(request.temsis)}　`
            + `${request.requestedByName || '（未記錄申請人）'}　${request.reason || '（沒填事由）'}`,
        );
      }
      if (options.dryRun) {
        log.warn('　試跑模式：不處理這幾筆，它們會留在「待處理」。');
      } else {
        if (!(await confirmSignedIn())) continue;
        const result = await runBatch(session, queue, requests);
        handled += result.done;
        lastHeartbeat = Date.now(); // 剛剛才操作過系統，心跳時間重算
        if (result.requeued > 0) {
          log.warn(`有 ${result.requeued} 筆因為掉線沒處理到，已退回待處理，下一輪會再跑。`);
        }
      }
    }

    if (Date.now() - lastHeartbeat >= heartbeatMs) {
      const alive = await beat(session);
      lastHeartbeat = Date.now();
      if (!alive) {
        beep();
        log.warn(
          `[${clock()}] 登入已被伺服器結束（連續登入了 ${describeDuration(Date.now() - signedInSince)}）。`
            + '請到瀏覽器重新輸入驗證碼；在那之前工單會排隊等著，監看不會結束。',
        );
        waitingForLogin = true;
        lastReminder = Date.now();
        signedInSince = null;
        continue;
      }
    }

    // 剛過每月自動鎖定的時間：先切一次頁確認真的還登入著（不然整輪都會確認失敗），再確認結案並產出未結案清單。
    if (!options.dryRun && await monthlyOpenList.dueMonth()) {
      await beat(session);
      if (!(await confirmSignedIn())) continue;
      await checkRevisionsNow();
    }

    // 跨日了：再確認一輪結案（掉線期間不做，等重新登入後的下一輪）。
    if (daily.isDue()) await checkRevisionsNow();

    // 管理員在網頁按了「立即比對」（v1.55）：先確認還登入著再做（掉線期間不做，等重新登入後的下一輪）。
    if (!options.dryRun) {
      const requestedAt = await revisionRequests.fetch(queue);
      if (requestedAt) {
        log.step(`[${clock()}] 管理員在網頁上要求立即比對`);
        if (!(await confirmSignedIn())) continue;
        await checkRevisionsNow(requestedAt);
      }
    }

    if (Date.now() - lastStatus >= statusEveryMs) {
      lastStatus = Date.now();
      log.info(
        `[${clock()}] 監看中｜已連續登入 ${describeDuration(Date.now() - signedInSince)}`
          + `｜這次已處理 ${handled} 筆`,
      );
    }

    await session.page.waitForTimeout(pollMs).catch(() => {});
  }

  log.step('收到結束指示，停止監看');
  log.info(`這次總共處理了 ${handled} 筆，監看了 ${describeDuration(Date.now() - startedAt)}。`);
}
