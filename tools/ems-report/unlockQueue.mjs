/**
 * 線上解鎖工單：本機這一端。
 *
 * 流程是「網頁提出申請 → **這支程式來拿** → 實際解鎖 → 結果回寫網頁」。
 * 網頁那一端在 `src/services/unlockRequestService.ts`，欄位定義在
 * `src/types/unlockRequest.ts`，兩邊改欄位要一起改。
 *
 * ⚠ 為什麼實際解鎖不能放在雲端跑：
 *   1. 目標系統每次登入都要**驗證碼**，而本專案的鐵則是由使用者本人辨識、不自動破解
 *   2. 放到 Cloud Functions 就得把救護系統的帳密存上雲，違反「帳密只從本機 .env 讀」
 *   因此雲端只當「信箱」，真正動手的永遠是這台電腦。
 *
 * ⚠ 個資原則：
 *   - 上雲的只有 TEMSIS（案件編號）、事由、申請人與結果說明，**沒有任何病患資料**
 *   - 救護系統的帳密與登入狀態一律留在本機，不會寫進 Firestore
 *   - 終端機與 last-run.log 仍一律只印 TEMSIS 末 4 碼
 */
import path from 'node:path';
import { deleteApp, initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  terminate,
  updateDoc,
  where,
} from 'firebase/firestore';
import { PATHS, UNLOCK } from './config.mjs';
import { log } from './logger.mjs';
import { maskCode } from './sheetFields.mjs';

/** Firestore 集合名稱（與網頁端 `COLLECTIONS.unlockRequests` 一致）。 */
const COLLECTION = 'unlockRequests';

/** 鎖定時段設定文件（與網頁端 `COLLECTIONS.unlockPolicy` + `main` 一致）。 */
const POLICY_COLLECTION = 'unlockPolicy';
const POLICY_DOC_ID = 'main';

/** 「立即比對」請求文件（與網頁端 `COLLECTIONS.unlockControl` + `revisionCheck` 一致）。 */
const CONTROL_COLLECTION = 'unlockControl';
const REVISION_CHECK_DOC_ID = 'revisionCheck';
/** 「匯出解鎖修改紀錄」請求文件（與網頁端 `revisionReport` 一致）。 */
const REVISION_REPORT_DOC_ID = 'revisionReport';

/**
 * 這個 TEMSIS 的案件月份是否落在鎖定時段內（鎖定月份當月也算，純函式）。
 *
 * ⚠ 比法必須與網頁 `src/lib/unlockLockLogic.ts` 的 `isTemsisLocked()`、
 *   `firebase/firestore.rules` 的 `temsisInLockedPeriod()` 完全相同：
 *   TEMSIS 前 4 碼＋`-`＋第 5～6 碼，跟鎖定月份（西元 `YYYY-MM`）做字串大小比較。
 *
 * @param {string} temsis
 * @param {string|null} lockedThroughMonth 鎖定到哪個月（含）；null＝沒有鎖定
 * @returns {boolean}
 */
export function isTemsisInLockedPeriod(temsis, lockedThroughMonth) {
  if (lockedThroughMonth === null || temsis.length < 6) return false;
  return `${temsis.slice(0, 4)}-${temsis.slice(4, 6)}` <= lockedThroughMonth;
}

/**
 * 每月自動鎖定到哪個月（含）（純函式，網頁 v1.46，使用者 2026-12-03 指定）：
 * 每月 1 日台灣時間 12:00 起鎖上個月（含）以前；1 日 12 點前還是只鎖到上上個月。
 *
 * 算法：現在換成台灣時間再往回推 `hour` 小時，落在哪個月，它的前一個月就是答案。
 * 一律用 UTC 換算固定時差、不看這台電腦的時區，結果才跟安全規則一模一樣。
 * ⚠ 須與網頁 `src/lib/unlockLockLogic.ts` 的 `autoLockedThroughMonth()`、
 *   `firebase/firestore.rules` 的 `autoLockedThroughMonth()` 算法相同。
 *
 * @param {Date} now
 * @param {{utcOffsetHours: number, hour: number}} [rule]
 * @returns {string} 西元 `YYYY-MM`
 */
