/**
 * 「分隊還有幾件未結案」提醒的挑選邏輯（v1.46，使用者 2026-12-03 指定）。純函式，不依賴 React 或 Firebase。
 *
 * 流程：同仁送出解鎖申請 → 救護科電腦找到救護紀錄表、讀到派遣分隊 → 順便查同分隊解鎖後還沒結案的案件，
 * 寫在工單的 `result.squadOpenCases` → 申請人的頁面用這裡挑出要跳出的提醒。
 * 分隊帳號依安全規則只讀得到自己送的工單，所以名單一定是救護科電腦算好帶回來的，網頁只負責挑與顯示。
 */
import type { UnlockRequest } from '../types/unlockRequest';

/** 一則要跳出的提醒（一個分隊一則）。 */
export interface SquadReminder {
  /** 帶回這份名單的工單（同分隊有多張時取最新處理的那張）。 */
  requestId: string;
  /** 那張工單的 TEMSIS（讓同仁知道是哪一筆申請觸發的）。 */
  temsis: string;
  /** 派遣分隊。 */
  squad: string;
  /** 同分隊解鎖後還沒結案的其他案件 TEMSIS。 */
  openCases: string[];
  /** 處理完成時間（ISO 字串）。 */
  processedAt: string;
}

/** 挑選條件。 */
export interface SquadReminderOptions {
  /** 目前登入者 uid：只提醒自己送的工單。 */
  uid: string;
  /** 這台電腦已經跳過提醒的工單 ID。 */
  seenIds: ReadonlySet<string>;
  /** 現在時間。 */
  now: Date;
  /** 處理完成多久以內的才跳（小時）。 */
  popupHours: number;
}

/** 挑選結果。 */
export interface SquadReminderSelection {
  /** 要顯示的提醒（一個分隊一則，依分隊名排序）。 */
  reminders: SquadReminder[];
  /** 這次符合條件的所有工單 ID（關掉對話框時一起記成「已提醒」，同分隊較舊的那幾張不會再跳）。 */
  eligibleIds: string[];
}

/** 一張工單若符合跳出條件，轉成提醒；不符合回傳 null。 */
function toReminder(request: UnlockRequest, options: SquadReminderOptions): SquadReminder | null {
  const { result } = request;
  if (request.requestedBy !== options.uid || options.seenIds.has(request.id)) return null;
  if (!result?.squad || !result.squadOpenCases || result.squadOpenCases.length === 0) return null;
  const processedMs = Date.parse(result.processedAt);
  if (Number.isNaN(processedMs)) return null;
  if (options.now.getTime() - processedMs > options.popupHours * 3_600_000) return null;
  return {
    requestId: request.id,
    temsis: request.temsis,
    squad: result.squad,
    openCases: result.squadOpenCases,
    processedAt: result.processedAt,
  };
}

/**
 * 挑出要跳出的「分隊還有幾件未結案」提醒。
 *
 * 只看**自己送的**、**最近處理完**、**還沒在這台電腦提醒過**、而且名單不是空的工單；
 * 同一分隊有好幾張時只留最新處理的那張（它的名單最接近現況）。
 */
export function selectSquadReminders(
  requests: readonly UnlockRequest[],
  options: SquadReminderOptions,
): SquadReminderSelection {
  const latestBySquad = new Map<string, SquadReminder>();
  const eligibleIds: string[] = [];
  for (const request of requests) {
    const reminder = toReminder(request, options);
    if (!reminder) continue;
    eligibleIds.push(reminder.requestId);
    const current = latestBySquad.get(reminder.squad);
    if (!current || Date.parse(reminder.processedAt) > Date.parse(current.processedAt)) {
      latestBySquad.set(reminder.squad, reminder);
    }
  }
  const reminders = [...latestBySquad.values()]
    .sort((left, right) => left.squad.localeCompare(right.squad, 'zh-Hant'));
  return { reminders, eligibleIds };
}

/** 提醒的一句話（結果欄與對話框共用同一種說法）。 */
export function describeSquadOpenCount(squad: string, count: number): string {
  return `${squad}目前還有 ${count} 件解鎖後尚未結案的救護紀錄表`;
}
