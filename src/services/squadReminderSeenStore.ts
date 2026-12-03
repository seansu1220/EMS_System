/**
 * 「分隊還有幾件未結案」提醒：這台電腦已經跳過哪些工單（v1.46）。存在瀏覽器 localStorage，不上雲。
 *
 * 讀寫失敗（無痕模式、儲存空間滿了）只在主控台警告：最壞情況是同一則提醒再跳一次，不影響申請。
 */
import { UNLOCK_SQUAD_REMINDER_SEEN_KEY } from '../config/constants';

/** 最多記幾筆（只留最新的），免得用久了越存越多。 */
const MAX_SEEN_IDS = 300;

/** 讀出已提醒過的工單 ID。 */
export function readSeenReminderIds(): Set<string> {
  try {
    const stored = JSON.parse(window.localStorage.getItem(UNLOCK_SQUAD_REMINDER_SEEN_KEY) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((item): item is string => typeof item === 'string') : []);
  } catch (error) {
    console.warn(`讀取已提醒紀錄失敗（squadReminderSeenStore.readSeenReminderIds）：${(error as Error).message}`);
    return new Set();
  }
}

/**
 * 把這幾張工單記成已提醒。
 *
 * @returns 合併後的完整集合（呼叫端直接拿來更新畫面狀態）
 */
export function addSeenReminderIds(ids: readonly string[]): Set<string> {
  const merged = [...readSeenReminderIds(), ...ids.filter(Boolean)];
  const kept = [...new Set(merged)].slice(-MAX_SEEN_IDS);
  try {
    window.localStorage.setItem(UNLOCK_SQUAD_REMINDER_SEEN_KEY, JSON.stringify(kept));
  } catch (error) {
    console.warn(`寫入已提醒紀錄失敗（squadReminderSeenStore.addSeenReminderIds）：${(error as Error).message}`);
  }
  return new Set(kept);
}