export function autoLockedThroughMonth(now, rule = UNLOCK.lock.autoLock) {
  const shifted = new Date(now.getTime() + (rule.utcOffsetHours - rule.hour) * 3_600_000);
  const month = shifted.getUTCMonth() + 1;
  const previousYear = month === 1 ? shifted.getUTCFullYear() - 1 : shifted.getUTCFullYear();
  const previousMonth = month === 1 ? 12 : month - 1;
  return `${previousYear}-${String(previousMonth).padStart(2, '0')}`;
}

/**
 * 實際生效的鎖定月份：雲端手動設定與每月自動鎖定取**較晚**的那個（純函式）。
 *
 * @param {string|null} manual 雲端手動鎖到哪個月；null＝沒有手動鎖定（或讀不到）
 * @param {Date} now
 * @returns {string} 西元 `YYYY-MM`
 */
export function effectiveLockedThroughMonth(manual, now) {
  const auto = autoLockedThroughMonth(now);
  return manual !== null && manual > auto ? manual : auto;
}

/**
 * 同分隊「解鎖後尚未結案」的 TEMSIS（純函式，網頁 v1.46）：追蹤狀態在 `states` 內、
 * 不是這次處理的這一件，去重後依編號排序。
 *
 * @param {{temsis: string, revisionState: string|null}[]} requests 同分隊的工單
 * @param {string} excludeTemsis 這次處理的 TEMSIS（不列自己）
 * @param {readonly string[]} [states] 算「未結案」的追蹤狀態
 * @returns {string[]}
 */
export function selectSquadOpenTemsis(requests, excludeTemsis, states = UNLOCK.lock.squadOpenStates) {
  const open = requests
    .filter((request) => request.temsis && request.temsis !== excludeTemsis && states.includes(request.revisionState))
    .map((request) => request.temsis);
  return [...new Set(open)].sort();
}

/**
 * 這張工單是否要因鎖定時段而**不去解鎖**（純函式）。
 *
 * 管理員與救護科管理者送的、或管理員重新送單的工單帶 `lockBypass`，
 * 不受鎖定限制（網頁 v1.33，使用者 2026-11-03 指定）；安全規則保證只有他們設得了這個旗標。
 *
 * @param {{temsis: string, lockBypass: boolean}} request
 * @param {string|null} lockedThroughMonth
 * @returns {boolean}
 */
export function shouldSettleAsLocked(request, lockedThroughMonth) {
  return !request.lockBypass && isTemsisInLockedPeriod(request.temsis, lockedThroughMonth);
}

/**
 * 解鎖結果 → 工單狀態的對照（純函式，方便測試）。
 *
 * 只有四種結局要讓申請人看到：解開了、解除了佔用、本來就沒鎖、需要人接手。
 * 「查無案件」「失敗」都併入 failed——對申請人來說都是「這筆沒處理成，看說明」。
 *
 * `已解除佔用` 刻意**不併進 unlocked**（使用者 2026-09-11 新增的第二條路徑）：
 * 對申請人來說結果一樣是「可以去改了」，但對承辦人來說動的是完全不同的地方
 * （一個改案件狀態、一個放掉裝置佔用）。併在一起的話，事後回頭核對會分不出來。
 *
 * @param {string} status `UnlockOutcome.status`
 * @returns {'unlocked'|'usageCleared'|'noAction'|'failed'}
 */
export function toQueueStatus(status) {
  if (status === '已解鎖') return 'unlocked';
  if (status === '已解除佔用') return 'usageCleared';
  if (status === '無需處理') return 'noAction';
  return 'failed';
}

/**
 * 讀取 Firebase 設定與登入帳號。
 *
 * - Firebase 專案設定取自**專案根目錄的 `.env`**（`VITE_FIREBASE_*`）。
 *   這些值本來就會被打包進公開的網頁檔案，不是機密，因此共用同一份免得兩邊不同步。
 *   **可攜版沒有專案根目錄**，打包時會把這幾個鍵寫進工具自己的 `.env`，故兩處都讀。
 * - 登入用的帳密取自 `tools/ems-report/.env`（已 gitignore），
 *   必須是**一般使用者或管理員**帳號——解鎖專用帳號依安全規則無法回寫結果。
 *
 * @returns {{config: Record<string,string>, email: string, password: string}}
 * @throws 設定不全時，訊息直接說明要去哪個檔案補什麼
 */
