/**
 * 解鎖工單頁 `/unlock`：提出解鎖申請，並查看每一筆的處理結果。
 *
 * **這一頁不會真的去解鎖。** 目標系統每次登入都要驗證碼（本專案鐵則：由本人辨識、
 * 不自動破解），瀏覽器也無法跨網域操作那套 frameset 系統，因此網頁只負責
 * 「提出申請」與「查結果」，實際動手的是救護科電腦上的本機工具。
 *
 * 三種角色都能用；「解鎖專用」帳號只看得到自己送出的工單（安全規則同步限制）。
 *
 * 管理員多一個「比對與匯出」分頁（v1.38，使用者 2026-11-03 指定，版面才不會太長）：
 * 立即比對，以及在網頁直接下載未結案清單。v1.46 起只留這兩塊（使用者 2026-12-03 指定：比對只留第一階段，
 * 改成月底要求結案、次月 1 日中午前全部結案），拿掉第二階段「匯出修改內容與佐證審核」面板。
 * 網址 `#revision` 直接開該分頁；非管理員一律只看到解鎖工單。
 *
 * v1.46 另外三項（使用者 2026-12-03 指定）：
 * - 申請表多一個必填的「申請人」姓名（分隊帳號常是多人共用）
 * - 每月 1 日台灣時間 12 點起自動鎖上個月（含）以前，與手動鎖定取較晚者（`effectiveLockedThroughMonth`）
 * - 救護科電腦處理完申請時帶回同分隊還沒結案的案件，跳出提醒（`SquadOpenReminderDialog`）
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import {
  createUnlockRequests,
  deleteUnlockRequest,
  describeTemsisLengthError,
  describeTemsisLockedError,
  findTemsisLengthErrors,
  findTemsisLockedErrors,
  parseTemsisList,
  requeueUnlockRequest,
  subscribeUnlockRequests,
  validateApplicantName,
} from '../services/unlockRequestService';
import { addSeenReminderIds, readSeenReminderIds } from '../services/squadReminderSeenStore';
import { subscribeUnlockPolicy } from '../services/unlockPolicyService';
import { canManageUnlockLock, canSeeAllUnlockRequests, isAdmin } from '../lib/permissions';
import { effectiveLockedThroughMonth, formatHourLabel, formatRocMonth } from '../lib/unlockLockLogic';
import { describeSquadOpenCount, selectSquadReminders } from '../lib/squadReminderLogic';
import {
  TEMSIS_CODE_LENGTH,
  UNLOCK_APPLICANT_MAX_LENGTH,
  UNLOCK_AUTO_LOCK,
  UNLOCK_REQUEST_MAX_BATCH,
  UNLOCK_RESULT_SUMMARY,
  UNLOCK_REVISION_LABELS,
  UNLOCK_REVISION_NOT_CLOSED,
  UNLOCK_SQUAD_REMINDER_POPUP_HOURS,
  UNLOCK_STATUS_LABELS,
} from '../config/constants';
import type { UnlockRequest, UnlockRequestRevision } from '../types/unlockRequest';
import type { UnlockPolicy } from '../types/unlockPolicy';
import { UnlockLockPanel } from '../components/UnlockLockPanel';
import { RevisionCheckPanel } from '../components/RevisionCheckPanel';
import { OpenRevisionPanel } from '../components/OpenRevisionPanel';
import { SquadOpenReminderDialog } from '../components/SquadOpenReminderDialog';
import {
  Badge,
  Button,
  Card,
  CenteredSpinner,
  ErrorBanner,
  FieldLabel,
  INPUT_CLASS,
  TEXTAREA_CLASS,
} from '../components/ui';

/** 把 ISO 時間字串轉成畫面用的「MM/DD HH:mm」；空字串回傳破折號。 */
function formatMoment(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 解鎖前備份 → 結案後比對的那一塊（v1.35）。
 *
 * 只給救護科看（看得到所有工單的人）：這是在核對分隊解鎖後改了什麼，申請人自己不需要。
 * `items` 本來就不含病患資料（姓名、身分證只寫欄位名），完整內容在救護科電腦上。
 */
function RevisionNote({ revision }: { revision: UnlockRequestRevision }) {
  // 等結案中、而且確認過了：直接講「案件未結案」，比「等結案後比對」更清楚現在卡在哪。
  // 有確認過但沒看到救護狀態＝這次沒查到，不能寫成「未結案」，改顯示下面的說明。
  const checkedNotClosed = revision.state === 'waiting' && revision.lastCheckedAt !== null && revision.lastStatus !== null;
  const status = checkedNotClosed
    ? UNLOCK_REVISION_NOT_CLOSED
    : UNLOCK_REVISION_LABELS[revision.state] ?? { label: revision.state, tone: 'slate' as const };
  const changeText = revision.state === 'compared' && revision.changeCount !== null
    ? revision.changeCount === 0 ? '：沒有改動' : `：${revision.changeCount} 處不同`
    : '';
  return (
    <div className="mt-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-600">
      <div className="flex flex-wrap items-center gap-1">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="text-slate-400">{revision.remark}{changeText}</span>
      </div>
      {revision.items.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {revision.items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      )}
      {checkedNotClosed && (
        <div className="mt-1 text-slate-400">
          {formatMoment(revision.lastCheckedAt ?? '')} 確認
          {revision.lastStatus ? `，救護狀態「${revision.lastStatus}」` : ''}；結案後會自動比對
        </div>
      )}
      {revision.checkNote && revision.state !== 'compared' && revision.state !== 'superseded' && (
        <div className="mt-1 text-amber-700">{revision.checkNote}</div>
      )}
      {revision.state === 'compared' && (
        <div className="mt-1 text-slate-400">
          {formatMoment(revision.comparedAt ?? '')} 比對；完整內容在救護科電腦的比對報告
        </div>
      )}
    </div>
  );
}

/**
 * 一筆工單的結果欄。
 *
 * 申請人看到的是**一句話**加上案件日期與車輛（足夠確認是不是自己那件、現在能不能去改）。
 * 本機工具回寫的 `detail` 寫的是第幾張紀錄表、比對到哪個按鈕、畫面出現什麼訊息，
 * 那是維護時才用得到的東西，只給管理員看（使用者 2026-08-09 指定）；
 * 真要追整個過程，看執行電腦的 `out/watch.log` 比看這一欄清楚得多。
 */
function ResultCell({
  request,
  showDetail,
  showRevision,
}: {
  request: UnlockRequest;
  showDetail: boolean;
  showRevision: boolean;
}) {
  const summary = UNLOCK_RESULT_SUMMARY[request.status] ?? '—';
  if (!request.result) return <span className="text-slate-400">{summary}</span>;

  const { caseDate, vehicle, squad, detail, processedAt, processedBy } = request.result;
  const vehicleText = vehicle ? `${vehicle}${squad ? `（${squad}）` : ''}` : squad ?? '';
  return (
    <div className="space-y-0.5">
      {(caseDate || vehicleText) && (
        <div className="font-medium text-slate-700">
          {caseDate ?? '日期讀不到'}
          {vehicleText && <span className="ml-2">{vehicleText}</span>}
        </div>
      )}
      <div className="text-slate-600">{summary}</div>
      {showDetail && detail && (
        <div className="mt-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-500">
          <span className="mr-1 font-medium text-slate-400">執行細節</span>
          {detail}
        </div>
      )}
      <div className="text-xs text-slate-400">
        {formatMoment(processedAt)} 由 {processedBy || '（未記錄）'} 執行
      </div>
      {squad && <SquadOpenNote squad={squad} openCases={request.result.squadOpenCases} />}
      {showRevision && request.revision && <RevisionNote revision={request.revision} />}
    </div>
  );
}

/**
 * 結果欄的「分隊還有幾件未結案」（v1.46）：跟跳出的提醒同一份名單，關掉對話框後仍查得到。
 * 名單是救護科電腦處理這筆時的快照；沒有名單（舊版工具）或沒有未結案就不顯示。
 */
function SquadOpenNote({ squad, openCases }: { squad: string; openCases: string[] | null }) {
  if (!openCases || openCases.length === 0) return null;
  return (
    <div className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-800">
      <div>{describeSquadOpenCount(squad, openCases.length)}（處理時）：</div>
      <div className="mt-0.5 break-all font-mono">{openCases.join('、')}</div>
    </div>
  );
}

/** 顯示用的申請人：v1.46 起填的姓名；以前的工單沒有，退回帳號名稱。 */
function applicantLabel(request: UnlockRequest): string {
  return request.applicantName || request.requestedByName;
}

/** 每隔多久重算一次「現在」：每月 1 日 12 點自動鎖定，頁面開著跨過那個時間點也要跟著變。 */
const CLOCK_TICK_MS = 60_000;

/** 每分鐘更新一次的現在時間。 */
function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

type UnlockSection = 'requests' | 'revision';

/** 分頁定義：requests 所有人都看得到；revision 只有管理員。hash 可直接開該分頁。 */
const SECTIONS: readonly { key: UnlockSection; label: string; hash: string }[] = [
  { key: 'requests', label: '解鎖工單', hash: '' },
  { key: 'revision', label: '比對與匯出', hash: '#revision' },
];

/** 網址 hash → 分頁；不認得的一律是解鎖工單。 */
const sectionFromHash = (hash: string): UnlockSection =>
  SECTIONS.find((item) => item.hash && item.hash === hash)?.key ?? 'requests';

/** 管理員才看得到的分頁切換列（比照小工具頁）。 */
function SectionTabs({ shown, onSelect }: { shown: UnlockSection; onSelect: (key: UnlockSection) => void }) {
  return (
    <div className="flex flex-wrap rounded-lg border border-slate-300 bg-white p-0.5" role="tablist" aria-label="解鎖工單分頁">
      {SECTIONS.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={shown === key}
          onClick={() => onSelect(key)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            shown === key ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function UnlockPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const seesAll = canSeeAllUnlockRequests(user);
  /** 管理員才看得到執行細節，也才動得了別人的工單（重新送單／刪除）。 */
  const canManage = isAdmin(user);
  /** 管理員與救護科管理者可以設定鎖定時段（v1.32）。 */
  const canManageLock = canManageUnlockLock(user);
  const [section, setSection] = useState<UnlockSection>(() => sectionFromHash(location.hash));
  useEffect(() => setSection(sectionFromHash(location.hash)), [location.hash]);
  // 非管理員永遠只看到解鎖工單（直接打 #revision 也一樣）。
  const shown: UnlockSection = canManage ? section : 'requests';

  function selectSection(key: UnlockSection) {
    setSection(key);
    navigate({ hash: SECTIONS.find((item) => item.key === key)?.hash ?? '' }, { replace: true });
  }

  const [requests, setRequests] = useState<UnlockRequest[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rawTemsis, setRawTemsis] = useState('');
  const [reason, setReason] = useState('');
  const [applicantName, setApplicantName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  /** 正在處理中的那一列（避免連按，也讓按鈕在寫入期間停用）。 */
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** 鎖定時段設定；還沒讀到為 null（讀到之前不讓送出，免得送出去才被規則擋下）。 */
  const [policy, setPolicy] = useState<UnlockPolicy | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const now = useMinuteClock();
  /** 這台電腦已經跳過「分隊未結案」提醒的工單（v1.46）。 */
  const [seenReminderIds, setSeenReminderIds] = useState<Set<string>>(() => readSeenReminderIds());

  useEffect(() => {
    if (!user) return undefined;
    return subscribeUnlockPolicy(
      (nextPolicy) => {
        setPolicy(nextPolicy);
        setPolicyError(null);
      },
      (error) => setPolicyError(error.message),
    );
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    return subscribeUnlockRequests(
      { uid: user.uid, onlyMine: !seesAll },
      (list) => {
        setRequests(list);
        setLoadError(null);
      },
      (error) => setLoadError(error.message),
    );
  }, [user, seesAll]);

  /** 目前輸入框裡有幾個編號（即時顯示，貼完就知道拆成幾筆）。 */
  const parsed = useMemo(() => parseTemsisList(rawTemsis), [rawTemsis]);
  /**
   * 長度不對的編號（邊打邊檢查）。
   *
   * 送出去之後才發現打錯，要等本機工具跑完回「查無案件」才知道，一輪就是半天；
   * 在這裡當場講清楚差幾碼，比較快（使用者 2026-09-07 指定）。
   */
  const lengthErrors = useMemo(() => findTemsisLengthErrors(parsed), [parsed]);
  /**
   * 實際生效的鎖定月份（v1.46）：手動設定與每月 1 日 12 點自動鎖定取較晚者。
   * 還沒讀到設定時先只算自動的那段（送出按鈕在讀到之前本來就停用）。
   */
  const lockedThroughMonth = effectiveLockedThroughMonth(policy?.lockedThroughMonth ?? null, now);
  /**
   * 落在鎖定時段內的編號（邊打邊檢查，跟長度檢查一樣當場講清楚）。
   * 管理員與救護科管理者不受限制（v1.33）：照樣列出來讓他知道，但不擋送出。
   */
  const lockedErrors = useMemo(
    () => findTemsisLockedErrors(parsed, lockedThroughMonth),
    [parsed, lockedThroughMonth],
  );
  const pendingCount = requests?.filter((item) => item.status === 'pending').length ?? 0;
  const applicantError = applicantName.trim() === '' ? null : validateApplicantName(applicantName);

  /** 要跳出的「分隊還有幾件未結案」提醒（只看自己送的、最近處理完、這台電腦還沒跳過的）。 */
  const reminderSelection = useMemo(
    () =>
      requests && user
        ? selectSquadReminders(requests, {
            uid: user.uid,
            seenIds: seenReminderIds,
            now,
            popupHours: UNLOCK_SQUAD_REMINDER_POPUP_HOURS,
          })
        : { reminders: [], eligibleIds: [] },
    [requests, user, seenReminderIds, now],
  );
  const closeReminders = useCallback(() => {
    setSeenReminderIds(addSeenReminderIds(reminderSelection.eligibleIds));
  }, [reminderSelection.eligibleIds]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setSubmitError(null);
    setNotice('');
    setSubmitting(true);
    try {
      const count = await createUnlockRequests(
        user,
        { temsisList: parsed, reason, applicantName },
        lockedThroughMonth,
      );
      setRawTemsis('');
      setReason('');
      // 申請人姓名不清空：同一個人常常連續送好幾批。
      setNotice(`已送出 ${count} 筆工單，等救護科電腦執行。`);
    } catch (error) {
      setSubmitError((error as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * 管理員動作的共用外殼：先問過使用者，再執行，過程中鎖住那一列。
   *
   * 兩個動作（重新送單、刪除）差別只有確認語與要呼叫誰，其餘完全一樣，
   * 抽成一個函式才不會兩邊各寫一次錯誤處理。
   */
  async function runRowAction(
    request: UnlockRequest,
    confirmMessage: string,
    action: (requestId: string) => Promise<void>,
  ) {
    if (!window.confirm(confirmMessage)) return;
    setActionError(null);
    setNotice('');
    setBusyId(request.id);
    try {
      await action(request.id);
    } catch (error) {
      setActionError((error as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">解鎖救護紀錄表</h1>
        <p className="mt-1 text-sm text-slate-500">
          執行電腦有開啟就會自動偵測並解鎖。案件狀態若變為需人工處理，請通知救護科承辦人。
        </p>
        <p className="mt-1 text-sm text-amber-700">
          每月 1 日{formatHourLabel(UNLOCK_AUTO_LOCK.hour)}起，上個月（含）以前的案件不再受理解鎖申請。
          目前 {formatRocMonth(lockedThroughMonth)}（含）以前的救護紀錄表已鎖定，有需要請洽救護科人員。
          {canManageLock && '（你有管理權限，送出不受此限制。）'}
        </p>
      </div>

      <SquadOpenReminderDialog reminders={reminderSelection.reminders} onClose={closeReminders} />

      {canManage && <SectionTabs shown={shown} onSelect={selectSection} />}

      {/* 只有管理員看得到（v1.37／v1.38，使用者 2026-11-03 指定）；安全規則也只讓管理員送出。 */}
      {user && canManage && (
        <div hidden={shown !== 'revision'} className="space-y-6">
          <RevisionCheckPanel user={user} />
          <OpenRevisionPanel requests={requests} />
        </div>
      )}

      {/* 兩個分頁都保持掛載、只切換顯示，切去比對再回來，打到一半的 TEMSIS 不會消失。 */}
      <div hidden={shown !== 'requests'} className="space-y-6">
        <ErrorBanner message={policyError} />
        {user && canManageLock && policy && <UnlockLockPanel user={user} policy={policy} now={now} />}

        <Card>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <FieldLabel required>TEMSIS 編號</FieldLabel>
              <textarea
                className={TEXTAREA_CLASS}
                rows={4}
                value={rawTemsis}
                onChange={(event) => setRawTemsis(event.target.value)}
                placeholder={'一行一個，也可以從 Excel 整欄複製貼上\n2026071210100310384101'}
              />
              <p className="mt-1 text-xs text-slate-400">
                {parsed.length > 0
                  ? `這次會建立 ${parsed.length} 筆工單（重複的編號只留一筆）`
                  : `TEMSIS 碼固定 ${TEMSIS_CODE_LENGTH} 碼，一次最多 ${UNLOCK_REQUEST_MAX_BATCH} 筆`}
              </p>
              {lengthErrors.length > 0 && (
                <div className="mt-2 space-y-1 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
                  {lengthErrors.map((item) => (
                    <p key={item.temsis}>{describeTemsisLengthError(item)}</p>
                  ))}
                </div>
              )}
              {lockedErrors.length > 0 && (
                <div className="mt-2 space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
                  {canManageLock && (
                    <p className="font-medium">
                      以下 {lockedErrors.length} 筆在鎖定時段內；你有管理權限，仍可送出，救護科電腦會照常解鎖。
                    </p>
                  )}
                  {lockedErrors.map((item) => (
                    <p key={item.temsis}>
                      {canManageLock
                        ? `${item.temsis}：${formatRocMonth(item.lockedThroughMonth)}（含）以前的案件`
                        : describeTemsisLockedError(item)}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div>
              <FieldLabel required>申請人</FieldLabel>
              <input
                className={INPUT_CLASS}
                value={applicantName}
                maxLength={UNLOCK_APPLICANT_MAX_LENGTH}
                onChange={(event) => setApplicantName(event.target.value)}
                placeholder="填寫實際申請的同仁姓名"
              />
              {applicantError && <p className="mt-1 text-xs text-red-600">{applicantError}</p>}
            </div>

            <div>
              <FieldLabel required hint="（請填寫解鎖後欲修改內容）">申請事由</FieldLabel>
              <input
                className={INPUT_CLASS}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="例如：到院前處置漏填，需補登"
              />
            </div>

            <ErrorBanner message={submitError} />
            {notice && (
              <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-700">
                {notice}
              </div>
            )}

            <div className="flex items-center gap-3">
              <Button
                type="submit"
                disabled={
                  submitting
                  || (policy === null && policyError === null)
                  || parsed.length === 0
                  || lengthErrors.length > 0
                  || (lockedErrors.length > 0 && !canManageLock)
                  || reason.trim() === ''
                  || validateApplicantName(applicantName) !== null
                }
              >
                {submitting ? '送出中…' : '送出申請'}
              </Button>
              <span className="text-xs text-slate-400">
                送出後不需要等待，救護科的電腦會統一處理。
              </span>
            </div>
          </form>
        </Card>

        <div>
          <div className="mb-2 flex flex-wrap items-baseline gap-2">
            <h2 className="text-lg font-semibold text-slate-800">
              {seesAll ? '所有工單' : '我送出的工單'}
            </h2>
            {pendingCount > 0 && (
              <span className="text-sm text-amber-600">目前有 {pendingCount} 筆待處理</span>
            )}
          </div>

          <ErrorBanner message={loadError} />
          <ErrorBanner message={actionError} />
          {requests === null && !loadError && <CenteredSpinner />}
          {requests !== null && requests.length === 0 && (
            <Card>
              <p className="text-sm text-slate-500">還沒有任何工單。</p>
            </Card>
          )}

          {requests !== null && requests.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className={`w-full text-left text-sm ${canManage ? 'min-w-[54rem]' : 'min-w-[42rem]'}`}>
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">狀態</th>
                    <th className="px-4 py-2 font-medium">TEMSIS</th>
                    <th className="px-4 py-2 font-medium">事由</th>
                    <th className="px-4 py-2 font-medium">申請人</th>
                    <th className="px-4 py-2 font-medium">結果</th>
                    {canManage && <th className="px-4 py-2 font-medium">管理</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((request) => {
                    const status = UNLOCK_STATUS_LABELS[request.status] ?? {
                      label: request.status,
                      tone: 'slate' as const,
                    };
                    return (
                      <tr key={request.id} className="align-top">
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={status.tone}>{status.label}</Badge>
                          <div className="mt-1 text-xs text-slate-400">
                            {formatMoment(request.requestedAt)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">
                          {request.temsis}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{request.reason}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                          {applicantLabel(request)}
                          {/* 看得到全部的人才需要知道是哪個帳號送的；分隊只看得到自己帳號的，不必再寫。 */}
                          {seesAll && request.applicantName && (
                            <div className="text-xs text-slate-400">帳號：{request.requestedByName}</div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <ResultCell request={request} showDetail={canManage} showRevision={seesAll} />
                        </td>
                        {canManage && (
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="flex gap-2">
                              <Button
                                variant="secondary"
                                className="px-2 py-1 text-xs"
                                disabled={busyId === request.id || request.status === 'pending'}
                                onClick={() =>
                                  runRowAction(
                                    request,
                                    `確定把 ${request.temsis} 退回「待處理」重跑一次？`
                                      + '上一次的結果會清掉，救護科電腦下一輪就會再處理。',
                                    requeueUnlockRequest,
                                  )
                                }
                              >
                                重新送單
                              </Button>
                              <Button
                                variant="danger"
                                className="px-2 py-1 text-xs"
                                disabled={busyId === request.id}
                                onClick={() =>
                                  runRowAction(
                                    request,
                                    `確定刪除 ${request.temsis} 這張工單？此動作無法復原。`,
                                    deleteUnlockRequest,
                                  )
                                }
                              >
                                刪除
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