function readQueueSettings() {
  for (const envPath of [path.join(PATHS.toolDir, '.env'), path.join(PATHS.toolDir, '..', '..', '.env')]) {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // 沒有這個檔案屬正常情況，用得到的變數缺了下面才會報錯。
    }
  }

  const config = {
    apiKey: process.env.VITE_FIREBASE_API_KEY ?? '',
    authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: process.env.VITE_FIREBASE_PROJECT_ID ?? '',
    appId: process.env.VITE_FIREBASE_APP_ID ?? '',
  };
  const missing = Object.entries(config).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length > 0) {
    throw new Error(
      `讀不到 Firebase 設定（缺 ${missing.join('、')}）。`
        + '這幾個值不是機密（網頁前端本來就公開帶著），到 Firebase 主控台的'
        + '「專案設定 → 你的應用程式」抄下來即可。要補在：\n'
        + `  ${path.join(PATHS.toolDir, '.env')}\n`
        + '（完整安裝則是專案根目錄的 .env，就是網頁前端在用的那一份）',
    );
  }

  const email = (process.env.EMS_WEB_EMAIL ?? '').trim();
  const password = process.env.EMS_WEB_PASSWORD ?? '';
  if (!email || !password) {
    throw new Error(
      '尚未設定線上工單的登入帳號。請在 tools/ems-report/.env 補上 '
        + 'EMS_WEB_EMAIL 與 EMS_WEB_PASSWORD。\n'
        + `${SETUP_STEPS}`,
    );
  }
  return { config, email, password };
}

/**
 * 帳號怎麼來的四步驟。
 *
 * 使用者平常用 Google 登入，**Google 登入沒有密碼可以填**（那組密碼是 Google 的，
 * 本系統拿不到也不該拿），因此第一次設定時一定會卡在這裡（2026-08-06 實際卡到）。
 * 凡是與這組帳密有關的錯誤都把這段附上，不要只丟一句「登入失敗」。
 */
const SETUP_STEPS = [
  '',
  '用 Google 登入的話，請另外開一組專門給程式用的帳號（四步）：',
  '  1. 開 https://ems-system-su1220.web.app/register （建立新帳號那一頁，不要按 Google 登入）',
  '  2. 隨便填一組只給程式用的帳密。Email 建議用 Gmail 的 + 別名，',
  '     例如 你的帳號+unlock@gmail.com，信一樣會進你原本的信箱',
  '  3. 用你平常的 Google 帳號登入 → 使用者管理 → 把那個帳號**核准**，',
  '     角色維持「一般使用者」（解鎖專用帳號沒有回寫結果的權限）',
  '  4. 把帳密填進 tools/ems-report/.env 的 EMS_WEB_EMAIL／EMS_WEB_PASSWORD',
].join('\n');

/**
 * @typedef {Object} QueueSession
 * @property {import('firebase/firestore').Firestore} db
 * @property {string} displayName 登入者顯示名稱（會寫進工單的「由誰執行」）
 * @property {import('firebase/app').FirebaseApp} app 用完要關掉（見 `closeQueue`）
 */

/**
 * 連上雲端工單（登入 Firebase）。
 *
 * @returns {Promise<QueueSession>}
 * @throws 設定不全或登入失敗時，訊息會說明是哪一種
 */
export async function connectQueue() {
  const { config, email, password } = readQueueSettings();
  const app = initializeApp(config, `unlock-queue-${Date.now()}`);
  const auth = getAuth(app);
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const displayName = credential.user.displayName || credential.user.email || '（未命名）';
    log.ok(`已連上線上工單（登入者：${displayName}）`);
    return { db: getFirestore(app), displayName, app };
  } catch (error) {
    // 登入失敗也要把 app 收掉，否則它會撐著 Node 不讓程式結束。
    await deleteApp(app).catch(() => {});
    throw new Error(`連線上工單失敗（unlockQueue.connectQueue）：${describeAuthError(error)}`);
  }
}

/**
 * 關掉與雲端的連線。
 *
 * ⚠ **一定要呼叫**：Firebase 的連線會撐著 Node 的事件迴圈，不關的話事情都做完了、
 * 訊息也印完了，黑色視窗卻一直不會結束（2026-08-06 實測踩到，看起來像當掉）。
 *
 * 關不掉只警告不拋錯：事情已經做完了，不該因為收尾失敗就讓整個指令算失敗。
 */
export async function closeQueue(session) {
  if (!session) return;
  try {
    await terminate(session.db);
    await deleteApp(session.app);
  } catch (error) {
    log.warn(`關閉雲端連線時出了狀況（不影響已完成的工作）：${error.message}`);
  }
}

/** 把 Firebase 的登入錯誤碼翻成「該怎麼辦」。 */
function describeAuthError(error) {
  const code = error?.code ?? '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password'
    || code === 'auth/user-not-found' || code === 'auth/invalid-email') {
    // 最常見的原因排第一行。2026-08-06 使用者就是填了自己平常用 Google 登入的 email，
    // 一直以為是密碼打錯——那個帳號在系統裡根本沒有密碼，填什麼都會失敗。
    return `這組帳密登入不了（${code}）。\n`
      + '最常見的原因：**EMS_WEB_EMAIL 填成了你平常按「Google 登入」的那個 email**。\n'
      + '　用 Google 登入的帳號在系統裡沒有密碼，因此填什麼密碼都會失敗，換密碼也沒用。\n'
      + '　你要填的是另外註冊的一組專用帳號（還沒註冊的話請照下面做）。\n'
      + SETUP_STEPS;
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Firebase 專案沒有開啟「電子郵件/密碼」登入方式，'
      + '請到 Firebase 主控台 → Authentication → Sign-in method 啟用它。';
  }
  if (code === 'auth/too-many-requests') {
    return '嘗試次數過多，Firebase 暫時擋下了。請等幾分鐘再試。';
  }
  if (code === 'auth/network-request-failed') {
    return '連不上網路（或被防火牆擋下）。這一步需要連得到網際網路。';
  }
  return `錯誤代碼：${code || error?.message || '未知'}`;
}

/**
 * @typedef {Object} QueueRequest
 * @property {string} id 工單文件 ID
 * @property {string} temsis
 * @property {string} reason 申請事由
 * @property {string} requestedByName 申請人
 * @property {string} requestedAt 申請時間（ISO 字串或 Firestore Timestamp 轉出的字串）
 * @property {boolean} lockBypass 不受鎖定時段限制（管理員／救護科管理者送的，或管理員重新送單的）
 */

/** Firestore Timestamp / 字串 → 可排序的字串。 */
function toIso(value) {
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  return typeof value === 'string' ? value : '';
}

/**
 * 抓出所有待處理、**而且不在鎖定時段內**的工單（先送的先做）。
 *
 * 刻意在**開瀏覽器之前**呼叫：沒有待處理工單時就不必白登入一次救護系統。
 * 落在鎖定時段內的工單（鎖定之前就已經排隊的）會在這裡直接回寫「時段已鎖定」，
 * 不會交給解鎖流程（見 {@link settleLockedRequests}）。
 *
 * @param {QueueSession} session
 * @returns {Promise<QueueRequest[]>}
 */
export async function fetchPendingRequests(session) {
  const requests = await readPendingRequests(session);
  if (requests.length === 0) return requests;
  return settleLockedRequests(session, requests);
}

/**
 * 讀出雲端上所有待處理的工單（先送的先做，空編號略過）。
 *
 * @param {QueueSession} session
 * @returns {Promise<QueueRequest[]>}
 */
async function readPendingRequests(session) {
  try {
    const snapshot = await getDocs(
      query(collection(session.db, COLLECTION), where('status', '==', 'pending')),
    );
    const requests = snapshot.docs.map((item) => {
      const data = item.data();
      return {
        id: item.id,
        temsis: String(data.temsis ?? '').trim(),
        reason: data.reason ?? '',
        requestedByName: data.requestedByName ?? '',
        requestedAt: toIso(data.requestedAt),
        lockBypass: data.lockBypass === true,
      };
    });
    // 先送的先做（時間讀不到的排最後，不讓它插隊）。
    requests.sort((left, right) => (left.requestedAt || '9999').localeCompare(right.requestedAt || '9999'));
    return requests.filter((item) => item.temsis !== '');
  } catch (error) {
    // 登入成功卻讀不到，幾乎一定是帳號本身的權限問題，不是程式壞了。
    if (error?.code === 'permission-denied') {
      throw new Error(
        '讀取待處理工單被拒絕：這組帳號登入成功了，但沒有讀取工單的權限。兩個常見原因：\n'
          + '  1. 帳號還沒被核准 → 用你平常的帳號登入網頁 → 使用者管理 → 核准它\n'
          + '  2. 角色被設成「解鎖專用」→ 改成「一般使用者」'
          + '（解鎖專用只看得到自己送的工單，也不能回寫結果）',
      );
    }
    throw new Error(`讀取待處理工單失敗（unlockQueue.fetchPendingRequests）：${error.message}`);
  }
}

/**
 * 讀雲端**手動設定**的鎖定時段（鎖定到哪個月，含）。
 *
 * 還沒有人設定過就用 `UNLOCK.lock.defaultThroughMonth`。
 * 讀取失敗只警告、當作沒有手動鎖定（每月自動鎖定照樣生效）：網頁送出時安全規則已經擋過一次，
 * 這裡只是補「鎖定前就排隊」的那幾張，不值得因此讓整批解鎖停擺。
 *
 * @param {QueueSession} session
 * @returns {Promise<string|null>} 西元 `YYYY-MM`；null＝沒有鎖定
 */
async function readLockedThroughMonth(session) {
  try {
    const snapshot = await getDoc(doc(session.db, POLICY_COLLECTION, POLICY_DOC_ID));
    if (!snapshot.exists()) return UNLOCK.lock.defaultThroughMonth;
    const value = snapshot.data().lockedThroughMonth;
    return typeof value === 'string' ? value : null;
  } catch (error) {
    log.warn(`讀取鎖定時段失敗，這一輪只套用每月自動鎖定（unlockQueue.readLockedThroughMonth）：${error.message}`);
    return null;
  }
}

/**
 * 把落在鎖定時段內的工單直接回寫「時段已鎖定」，回傳剩下要真的去解鎖的。
 * 帶 `lockBypass` 的（管理員／救護科管理者送的）照常解鎖，見 {@link shouldSettleAsLocked}。
 *
 * 回寫失敗也**照樣不去解鎖**：救護科已經鎖了這個時段，寧可讓工單停在待處理，
 * 也不能因為一次寫入失敗就把鎖定時段內的案件解開。
 *
 * @param {QueueSession} session
 * @param {QueueRequest[]} requests
 * @returns {Promise<QueueRequest[]>}
 */
export async function settleLockedRequests(session, requests) {
  // 手動設定與每月自動鎖定（每月 1 日 12 點起鎖上個月）取較晚者，v1.67.0。
  const lockedThroughMonth = effectiveLockedThroughMonth(await readLockedThroughMonth(session), new Date());

  const remaining = [];
  for (const request of requests) {
    if (!shouldSettleAsLocked(request, lockedThroughMonth)) {
      remaining.push(request);
      continue;
    }
    log.info(`　${maskCode(request.temsis)} 落在鎖定時段（${lockedThroughMonth} 含以前），不解鎖，直接回報`);
    try {
      await updateDoc(doc(session.db, COLLECTION, request.id), {
        status: 'locked',
        result: {
          caseDate: null,
          vehicle: null,
          squad: null,
          detail: `案件月份在鎖定時段內（鎖定到 ${lockedThroughMonth}，含），未執行解鎖`,
          processedAt: new Date().toISOString(),
          processedBy: session.displayName,
        },
      });
    } catch (error) {
      log.warn(`回寫「時段已鎖定」失敗，這一筆會停在待處理（仍不會去解鎖）：${error.message}`);
    }
  }
  return remaining;
}

/**
 * 標記某張工單「處理中」，讓網頁上看得到進度。
 *
 * 失敗只警告不中斷：這只是進度顯示，不該因為它跑不動就不去解鎖。
 */
export async function markRunning(session, requestId) {
  try {
    await updateDoc(doc(session.db, COLLECTION, requestId), { status: 'running' });
  } catch (error) {
    log.warn(`更新工單狀態為「處理中」失敗（不影響解鎖）：${error.message}`);
  }
}

/**
 * 把工單退回「待處理」。
 *
 * 用途只有一個：**處理到一半發現登入掉了**。這時案件根本沒被處理，
 * 卻會得到一個「查無案件／失敗」的結果——把它當成失敗寫回去，
 * 申請人看到的是「需人工處理」，但實際上什麼事都沒發生，那是在騙人。
 * 退回待處理，下一輪重新登入後會自動再跑一次。
 */
export async function resetToPending(session, requestId) {
  try {
    await updateDoc(doc(session.db, COLLECTION, requestId), { status: 'pending', result: null });
    return true;
  } catch (error) {
    log.warn(`把工單退回「待處理」失敗：${error.message}`);
    return false;
  }
}

/**
 * 查同分隊「解鎖後尚未結案」的其他案件，帶回網頁提醒申請人（v1.67.0，網頁 v1.46）。
 *
 * 分隊帳號依安全規則只讀得到自己送的工單，只有這支程式（一般使用者身分）看得到全部，所以在這裡算好帶回去。
 * 查不到或讀不到分隊回傳 null（網頁就不提醒）：這只是提醒，不值得因此讓結果回寫失敗。
 *
 * @param {QueueSession} session
 * @param {string|null|undefined} squad 這次讀到的派遣分隊
 * @param {string} excludeTemsis 這次處理的 TEMSIS
 * @returns {Promise<string[]|null>}
 */
async function readSquadOpenCases(session, squad, excludeTemsis) {
  if (!squad) return null;
  try {
    const snapshot = await getDocs(query(collection(session.db, COLLECTION), where('result.squad', '==', squad)));
    const requests = snapshot.docs.map((item) => {
      const stored = item.data();
      return { temsis: stored.temsis ?? '', revisionState: stored.revision?.state ?? null };
    });
    return selectSquadOpenTemsis(requests, excludeTemsis);
  } catch (error) {
    log.warn(`查同分隊未結案案件失敗，這一筆不帶提醒（unlockQueue.readSquadOpenCases）：${error.message}`);
    return null;
  }
}

/**
 * 把解鎖結果回寫工單。
 *
 * @param {QueueSession} session
 * @param {string} requestId
 * @param {import('./unlock.mjs').UnlockOutcome} outcome
 * @returns {Promise<boolean>} 是否寫入成功
 */
export async function saveResult(session, requestId, outcome) {
  const squadOpenCases = await readSquadOpenCases(session, outcome.squad, outcome.temsis ?? '');
  try {
    await updateDoc(doc(session.db, COLLECTION, requestId), {
      status: toQueueStatus(outcome.status),
      result: {
        caseDate: outcome.caseDate ?? null,
        vehicle: outcome.vehicle ?? null,
        squad: outcome.squad ?? null,
        detail: outcome.detail ?? '',
        processedAt: new Date().toISOString(),
        processedBy: session.displayName,
        // 同分隊解鎖後還沒結案的其他案件（網頁跳出提醒用，v1.67.0）；讀不到分隊為 null。
        squadOpenCases,
      },
      // 解鎖前備份成功的話，順便寫上「已備份第幾版、等結案後比對」（v1.54.0）。
      // 沒有備份的一律寫 null：管理員「重新送單」後再跑一次，舊的那一版不該還掛著。
      revision: outcome.revision ?? null,
    });
    return true;
  } catch (error) {
    // 這裡失敗代表「解鎖做了、但網頁上看不到結果」，必須講清楚，不能默默吞掉。
    log.warn(`結果回寫失敗，這一筆在網頁上會停在「處理中」：${error.message}`);
    return false;
  }
}

/**
 * 把結案後比對的結果寫回工單（v1.54.0）。
 *
 * ⚠ `revision.items` 必須是 `sheetDiff.toCloudItems` 產出的**不含病患資料**版本——
 *   這個欄位所有看得到工單的人都看得到。
 *
 * @param {QueueSession} session
 * @param {string} requestId
 * @param {ReturnType<typeof import('./revisionTrack.mjs').toCloudRevision>} revision
 * @returns {Promise<boolean>} 是否寫入成功（失敗下次再補寫）
 */
export async function saveRevision(session, requestId, revision) {
  try {
    await updateDoc(doc(session.db, COLLECTION, requestId), { revision });
    return true;
  } catch (error) {
    log.warn(`比對結果寫回網頁失敗（下次再補寫）：${error.message}`);
    return false;
  }
}

/** Firestore Timestamp → 毫秒；不是 Timestamp（含沒有這個欄位）回傳 null。 */
function toMillis(value) {
  return value && typeof value.toMillis === 'function' ? value.toMillis() : null;
}

/**
 * 管理員在網頁上的請求（立即比對、匯出修改紀錄）是不是還沒處理（純函式）。
 *
 * 請求時間比上次認領的請求時間新＝還沒處理；從沒按過＝沒有請求。
 * ⚠ 判斷法須與網頁 `src/lib/revisionCheckLogic.ts` 的 `controlPhase()` 一致。
 *
 * @param {{requestedAtMs: number|null, handledRequestAtMs: number|null}} control
 * @returns {boolean}
 */
export function isRevisionCheckPending({ requestedAtMs, handledRequestAtMs }) {
  if (requestedAtMs === null) return false;
  return handledRequestAtMs === null || requestedAtMs > handledRequestAtMs;
}

/**
 * 讀一份控制文件，還沒處理的請求就回傳整份內容。
 *
 * 讀不到只警告、當作沒有請求：這是額外的觸發點，不值得因此讓監看停擺。
 *
 * @param {QueueSession} session
 * @param {string} docId
 * @param {string} what 給錯誤訊息用的名稱
 * @returns {Promise<Record<string, any>|null>}
 */
async function readPendingControl(session, docId, what) {
  try {
    const snapshot = await getDoc(doc(session.db, CONTROL_COLLECTION, docId));
    if (!snapshot.exists()) return null;
    const stored = snapshot.data();
    const pending = isRevisionCheckPending({
      requestedAtMs: toMillis(stored.requestedAt),
      handledRequestAtMs: toMillis(stored.handledRequestAt),
    });
    return pending ? stored : null;
  } catch (error) {
    log.warn(`讀取「${what}」請求失敗（下一輪再試，unlockQueue.readPendingControl）：${error.message}`);
    return null;
  }
}

/**
 * 回寫一份控制文件的處理狀態。失敗只警告。
 * @returns {Promise<boolean>} 是否寫入成功
 */
async function writeControl(session, docId, fields, what) {
  try {
    await updateDoc(doc(session.db, CONTROL_COLLECTION, docId), fields);
    return true;
  } catch (error) {
    log.warn(`「${what}」狀態寫回網頁失敗（unlockQueue.writeControl）：${error.message}`);
    return false;
  }
}

/** 認領請求時共同要寫的欄位（網頁會改顯示「處理中」）。 */
function claimFields(session, requestedAt) {
  return {
    status: 'running',
    handledRequestAt: requestedAt,
    handledByName: session.displayName,
    startedAt: serverTimestamp(),
    finishedAt: null,
  };
}

/**
 * 讀管理員在網頁上按的「立即比對」（v1.55）。
 *
 * @param {QueueSession} session
 * @returns {Promise<import('firebase/firestore').Timestamp|null>} 待處理請求的請求時間；沒有則 null
 */
export async function fetchRevisionCheckRequest(session) {
  const stored = await readPendingControl(session, REVISION_CHECK_DOC_ID, '立即比對');
  return stored ? stored.requestedAt : null;
}

/**
 * 認領「立即比對」請求：網頁會改顯示「比對中」。
 *
 * @param {QueueSession} session
 * @param {import('firebase/firestore').Timestamp} requestedAt 認領的是哪一次請求
 * @returns {Promise<boolean>} 是否寫入成功（失敗照樣比對，只是網頁看不到進度）
 */
export function markRevisionCheckRunning(session, requestedAt) {
  return writeControl(session, REVISION_CHECK_DOC_ID, {
    ...claimFields(session, requestedAt),
    checkedCount: null,
    comparedCount: null,
  }, '立即比對');
}

/**
 * 「立即比對」做完：把確認了幾件、比對了幾件寫回網頁。
 *
 * @param {QueueSession} session
 * @param {{checked: number, compared: number}} summary `checkRevisionsSafely` 的回傳值
 * @returns {Promise<boolean>} 是否寫入成功
 */
export function saveRevisionCheckResult(session, summary) {
  return writeControl(session, REVISION_CHECK_DOC_ID, {
    status: 'done',
    finishedAt: serverTimestamp(),
    checkedCount: summary.checked,
    comparedCount: summary.compared,
  }, '立即比對');
}

/**
 * 讀管理員在網頁上按的「匯出解鎖修改紀錄」（v1.56）。
 *
 * @param {QueueSession} session
 * @returns {Promise<{requestedAt: import('firebase/firestore').Timestamp, rangeStart: string, rangeEnd: string}|null>}
 */
export async function fetchRevisionReportRequest(session) {
  const stored = await readPendingControl(session, REVISION_REPORT_DOC_ID, '匯出修改紀錄');
  if (!stored) return null;
  return { requestedAt: stored.requestedAt, rangeStart: String(stored.rangeStart ?? ''), rangeEnd: String(stored.rangeEnd ?? '') };
}

/**
 * 認領「匯出修改紀錄」請求：網頁會改顯示「產出中」。
 * @returns {Promise<boolean>}
 */
export function markRevisionReportRunning(session, requestedAt) {
  return writeControl(session, REVISION_REPORT_DOC_ID, {
    ...claimFields(session, requestedAt),
    fileName: null,
    openCount: null,
    closedCount: null,
    changedCount: null,
    addedCount: null,
    errorMessage: null,
  }, '匯出修改紀錄');
}

/**
 * 「匯出修改紀錄」做完：只寫檔名（只含期間）與件數，**不寫任何病患資料**；
 * 失敗時寫一句固定說法（呼叫端決定，錯誤原文不上雲）。
 * v1.61.0 起多寫 `addedCount`（這次新列進這一批幾件）。
 *
 * @param {QueueSession} session
 * @param {{ok: boolean, fileName?: string, openCount?: number, closedCount?: number,
 *   changedCount?: number, addedCount?: number, errorMessage: string|null}} result
 * @returns {Promise<boolean>}
 */
export function saveRevisionReportResult(session, result) {
  return writeControl(session, REVISION_REPORT_DOC_ID, {
    status: result.ok ? 'done' : 'failed',
    finishedAt: serverTimestamp(),
    fileName: result.fileName ?? null,
    openCount: result.openCount ?? null,
    closedCount: result.closedCount ?? null,
    changedCount: result.changedCount ?? null,
    addedCount: result.addedCount ?? null,
    errorMessage: result.errorMessage,
  }, '匯出修改紀錄');
}

/**
 * 讀雲端上所有還沒結案的工單（鎖定後自動產出未結案清單用，v1.70.0）。
 *
 * 讀不到就丟錯，由呼叫端隔一段時間重試：回傳空的會變成「全部都結案了」，那是錯的。
 *
 * @param {QueueSession} session
 * @param {readonly string[]} states 算未結案的追蹤狀態
 * @returns {Promise<import('./openRevisionList.mjs').OpenRevisionRequest[]>}
 */
export async function fetchOpenRevisionRequests(session, states) {
  try {
    const snapshot = await getDocs(query(collection(session.db, COLLECTION), where('revision.state', 'in', [...states])));
    return snapshot.docs.map((item) => {
      const stored = item.data();
      return {
        temsis: String(stored.temsis ?? ''),
        squad: String(stored.result?.squad ?? ''),
        applicant: String(stored.applicantName || stored.requestedByName || ''),
        reason: String(stored.reason ?? ''),
        requestedAt: toIso(stored.requestedAt),
        unlockedAt: toIso(stored.revision?.backedUpAt),
        lastCheckedAt: toIso(stored.revision?.lastCheckedAt),
        lookup: String(stored.revision?.lookup ?? ''),
        checkNote: String(stored.revision?.checkNote ?? ''),
        state: String(stored.revision?.state ?? ''),
      };
    });
  } catch (error) {
    throw new Error(`讀不到雲端的未結案工單（unlockQueue.fetchOpenRevisionRequests）：${error.message}`);
  }
}

/**
 * 補讀工單上的申請人、事由與申請時間（解鎖修改紀錄用；追蹤清單沒有存事由，申請時間 v1.62.0 起才記）。
 *
 * 一張讀不到只略過那一張（報表上會寫「雲端讀不到這張工單」），不讓整份報表失敗。
 *
 * @param {QueueSession} session
 * @param {string[]} requestIds
 * @returns {Promise<Map<string, {reason: string, requestedByName: string, requestedAt: string}>>}
 *   `requestedAt` 是 ISO；讀不到為空字串
 */
export async function fetchRequestDetails(session, requestIds) {
  const details = new Map();
  for (const requestId of new Set(requestIds)) {
    try {
      const snapshot = await getDoc(doc(session.db, COLLECTION, requestId));
      if (!snapshot.exists()) continue;
      const stored = snapshot.data();
      details.set(requestId, {
        reason: String(stored.reason ?? '') || '（沒填事由）',
        requestedByName: String(stored.requestedByName ?? ''),
        requestedAt: toIso(stored.requestedAt),
      });
    } catch (error) {
      log.warn(`補讀工單事由失敗（unlockQueue.fetchRequestDetails）：${error.message}`);
    }
  }
  return details;
}
